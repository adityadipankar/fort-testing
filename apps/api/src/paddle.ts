import { createHmac, timingSafeEqual } from "node:crypto";
import type { BillingInterval, PaidPlanId } from "@signal/core";

/**
 * Paddle Billing: Paddle is the merchant of record, so it charges customers,
 * handles sales tax / VAT and invoices, and pays out to us.
 *
 * Checkout runs in the browser with Paddle.js (client-side token). The API
 * talks to Paddle only to change seat counts, switch plans and open the
 * customer portal, and learns about subscriptions from webhooks.
 *
 * Env:
 *   PADDLE_ENV               sandbox | production (default sandbox)
 *   PADDLE_API_KEY           server API key (secret)
 *   PADDLE_WEBHOOK_SECRET    the notification destination's secret key
 *   PADDLE_CLIENT_TOKEN      client-side token for Paddle.js (public; test_… in sandbox)
 *   PADDLE_PRICE_PRO_MONTH, PADDLE_PRICE_PRO_YEAR,
 *   PADDLE_PRICE_TEAM_MONTH, PADDLE_PRICE_TEAM_YEAR   sandbox price ids (pri_…)
 *   PADDLE_LAUNCH_DISCOUNT   sandbox discount id for the launch offer (dsc_…, optional)
 * Live price and discount ids are in LIVE_CATALOG below, so a price change ships
 * with the code that shows it; the price variables are ignored in production.
 * Billing (and plan limits) are on only when all of these are set.
 */

export type PriceIds = Record<PaidPlanId, Record<BillingInterval, string>>;

/** What we sell in live Paddle. These ids aren't secret: every checkout page shows them. */
export const LIVE_CATALOG: { prices: PriceIds; legacyPrices: PriceIds[]; launchDiscountId: string } = {
  // From December 2026: Pro $49 / $468 a year, Team $79 / $828 a year.
  prices: {
    pro: { month: "pri_01mah296yejcfs7dm7h955zaxf", year: "pri_01mah29wxknn7dhnmjsz26xkj4" },
    team: { month: "pri_01mah2ar2c8fw35a3aeabba6v7", year: "pri_01mah2b6a8nkvxb0mk4w2mcc1w" },
  },
  // No longer sold; a subscription on one keeps its price. Pro $36 / $348, Team $59 / $588.
  legacyPrices: [
    {
      pro: { month: "pri_01ma6xeqx021g0xj8fw247a1z3", year: "pri_01ma6xf54ctwb0fctkkwgqvebw" },
      team: { month: "pri_01ma6xb8zca89g2m6cvkn307h4", year: "pri_01ma6xdxwdw4xpwba8jv403ry9" },
    },
  ],
  // LAUNCH_OFFER in Paddle: 20% off one billing period, on the two yearly prices, no public code.
  launchDiscountId: "dsc_01mah2fa6t6mvnks07fgpjvd5v",
};

export interface PaddleConfig {
  environment: "sandbox" | "production";
  apiKey: string;
  webhookSecret: string;
  clientToken: string;
  prices: PriceIds;
  /** Prices we no longer sell but that a subscription may still be on. */
  legacyPrices?: PriceIds[];
  /** Paddle's discount for LAUNCH_OFFER; without it there is no offer. */
  launchDiscountId?: string;
  /**
   * Whether Free plan limits are enforced. Off unless set: paddleFromEnv turns it
   * on for live Paddle only, so sandbox keys on a real server never block anyone.
   */
  enforceLimits?: boolean;
  /**
   * The page buyers pay on: Paddle sends them to `<checkoutUrl>?_ptxn=…`. Its domain
   * must be approved in Paddle (Checkout > Website approval). Default https://rigg.design/checkout.
   */
  checkoutUrl?: string;
  /** Calls Paddle's API (tests replace it). */
  request?: (method: string, path: string, body?: unknown) => Promise<unknown>;
}

