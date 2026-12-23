import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { listAudit, openDb, seed, setTrialEnd, type DbHandle } from "@signal/db";
import { createApp } from "../src/app";
import type { PaddleConfig } from "../src/paddle";

// Seats, like Figma's: editors (paid, limited per plan) and viewers (free).
const calls: { method: string; path: string; body?: unknown }[] = [];
const paddle: PaddleConfig = {
  environment: "sandbox",
  apiKey: "key",
  webhookSecret: "pdl_ntfset_test_secret",
  clientToken: "test_client",
  prices: { pro: { month: "pri_pro_m", year: "pri_pro_y" }, team: { month: "pri_team_m", year: "pri_team_y" } },
  enforceLimits: true,
  request: async (method, path, body) => {
    calls.push({ method, path, body });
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
const teamIdOf = async (token: string) => (await json("GET", "/auth/me", token)).team.id as string;
const join = async (owner: string, email: string, input: Record<string, unknown>) => {
  const { code } = await json("POST", "/team/invites", owner, input);
  return signUp(email, { inviteCode: code });
};
const memberOf = async (token: string, email: string) => (await json("GET", "/team", token)).members.find((m: { email: string }) => m.email === email);

describe("seats", () => {
  it("adds free viewer seats on Free, and viewers can open but not change anything", async () => {
    const owner = (await signUp("owner@seats.test", { teamName: "Seats Co" })).token;
    await endTrial(owner);
    const project = await json("POST", "/projects", owner, { name: "Lobby" });
    expect(project.id).toBeTruthy();

    // Free has 1 editor seat (the owner): another editor is refused, a viewer isn't.
    expect((await req("POST", "/team/invites", owner, { role: "member" })).status).toBe(402);
    const viewer = await join(owner, "viewer@seats.test", { role: "member", seat: "viewer" });
    expect(viewer.status).toBe(200);
    expect((await json("GET", "/auth/me", viewer.token)).seat).toBe("viewer");

    const b = await json("GET", "/billing", owner);
    expect(b.usage.editors).toBe(1);
    expect(b.editorSeats).toEqual({ used: 1, limit: 1, viewers: 1 });

    // Opens team projects, read-only; can't make projects or change the library.
    const list = await json("GET", "/projects", viewer.token);
    expect(list.map((p: { id: string }) => p.id)).toContain(project.id);
    expect((await json("GET", `/projects/${project.id}`, viewer.token)).access?.role ?? "view").toBe("view");
    expect((await req("PATCH", `/projects/${project.id}`, viewer.token, { name: "Hacked" })).status).toBe(403);
    expect((await req("POST", "/projects", viewer.token, { name: "Mine" })).status).toBe(403);
    expect((await req("POST", "/sample-project", viewer.token)).status).toBe(403);
    expect((await req("PUT", "/library/x1", viewer.token, { id: "x1", name: "Amp" })).status).toBe(403);
    expect((await req("POST", "/library/save", viewer.token, { remove: ["x1"] })).status).toBe(403);

    // A viewer can't manage seats; an admin can't be put on a viewer seat.
    const viewerId = (await memberOf(owner, "viewer@seats.test")).id;
    expect((await req("PUT", `/team/members/${viewerId}/seat`, viewer.token, { seat: "editor" })).status).toBe(403);
    const ownerId = (await memberOf(owner, "owner@seats.test")).id;
    expect((await req("PUT", `/team/members/${ownerId}/seat`, owner, { seat: "viewer" })).status).toBe(403);

    // The viewer asks for an editor seat; Free has none left, so it can't be given yet.
    const session = await json("POST", "/team/seat-request", viewer.token, { asked: true });
    expect(session.seat).toBe("viewer");
    expect((await memberOf(owner, "viewer@seats.test")).seatRequestedAt).toBeTruthy();
    expect((await req("PUT", `/team/members/${viewerId}/seat`, owner, { seat: "editor" })).status).toBe(402);
    // Promoting a viewer to admin needs an editor seat too.
    expect((await req("PATCH", `/team/members/${viewerId}`, owner, { role: "admin" })).status).toBe(402);

    // Declining keeps them a viewer, with no open request.
    expect((await req("DELETE", `/team/members/${viewerId}/seat-request`, owner)).status).toBe(200);
    expect((await memberOf(owner, "viewer@seats.test")).seatRequestedAt).toBeNull();
    const log = await listAudit(h.db, (await json("GET", "/auth/me", owner)).team.id, { category: "team" });
    expect(log.events.map((e) => e.action)).toEqual(expect.arrayContaining(["team.seat_requested", "team.seat_request_declined"]));
  });

  it("gives and takes editor seats within the plan's limit, and bills only editors", async () => {
    const owner = (await signUp("pro@seats.test", { teamName: "Pro Co" })).token;
    const teamId = await teamIdOf(owner);
    // Subscribe to Pro (10 editor seats).
    const custom = (await json("GET", "/billing", owner)).checkout.customData;
    const raw = JSON.stringify({
      event_id: "evt_seats_1",
      event_type: "subscription.created",
      occurred_at: new Date().toISOString(),
      data: { id: "sub_seats", status: "active", customer_id: "ctm_1", custom_data: custom, items: [{ quantity: 1, price: { id: "pri_pro_y" } }], scheduled_change: null },
    });
    const { createHmac } = await import("node:crypto");
    const ts = Math.floor(Date.now() / 1000);
    const sig = `ts=${ts};h1=${createHmac("sha256", paddle.webhookSecret).update(`${ts}:${raw}`).digest("hex")}`;
    expect((await app.request("/billing/webhook", { method: "POST", headers: { "Paddle-Signature": sig, "Content-Type": "application/json" }, body: raw })).status).toBe(200);
    await setTrialEnd(h.db, teamId, null);

    const v = await join(owner, "pro-viewer@seats.test", { role: "member", seat: "viewer" });
    expect(v.status).toBe(200);
    // Joining as a viewer doesn't touch the bill.
    expect(calls.filter((c) => c.path === "/subscriptions/sub_seats")).toHaveLength(0);

    // Give them an editor seat: billed for 2, and they can now make projects.
    const vid = (await memberOf(owner, "pro-viewer@seats.test")).id;
    expect((await req("PUT", `/team/members/${vid}/seat`, owner, { seat: "editor" })).status).toBe(200);
    expect(calls.at(-1)).toMatchObject({ path: "/subscriptions/sub_seats", body: { items: [{ price_id: "pri_pro_y", quantity: 2 }] } });
    expect((await json("GET", "/auth/me", v.token)).seat).toBe("editor");
    expect((await req("POST", "/projects", v.token, { name: "Now mine" })).status).toBe(201);

    // Back to viewer: billed for 1 again, and their own project is view-only for them.
    expect((await req("PUT", `/team/members/${vid}/seat`, owner, { seat: "viewer" })).status).toBe(200);
    expect(calls.at(-1)).toMatchObject({ body: { items: [{ quantity: 1 }] } });
    const mine = (await json("GET", "/projects", v.token)).find((p: { name: string }) => p.name === "Now mine");
    expect((await req("PATCH", `/projects/${mine.id}`, v.token, { name: "Still mine" })).status).toBe(403);

    // Pro stops at 10 editor seats; viewers keep coming in for free.
    for (let i = 0; i < 9; i++) expect((await join(owner, `ed${i}@seats.test`, { role: "member" })).status).toBe(200);
    expect((await json("GET", "/billing", owner)).editorSeats).toMatchObject({ used: 10, limit: 10, viewers: 1 });
    const over = await req("POST", "/team/invites", owner, { role: "member" });
    expect(over.status).toBe(402);
    expect((await over.json()).error).toContain("upgrade to Team");
    expect((await req("POST", "/team/invites", owner, { role: "admin", seat: "viewer" })).status).toBe(402); // admins always take an editor seat
    expect((await join(owner, "pro-viewer2@seats.test", { role: "member", seat: "viewer" })).status).toBe(200);

    const log = await listAudit(h.db, (await json("GET", "/auth/me", owner)).team.id, { category: "team" });
    expect(log.events.filter((e) => e.action === "team.seat_changed").map((e) => (e.details as { to: string }).to)).toEqual(["viewer", "editor"]);
  });
});

async function endTrial(token: string) {
  await setTrialEnd(h.db, await teamIdOf(token), new Date(Date.now() - 1000));
}
