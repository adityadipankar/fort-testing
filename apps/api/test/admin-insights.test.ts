import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PLANS } from "@signal/core";
import { applySubscription, openDb, recordBillingEvent, requestEmailVerification, verifyEmail, type DbHandle } from "@signal/db";
import { createApp } from "../src/app";

let h: DbHandle;
let app: ReturnType<typeof createApp>;
beforeAll(async () => {
  h = await openDb();
  app = createApp(h.db, { media: false, mailer: false, paddle: false, adminEmails: ["boss@rigg.design"], internalEmails: ["@test.rigg"] });
});
afterAll(() => h.close());

async function signUp(email: string, teamName?: string) {
  const res = await app.request("/auth/signup", {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-forwarded-for": email },
    body: JSON.stringify({ email, password: "plum kettle orbit 42", name: email.split("@")[0], client: "app", teamName }),
  });
  const body = (await res.json()) as { token: string; session: { user: { id: string }; team: { id: string } } };
  return { token: body.token, teamId: body.session.team.id, userId: body.session.user.id };
}
const get = (path: string, token: string) => app.request(path, { headers: { Authorization: `Bearer ${token}` } });
const verify = async (userId: string) => {
  const v = await requestEmailVerification(h.db, userId);
  await verifyEmail(h.db, v!.token);
};

describe("admin dashboard", () => {
  let boss: string;
  let bossId: string;
  let customer: string;
  let paidTeam: string;
  beforeAll(async () => {
    ({ token: boss, userId: bossId } = await signUp("boss@rigg.design"));
    const c = await signUp("ana@integrator.com", "Ana AV");
    customer = c.token;
    paidTeam = c.teamId;
    await signUp("ben@example.com");
    await signUp("qa@test.rigg");
    // Ana's team pays for Pro, yearly, 3 editors.
    await applySubscription(h.db, paidTeam, {
      plan: "pro",
      status: "active",
      interval: "year",
      seats: 3,
      customerId: "ctm_1",
      subscriptionId: "sub_1",
      currentPeriodEnd: new Date(Date.now() + 365 * 864e5),
      cancelAt: null,
      occurredAt: new Date(),
    });
    await recordBillingEvent(h.db, "evt_1", "subscription.created", paidTeam);
  });

  it("is hidden from everyone but verified staff", async () => {
    expect((await get("/admin/insights", customer)).status).toBe(404);
    expect((await get("/admin/insights", boss)).status).toBe(404); // email not verified yet
    expect(((await (await get("/auth/me", boss)).json()) as { staff?: boolean }).staff).toBeUndefined();
    await verify(bossId);
    expect((await get("/admin/insights", boss)).status).toBe(200);
    expect(((await (await get("/auth/me", boss)).json()) as { staff?: boolean }).staff).toBe(true);
    expect(((await (await get("/auth/me", customer)).json()) as { staff?: boolean }).staff).toBeUndefined();
  });

  it("counts sign-ups, paying teams and revenue, leaving internal accounts out", async () => {
    const r = (await (await get("/admin/insights?days=30", boss)).json()) as import("@signal/db").Insights;
    expect(r.days).toBe(30);
    expect(r.totals.users).toBe(2); // boss and qa@test.rigg are internal
    expect(r.internalHidden).toBe(2);
    expect(r.period.signups).toBe(2);
    expect(r.period.signupsPrev).toBe(0);
    expect(r.totals.payingTeams).toBe(1);
    expect(r.totals.paidSeats).toBe(3);
    expect(r.totals.mrr).toBe(PLANS.pro.price.year * 3);
    expect(r.period.newSubscriptions).toBe(1);
    expect(r.plans).toEqual([{ plan: "pro", interval: "year", teams: 1, seats: 3, mrr: PLANS.pro.price.year * 3 }]);
    expect(r.series).toHaveLength(30);
    expect(r.series.at(-1)).toMatchObject({ signups: 2, subscriptions: 1 });
    expect(r.signups.map((u) => u.email).sort()).toEqual(["ana@integrator.com", "ben@example.com"]);
    expect(r.signups.find((u) => u.email === "ana@integrator.com")?.team).toMatchObject({ name: "Ana AV", plan: "pro" });
    expect(r.subscriptions).toHaveLength(1);
    expect(r.subscriptions[0]).toMatchObject({ teamName: "Ana AV", mrr: PLANS.pro.price.year * 3, owner: { email: "ana@integrator.com" }, members: 1 });
    expect(r.totals.activeUsers7).toBe(2);
    expect(r.totals.answered).toBe(0);
  });

  it("includes internal accounts when asked, and buckets the year by week", async () => {
    const r = (await (await get("/admin/insights?days=365&internal=include", boss)).json()) as import("@signal/db").Insights;
    expect(r.totals.users).toBe(4);
    expect(r.series).toHaveLength(53);
    expect(r.signups.find((u) => u.email === "qa@test.rigg")?.internal).toBe(true);
  });

  it("exports accounts as CSV", async () => {
    const res = await get("/admin/users.csv", boss);
    expect(res.headers.get("content-type")).toContain("text/csv");
    const csv = await res.text();
    expect(csv.split("\r\n")[0]).toBe("name,email,signed_up,email_verified,organization,team_size,team,role,plan,status,seats");
    expect(csv).toContain("ana@integrator.com");
    expect(csv).toContain(",Ana AV,owner,pro,active,3");
    expect(csv).not.toContain("qa@test.rigg");
    expect((await get("/admin/users.csv", customer)).status).toBe(404);
  });
});