export function paddleFromEnv(env: NodeJS.ProcessEnv = process.env): PaddleConfig | false {
  const environment = env.PADDLE_ENV === "production" ? "production" : "sandbox";
  const live = environment === "production" ? LIVE_CATALOG : null;
  const prices: PriceIds = live?.prices ?? {
    pro: { month: env.PADDLE_PRICE_PRO_MONTH ?? "", year: env.PADDLE_PRICE_PRO_YEAR ?? "" },
    team: { month: env.PADDLE_PRICE_TEAM_MONTH ?? "", year: env.PADDLE_PRICE_TEAM_YEAR ?? "" },
  };
  const all = [env.PADDLE_API_KEY, env.PADDLE_WEBHOOK_SECRET, env.PADDLE_CLIENT_TOKEN, ...Object.values(prices).flatMap((p) => Object.values(p))];
  if (all.some((v) => !v)) return false;
  // BILLING_LIMITS=on|off overrides the default (limits on live Paddle only).
  const limits = env.BILLING_LIMITS?.toLowerCase();
  return {
    environment,
    enforceLimits: limits === "on" ? true : limits === "off" ? false : environment === "production",
    apiKey: env.PADDLE_API_KEY!,
    webhookSecret: env.PADDLE_WEBHOOK_SECRET!,
    clientToken: env.PADDLE_CLIENT_TOKEN!,
    prices,
    legacyPrices: live?.legacyPrices,
    launchDiscountId: live?.launchDiscountId ?? (env.PADDLE_LAUNCH_DISCOUNT || undefined),
    checkoutUrl: env.PADDLE_CHECKOUT_URL || "https://rigg.design/checkout",
  };
}

/** Which plan and interval a Paddle price id is, sold now or before, or null for a price that isn't ours. */
export function planOfPrice(cfg: Pick<PaddleConfig, "prices" | "legacyPrices">, priceId: string): { plan: PaidPlanId; interval: BillingInterval } | null {
  for (const prices of [cfg.prices, ...(cfg.legacyPrices ?? [])])
    for (const plan of ["pro", "team"] as const)
      for (const interval of ["month", "year"] as const) if (prices[plan][interval] === priceId) return { plan, interval };
  return null;
}

/**
 * Checks a webhook's Paddle-Signature header ("ts=…;h1=…"): h1 is the hex
 * HMAC-SHA256 of "<ts>:<raw body>" keyed with the destination's secret.
 * Any h1 may match (Paddle sends more than one while a secret is rotated).
 * Events older than `toleranceSec` are refused, against replays.
 */
export function verifySignature(rawBody: string, header: string | undefined, secret: string, nowMs = Date.now(), toleranceSec = 300): boolean {
  if (!header) return false;
  let ts = "";
  const sigs: string[] = [];
  for (const part of header.split(";")) {
    const [k, v] = part.split("=", 2).map((s) => s.trim());
    if (k === "ts" && v) ts = v;
    else if (k === "h1" && v) sigs.push(v);
  }
  if (!/^\d+$/.test(ts) || sigs.length === 0) return false;
  if (Math.abs(nowMs / 1000 - Number(ts)) > toleranceSec) return false;
  const expected = createHmac("sha256", secret).update(`${ts}:${rawBody}`).digest();
  return sigs.some((h) => {
    const got = Buffer.from(h, "hex");
    return got.length === expected.length && timingSafeEqual(got, expected);
  });
}

export class PaddleError extends Error {}

