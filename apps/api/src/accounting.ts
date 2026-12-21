import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import type { Context, Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import { z } from "zod";
import {
  ForbiddenError,
  accountingSyncsOf,
  assertFeature,
  deleteAccountingConnection,
  getAccountingConnection,
  getAccountingSync,
  getInvoice,
  listAccountingConnections,
  markAccountingBroken,
  saveAccountingConnection,
  saveAccountingSync,
  teamSentInvoiceIds,
  updateAccountingSettings,
  updateAccountingTokens,
  type AccountingConnectionRow,
  type AccountingProvider,
  type AccountingSettings,
  type AccountingSyncRow,
  type AuditAction,
  type Db,
  type InvoiceRow,
  type SessionInfo,
} from "@signal/db";
import { AccountingError, PROVIDERS, type Call, type Provider, type ProviderConfig, type PushInvoice } from "./accountingProviders";
import { reportError } from "./sentry";

/**
 * Pushes sent invoices from Rigg into a team's QuickBooks Online or Xero
 * (OAuth 2, one company per team and provider). When an invoice is sent it
 * goes over with its client (found by name, or made), lines and tax; then
 * each payment recorded in Rigg, a removed payment, and a void. Rigg stays
 * the place invoices are written: nothing comes back except where they
 * landed. An invoice number already in the books (an earlier CSV import) is
 * linked, not duplicated.
 *
 * Env: QUICKBOOKS_CLIENT_ID / QUICKBOOKS_CLIENT_SECRET (QUICKBOOKS_ENVIRONMENT
 * = sandbox for Intuit development keys), XERO_CLIENT_ID / XERO_CLIENT_SECRET,
 * and ACCOUNTING_TOKEN_KEY (32 random bytes, base64) that encrypts the stored
 * tokens. Optional QUICKBOOKS_REDIRECT_URI / XERO_REDIRECT_URI.
 */

export interface AccountingConfig {
  quickbooks?: ProviderConfig;
  xero?: ProviderConfig;
  /** 32-byte key: encrypts tokens at rest and signs the OAuth state. */
  key: Buffer;
  /** Tests swap the network. */
  fetch?: typeof fetch;
}

export function accountingFromEnv(env: Record<string, string | undefined> = process.env): AccountingConfig | false {
  const raw = env.ACCOUNTING_TOKEN_KEY;
  const qb = env.QUICKBOOKS_CLIENT_ID && env.QUICKBOOKS_CLIENT_SECRET;
  const xr = env.XERO_CLIENT_ID && env.XERO_CLIENT_SECRET;
  if (!qb && !xr) return false;
  const key = raw ? Buffer.from(raw, /^[0-9a-f]{64}$/i.test(raw) ? "hex" : "base64") : null;
  if (!key || key.length !== 32) {
    console.warn("accounting: set ACCOUNTING_TOKEN_KEY (32 bytes, base64) to turn on QuickBooks/Xero");
    return false;
  }
  return {
    key,
    ...(qb
      ? { quickbooks: { clientId: env.QUICKBOOKS_CLIENT_ID!, clientSecret: env.QUICKBOOKS_CLIENT_SECRET!, sandbox: env.QUICKBOOKS_ENVIRONMENT !== "production", redirectUri: env.QUICKBOOKS_REDIRECT_URI || undefined } }
      : {}),
    ...(xr ? { xero: { clientId: env.XERO_CLIENT_ID!, clientSecret: env.XERO_CLIENT_SECRET!, redirectUri: env.XERO_REDIRECT_URI || undefined } } : {}),
  };
}

// ------------------------------------------------------- tokens at rest

export function sealToken(key: Buffer, plain: string): string {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key, iv);
  const ct = Buffer.concat([c.update(plain, "utf8"), c.final()]);
  return `v1.${iv.toString("base64url")}.${c.getAuthTag().toString("base64url")}.${ct.toString("base64url")}`;
}
export function openToken(key: Buffer, sealed: string): string {
  const [v, iv, tag, ct] = sealed.split(".");
  if (v !== "v1" || !iv || !tag || !ct) throw new Error("bad token");
  const d = createDecipheriv("aes-256-gcm", key, Buffer.from(iv, "base64url"));
  d.setAuthTag(Buffer.from(tag, "base64url"));
  return Buffer.concat([d.update(Buffer.from(ct, "base64url")), d.final()]).toString("utf8");
}

