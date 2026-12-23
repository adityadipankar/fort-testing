import { createHmac } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { openDb, seed, setTrialEnd, type DbHandle } from "@signal/db";
import { createApp } from "../src/app";
import { sendTrialReminders } from "../src/trial";
import type { Mail } from "../src/mail";
import { LIVE_CATALOG, paddleFromEnv, planOfPrice, verifySignature, type PaddleConfig } from "../src/paddle";

const SECRET = "pdl_ntfset_test_secret";
const prices = {
  pro: { month: "pri_pro_m", year: "pri_pro_y" },
  team: { month: "pri_team_m", year: "pri_team_y" },
};
/** The price Paddle says a subscription is on. */
let paddlePrice = "pri_pro_y";
const calls: { method: string; path: string; body?: unknown }[] = [];
const paddle: PaddleConfig = {
  environment: "sandbox",
  apiKey: "key",
  webhookSecret: SECRET,
  clientToken: "test_client",
  prices,
  legacyPrices: [{ pro: { month: "pri_old_pro_m", year: "pri_old_pro_y" }, team: { month: "pri_old_team_m", year: "pri_old_team_y" } }],
  launchDiscountId: "dsc_launch",
  enforceLimits: true,
  request: async (method, path, body) => {
    if (method === "GET") return { id: path.split("/").pop(), status: "active", items: [{ quantity: 1, price: { id: paddlePrice } }] };
    calls.push({ method, path, body });
    if (path.endsWith("/portal-sessions")) return { urls: { general: { overview: "https://customer-portal.paddle.com/x" }, subscriptions: (body as { subscription_ids: string[] }).subscription_ids.map((id) => ({ id, update_subscription_payment_method: `https://customer-portal.paddle.com/card/${id}` })) } };
    if (path.endsWith("/resume") || (body && "scheduled_change" in (body as object)))
      return { id: path.split("/")[2], status: "active", customer_id: "ctm_1", scheduled_change: null, items: [{ quantity: 1, price: { id: "pri_pro_y" } }] };
    if (path === "/transactions") return { id: "txn_1", checkout: { url: `${(body as { checkout: { url: string } }).checkout.url}?_ptxn=txn_1` } };
    const b = body as { items: { price_id: string; quantity: number }[] };
    return { id: path.split("/").pop(), status: "active", customer_id: "ctm_1", items: [{ quantity: b.items[0]!.quantity, price: { id: b.items[0]!.price_id } }] };
  },
};

let h: DbHandle;
let app: ReturnType<typeof createApp>;
beforeAll(async () => {
  h = await openDb();
  await seed(h.db);
  app = createApp(h.db, { media: false, mailer: false, paddle });
});
afterAll(() => h.close());