export function paddleApi(cfg: PaddleConfig) {
  const base = cfg.environment === "production" ? "https://api.paddle.com" : "https://sandbox-api.paddle.com";
  const request =
    cfg.request ??
    (async (method: string, path: string, body?: unknown) => {
      const res = await fetch(base + path, {
        method,
        headers: { Authorization: `Bearer ${cfg.apiKey}`, "Content-Type": "application/json" },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      const json = (await res.json().catch(() => ({}))) as { data?: unknown; error?: { detail?: string; code?: string } };
      if (!res.ok) throw new PaddleError(`Paddle ${method} ${path}: ${res.status} ${json.error?.code ?? ""} ${json.error?.detail ?? ""}`.trim());
      return json.data;
    });
  return {
    /** The subscription as Paddle has it now. */
    subscription: (subscriptionId: string) => request("GET", `/subscriptions/${encodeURIComponent(subscriptionId)}`) as Promise<PaddleSubscription>,
    /** Sets the subscription to one price at `quantity` seats, prorated now. */
    updateSubscription: (subscriptionId: string, priceId: string, quantity: number) =>
      request("PATCH", `/subscriptions/${encodeURIComponent(subscriptionId)}`, {
        items: [{ price_id: priceId, quantity }],
        proration_billing_mode: "prorated_immediately",
      }) as Promise<PaddleSubscription>,
    /**
     * A new checkout for a subscription, paid on the page at `url` (an approved
     * domain). Returns Paddle's link to it: `<url>?_ptxn=txn_…`.
     */
    checkoutLink: async (opts: { priceId: string; quantity: number; customData: Record<string, string>; customerId?: string | null; discountId?: string; url: string }) => {
      const data = (await request("POST", "/transactions", {
        items: [{ price_id: opts.priceId, quantity: opts.quantity }],
        custom_data: opts.customData,
        ...(opts.customerId ? { customer_id: opts.customerId } : {}),
        ...(opts.discountId ? { discount_id: opts.discountId } : {}),
        collection_mode: "automatic",
        checkout: { url: opts.url },
      })) as { checkout?: { url?: string | null } };
      const link = data?.checkout?.url;
      if (!link) throw new PaddleError("Paddle didn't return a checkout link");
      return link;
    },
    /** Cancels a subscription now (when the team that pays for it is deleted). */
    cancelNow: (subscriptionId: string) =>
      request("POST", `/subscriptions/${encodeURIComponent(subscriptionId)}/cancel`, { effective_from: "immediately" }) as Promise<PaddleSubscription>,
    /** Starts a paused subscription again now: a new billing period, charged to the card on file. */
    resume: (subscriptionId: string) =>
      request("POST", `/subscriptions/${encodeURIComponent(subscriptionId)}/resume`, { effective_from: "immediately" }) as Promise<PaddleSubscription>,
    /** Calls off a scheduled cancellation. */
    keep: (subscriptionId: string) =>
      request("PATCH", `/subscriptions/${encodeURIComponent(subscriptionId)}`, { scheduled_change: null }) as Promise<PaddleSubscription>,
    /**
     * A signed link to Paddle's customer portal: invoices, payment method, cancel.
     * `card` goes straight to updating the subscription's card (and paying what's overdue).
     */
    portalUrl: async (customerId: string, subscriptionId?: string | null, card = false) => {
      const data = (await request("POST", `/customers/${encodeURIComponent(customerId)}/portal-sessions`, {
        subscription_ids: subscriptionId ? [subscriptionId] : [],
      })) as { urls?: { general?: { overview?: string }; subscriptions?: { id: string; update_subscription_payment_method?: string }[] } };
      const cardUrl = card ? data?.urls?.subscriptions?.find((s) => s.id === subscriptionId)?.update_subscription_payment_method : undefined;
      const url = cardUrl ?? data?.urls?.general?.overview;
      if (!url) throw new PaddleError("Paddle didn't return a portal link");
      return url;
    },
  };
}

/** The parts of a Paddle subscription entity we use. */
export interface PaddleSubscription {
  id: string;
  status: string;
  customer_id?: string | null;
  custom_data?: Record<string, unknown> | null;
  items?: { quantity?: number; price?: { id?: string } | null }[];
  current_billing_period?: { starts_at?: string; ends_at?: string } | null;
  scheduled_change?: { action?: string; effective_at?: string } | null;
}

export interface PaddleEvent {
  event_id: string;
  event_type: string;
  occurred_at: string;
  data: PaddleSubscription;
}
