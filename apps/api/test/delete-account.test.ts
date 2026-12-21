import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { applySubscription, getSharing, getTeamBilling, openDb, seed, type DbHandle } from "@signal/db";
import { createApp } from "../src/app";
import type { PaddleConfig } from "../src/paddle";

let h: DbHandle;
let app: ReturnType<typeof createApp>;
const calls: { method: string; path: string; body?: unknown }[] = [];
let paddleFails = false;
const paddle: PaddleConfig = {
  environment: "sandbox",
  apiKey: "key",
  webhookSecret: "pdl_ntfset_test_secret",
  clientToken: "test_client",
  prices: { pro: { month: "pri_pro_m", year: "pri_pro_y" }, team: { month: "pri_team_m", year: "pri_team_y" } },
  enforceLimits: false,
  request: async (method, path, body) => {
    calls.push({ method, path, body });
    if (paddleFails) throw new Error("Paddle is down");
    return { id: path.split("/")[2], status: "canceled" };
  },
};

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
  return ((await res.json()) as { token: string }).token;
}
const me = async (t: string) => (await json("GET", "/auth/me", t)) as { user: { id: string }; team: { id: string } };
const del = (t: string, confirm = "DELETE") => req("POST", "/me/delete", t, { confirm });
/** Whether the account still signs in (with the password every test account uses). */
const canLogIn = async (email: string) =>
  (await app.request("/auth/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email, password: "plum kettle orbit 42" }) })).status === 200;
const teamExists = async (id: string) => (await getTeamBilling(h.db, id)) !== null;

describe("deleting an account", () => {
  it("deletes someone alone in their team, with the team and its projects, and ends the session", async () => {
    const t = await signUp("solo@delete.test");
    const { team } = await me(t);
    const p = await json("POST", "/projects", t, { name: "Solo job" });
    const plan = await json("GET", "/me/deletion", t);
    expect(plan).toMatchObject({ blockers: [], teamsLeft: [], teamsDeleted: [{ id: team.id, projects: 1, subscriptionId: null }] });

    expect((await del(t, "delete")).status).toBe(400);
    expect(await canLogIn("solo@delete.test")).toBe(true);

    const res = await del(t);
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ ok: true, teamsDeleted: 1, teamsLeft: 0 });
    expect(await canLogIn("solo@delete.test")).toBe(false);
    expect(await teamExists(team.id)).toBe(false);
    expect((await req("GET", "/auth/me", t)).status).toBe(401);
    expect(p.id).toBeTruthy();
  });

  it("cancels the subscription of a team deleted with the account, and stops if Paddle can't", async () => {
    const t = await signUp("payer@delete.test");
    const { team } = await me(t);
    await applySubscription(h.db, team.id, { plan: "pro", interval: "month", status: "active", seats: 1, customerId: "ctm_9", subscriptionId: "sub_9", currentPeriodEnd: null, cancelAt: null, occurredAt: new Date() });

    paddleFails = true;
    const blocked = await del(t);
    expect(blocked.status).toBe(409);
    expect(((await blocked.json()) as { error: string }).error).toMatch(/Cancel it in Billing/);
    expect(await canLogIn("payer@delete.test")).toBe(true);

    paddleFails = false;
    calls.length = 0;
    expect((await del(t)).status).toBe(200);
    expect(calls).toEqual([{ method: "POST", path: "/subscriptions/sub_9/cancel", body: { effective_from: "immediately" } }]);
    expect(await teamExists(team.id)).toBe(false);
  });

  it("blocks the only owner of a team with other members, until they hand ownership over", async () => {
    const owner = await signUp("owner@delete.test", { teamName: "Crew" });
    const { code } = await json("POST", "/team/invites", owner, { role: "member" });
    const mate = await signUp("mate@delete.test", { inviteCode: code });
    const mateId = (await me(mate)).user.id;

    const plan = await json("GET", "/me/deletion", owner);
    expect(plan.blockers).toEqual([expect.stringMatching(/only owner of Crew/)]);
    const res = await del(owner);
    expect(res.status).toBe(409);
    expect(((await res.json()) as { error: string }).error).toMatch(/Make another member an owner/);

    await json("PATCH", `/team/members/${mateId}`, owner, { role: "owner" });
    expect((await json("GET", "/me/deletion", owner)).blockers).toEqual([]);
  });

  it("lets a member leave: their projects pass to the owner, shares to their email go, the team stays", async () => {
    const owner = await signUp("boss@delete.test", { teamName: "Works" });
    const teamId = (await me(owner)).team.id;
    const { code } = await json("POST", "/team/invites", owner, { role: "member" });
    const leaver = await signUp("leaver@delete.test", { inviteCode: code });
    const p = await json("POST", "/projects", leaver, { name: "Their job" });
    const other = await json("POST", "/projects", owner, { name: "Boss job" });
    await json("POST", `/projects/${other.id}/share/invites`, owner, { emails: ["leaver@delete.test"], role: "edit" });
    expect(JSON.stringify(await getSharing(h.db, other.id))).toContain("leaver@delete.test");

    expect(await json("GET", "/me/deletion", leaver)).toMatchObject({ blockers: [], teamsDeleted: [], teamsLeft: [{ id: teamId, projects: 1 }] });
    expect((await del(leaver)).status).toBe(200);
    expect(await canLogIn("leaver@delete.test")).toBe(false);
    expect(await teamExists(teamId)).toBe(true);
    expect((await getSharing(h.db, p.id)).owner?.id).toBe((await me(owner)).user.id);
    expect(JSON.stringify(await getSharing(h.db, other.id))).not.toContain("leaver@delete.test");
    const events = (await json("GET", "/team/audit", owner)).events as { action: string; details?: { accountDeleted?: boolean } }[];
    expect(events.find((e) => e.action === "team.member_left")?.details?.accountDeleted).toBe(true);
    // The team keeps its history, but not the deleted person's name or email.
    const log = JSON.stringify(events);
    expect(log).not.toContain("leaver@delete.test");
    expect(log).toContain("Deleted user");
    expect(events.filter((e) => (e as { actor?: { name: string } }).actor?.name === "leaver")).toEqual([]);
  });
});