const req = (method: string, path: string, token: string, body?: unknown) =>
  app.request(path, {
    method,
    headers: { Authorization: `Bearer ${token}`, ...(body === undefined ? {} : { "Content-Type": "application/json" }) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
const json = async (method: string, path: string, token: string, body?: unknown) => (await req(method, path, token, body)).json();
async function signUp(email: string, extra: Record<string, unknown> = {}) {
  const res = await app.request("/auth/signup", {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-forwarded-for": email },
    body: JSON.stringify({ email, password: "plum kettle orbit 42", name: email.split("@")[0], client: "app", ...extra }),
  });
  return { status: res.status, ...((await res.json()) as { token: string; error?: string }) };
}

/** Ends a team's free trial, as if 14 days had passed. */
const endTrial = (teamId: string) => setTrialEnd(h.db, teamId, new Date(Date.now() - 1000));

const sign = (raw: string, ts = Math.floor(Date.now() / 1000)) => `ts=${ts};h1=${createHmac("sha256", SECRET).update(`${ts}:${raw}`).digest("hex")}`;
let n = 0;
const webhook = (type: string, data: Record<string, unknown>, occurredAt = new Date()) => {
  const raw = JSON.stringify({ event_id: `evt_${++n}`, event_type: type, occurred_at: occurredAt.toISOString(), data });
  return app.request("/billing/webhook", { method: "POST", headers: { "Paddle-Signature": sign(raw), "Content-Type": "application/json" }, body: raw });
};
const subscription = (custom: unknown, over: Record<string, unknown> = {}) => ({
  id: "sub_1",
  status: "active",
  customer_id: "ctm_1",
  custom_data: custom,
  items: [{ quantity: 1, price: { id: "pri_pro_y" } }],
  current_billing_period: { starts_at: "2026-12-19T00:00:00Z", ends_at: "2027-12-19T00:00:00Z" },
  scheduled_change: null,
  ...over,
});

describe("webhook signatures", () => {
  it("accepts Paddle's signature and refuses tampered, old or missing ones", () => {
    const raw = '{"a":1}';
    expect(verifySignature(raw, sign(raw), SECRET)).toBe(true);
    expect(verifySignature(raw + " ", sign(raw), SECRET)).toBe(false);
    expect(verifySignature(raw, sign(raw, Math.floor(Date.now() / 1000) - 3600), SECRET)).toBe(false);
    expect(verifySignature(raw, undefined, SECRET)).toBe(false);
    // Any one h1 may match (secret rotation).
    expect(verifySignature(raw, `${sign(raw)};h1=deadbeef`, SECRET)).toBe(true);
  });
});

describe("billing", () => {
  it("takes the launch offer off a first yearly plan only, while it's on", async () => {
    const owner = (await signUp("offer@billing.test", { teamName: "Offer Co" })).token;
    const b = await json("GET", "/billing", owner);
    expect(b.offer).toEqual({ percent: 20, ends: "2027-04-01T12:00:00.000Z" });
    const checkout = async (interval: string) => {
      await req("POST", "/billing/checkout", owner, { plan: "team", interval });
      return calls.at(-1)!.body as { discount_id?: string };
    };
    expect(await checkout("year")).toMatchObject({ items: [{ price_id: "pri_team_y" }], discount_id: "dsc_launch" });
    expect(await checkout("month")).not.toHaveProperty("discount_id");

    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2027-04-01T12:00:00Z") });
    try {
      expect((await json("GET", "/billing", (await signUp("late@billing.test")).token)).offer).toBeNull();
    } finally {
      vi.useRealTimers();
    }

    // Once a team has had a plan, it's gone, even after canceling.
    await webhook("subscription.created", subscription(b.checkout.customData, { id: "sub_offer" }));
    await webhook("subscription.canceled", subscription(b.checkout.customData, { id: "sub_offer", status: "canceled" }), new Date(Date.now() + 1000));
    expect((await json("GET", "/billing", owner)).offer).toBeNull();
    expect(await checkout("year")).not.toHaveProperty("discount_id");
  });

  it("keeps a subscription on its old price when its seats change", async () => {
    const owner = (await signUp("old-price@billing.test", { teamName: "Old Price Co" })).token;
    const custom = (await json("GET", "/billing", owner)).checkout.customData;
    await webhook("subscription.created", subscription(custom, { id: "sub_old", items: [{ quantity: 1, price: { id: "pri_old_pro_y" } }] }));
    expect(await json("GET", "/billing", owner)).toMatchObject({ plan: "pro", interval: "year" });
    paddlePrice = "pri_old_pro_y";
    const { code } = await json("POST", "/team/invites", owner, { role: "member" });
    await signUp("old-price-member@billing.test", { inviteCode: code });
    expect(calls.at(-1)).toMatchObject({ path: "/subscriptions/sub_old", body: { items: [{ price_id: "pri_old_pro_y", quantity: 2 }] } });
    paddlePrice = "pri_pro_y";
  });

  it("keeps seat rights, domain and link controls and the activity log for Team, and the API off Free", async () => {
    const owner = (await signUp("gates@billing.test", { teamName: "Gates Co" })).token;
    const custom = (await json("GET", "/billing", owner)).checkout.customData;
    const finance = { sketch: "none", flowmap: "none", bom: "edit", proposal: "edit" };
    const design = { sketch: "edit", flowmap: "edit", bom: "edit", proposal: "edit" };
    const { code } = await json("POST", "/team/invites", owner, { role: "member" });
    const member = (await json("GET", "/auth/me", (await signUp("gates-member@billing.test", { inviteCode: code })).token)).user.id;
    const teamOnly = async () => [
      (await req("POST", "/team/invites", owner, { role: "member", rights: finance })).status,
      (await req("PUT", `/team/members/${member}/rights`, owner, { rights: finance })).status,
      (await req("PATCH", "/team/settings", owner, { allowedDomains: ["billing.test"] })).status,
      (await req("PATCH", "/team/settings", owner, { linkSharing: false })).status,
      (await req("GET", "/team/audit", owner)).status,
    ];
    const newKey = async () => (await req("POST", "/team/api-keys", owner, { name: "ERP" })).status;

    // The trial is Pro: the API is in, the Team controls aren't. Design and Viewer seats are on every plan.
    expect(await teamOnly()).toEqual([402, 402, 402, 402, 402]);
    expect((await (await req("GET", "/team/audit", owner)).json()).error).toContain("on the Team plan, not Pro");
    expect((await req("PUT", `/team/members/${member}/rights`, owner, { rights: design })).status).toBe(200);
    expect(await newKey()).toBe(201);

    await webhook("subscription.created", subscription(custom, { id: "sub_gates", items: [{ quantity: 2, price: { id: "pri_team_y" } }] }));
    expect(await teamOnly()).toEqual([201, 200, 200, 200, 200]);

    // Back on Free: what's set stays and can be loosened, nothing new can be added.
    await webhook("subscription.canceled", subscription(custom, { id: "sub_gates", status: "canceled", items: [{ quantity: 2, price: { id: "pri_team_y" } }] }), new Date(Date.now() + 1000));
    await endTrial(custom.team_id);
    expect(await newKey()).toBe(402);
    expect((await req("POST", "/team/webhooks", owner, { url: "https://example.com/hook", events: ["*"] })).status).toBe(402);
    expect((await json("GET", "/team/api-keys", owner)).length).toBe(1);
    expect((await req("PUT", `/team/members/${member}/rights`, owner, { rights: finance })).status).toBe(200);
    expect((await req("PATCH", "/team/settings", owner, { allowedDomains: ["billing.test"], linkSharing: false })).status).toBe(200);
    expect((await req("PATCH", "/team/settings", owner, { allowedDomains: ["billing.test", "else.test"] })).status).toBe(402);
    expect((await req("PATCH", "/team/settings", owner, { allowedDomains: [], linkSharing: true })).status).toBe(200);
  });

  it("gives a new team 14 days of Pro with no card, then Free", async () => {
    const owner = (await signUp("trial@billing.test", { teamName: "Trial Co" })).token;
    let b = await json("GET", "/billing", owner);
    expect(b).toMatchObject({ plan: "free", effective: "pro", trialing: true, hasSubscription: false, limits: { editors: 10, projects: null } });
    const days = (new Date(b.trialEndsAt).getTime() - Date.now()) / 86_400_000;
    expect(days).toBeGreaterThan(13.9);
    expect(days).toBeLessThanOrEqual(14);
    // Pro during the trial: teammates and more than 3 projects.
    expect((await req("POST", "/team/invites", owner, { role: "member" })).status).toBe(201);
    for (let i = 0; i < 4; i++) expect((await req("POST", "/projects", owner, { name: `T${i}` })).status).toBe(201);
    // Nothing to switch or seat-sync without a subscription, but checkout works.
    expect((await req("POST", "/billing/change", owner, { plan: "team", interval: "year" })).status).toBe(400);
    expect((await req("POST", "/billing/checkout", owner, { plan: "pro", interval: "year" })).status).toBe(200);

    await endTrial(b.checkout.customData.team_id);
    b = await json("GET", "/billing", owner);
    expect(b).toMatchObject({ effective: "free", trialing: false, limits: { editors: 1, projects: 3 } });
    // Everything made during the trial stays; only adding more is limited.
    expect((await json("GET", "/projects", owner)).length).toBe(4);
    expect((await req("POST", "/projects", owner, { name: "T5" })).status).toBe(402);
  });

  it("emails owners and admins once, 3 days before an unpaid trial ends", async () => {
    const sent: Mail[] = [];
    const mailer = async (m: Mail) => void sent.push(m);
    const owner = (await signUp("remind@billing.test", { teamName: "Remind Co" })).token;
    const teamId = (await json("GET", "/billing", owner)).checkout.customData.team_id;
    const paid = (await signUp("paid-trial@billing.test", { teamName: "Paid Co" })).token;
    const paidTeam = (await json("GET", "/billing", paid)).checkout.customData.team_id;
    await webhook("subscription.created", subscription({ team_id: paidTeam, team_sig: (await json("GET", "/billing", paid)).checkout.customData.team_sig }, { id: "sub_paid" }));
    // Clear out reminders already due for other tests' teams.
    await sendTrialReminders(h.db, async () => {}, "x");

    // 14 days out: nothing yet.
    expect(await sendTrialReminders(h.db, mailer, "https://app.rigg.design/")).toBe(0);
    // 2 days out: one email to the owner, then never again.
    const end = new Date(Date.now() + 2 * 86_400_000);
    await setTrialEnd(h.db, teamId, end);
    await setTrialEnd(h.db, paidTeam, end);
    expect(await sendTrialReminders(h.db, mailer, "https://app.rigg.design/")).toBe(1);
    expect(sent[0]).toMatchObject({ to: "remind@billing.test", subject: expect.stringContaining("Pro trial ends on") });
    expect(sent[0]!.text).toContain("https://app.rigg.design/billing");
    expect(sent[0]!.text).toContain("Remind Co");
    expect(sent[0]!.text).toContain("your first year is 20% off");
    expect(await sendTrialReminders(h.db, mailer, "https://app.rigg.design")).toBe(0);

    // A failed send is retried on the next pass.
    const other = (await signUp("retry@billing.test", { teamName: "Retry Co" })).token;
    const otherTeam = (await json("GET", "/billing", other)).checkout.customData.team_id;
    await setTrialEnd(h.db, otherTeam, end);
    await expect(sendTrialReminders(h.db, async () => { throw new Error("down"); }, "x")).resolves.toBe(0);
    expect(await sendTrialReminders(h.db, mailer, "https://app.rigg.design")).toBe(1);
    expect(sent.at(-1)?.to).toBe("retry@billing.test");
  });

  it("limits the Free plan to 1 editor and 3 projects, then lifts both on Pro", async () => {
    const owner = (await signUp("owner@billing.test", { teamName: "Billing Co" })).token;
    let b = await json("GET", "/billing", owner);
    await endTrial(b.checkout.customData.team_id);
    b = await json("GET", "/billing", owner);
    expect(b).toMatchObject({ enabled: true, effective: "free", usage: { editors: 1, projects: 0 }, limits: { editors: 1, projects: 3 } });
    expect(b.checkout).toMatchObject({ environment: "sandbox", clientToken: "test_client", quantity: 1, customer: { email: "owner@billing.test" } });

    // Checkout is made server-side and paid on the approved checkout page.
    expect(await json("POST", "/billing/checkout", owner, { plan: "pro", interval: "year" })).toEqual({ url: "https://rigg.design/checkout?_ptxn=txn_1" });
    expect(calls.at(-1)).toMatchObject({
      method: "POST",
      path: "/transactions",
      body: { items: [{ price_id: "pri_pro_y", quantity: 1 }], custom_data: { team_id: expect.any(String) }, checkout: { url: "https://rigg.design/checkout" } },
    });
    expect((await req("POST", "/billing/checkout", owner, { plan: "gold", interval: "year" })).status).toBe(400);

    // No teammates on Free.
    const invite = await req("POST", "/team/invites", owner, { role: "member" });
    expect(invite.status).toBe(402);
    expect(await invite.json()).toMatchObject({ limit: "editors", upgrade: true });

    // 3 projects, then no more; the Trash frees a slot, and restoring is limited too.
    const made: string[] = [];
    for (let i = 0; i < 3; i++) made.push((await json("POST", "/projects", owner, { name: `P${i}` })).id);
    expect((await req("POST", "/projects", owner, { name: "P4" })).status).toBe(402);
    expect((await req("POST", `/projects/${made[0]}/duplicate`, owner)).status).toBe(402);
    expect((await req("POST", "/sample-project", owner)).status).toBe(402);
    expect((await req("POST", `/projects/${made[0]}/trash`, owner)).status).toBe(200);
    expect((await req("POST", "/projects", owner, { name: "P4" })).status).toBe(201);
    expect((await req("POST", `/projects/${made[0]}/restore`, owner)).status).toBe(402);
    // Projects over the limit stay readable.
    expect((await req("GET", `/projects/${made[1]}`, owner)).status).toBe(200);

    // A forged team id is ignored.
    const forged = await webhook("subscription.created", subscription({ team_id: b.checkout.customData.team_id, team_sig: "0".repeat(32) }));
    expect(await forged.json()).toMatchObject({ ignored: true });

    // Paddle confirms the checkout.
    const res = await webhook("subscription.created", subscription(b.checkout.customData));
    expect(await res.json()).toMatchObject({ ok: true, applied: true });
    b = await json("GET", "/billing", owner);
    expect(b).toMatchObject({ plan: "pro", effective: "pro", interval: "year", seats: 1, hasSubscription: true, limits: { editors: 10, projects: null } });
    expect(b.checkout.customer).toEqual({ id: "ctm_1" });
    expect((await req("POST", "/projects", owner, { name: "P5" })).status).toBe(201);

    // A teammate joins: the subscription goes to 2 seats.
    const { code } = await json("POST", "/team/invites", owner, { role: "member" });
    const member = (await signUp("member@billing.test", { inviteCode: code })).token;
    expect(calls.at(-1)).toEqual({
      method: "PATCH",
      path: "/subscriptions/sub_1",
      body: { items: [{ price_id: "pri_pro_y", quantity: 2 }], proration_billing_mode: "prorated_immediately" },
    });
    expect((await json("GET", "/billing", owner)).seats).toBe(2);

    // Members see the plan but can't manage it.
    const mb = await json("GET", "/billing", member);
    expect(mb).toMatchObject({ effective: "pro", canManage: false, checkout: null });
    expect((await req("POST", "/billing/portal", member)).status).toBe(403);
    expect(await json("POST", "/billing/portal", owner)).toEqual({ url: "https://customer-portal.paddle.com/x" });

    // Switch to Team monthly.
    expect((await req("POST", "/billing/change", owner, { plan: "team", interval: "month" })).status).toBe(200);
    expect(await json("GET", "/billing", owner)).toMatchObject({ plan: "team", interval: "month", seats: 2 });

    paddlePrice = "pri_team_m";

    // They leave: back to 1 seat.
    const meId = (await json("GET", "/auth/me", member)).user.id;
    expect((await req("DELETE", `/team/members/${meId}`, owner)).status).toBe(200);
    expect(calls.at(-1)?.body).toEqual({ items: [{ price_id: "pri_team_m", quantity: 1 }], proration_billing_mode: "prorated_immediately" });

    // A late, older event doesn't undo newer state.
    const stale = await webhook("subscription.updated", subscription(b.checkout.customData, { status: "paused" }), new Date(Date.now() - 60_000));
    expect(await stale.json()).toMatchObject({ applied: false });

    // Cancelled at the end of the period: still Team until then, Free after.
    await webhook("subscription.updated", subscription(null, { items: [{ quantity: 1, price: { id: "pri_team_m" } }], scheduled_change: { action: "cancel", effective_at: "2027-01-19T00:00:00Z" } }));
    b = await json("GET", "/billing", owner);
    expect(b).toMatchObject({ effective: "team", cancelAt: "2027-01-19T00:00:00.000Z" });
    await webhook("subscription.canceled", subscription(null, { status: "canceled", items: [{ quantity: 1, price: { id: "pri_team_m" } }] }), new Date(Date.now() + 1000));
    b = await json("GET", "/billing", owner);
    expect(b).toMatchObject({ plan: "free", effective: "free", hasSubscription: false });
    // Everything they made stays; they just can't add more on Free.
    expect((await json("GET", "/projects", owner)).length).toBe(4);
    expect((await req("POST", "/projects", owner, { name: "P6" })).status).toBe(402);
  });

  it("sends a failed payment to the card page, and resumes a paused or cancelled plan", async () => {
    const owner = (await signUp("resume@billing.test", { teamName: "Resume Co" })).token;
    const custom = (await json("GET", "/billing", owner)).checkout.customData;
    const at = (s: number) => new Date(Date.now() - 60_000 + s * 1000);
    const send = (over: Record<string, unknown>, when: Date) => webhook("subscription.updated", subscription(custom, { id: "sub_resume", ...over }), when);
    expect((await req("POST", "/billing/resume", owner)).status).toBe(400);

    await send({ status: "past_due" }, at(1));
    expect(await json("GET", "/billing", owner)).toMatchObject({ status: "past_due", effective: "pro", endedAt: null });
    expect(await json("POST", "/billing/portal", owner, { to: "card" })).toEqual({ url: "https://customer-portal.paddle.com/card/sub_resume" });
    expect(await json("POST", "/billing/portal", owner)).toEqual({ url: "https://customer-portal.paddle.com/x" });
    // Nothing is paused or cancelled, so there's nothing to resume.
    expect((await req("POST", "/billing/resume", owner)).status).toBe(400);

    await send({ status: "paused" }, at(2));
    const { code } = await json("POST", "/team/invites", owner, { role: "member" });
    const member = (await signUp("resume-member@billing.test", { inviteCode: code })).token;
    expect((await req("POST", "/billing/resume", member)).status).toBe(403);
    expect((await req("POST", "/billing/resume", owner)).status).toBe(200);
    expect(calls).toContainEqual({ method: "POST", path: "/subscriptions/sub_resume/resume", body: { effective_from: "immediately" } });
    // The teammate who joined while it was paused is billed from now on.
    expect(calls.at(-1)).toMatchObject({ path: "/subscriptions/sub_resume", body: { items: [{ quantity: 2 }] } });
    expect(await json("GET", "/billing", owner)).toMatchObject({ status: "active", effective: "pro", seats: 2 });

    await send({ scheduled_change: { action: "cancel", effective_at: "2027-12-19T00:00:00Z" } }, new Date(Date.now() + 1000));
    expect((await json("GET", "/billing", owner)).cancelAt).not.toBeNull();
    await new Promise((r) => setTimeout(r, 1100));
    expect((await req("POST", "/billing/resume", owner)).status).toBe(200);
    expect(calls.at(-1)).toEqual({ method: "PATCH", path: "/subscriptions/sub_resume", body: { scheduled_change: null } });
    expect((await json("GET", "/billing", owner)).cancelAt).toBeNull();

    await send({ status: "canceled" }, new Date(Date.now() + 1000));
    expect((await json("GET", "/billing", owner)).endedAt).not.toBeNull();
    expect((await req("POST", "/billing/resume", owner)).status).toBe(400);
  });

  it("gives Free 3 new proposals a month, keeps money features for paid plans, and locks nothing already made", async () => {
    const owner = (await signUp("proposals@billing.test", { teamName: "Proposal Co" })).token;
    const teamId = (await json("GET", "/billing", owner)).checkout.customData.team_id;
    const project = (await json("POST", "/projects", owner, { name: "Job" })).id;

    // On the trial (Pro): no proposal limit, online sign-off, no Rigg mark.
    const first = await json("POST", `/projects/${project}/proposals`, owner, {});
    expect(first.madeWith).toBe(false);
    const trialLink = (await json("POST", `/proposals/${first.id}/client-link`, owner)).link;
    expect((await (await app.request(`/p/${trialLink.token}`)).json()).canAccept).toBe(true);

    await endTrial(teamId);
    let b = await json("GET", "/billing", owner);
    expect(b).toMatchObject({
      effective: "free",
      usage: { proposalsThisMonth: 1 },
      limits: { proposalsPerMonth: 3 },
      includes: { costMargin: false, priceListImport: false, signedAcceptance: false, invoicing: false, advancedExport: false },
    });
    expect(new Date(b.proposalsResetAt).getUTCDate()).toBe(1);

    // Two more this month (a copy counts), then the fourth is refused with the limit and the way out.
    expect((await req("POST", `/proposals/${first.id}/duplicate`, owner)).status).toBe(201);
    const third = await json("POST", `/projects/${project}/proposals`, owner, {});
    expect(third.madeWith).toBe(true);
    const over = await req("POST", `/projects/${project}/proposals`, owner, {});
    expect(over.status).toBe(402);
    const body = await over.json();
    expect(body).toMatchObject({ limit: "proposals", upgrade: true });
    expect(body.error).toMatch(/3 new proposals a month.*still open, edit and export.*Upgrade to Pro/);
    expect((await req("POST", `/proposals/${first.id}/duplicate`, owner)).status).toBe(402);
    // Deleting one doesn't give it back: the count is of proposals started.
    expect((await req("DELETE", `/proposals/${third.id}`, owner)).status).toBe(200);
    expect((await req("POST", `/projects/${project}/proposals`, owner, {})).status).toBe(402);
    expect((await json("GET", "/billing", owner)).usage.proposalsThisMonth).toBe(3);

    // What they have stays theirs: open, edit, rename.
    expect((await req("GET", `/proposals/${first.id}`, owner)).status).toBe(200);
    expect((await req("PATCH", `/proposals/${first.id}`, owner, { name: "Renamed" })).status).toBe(200);

    // The client link still opens; on Free the client reads it but can't accept online.
    const status = await json("GET", `/proposals/${first.id}/client-link`, owner);
    expect(status.signOff).toBe(false);
    const view = await (await app.request(`/p/${status.link.token}`)).json();
    expect(view.canAccept).toBe(false);
    const accept = await app.request(`/p/${status.link.token}/accept`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-forwarded-for": "free-accept" },
      body: JSON.stringify({ name: "Client", initials: "CL", signature: "Client", agree: true }),
    });
    expect(accept.status).toBe(403);

    // Upgrading lifts it all at once.
    await webhook("subscription.created", subscription({ team_id: teamId, team_sig: (await json("GET", "/billing", owner)).checkout.customData.team_sig }, { id: "sub_proposals" }));
    b = await json("GET", "/billing", owner);
    expect(b).toMatchObject({ effective: "pro", limits: { proposalsPerMonth: null }, includes: { signedAcceptance: true } });
    expect((await req("POST", `/projects/${project}/proposals`, owner, {})).status).toBe(201);
    expect((await (await app.request(`/p/${status.link.token}`)).json()).canAccept).toBe(true);
  });

  it("keeps CAD, Visio, HTML, XML and Advanced… exports for paid plans, by the project's team", async () => {
    const owner = (await signUp("exports@billing.test", { teamName: "Export Co" })).token;
    const teamId = (await json("GET", "/billing", owner)).checkout.customData.team_id;
    const project = (await json("POST", "/projects", owner, { name: "Job" })).id;
    const room = await json("POST", `/projects/${project}/rooms`, owner, { name: "Boardroom" });
    const option = await json("POST", `/rooms/${room.id}/options`, owner, { name: "Standard" });
    const files = [`/rooms/${room.id}`, `/options/${option.id}`];
    const send = (file: string, format: string, more = {}) => req("POST", `${file}/exported`, owner, { format, what: "flowmap", ...more });

    // On the trial (Pro) they're all open.
    for (const f of files) {
      expect((await json("GET", f, owner)).advancedExport).toBe(true);
      expect((await send(f, "dxf")).status).toBe(200);
    }

    await endTrial(teamId);
    for (const f of files) {
      expect((await json("GET", f, owner)).advancedExport).toBe(false);
      for (const format of ["dxf", "vsdx", "html", "xml"]) {
        const refused = await send(f, format);
        expect(refused.status).toBe(402);
        expect(await refused.json()).toMatchObject({ limit: "advancedExport", upgrade: true, error: expect.stringMatching(/Advanced export is on the Pro and Team plans/) });
      }
      // Any format with the Advanced… settings, too.
      expect((await send(f, "png", { advanced: true })).status).toBe(402);
      for (const format of ["png", "jpeg", "svg", "pdf", "csv", "xlsx"]) expect((await send(f, format)).status).toBe(200);
    }

    // Someone from a team that pays still gets what the project's own team has.
    const guest = await signUp("exports-guest@billing.test", { teamName: "Paying Co" });
    expect((await req("PUT", `/projects/${project}/share`, owner, { generalAccess: "link", generalRole: "edit" })).status).toBeLessThan(300);
    expect((await req("POST", `/options/${option.id}/exported`, guest.token, { format: "dxf" })).status).toBe(402);

    await webhook("subscription.created", subscription({ team_id: teamId, team_sig: (await json("GET", "/billing", owner)).checkout.customData.team_sig }, { id: "sub_exports" }));
    for (const f of files) expect((await send(f, "dxf")).status).toBe(200);
  });

  it("keeps costs a Free team already has, but doesn't let it add or change them", async () => {
    const owner = (await signUp("costs@billing.test", { teamName: "Cost Co" })).token;
    const teamId = (await json("GET", "/billing", owner)).checkout.customData.team_id;
    const project = (await json("POST", "/projects", owner, { name: "Job" })).id;
    const item = (id: string, cost: number) => ({ id, name: "Display", quantity: 1, unitPrice: { amount: 50000, currency: "USD" }, unitCost: { amount: cost, currency: "USD" } });
    // Made on the trial, with a cost and a markup.
    const sheet = await json("POST", `/projects/${project}/bom-sheets`, owner, { doc: { sections: [{ id: "s1", name: "", items: [item("i1", 30000)] }] } });
    expect((await req("PATCH", "/team/settings", owner, { markupPercent: 35 })).status).toBe(200);

    await endTrial(teamId);
    // Costs stay put whatever the save says; the rest of the line still edits.
    const saved = await json("PATCH", `/bom-sheets/${sheet.id}`, owner, {
      doc: { sections: [{ id: "s1", name: "", items: [{ ...item("i1", 1), name: "Big display" }, item("i2", 999)] }] },
    });
    const [kept, added] = saved.doc.sections[0].items;
    expect(kept).toMatchObject({ name: "Big display", unitCost: { amount: 30000 } });
    expect(added.unitCost).toBeUndefined();
    // Markup: unchanged or cleared is fine; a new value is refused with the upgrade.
    expect((await req("PATCH", "/team/settings", owner, { markupPercent: 35 })).status).toBe(200);
    const refused = await req("PATCH", "/team/settings", owner, { markupPercent: 40 });
    expect(refused.status).toBe(402);
    expect(await refused.json()).toMatchObject({ limit: "costMargin", upgrade: true, error: expect.stringMatching(/Cost and margin is on the Pro and Team plans/) });
    expect((await req("PATCH", "/team/settings", owner, { markupPercent: null })).status).toBe(200);
    // Supplier price lists are a paid feature too.
    const imported = await req("POST", "/library/import", owner, { source: "Supplier", items: [] });
    expect(imported.status).toBe(402);
    expect(await imported.json()).toMatchObject({ limit: "priceListImport", upgrade: true });
    // And invoicing.
    const invoice = await req("POST", `/projects/${project}/invoices`, owner, {});
    expect(invoice.status).toBe(402);
    expect(await invoice.json()).toMatchObject({ limit: "invoicing", upgrade: true });
  });

  it("refuses unsigned webhooks", async () => {
    const res = await app.request("/billing/webhook", { method: "POST", body: "{}" });
    expect(res.status).toBe(401);
  });

  it("applies no limits when Paddle isn't set up", async () => {
    const off = createApp(h.db, { media: false, mailer: false });
    const r = await off.request("/auth/signup", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-forwarded-for": "nolimit" },
      body: JSON.stringify({ email: "solo@billing.test", password: "plum kettle orbit 42", name: "Solo", client: "app" }),
    });
    const { token } = (await r.json()) as { token: string };
    const invite = await off.request("/team/invites", { method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: "{}" });
    expect(invite.status).toBe(201);
    const b = await (await off.request("/billing", { headers: { Authorization: `Bearer ${token}` } })).json();
    expect(b).toMatchObject({ enabled: false, checkout: null });
  });

  it("enforces limits on live Paddle only, unless BILLING_LIMITS says otherwise", () => {
    const env = {
      PADDLE_API_KEY: "k", PADDLE_WEBHOOK_SECRET: "s", PADDLE_CLIENT_TOKEN: "t",
      PADDLE_PRICE_PRO_MONTH: "a", PADDLE_PRICE_PRO_YEAR: "b", PADDLE_PRICE_TEAM_MONTH: "c", PADDLE_PRICE_TEAM_YEAR: "d",
    };
    const on = (extra: Record<string, string>) => (paddleFromEnv({ ...env, ...extra }) as PaddleConfig).enforceLimits;
    expect(on({ PADDLE_ENV: "sandbox" })).toBe(false);
    expect(on({ PADDLE_ENV: "production" })).toBe(true);
    expect(on({ PADDLE_ENV: "sandbox", BILLING_LIMITS: "on" })).toBe(true);
    expect(on({ PADDLE_ENV: "production", BILLING_LIMITS: "off" })).toBe(false);
    // Live ids come with the code, so old ones left in the server's settings can't bring old prices back.
    const live = paddleFromEnv({ ...env, PADDLE_ENV: "production" }) as PaddleConfig;
    expect(live).toMatchObject(LIVE_CATALOG);
    expect(planOfPrice(live, LIVE_CATALOG.legacyPrices[0]!.team.year)).toEqual({ plan: "team", interval: "year" });
  });

  it("lets a sandbox server sell plans without limiting anyone", async () => {
    const sandbox = createApp(h.db, { media: false, mailer: false, paddle: { ...paddle, enforceLimits: false } });
    const r = await sandbox.request("/auth/signup", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-forwarded-for": "sandboxlimit" },
      body: JSON.stringify({ email: "sandbox@billing.test", password: "plum kettle orbit 42", name: "Sand", client: "app" }),
    });
    const { token } = (await r.json()) as { token: string };
    const invite = await sandbox.request("/team/invites", { method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: "{}" });
    expect(invite.status).toBe(201);
    const b = await (await sandbox.request("/billing", { headers: { Authorization: `Bearer ${token}` } })).json();
    expect(b).toMatchObject({ enabled: true, limits: { editors: null, projects: null } });
    expect(b.checkout).not.toBeNull();
  });
});
