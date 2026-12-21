import { createHmac } from "node:crypto";
import { lookup } from "node:dns/promises";
import { BlockList, isIP } from "node:net";
import { claimDueDeliveries, finishDelivery, pruneDeliveries, type Db, type DueDelivery } from "@signal/db";
import { reportError } from "./sentry";

/**
 * Sends queued webhook deliveries. Each POST carries the event as JSON and a
 * signature the receiver checks with the endpoint's secret:
 *
 *   Rigg-Signature: t=<unix seconds>,v1=<hex HMAC-SHA256(secret, "<t>.<body>")>
 *
 * Anything but a 2xx answer within 10 seconds counts as a failure and is
 * retried later (see WEBHOOK_RETRY_DELAYS_MS).
 */

export const SIGNATURE_HEADER = "Rigg-Signature";

/** The signature header value for a body sent at `t` (unix seconds). */
export function signWebhook(secret: string, body: string, t = Math.floor(Date.now() / 1000)): string {
  return `t=${t},v1=${createHmac("sha256", secret).update(`${t}.${body}`).digest("hex")}`;
}

/** Addresses a webhook may never reach: this machine, private networks, cloud metadata. */
const blocked = new BlockList();
for (const [net, bits] of [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["224.0.0.0", 4],
  ["240.0.0.0", 4],
] as const)
  blocked.addSubnet(net, bits, "ipv4");
for (const [net, bits] of [
  ["::", 128],
  ["::1", 128],
  ["fc00::", 7],
  ["fe80::", 10],
  ["ff00::", 8],
] as const)
  blocked.addSubnet(net, bits, "ipv6");

/**
 * Whether an address is private. IPv4-mapped IPv6 (::ffff:a.b.c.d) is judged
 * by its IPv4 part. It is not a subnet in the list: Node's BlockList checks an
 * IPv4 address against IPv6 rules as ::ffff:a.b.c.d, so ::ffff:0:0/96 there
 * would block every IPv4 address.
 */
export const isPrivate = (ip: string) => {
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(ip);
  if (mapped) return blocked.check(mapped[1]!, "ipv4");
  return blocked.check(ip, isIP(ip) === 6 ? "ipv6" : "ipv4");
};

/**
 * Why a webhook URL can't be used, or null when it can. Only https, and only
 * public hosts, unless `allowPrivate` (local development and tests).
 */
export function webhookUrlProblem(raw: string, allowPrivate: boolean): string | null {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return "Enter a full URL, starting with https://";
  }
  if (url.username || url.password) return "Leave the user name and password out of the URL.";
  if (allowPrivate) return url.protocol === "https:" || url.protocol === "http:" ? null : "Use an https:// URL.";
  if (url.protocol !== "https:") return "Use an https:// URL.";
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".internal") || host.endsWith(".local")) return "Use a public address, not a local one.";
  if (isIP(host) && isPrivate(host)) return "Use a public address, not a private one.";
  return null;
}

export type WebhookFetch = (url: string, init: { method: "POST"; headers: Record<string, string>; body: string; signal: AbortSignal; redirect: "manual" }) => Promise<{ status: number }>;

export interface SenderOptions {
  fetch?: WebhookFetch;
  /** Let webhooks reach private addresses (development and tests). */
  allowPrivate?: boolean;
  timeoutMs?: number;
  /** The clock (tests move it forward to make waiting deliveries due). */
  now?: () => Date;
}

/** Send one delivery and record the outcome. */
export async function sendDelivery(db: Db, d: DueDelivery, opts: SenderOptions = {}): Promise<void> {
  const body = JSON.stringify(d.payload);
  let result: { ok: boolean; status: number | null; error: string };
  try {
    const problem = webhookUrlProblem(d.url, !!opts.allowPrivate);
    if (problem) throw new Error(problem);
    // Look the host up as we send, so a name that now points somewhere private is caught.
    if (!opts.allowPrivate) {
      const host = new URL(d.url).hostname.replace(/^\[|\]$/g, "");
      const addrs = isIP(host) ? [{ address: host }] : await lookup(host, { all: true });
      if (addrs.some((a) => isPrivate(a.address))) throw new Error("The URL points at a private address.");
    }
    const res = await (opts.fetch ?? (fetch as unknown as WebhookFetch))(d.url, {
      method: "POST",
      redirect: "manual",
      signal: AbortSignal.timeout(opts.timeoutMs ?? 10_000),
      headers: {
        "Content-Type": "application/json",
        "User-Agent": "Rigg-Webhooks/1",
        "Rigg-Event": d.event,
        "Rigg-Delivery": d.id,
        [SIGNATURE_HEADER]: signWebhook(d.secret, body),
      },
      body,
    });
    const ok = res.status >= 200 && res.status < 300;
    result = { ok, status: res.status, error: ok ? "" : `HTTP ${res.status}` };
  } catch (e) {
    const err = e as Error;
    result = { ok: false, status: null, error: err.name === "TimeoutError" ? "No answer within 10 seconds" : err.message || String(e) };
  }
  await finishDelivery(db, d.id, result, opts.now?.() ?? new Date());
}

/**
 * Works through due deliveries: every few seconds, and soon after `kick()`
 * (called when an event is queued). One pass at a time.
 */
export class WebhookSender {
  private timer: ReturnType<typeof setInterval> | null = null;
  private running: Promise<void> | null = null;
  private again = false;
  private lastPrune = 0;

  constructor(
    private db: Db,
    private opts: SenderOptions = {},
  ) {}

  start(everyMs = 5_000) {
    if (!this.timer) {
      const timer = setInterval(() => void this.kick(), everyMs);
      (timer as { unref?: () => void }).unref?.();
      this.timer = timer;
    }
    void this.kick();
  }

  stop() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  /** Run a pass now, or right after the one in progress. Resolves when the queue has nothing due. */
  kick(): Promise<void> {
    if (this.running) {
      this.again = true;
      return this.running;
    }
    this.running = (async () => {
      try {
        do {
          this.again = false;
          for (;;) {
            const due = await claimDueDeliveries(this.db, 20, this.opts.now?.() ?? new Date());
            if (!due.length) break;
            await Promise.all(due.map((d) => sendDelivery(this.db, d, this.opts)));
          }
        } while (this.again);
        if (Date.now() - this.lastPrune > 3600_000) {
          this.lastPrune = Date.now();
          await pruneDeliveries(this.db);
        }
      } catch (e) {
        console.error("webhooks", e);
        reportError(e, { job: "webhooks" });
      } finally {
        this.running = null;
      }
    })();
    return this.running;
  }
}
