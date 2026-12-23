import { createHmac, timingSafeEqual } from "node:crypto";
import type { Context, Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import { z } from "zod";
import { ALL_PAID, LAUNCH_OFFER, PLANS, launchOfferOn, proposalMonthEnd, type PaidPlanId } from "@signal/core";
import {
  ForbiddenError,
  applySubscription,
  getTeamBilling,
  recordBillingEvent,
  setSeats,
  teamOfSubscription,
  teamUsage,
  proposalsThisMonth,
  teamViewers,
  type Db,
  type SessionInfo,
} from "@signal/db";
import { paddleApi, planOfPrice, verifySignature, type PaddleConfig, type PaddleEvent, type PaddleSubscription } from "./paddle";
import { reportError } from "./sentry";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyApp = Hono<any>;
type Authed = Context<{ Variables: { session: SessionInfo } }>;

export interface BillingHooks {
  /** Registers the signed-in billing routes (call after the session middleware). */
  routes: (isAdmin: (c: Authed) => boolean) => void;
  /** Bills a paid team for exactly as many editor seats as it has (after someone joins, leaves or changes seat). */
  syncSeats: (teamId: string) => Promise<void>;
  /** Cancels a subscription at once, for a team about to be deleted. Throws if Paddle can't. */
  cancelNow: (subscriptionId: string) => Promise<void>;
}

const ChangeInput = z.object({ plan: z.enum(["pro", "team"]), interval: z.enum(["month", "year"]) });

/**
 * Billing routes. The webhook is public (Paddle signs it); the rest need a
 * session. See paddle.ts for the setup.
 */
export function billingRoutes(app: AnyApp, db: Db, paddle: PaddleConfig | null): BillingHooks {
  const api = paddle ? paddleApi(paddle) : null;
  /**
   * Checkout passes the team id to Paddle as custom data, signed so nobody can
   * point their own subscription at someone else's team.
   */
  const teamSig = (teamId: string) => createHmac("sha256", paddle!.webhookSecret).update(`team:${teamId}`).digest("hex").slice(0, 32);
  const signedTeam = (custom: Record<string, unknown> | null | undefined): string | null => {
    const teamId = typeof custom?.team_id === "string" ? custom.team_id : null;
    const sig = typeof custom?.team_sig === "string" ? custom.team_sig : "";
    if (!teamId || !paddle) return null;
    const want = Buffer.from(teamSig(teamId));
    const got = Buffer.from(sig);
    return got.length === want.length && timingSafeEqual(got, want) ? teamId : null;
  };

  const toUpdate = (sub: PaddleSubscription, occurredAt: Date) => {
    const item = sub.items?.[0];
    const price = item?.price?.id ? planOfPrice(paddle!, item.price.id) : null;
    if (!price) return null;
    const cancel = sub.scheduled_change?.action === "cancel" ? sub.scheduled_change.effective_at : undefined;
    return {
      plan: price.plan,
      interval: price.interval,
      status: sub.status,
      seats: Math.max(0, Math.floor(item?.quantity ?? 0)),
      customerId: sub.customer_id ?? null,
      subscriptionId: sub.id,
      currentPeriodEnd: sub.current_billing_period?.ends_at ? new Date(sub.current_billing_period.ends_at) : null,
      cancelAt: cancel ? new Date(cancel) : null,
      occurredAt,
    };
  };

  /** The launch offer's Paddle discount, for a team that has never subscribed while the offer is on; otherwise undefined. */
  const offerFor = (b: { subscriptionId: string | null }) => (paddle?.launchDiscountId && launchOfferOn() && !b.subscriptionId ? paddle.launchDiscountId : undefined);

  // Paddle.js settings for the public /pay page (Paddle's default payment link
  // opens it for emailed invoices and payment-method updates). Public by design.
  app.get("/billing/paddle-js", (c) => c.json(paddle ? { environment: paddle.environment, clientToken: paddle.clientToken } : null));

  app.post("/billing/webhook", async (c) => {
    if (!paddle) return c.json({ error: "Billing isn't set up on this server." }, 404);
    const raw = await c.req.text();
    if (!verifySignature(raw, c.req.header("Paddle-Signature"), paddle.webhookSecret)) return c.json({ error: "Bad signature" }, 401);
    let event: PaddleEvent;
    try {
      event = JSON.parse(raw) as PaddleEvent;
    } catch {
      return c.json({ error: "Body must be JSON" }, 400);
    }
    // Everything we need is on the subscription events; others are acknowledged and ignored.
    if (!event.event_type?.startsWith("subscription.") || !event.data?.id) return c.json({ ok: true, ignored: true });
    const sub = event.data;
    const teamId = signedTeam(sub.custom_data) ?? (await teamOfSubscription(db, sub.id));
    if (!teamId) {
      console.warn("paddle: subscription for no known team", sub.id, event.event_id);
      return c.json({ ok: true, ignored: true });
    }
    const update = toUpdate(sub, new Date(event.occurred_at || Date.now()));
    if (!update) {
      console.warn("paddle: subscription with an unknown price", sub.id, event.event_id);
      return c.json({ ok: true, ignored: true });
    }
    const applied = await applySubscription(db, teamId, update);
    await recordBillingEvent(db, event.event_id, event.event_type, teamId);
    return c.json({ ok: true, applied });
  });

  const syncSeats = async (teamId: string) => {
    if (!api || !paddle) return;
    try {
      const b = await getTeamBilling(db, teamId);
      if (!b || b.effective === "free" || b.trialing || !b.subscriptionId || !b.interval || b.status === "canceled") return;
      const { editors } = await teamUsage(db, teamId);
      const want = Math.max(1, editors);
      if (want === b.seats) return;
      let price = paddle.prices[b.effective as PaidPlanId][b.interval];
      // A subscription on a price we no longer sell keeps it when its seats change.
      if (paddle.legacyPrices?.length) {
        const current = (await api.subscription(b.subscriptionId)).items?.[0]?.price?.id;
        if (current && planOfPrice(paddle, current)) price = current;
      }
      await api.updateSubscription(b.subscriptionId, price, want);
      await setSeats(db, teamId, want);
    } catch (e) {
      // The join itself must not fail; the next change (or the webhook) catches up.
      console.error("paddle: seat sync", teamId, e);
      reportError(e, { job: "paddle seat sync" });
    }
  };

  const routes = (isAdmin: (c: Authed) => boolean) => {
    const requireAdmin = (c: Authed) => {
      if (!isAdmin(c)) throw new ForbiddenError("Only team owners and admins can manage billing.");
    };

    app.get("/billing", async (c: Authed) => {
      const { team, user } = c.var.session;
      const b = (await getTeamBilling(db, team.id))!;
      const usage = await teamUsage(db, team.id);
      const plan = PLANS[b.effective];
      const canManage = isAdmin(c);
      return c.json({
        enabled: !!paddle,
        plan: b.plan,
        effective: b.effective,
        trialEndsAt: b.trialEndsAt,
        trialing: b.trialing,
        status: b.status,
        interval: b.interval,
        seats: b.seats,
        currentPeriodEnd: b.currentPeriodEnd,
        cancelAt: b.cancelAt,
        endedAt: b.endedAt,
        hasSubscription: !!b.subscriptionId && b.status !== "canceled",
        usage: { ...usage, proposalsThisMonth: await proposalsThisMonth(db, team.id) },
        editorSeats: { used: usage.editors, limit: plan.maxEditors, viewers: await teamViewers(db, team.id) },
        limits: paddle?.enforceLimits
          ? { editors: plan.maxEditors, projects: plan.maxProjects, proposalsPerMonth: plan.maxProposalsPerMonth }
          : { editors: null, projects: null, proposalsPerMonth: null },
        /** When this month's proposal allowance starts again (00:00 UTC on the 1st). */
        proposalsResetAt: proposalMonthEnd(),
        /** Paid-only features the team can use now (all of them while limits are off). */
        includes: paddle?.enforceLimits ? plan.includes : ALL_PAID,
        /** The launch offer, if this team can have it: a percentage off its first year on a yearly plan. */
        offer: offerFor(b) ? { percent: LAUNCH_OFFER.percent, ends: LAUNCH_OFFER.ends } : null,
        canManage,
        checkout:
          paddle && canManage
            ? {
                environment: paddle.environment,
                clientToken: paddle.clientToken,
                prices: paddle.prices,
                quantity: Math.max(1, usage.editors),
                customData: { team_id: team.id, team_sig: teamSig(team.id) },
                customer: b.customerId ? { id: b.customerId } : { email: user.email },
              }
            : null,
      });
    });

    // Paddle's customer portal: invoices, receipts, payment method, cancel. { to: "card" } opens the card page.
    app.post("/billing/portal", async (c: Authed) => {
      requireAdmin(c);
      if (!api) throw new HTTPException(404, { message: "Billing isn't set up on this server." });
      const b = (await getTeamBilling(db, c.var.session.team.id))!;
      if (!b.customerId) throw new HTTPException(400, { message: "This team has no billing account yet. Choose a plan first." });
      const to = ((await c.req.json().catch(() => null)) as { to?: unknown } | null)?.to;
      return c.json({ url: await api.portalUrl(b.customerId, b.subscriptionId, to === "card") });
    });

    // Start a paused plan again (charged now), or call off a cancellation that hasn't happened yet (no charge).
    app.post("/billing/resume", async (c: Authed) => {
      requireAdmin(c);
      if (!api || !paddle) throw new HTTPException(404, { message: "Billing isn't set up on this server." });
      const teamId = c.var.session.team.id;
      const b = (await getTeamBilling(db, teamId))!;
      const paused = b.status === "paused";
      if (!b.subscriptionId || b.status === "canceled" || (!paused && !b.cancelAt)) throw new HTTPException(400, { message: "There's no paused or canceled plan to resume." });
      let sub: PaddleSubscription;
      try {
        sub = paused ? await api.resume(b.subscriptionId) : await api.keep(b.subscriptionId);
      } catch (e) {
        console.error("paddle: resume", teamId, e);
        reportError(e, { job: "paddle resume" });
        throw new HTTPException(502, { message: "Paddle couldn't resume your plan. Check your card in Manage billing, then try again." });
      }
      const update = sub && toUpdate(sub, new Date());
      if (update) await applySubscription(db, teamId, update);
      // Seats aren't billed while a plan is paused, so catch up with who joined or left.
      if (paused) await syncSeats(teamId);
      return c.json({ ok: true });
    });

    // Start a new subscription: Paddle makes the checkout and we send the buyer to it on
    // the checkout page (rigg.design/checkout), whose domain Paddle has approved.
    app.post("/billing/checkout", async (c: Authed) => {
      requireAdmin(c);
      if (!api || !paddle) throw new HTTPException(404, { message: "Billing isn't set up on this server." });
      const parsed = ChangeInput.safeParse(await c.req.json().catch(() => null));
      if (!parsed.success) throw new HTTPException(400, { message: z.prettifyError(parsed.error) });
      const teamId = c.var.session.team.id;
      const b = (await getTeamBilling(db, teamId))!;
      if (b.subscriptionId && b.status !== "canceled") throw new HTTPException(400, { message: "This team already has a plan. Switch plans instead." });
      const { editors } = await teamUsage(db, teamId);
      const url = await api.checkoutLink({
        priceId: paddle.prices[parsed.data.plan][parsed.data.interval],
        quantity: Math.max(1, editors),
        customData: { team_id: teamId, team_sig: teamSig(teamId) },
        customerId: b.customerId,
        discountId: parsed.data.interval === "year" ? offerFor(b) : undefined,
        url: paddle.checkoutUrl ?? "https://rigg.design/checkout",
      });
      return c.json({ url });
    });

    // Switch plan (Pro ⇄ Team) or interval on an existing subscription, prorated.
    app.post("/billing/change", async (c: Authed) => {
      requireAdmin(c);
      if (!api || !paddle) throw new HTTPException(404, { message: "Billing isn't set up on this server." });
      const raw = await c.req.json().catch(() => null);
      const parsed = ChangeInput.safeParse(raw);
      if (!parsed.success) throw new HTTPException(400, { message: z.prettifyError(parsed.error) });
      const teamId = c.var.session.team.id;
      const b = (await getTeamBilling(db, teamId))!;
      if (!b.subscriptionId || b.effective === "free" || b.trialing) throw new HTTPException(400, { message: "Choose a plan first." });
      const { editors } = await teamUsage(db, teamId);
      const sub = await api.updateSubscription(b.subscriptionId, paddle.prices[parsed.data.plan][parsed.data.interval], Math.max(1, editors));
      const update = sub && toUpdate(sub, new Date());
      if (update) await applySubscription(db, teamId, update);
      return c.json({ ok: true });
    });
  };

  const cancelNow = async (subscriptionId: string) => {
    if (!api) throw new Error("Billing isn't set up on this server");
    await api.cancelNow(subscriptionId);
  };
  return { routes, syncSeats, cancelNow };
}