// ------------------------------------------------------------ OAuth state

interface State {
  t: string; // team
  u: string; // user
  p: AccountingProvider;
  e: number; // expires (ms)
  n: string;
}
const stateKey = (key: Buffer) => createHash("sha256").update(Buffer.concat([Buffer.from("rigg-accounting-state:"), key])).digest();
export function signState(key: Buffer, s: State): string {
  const body = Buffer.from(JSON.stringify(s)).toString("base64url");
  return `${body}.${createHmac("sha256", stateKey(key)).update(body).digest("base64url")}`;
}
export function readState(key: Buffer, raw: string): State | null {
  const [body, mac] = raw.split(".");
  if (!body || !mac) return null;
  const want = createHmac("sha256", stateKey(key)).update(body).digest();
  const got = Buffer.from(mac, "base64url");
  if (got.length !== want.length || !timingSafeEqual(got, want)) return null;
  try {
    const s = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as State;
    return s.e > Date.now() ? s : null;
  } catch {
    return null;
  }
}

// ------------------------------------------------------------- the engine

/** Where an invoice stands in one accounting app, as the web app shows it. */
export interface InvoiceSyncInfo {
  provider: AccountingProvider;
  label: string;
  state: "synced" | "failed";
  remoteNumber: string | null;
  url: string | null;
  error: string | null;
  /** The accounting app's total differs from Rigg's (usually tax worked out there). */
  totalDiffers: boolean;
  voided: boolean;
  payments: number;
  syncedAt: string | null;
}

type Who = { id: string; name: string; email: string };
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyApp = Hono<any>;
type Authed = Context<{ Variables: { session: SessionInfo; access: { projectId: string; role: string } } }>;

export interface AccountingDeps {
  db: Db;
  config: AccountingConfig | false;
  enforcePlans: boolean;
  appUrl: (c: Context) => string;
  /** This API's public address and path prefix (as for Google sign-in). */
  publicBase: (c: Context) => { origin: string; prefix: string };
  audit: {
    item: (u: Who, kind: "project", id: string, action: AuditAction, details?: Record<string, unknown>) => Promise<void>;
    team: (teamId: string, u: Who, action: AuditAction, target: { kind: "team"; id?: string; name?: string }, details?: Record<string, unknown>) => Promise<void>;
  };
}

const SettingsInput = z.object({
  autoPush: z.boolean().optional(),
  accountCode: z.string().trim().max(60).optional(),
  taxCode: z.string().trim().max(60).optional(),
  noTaxCode: z.string().trim().max(60).optional(),
  paymentAccount: z.string().trim().max(60).optional(),
  itemId: z.string().trim().max(60).optional(),
});

