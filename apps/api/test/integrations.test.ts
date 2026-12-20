import { createHmac } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { claimDueDeliveries, openDb, seed, type DbHandle } from "@signal/db";
import { createApp } from "../src/app";
import { WebhookSender, signWebhook, webhookUrlProblem, type WebhookFetch } from "../src/webhooks";

let h: DbHandle;
let app: ReturnType<typeof createApp>;
let sender: WebhookSender;
/** What the "receiver" got, and how it answers next. */
const received: { url: string; headers: Record<string, string>; body: string }[] = [];
let answer = 200;
/** How far the sender's clock runs ahead of real time. */
let ahead = 0;
const fakeFetch: WebhookFetch = async (url, init) => {
  received.push({ url, headers: init.headers, body: init.body });
  return { status: answer };
};

beforeAll(async () => {
  h = await openDb();
  await seed(h.db);
  sender = new WebhookSender(h.db, { fetch: fakeFetch, allowPrivate: true, now: () => new Date(Date.now() + ahead) });
  app = createApp(h.db, { media: false, mailer: false, webhooks: sender, allowPrivateWebhooks: true });
});
afterAll(() => h.close());

const req = (method: string, path: string, token: string | null, body?: unknown) =>
  app.request(path, {
    method,
    headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(body === undefined ? {} : { "Content-Type": "application/json" }) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const json = async (method: string, path: string, token: string | null, body?: unknown): Promise<any> => (await req(method, path, token, body)).json();

async function signUp(email: string, extra: Record<string, unknown> = {}) {
  const res = await app.request("/auth/signup", {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-forwarded-for": email },
    body: JSON.stringify({ email, password: "plum kettle orbit 42", name: email.split("@")[0], client: "app", ...extra }),
  });
  return ((await res.json()) as { token: string }).token;
}

async function studio(prefix: string) {
  const owner = await signUp(`${prefix}-owner@studio.test`, { teamName: `Studio ${prefix}` });
  const { code } = await json("POST", "/team/invites", owner, { role: "member" });
  const member = await signUp(`${prefix}-member@studio.test`, { inviteCode: code });
  const p = await json("POST", "/projects", owner, { name: "Hotel", client: "Acme" });
  const room = await json("POST", `/projects/${p.id}/rooms`, owner, { name: "Ballroom" });
  const opt = await json("POST", `/rooms/${room.id}/options`, owner, { name: "Option A" });
  return { owner, member, projectId: p.id as string, roomId: room.id as string, optionId: opt.id as string };
}

/** Make everything queued due now, then send it. */
async function flush() {
  ahead += 25 * 3600_000;
  await sender.kick();
}

describe("API keys and the public API", () => {
  it("only admins manage keys; a key reads its own team's projects, rooms, flowmaps and BOMs", async () => {
    const s = await studio("keys");
    expect((await req("POST", "/team/api-keys", s.member, { name: "ERP" })).status).toBe(403);
    expect((await req("GET", "/team/api-keys", s.member)).status).toBe(403);

    const made = await json("POST", "/team/api-keys", s.owner, { name: "ERP sync" });
    expect(made.key).toMatch(/^rigg_[A-Za-z0-9_-]{30,}$/);
    expect(made.apiKey).toMatchObject({ name: "ERP sync", prefix: made.key.slice(0, 11), revokedAt: null });
    const list = await json("GET", "/team/api-keys", s.owner);
    expect(list).toHaveLength(1);
    expect(JSON.stringify(list)).not.toContain(made.key);

    // Logged, without the key.
    const audit = (await json("GET", "/team/audit", s.owner)).events;
    const line = audit.find((e: { action: string }) => e.action === "team.api_key_created");
    expect(line).toMatchObject({ target: { kind: "api_key", name: "ERP sync" } });
    expect(JSON.stringify(line)).not.toContain(made.key);

    expect((await req("GET", "/v1/projects", null)).status).toBe(401);
    expect((await req("GET", "/v1/projects", "rigg_nope")).status).toBe(401);
    // A session token is not an API key, and an API key is not a session.
    expect((await req("GET", "/v1/projects", s.owner)).status).toBe(401);
    expect((await req("GET", "/projects", made.key)).status).toBe(401);

    const projects = await json("GET", "/v1/projects", made.key);
    expect(projects.data.map((p: { id: string }) => p.id)).toEqual([s.projectId]);
    expect(projects.data[0]).toMatchObject({ name: "Hotel", client: "Acme", owner: { email: "keys-owner@studio.test" } });
    expect(projects.next).toBeNull();

    const project = await json("GET", `/v1/projects/${s.projectId}`, made.key);
    expect(project.rooms[0]).toMatchObject({ id: s.roomId, name: "Ballroom", status: "surveying" });
    expect(project.rooms[0].flowmaps[0]).toMatchObject({ id: s.optionId, name: "Option A", status: "mapping", version: 1 });
    expect(project.rooms[0].flowmaps[0].design).toBeUndefined();

    const room = await json("GET", `/v1/rooms/${s.roomId}`, made.key);
    expect(room).toMatchObject({ id: s.roomId, projectId: s.projectId, sketch: { areas: expect.any(Array) } });
    const flowmap = await json("GET", `/v1/flowmaps/${s.optionId}`, made.key);
    expect(flowmap).toMatchObject({ id: s.optionId, roomId: s.roomId, design: { objects: expect.any(Array) } });
    const bom = await json("GET", `/v1/flowmaps/${s.optionId}/bom`, made.key);
    expect(bom).toMatchObject({ flowmapId: s.optionId, version: 1, lines: expect.any(Array) });
    const csv = await req("GET", `/v1/flowmaps/${s.optionId}/bom?format=csv`, made.key);
    expect(csv.headers.get("content-type")).toContain("text/csv");

    // Another team's things look missing.
    const other = await studio("keys-other");
    expect((await req("GET", `/v1/projects/${other.projectId}`, made.key)).status).toBe(404);
    expect((await req("GET", `/v1/rooms/${other.roomId}`, made.key)).status).toBe(404);
    expect((await req("GET", `/v1/flowmaps/${other.optionId}`, made.key)).status).toBe(404);
    expect((await req("GET", `/v1/flowmaps/${other.optionId}/bom`, made.key)).status).toBe(404);

    // Trashed projects drop out.
    await json("POST", `/projects/${s.projectId}/trash`, s.owner);
    expect((await json("GET", "/v1/projects", made.key)).data).toEqual([]);
    expect((await req("GET", `/v1/flowmaps/${s.optionId}`, made.key)).status).toBe(404);
    await json("POST", `/projects/${s.projectId}/restore`, s.owner);

    // Revoked keys stop working, and that is logged too.
    expect((await req("DELETE", `/team/api-keys/${made.apiKey.id}`, s.member)).status).toBe(403);
    const revoked = await json("DELETE", `/team/api-keys/${made.apiKey.id}`, s.owner);
    expect(revoked.revokedAt).toBeTruthy();
    expect((await req("GET", "/v1/projects", made.key)).status).toBe(401);
    expect((await json("GET", "/team/audit", s.owner)).events.some((e: { action: string }) => e.action === "team.api_key_revoked")).toBe(true);
  });

  it("pages through projects", async () => {
    const s = await studio("pages");
    await json("POST", "/projects", s.owner, { name: "Second" });
    await json("POST", "/projects", s.owner, { name: "Third" });
    const { key } = await json("POST", "/team/api-keys", s.owner, { name: "k" });
    const first = await json("GET", "/v1/projects?limit=2", key);
    expect(first.data).toHaveLength(2);
    expect(first.next).toBeTruthy();
    const second = await json("GET", `/v1/projects?limit=2&starting_after=${first.next}`, key);
    expect(second.data).toHaveLength(1);
    expect(second.next).toBeNull();
    expect((await req("GET", "/v1/projects?limit=0", key)).status).toBe(400);
  });
});

describe("webhooks", () => {
  it("checks URLs", () => {
    expect(webhookUrlProblem("http://example.com/hook", false)).toMatch(/https/);
    expect(webhookUrlProblem("https://localhost/hook", false)).toMatch(/public/);
    expect(webhookUrlProblem("https://10.0.0.5/hook", false)).toMatch(/public/);
    expect(webhookUrlProblem("https://169.254.169.254/latest", false)).toMatch(/public/);
    expect(webhookUrlProblem("https://[::1]/hook", false)).toMatch(/public/);
    expect(webhookUrlProblem("https://user:pw@example.com/hook", false)).toMatch(/password/);
    expect(webhookUrlProblem("nope", false)).toMatch(/full URL/);
    expect(webhookUrlProblem("https://hooks.example.com/rigg", false)).toBeNull();
  });

  it("sends signed events for new sketch versions, approved and changed, folds saves, and retries failures", async () => {
    const s = await studio("hooks");
    expect((await req("POST", "/team/webhooks", s.member, { url: "https://x.test/h", events: ["*"] })).status).toBe(403);
    expect((await req("POST", "/team/webhooks", s.owner, { url: "ftp://x.test/h", events: ["*"] })).status).toBe(400);
    expect((await req("POST", "/team/webhooks", s.owner, { url: "https://x.test/h", events: ["nope"] })).status).toBe(400);
    const { webhook, secret } = await json("POST", "/team/webhooks", s.owner, {
      url: "https://receiver.test/rigg",
      description: "ERP",
      // sketch.submitted is the deprecated name for sketch.version_created; it still arrives.
      events: ["sketch.submitted", "flowmap.submitted", "flowmap.approved", "flowmap.changed"],
    });
    expect(secret).toMatch(/^whsec_/);
    expect(webhook).toMatchObject({ active: true, url: "https://receiver.test/rigg" });
    expect(JSON.stringify(await json("GET", "/team/webhooks", s.owner))).not.toContain(secret);
    expect((await json("GET", "/team/audit", s.owner)).events.some((e: { action: string }) => e.action === "team.webhook_created")).toBe(true);

    // A new sketch version (here: a flowmap started from the edited sketch) goes out straight away.
    received.length = 0;
    const before = await json("GET", `/rooms/${s.roomId}`, s.owner);
    await json("PUT", `/rooms/${s.roomId}/survey`, s.owner, { baseVersion: before.surveyVersion, survey: { areas: [{ id: "a1", name: "North wall", kind: "wall" }] } });
    await json("POST", `/rooms/${s.roomId}/options`, s.owner, { name: "Option B" });
    await sender.kick();
    expect(received).toHaveLength(1);
    const sent = received[0]!;
    expect(sent.headers["Rigg-Event"]).toBe("sketch.submitted");
    const body = JSON.parse(sent.body);
    expect(body).toMatchObject({ type: "sketch.submitted", data: { project: { id: s.projectId, name: "Hotel" }, room: { id: s.roomId, sketchRev: 2 }, version: 2, actor: { email: "hooks-owner@studio.test" } } });
    // The signature checks out with the secret.
    const [, t, v1] = /^t=(\d+),v1=([0-9a-f]{64})$/.exec(sent.headers["Rigg-Signature"]!)!;
    expect(v1).toBe(createHmac("sha256", secret).update(`${t}.${sent.body}`).digest("hex"));
    expect(signWebhook(secret, sent.body, Number(t))).toBe(sent.headers["Rigg-Signature"]);

    // Three saves in a row fold into one "changed" event, which waits a little.
    received.length = 0;
    let opt = await json("GET", `/options/${s.optionId}`, s.owner);
    for (let i = 0; i < 3; i++) opt = await json("PUT", `/options/${s.optionId}/design`, s.owner, { baseVersion: opt.version, design: opt.design });
    await sender.kick();
    expect(received).toHaveLength(0);
    await flush();
    expect(received).toHaveLength(1);
    expect(JSON.parse(received[0]!.body)).toMatchObject({ type: "flowmap.changed", data: { flowmap: { id: s.optionId, version: opt.version } } });

    // Submitted for BOM review, then approved.
    received.length = 0;
    await json("POST", `/options/${s.optionId}/status`, s.owner, { status: "bom_review" });
    await json("POST", `/options/${s.optionId}/status`, s.owner, { status: "approved" });
    await sender.kick();
    expect(received.map((r) => JSON.parse(r.body).type)).toEqual(["flowmap.submitted", "flowmap.approved"]);
    expect(JSON.parse(received[1]!.body).data).toMatchObject({ flowmap: { status: "approved" }, from: "bom_review", to: "approved" });

    // A failing receiver is retried later, and the list shows how it went.
    received.length = 0;
    answer = 500;
    await json("POST", `/options/${s.optionId}/status`, s.owner, { status: "bom_review" }); // "changed" (unapproved)
    await flush();
    expect(received).toHaveLength(1);
    let deliveries = await json("GET", `/team/webhooks/${webhook.id}/deliveries`, s.owner);
    expect(deliveries[0]).toMatchObject({ event: "flowmap.changed", state: "pending", attempts: 1, lastStatus: 500 });
    expect(new Date(deliveries[0].nextAttemptAt).getTime()).toBeGreaterThan(Date.now() + 30_000);
    expect(await claimDueDeliveries(h.db)).toEqual([]); // not due yet
    answer = 200;
    await flush();
    deliveries = await json("GET", `/team/webhooks/${webhook.id}/deliveries`, s.owner);
    expect(deliveries[0]).toMatchObject({ state: "succeeded", attempts: 2, lastStatus: 200 });
    // Same event id both times, so receivers can drop duplicates.
    expect(JSON.parse(received[0]!.body).id).toBe(JSON.parse(received[1]!.body).id);

    // Resend by hand.
    received.length = 0;
    await json("POST", `/team/webhooks/${webhook.id}/deliveries/${deliveries[0].id}/retry`, s.owner);
    expect(received).toHaveLength(1);

    // Test event, events not asked for, and switching off.
    received.length = 0;
    const ping = await json("POST", `/team/webhooks/${webhook.id}/test`, s.owner);
    expect(ping).toMatchObject({ event: "ping", state: "succeeded" });
    await json("POST", `/rooms/${s.roomId}/survey/status`, s.owner, { status: "submitted" }); // an old app's submit of an unchanged sketch: no new version, no event
    await json("PATCH", `/team/webhooks/${webhook.id}`, s.owner, { active: false });
    const now = await json("GET", `/rooms/${s.roomId}`, s.owner);
    await json("PUT", `/rooms/${s.roomId}/survey`, s.owner, { baseVersion: now.surveyVersion, survey: { areas: [{ id: "a2", name: "Floor", kind: "floor" }] } });
    await json("POST", `/rooms/${s.roomId}/options`, s.owner, { name: "Option C" });
    await flush();
    expect(received.map((r) => JSON.parse(r.body).type)).toEqual(["ping"]);
    const actions = (await json("GET", "/team/audit", s.owner)).events.map((e: { action: string }) => e.action);
    expect(actions).toContain("team.webhook_updated");

    // A new secret, then delete.
    const rotated = await json("POST", `/team/webhooks/${webhook.id}/secret`, s.owner);
    expect(rotated.secret).toMatch(/^whsec_/);
    expect(rotated.secret).not.toBe(secret);
    expect((await req("DELETE", `/team/webhooks/${webhook.id}`, s.member)).status).toBe(403);
    await json("DELETE", `/team/webhooks/${webhook.id}`, s.owner);
    expect((await json("GET", "/team/webhooks", s.owner)).webhooks).toEqual([]);
  });

  it("tells a team's endpoint about client approvals, and other teams' endpoints nothing", async () => {
    const s = await studio("client");
    const other = await studio("client-other");
    await json("POST", "/team/webhooks", s.owner, { url: "https://mine.test/h", events: ["flowmap.approved", "flowmap.changes_requested"] });
    await json("POST", "/team/webhooks", other.owner, { url: "https://theirs.test/h", events: ["*"] });
    received.length = 0;
    const link = await json("POST", `/options/${s.optionId}/approval-links`, s.owner, {});
    await json("POST", `/review/${link.token}/decision`, null, { decision: "approved", name: "Dana", email: "dana@client.test" });
    await sender.kick();
    expect(received.map((r) => r.url)).toEqual(["https://mine.test/h"]);
    expect(JSON.parse(received[0]!.body)).toMatchObject({ type: "flowmap.approved", data: { actor: { name: "Dana", email: "dana@client.test" }, flowmap: { status: "approved" } } });
  });
});