export function accounting(deps: AccountingDeps) {
  const { db } = deps;
  const config = deps.config;
  const fetcher = (config && config.fetch) || fetch;
  const providerConfig = (p: AccountingProvider): ProviderConfig | null => (config ? (config[p] ?? null) : null);
  const isProvider = (p: string | undefined): p is AccountingProvider => p === "quickbooks" || p === "xero";

  /** A fresh access token, refreshing (and storing the rotated refresh token) when it's about to run out. */
  const accessOf = async (conn: AccountingConnectionRow): Promise<string> => {
    if (!config) throw new AccountingError("Accounting connections aren't set up on this server.");
    const pc = providerConfig(conn.provider);
    if (!pc) throw new AccountingError(`${PROVIDERS[conn.provider].label} isn't set up on this server.`);
    if (conn.brokenAt) throw new AccountingError(`${PROVIDERS[conn.provider].label} needs reconnecting on the Team page.`, true);
    if (conn.accessExpiresAt.getTime() - Date.now() > 60_000) return openToken(config.key, conn.accessToken);
    try {
      const t = await PROVIDERS[conn.provider].refresh(pc, openToken(config.key, conn.refreshToken), fetcher);
      const next = { accessToken: sealToken(config.key, t.accessToken), refreshToken: sealToken(config.key, t.refreshToken), accessExpiresAt: new Date(Date.now() + t.expiresIn * 1000) };
      await updateAccountingTokens(db, conn.id, next);
      Object.assign(conn, next);
      return t.accessToken;
    } catch (e) {
      if (e instanceof AccountingError && e.broken) await markAccountingBroken(db, conn.id);
      throw e;
    }
  };

  /** Authorised calls to the connection's company API. */
  const caller = (conn: AccountingConnectionRow): Call => {
    const provider = PROVIDERS[conn.provider];
    const pc = providerConfig(conn.provider)!;
    const { base, headers, query } = provider.api(pc, conn.tenantId);
    return async (method, path, body, extra) => {
      const url = `${base}${path}${query ? `${path.includes("?") ? "&" : "?"}${query}` : ""}`;
      const send = async (token: string) =>
        fetcher(url, {
          method,
          headers: { Authorization: `Bearer ${token}`, Accept: "application/json", ...(body === undefined ? {} : { "Content-Type": "application/json" }), ...headers, ...extra },
          body: body === undefined ? undefined : JSON.stringify(body),
        });
      let res = await send(await accessOf(conn));
      if (res.status === 401) {
        // Expired early (or revoked): refresh once, then give up.
        conn.accessExpiresAt = new Date(0);
        res = await send(await accessOf(conn));
      }
      const text = await res.text();
      let parsed: unknown = null;
      try {
        parsed = text ? JSON.parse(text) : null;
      } catch {
        parsed = text;
      }
      if (!res.ok) throw new AccountingError(provider.problem(res.status, parsed));
      return parsed;
    };
  };

  const toPush = (inv: InvoiceRow): PushInvoice => ({
    id: inv.id,
    number: inv.number!,
    issueDate: inv.issueDate!,
    dueDate: inv.dueDate ?? inv.issueDate!,
    currency: inv.currency,
    billTo: inv.billTo,
    reference: [inv.projectName, inv.reference].filter(Boolean).join(" · "),
    lines: inv.lines,
    taxes: inv.taxes,
    subtotal: inv.subtotal,
    total: inv.total,
  });

  // One push at a time per invoice and provider, so a send and a payment recorded straight after don't race.
  const locks = new Map<string, Promise<unknown>>();
  const pending = new Set<Promise<unknown>>();
  const serial = <T>(key: string, fn: () => Promise<T>): Promise<T> => {
    const run = (locks.get(key) ?? Promise.resolve()).catch(() => null).then(fn);
    locks.set(key, run);
    const done = run.finally(() => {
      if (locks.get(key) === run) locks.delete(key);
    });
    pending.add(done);
    done.catch(() => null).finally(() => pending.delete(done));
    return run;
  };

  /**
   * Bring one invoice up to date in one connected app: push it if it isn't
   * there, then its payments, removed payments and a void. Records how it went.
   */
  const syncOne = (conn: AccountingConnectionRow, invoiceId: string): Promise<AccountingSyncRow | null> =>
    serial(`${invoiceId}:${conn.provider}`, async () => {
      const inv = await getInvoice(db, invoiceId);
      if (inv.teamId !== conn.teamId || inv.state === "draft" || !inv.number) return null;
      const provider = PROVIDERS[conn.provider];
      const prior = await getAccountingSync(db, inv.id, conn.provider);
      const was = prior && prior.tenantId === conn.tenantId ? prior : null;
      // A voided invoice that never went over stays out.
      if (inv.state === "void" && !was?.remoteId) return was;
      const rec = {
        invoiceId: inv.id,
        provider: conn.provider,
        tenantId: conn.tenantId,
        remoteId: was?.remoteId ?? null,
        remoteNumber: was?.remoteNumber ?? null,
        remoteTotal: was?.remoteTotal ?? null,
        payments: { ...(was?.payments ?? {}) },
        voided: was?.voided ?? false,
        state: "synced" as "synced" | "failed",
        error: null as string | null,
        syncedAt: was?.syncedAt ?? null,
      };
      const call = caller(conn);
      const settings = conn.settings ?? {};
      try {
        if (!rec.remoteId) {
          const pushed = await provider.pushInvoice(call, toPush(inv), settings, conn.meta);
          rec.remoteId = pushed.remoteId;
          rec.remoteNumber = pushed.remoteNumber;
          rec.remoteTotal = pushed.remoteTotal;
          // A linked invoice (already in the books) may already carry its payments: don't add Rigg's on top.
          if (pushed.linked) for (const p of inv.payments) rec.payments[p.id] ??= "linked";
        }
        const live = new Set(inv.payments.map((p) => p.id));
        for (const [rid, remote] of Object.entries(rec.payments)) {
          if (live.has(rid)) continue;
          if (remote !== "linked") await provider.deletePayment(call, remote);
          delete rec.payments[rid];
        }
        if (inv.state === "void") {
          if (!rec.voided) {
            for (const [rid, remote] of Object.entries(rec.payments)) {
              if (remote !== "linked") await provider.deletePayment(call, remote);
              delete rec.payments[rid];
            }
            await provider.voidInvoice(call, rec.remoteId!);
            rec.voided = true;
          }
        } else {
          for (const p of inv.payments) {
            if (rec.payments[p.id]) continue;
            rec.payments[p.id] = await provider.pushPayment(call, rec.remoteId!, toPush(inv), p, settings, conn.meta);
          }
        }
        rec.syncedAt = new Date();
      } catch (e) {
        if (!(e instanceof AccountingError)) reportError(e, { job: `accounting.sync ${conn.provider} ${invoiceId}` });
        rec.state = "failed";
        rec.error = e instanceof AccountingError ? e.message : `Couldn't reach ${provider.label}. Try again in a minute.`;
      }
      return saveAccountingSync(db, rec);
    });

  const infoOf = (row: AccountingSyncRow, conn: AccountingConnectionRow | undefined, total: number): InvoiceSyncInfo => ({
    provider: row.provider,
    label: PROVIDERS[row.provider].label,
    state: row.state,
    remoteNumber: row.remoteNumber,
    url: row.remoteId && conn ? PROVIDERS[row.provider].link(conn.meta, row.remoteId) : null,
    error: row.error,
    totalDiffers: row.remoteTotal !== null && row.remoteTotal !== total,
    voided: row.voided,
    payments: Object.keys(row.payments).length,
    syncedAt: row.syncedAt?.toISOString() ?? null,
  });

  /** Sync status of these invoices, in the team's current companies. */
  const statusOf = async (teamId: string, invoices: { id: string; total: number }[]): Promise<Map<string, InvoiceSyncInfo[]>> => {
    const out = new Map<string, InvoiceSyncInfo[]>();
    if (!config || !invoices.length) return out;
    const conns = await listAccountingConnections(db, teamId);
    if (!conns.length) return out;
    const totals = new Map(invoices.map((i) => [i.id, i.total]));
    for (const row of await accountingSyncsOf(db, invoices.map((i) => i.id))) {
      const conn = conns.find((c) => c.provider === row.provider);
      if (!conn || conn.tenantId !== row.tenantId) continue;
      const list = out.get(row.invoiceId) ?? [];
      list.push(infoOf(row, conn, totals.get(row.invoiceId) ?? 0));
      out.set(row.invoiceId, list);
    }
    return out;
  };

  /** After a send, payment or void: push to every connected app that pushes automatically. In the background. */
  const changed = (teamId: string, invoiceId: string) => {
    if (!config) return;
    const job = listAccountingConnections(db, teamId)
      .then((conns) => Promise.all(conns.filter((c) => !c.brokenAt && c.settings?.autoPush !== false && providerConfig(c.provider)).map((c) => syncOne(c, invoiceId))))
      .catch((e) => reportError(e, { job: `accounting.changed ${invoiceId}` }));
    pending.add(job);
    job.finally(() => pending.delete(job));
  };

  // ------------------------------------------------------------- routes
  const canManage = (c: Authed) => c.var.session.role !== "member";
  const who = (c: Authed): Who => c.var.session.user;
  const requireFeature = async (teamId: string) => {
    if (deps.enforcePlans) await assertFeature(db, teamId, "invoicing");
  };
  const callbackUrl = (c: Context, p: AccountingProvider) => {
    const pc = providerConfig(p);
    if (pc?.redirectUri) return pc.redirectUri;
    const { origin, prefix } = deps.publicBase(c);
    return `${origin}${prefix}/accounting/${p}/callback`;
  };
  const connectionView = (conn: AccountingConnectionRow | undefined) =>
    conn && {
      tenantName: conn.tenantName,
      country: conn.meta.country ?? null,
      homeCurrency: conn.meta.homeCurrency ?? null,
      sandbox: !!conn.meta.sandbox,
      connectedByName: conn.connectedByName,
      connectedAt: conn.createdAt.toISOString(),
      broken: !!conn.brokenAt,
      settings: { autoPush: true, ...conn.settings },
    };
  const overview = async (c: Authed) => {
    const teamId = c.var.session.team.id;
    const conns = await listAccountingConnections(db, teamId);
    return {
      canManage: canManage(c),
      providers: (["quickbooks", "xero"] as const).map((p) => ({
        id: p,
        label: PROVIDERS[p].label,
        available: !!providerConfig(p),
        connection: connectionView(conns.find((x) => x.provider === p)) ?? null,
      })),
    };
  };
  const connectionOr404 = async (c: Authed, p: string | undefined) => {
    if (!isProvider(p)) throw new HTTPException(404, { message: "Not found" });
    const conn = await getAccountingConnection(db, c.var.session.team.id, p);
    if (!conn) throw new HTTPException(404, { message: `${PROVIDERS[p].label} isn't connected.` });
    return conn;
  };

  return {
    statusOf,
    changed,
    /** Waits for background pushes (tests and shutdown). */
    idle: async () => {
      while (pending.size) await Promise.allSettled([...pending]);
    },

    routes(app: AnyApp) {
      app.get("/team/accounting", async (c: Authed) => c.json(await overview(c)));

      app.post("/team/accounting/:provider/connect", async (c: Authed) => {
        const p = c.req.param("provider");
        if (!isProvider(p) || !config || !providerConfig(p)) throw new HTTPException(404, { message: "That accounting app isn't set up on this server." });
        if (!canManage(c)) throw new ForbiddenError("Only team owners and admins can connect accounting apps.");
        await requireFeature(c.var.session.team.id);
        const state = signState(config.key, { t: c.var.session.team.id, u: c.var.session.user.id, p, e: Date.now() + 15 * 60_000, n: randomBytes(9).toString("base64url") });
        return c.json({ url: PROVIDERS[p].authorizeUrl(providerConfig(p)!, { redirectUri: callbackUrl(c, p), state }) });
      });

      // The accounting app sends the browser back here (signed in: the session cookie is Lax).
      app.get("/accounting/:provider/callback", async (c: Authed) => {
        const p = c.req.param("provider");
        const back = (q: Record<string, string>) => c.redirect(`${deps.appUrl(c)}/team?${new URLSearchParams({ tab: "accounting", ...q }).toString()}`);
        if (!isProvider(p) || !config || !providerConfig(p)) return back({ accounting_error: "That accounting app isn't set up on this server." });
        const label = PROVIDERS[p].label;
        const st = readState(config.key, c.req.query("state") ?? "");
        if (!st || st.p !== p || st.u !== c.var.session.user.id || st.t !== c.var.session.team.id)
          return back({ accounting_error: `Connecting ${label} took too long or started in another account. Try again.` });
        const code = c.req.query("code");
        if (c.req.query("error") || !code) return back({ accounting_error: `${label} wasn't connected.` });
        try {
          const pc = providerConfig(p)!;
          const tokens = await PROVIDERS[p].exchange(pc, { code, redirectUri: callbackUrl(c, p) }, fetcher);
          const company = await PROVIDERS[p].company(pc, tokens.accessToken, c.req.query(), fetcher);
          const u = c.var.session.user;
          let conn = await saveAccountingConnection(db, {
            teamId: st.t,
            provider: p,
            tenantId: company.tenantId,
            tenantName: company.tenantName,
            meta: company.meta,
            accessToken: sealToken(config.key, tokens.accessToken),
            refreshToken: sealToken(config.key, tokens.refreshToken),
            accessExpiresAt: new Date(Date.now() + tokens.expiresIn * 1000),
            by: { id: u.id, name: u.name || u.email },
          });
          // Fill in what can be guessed (sales account, untaxed rate, bank) so most teams can push straight away.
          const options = await PROVIDERS[p].options(caller(conn)).catch(() => null);
          if (options) conn = await updateAccountingSettings(db, conn.id, { ...PROVIDERS[p].defaults(options), ...conn.settings });
          await deps.audit.team(st.t, who(c), "team.accounting_connected", { kind: "team", id: st.t }, { provider: p, company: company.tenantName });
          return back({ accounting: p });
        } catch (e) {
          if (!(e instanceof AccountingError)) reportError(e, { job: `accounting.callback ${p}` });
          return back({ accounting_error: e instanceof AccountingError ? e.message : `Couldn't connect ${label}. Try again.` });
        }
      });

      app.get("/team/accounting/:provider/options", async (c: Authed) => {
        const conn = await connectionOr404(c, c.req.param("provider"));
        try {
          return c.json(await PROVIDERS[conn.provider].options(caller(conn)));
        } catch (e) {
          if (e instanceof AccountingError) throw new HTTPException(409, { message: e.message });
          throw e;
        }
      });

      app.patch("/team/accounting/:provider", async (c: Authed) => {
        if (!canManage(c)) throw new ForbiddenError("Only team owners and admins can do that.");
        const conn = await connectionOr404(c, c.req.param("provider"));
        const parsed = SettingsInput.safeParse(await c.req.json().catch(() => null));
        if (!parsed.success) throw new HTTPException(400, { message: "Those settings aren't valid." });
        const next: AccountingSettings = { ...conn.settings };
        for (const [k, v] of Object.entries(parsed.data) as [keyof AccountingSettings, string | boolean | undefined][]) {
          if (v === undefined) continue;
          if (v === "") delete next[k];
          else (next as Record<string, unknown>)[k] = v;
        }
        const row = await updateAccountingSettings(db, conn.id, next);
        await deps.audit.team(conn.teamId, who(c), "team.accounting_changed", { kind: "team", id: conn.teamId }, { provider: conn.provider, fields: Object.keys(parsed.data) });
        return c.json(connectionView(row));
      });

      app.delete("/team/accounting/:provider", async (c: Authed) => {
        if (!canManage(c)) throw new ForbiddenError("Only team owners and admins can do that.");
        const conn = await connectionOr404(c, c.req.param("provider"));
        if (config) await PROVIDERS[conn.provider].revoke(providerConfig(conn.provider)!, openToken(config.key, conn.refreshToken), fetcher).catch(() => null);
        await deleteAccountingConnection(db, conn.id);
        await deps.audit.team(conn.teamId, who(c), "team.accounting_disconnected", { kind: "team", id: conn.teamId }, { provider: conn.provider, company: conn.tenantName });
        return c.body(null, 204);
      });

      /** Push every sent invoice that isn't there yet (e.g. right after connecting). In the background. */
      app.post("/team/accounting/:provider/push-all", async (c: Authed) => {
        if (!canManage(c)) throw new ForbiddenError("Only team owners and admins can do that.");
        const conn = await connectionOr404(c, c.req.param("provider"));
        await requireFeature(conn.teamId);
        const ids = await teamSentInvoiceIds(db, conn.teamId);
        const done = new Set((await accountingSyncsOf(db, ids)).filter((r) => r.provider === conn.provider && r.tenantId === conn.tenantId && r.state === "synced").map((r) => r.invoiceId));
        const todo = ids.filter((id) => !done.has(id));
        const job = (async () => {
          for (const id of todo) await syncOne(conn, id).catch(() => null);
        })();
        pending.add(job);
        job.finally(() => pending.delete(job));
        await deps.audit.team(conn.teamId, who(c), "team.accounting_changed", { kind: "team", id: conn.teamId }, { provider: conn.provider, pushed: todo.length });
        return c.json({ queued: todo.length });
      });

      /** Push one invoice now (or retry a failed push). `/invoices/:id` is already guarded for project access. */
      app.post("/invoices/:id/accounting/:provider", async (c: Authed) => {
        if (c.var.access?.role !== "edit") throw new ForbiddenError("You can view this invoice but not push it.");
        const conn = await connectionOr404(c, c.req.param("provider"));
        await requireFeature(conn.teamId);
        const inv = await getInvoice(db, c.req.param("id")!);
        if (inv.teamId !== conn.teamId) throw new HTTPException(404, { message: "Invoice not found" });
        if (inv.state === "draft") throw new HTTPException(409, { message: "Send the invoice first: only sent invoices go to the books." });
        const row = await syncOne(conn, inv.id);
        if (row) await deps.audit.item(who(c), "project", inv.projectId, "project.invoice_pushed", { invoiceId: inv.id, number: inv.number, provider: conn.provider, ok: row.state === "synced" });
        return c.json({ accounting: row ? [infoOf(row, conn, inv.total)] : [] });
      });
    },
  };
}

export type Accounting = ReturnType<typeof accounting>;
