import type { AddressInfo } from "node:net";
import { serve } from "@hono/node-server";
import { DEMO_PROJECT_ID, openDb, seed, setProjectTeam, type DbHandle } from "@signal/db";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { WebSocket } from "ws";
import { createApp } from "../src/app";
import { LiveHub, attachLive, parseClientMessage, type ServerMessage } from "../src/live";

let h: DbHandle;
let server: ReturnType<typeof serve>;
let base = "";
let optionId = "";
const tokens: string[] = [];

const call = (token: string, method: string, path: string, body?: unknown) =>
  fetch(`${base}${path}`, {
    method,
    headers: { Authorization: `Bearer ${token}`, ...(body ? { "Content-Type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });

/** A socket that keeps every message it gets, with a way to wait for the next one of a type. */
async function connect(token: string) {
  const { ticket } = (await (await call(token, "POST", `/options/${optionId}/live`)).json()) as { ticket: string };
  const ws = new WebSocket(`${base.replace("http", "ws")}/live?ticket=${ticket}`);
  const got: ServerMessage[] = [];
  const waiters: { type: string; resolve: (m: ServerMessage) => void }[] = [];
  ws.on("message", (d) => {
    const m = JSON.parse(d.toString()) as ServerMessage;
    const w = waiters.findIndex((x) => x.type === m.type);
    if (w >= 0) waiters.splice(w, 1)[0]!.resolve(m);
    else got.push(m);
  });
  const next = <T extends ServerMessage["type"]>(type: T) =>
    new Promise<Extract<ServerMessage, { type: T }>>((resolve, reject) => {
      const i = got.findIndex((m) => m.type === type);
      if (i >= 0) return resolve(got.splice(i, 1)[0] as Extract<ServerMessage, { type: T }>);
      waiters.push({ type, resolve: resolve as (m: ServerMessage) => void });
      setTimeout(() => reject(new Error(`no ${type}`)), 2000);
    });
  await new Promise((r, j) => (ws.once("open", r), ws.once("error", j)));
  return { ws, next, got, ticket };
}

beforeAll(async () => {
  h = await openDb();
  await seed(h.db);
  const live = new LiveHub();
  const app = createApp(h.db, { live });
  server = serve({ fetch: app.fetch, port: 0 });
  attachLive(server, live);
  await new Promise((r) => server.once("listening", r));
  base = `http://localhost:${(server.address() as AddressInfo).port}`;
  let team = "";
  for (const [email, name] of [
    ["asha@example.com", "Asha"],
    ["ravi@example.com", "Ravi"],
  ]) {
    const res = await fetch(`${base}/auth/signup`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password: "amber tidal lantern 7", name, client: "app" }),
    });
    const out = (await res.json()) as { token: string; session: { team: { id: string } } };
    tokens.push(out.token);
    team ||= out.session.team.id;
  }
  // Both work on the demo project: give it to Asha's team and move Ravi there.
  await setProjectTeam(h.db, DEMO_PROJECT_ID, team);
  const invite = (await (await call(tokens[0]!, "POST", "/team/invites", { role: "member" })).json()) as { code: string };
  await call(tokens[1]!, "POST", `/auth/invites/${invite.code}/accept`);
  const tree = (await (await call(tokens[0]!, "GET", `/projects/${DEMO_PROJECT_ID}`)).json()) as { rooms: { options: { id: string }[] }[] };
  optionId = tree.rooms.flatMap((r) => r.options)[0]!.id;
});
afterAll(async () => {
  server.close();
  await h.close();
});

describe("live editing", () => {
  it("shows who is here, relays cursors and pushes saves to everyone else", async () => {
    const a = await connect(tokens[0]!);
    const hello = await a.next("welcome");
    expect(hello.peers).toEqual([]);

    const b = await connect(tokens[1]!);
    const bHello = await b.next("welcome");
    expect(bHello.peers.map((p) => p.user.name)).toEqual(["Asha"]);
    const joined = await a.next("join");
    expect(joined.peer.user.name).toBe("Ravi");
    expect(joined.peer.color).not.toBe(bHello.peers[0]!.color);

    b.ws.send(JSON.stringify({ type: "peer", cursor: { x: 120.4, y: 80 }, selection: { kind: "object", id: "ob_1" }, view: { x: 400, y: 300, w: 1200.6, h: 800 }, chat: { text: "Can we move the rack left? It blocks the door", done: false } }));
    const moved = await a.next("peer");
    expect(moved).toMatchObject({ id: joined.peer.id, cursor: { x: 120, y: 80 }, selection: { kind: "object", id: "ob_1" }, view: { x: 400, y: 300, w: 1201, h: 800 }, chat: { text: "Can we move the rack left? It ", done: false } });

    // Asha saves: Ravi gets the new version, Asha (who sent it) doesn't.
    const opt = (await (await call(tokens[0]!, "GET", `/options/${optionId}`)).json()) as { version: number; design: { areas: { name: string }[] } };
    const design = { ...opt.design, areas: opt.design.areas.map((x, i) => (i === 0 ? { ...x, name: "Renamed live" } : x)) };
    const res = await call(tokens[0]!, "PUT", `/options/${optionId}/design`, { baseVersion: opt.version, design, liveId: hello.id });
    expect(res.status).toBe(200);
    const pushed = await b.next("saved");
    expect(pushed.version).toBe(opt.version + 1);
    expect((pushed.design as typeof design).areas[0]!.name).toBe("Renamed live");
    expect(pushed.by).toBe(hello.id);
    await new Promise((r) => setTimeout(r, 100));
    expect(a.got.some((m) => m.type === "saved")).toBe(false);

    b.ws.close();
    expect((await a.next("leave")).id).toBe(joined.peer.id);
    a.ws.close();
  });

  it("refuses used, unknown and other teams' tickets", async () => {
    const a = await connect(tokens[0]!);
    const again = new WebSocket(`${base.replace("http", "ws")}/live?ticket=${a.ticket}`);
    await expect(new Promise((r, j) => (again.once("open", r), again.once("error", j)))).rejects.toThrow(/401/);
    const bogus = new WebSocket(`${base.replace("http", "ws")}/live?ticket=nope`);
    await expect(new Promise((r, j) => (bogus.once("open", r), bogus.once("error", j)))).rejects.toThrow(/401/);
    a.ws.close();

    const other = (await (
      await fetch(`${base}/auth/signup`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: "zed@example.com", password: "amber tidal lantern 7", name: "Zed", client: "app" }),
      })
    ).json()) as { token: string };
    expect((await call(other.token, "POST", `/options/${optionId}/live`)).status).toBe(404);
  });

  it("drops malformed client messages", () => {
    expect(parseClientMessage("not json")).toBeNull();
    expect(parseClientMessage(JSON.stringify({ type: "saved" }))).toBeNull();
    expect(parseClientMessage(JSON.stringify({ type: "peer", cursor: { x: "1", y: 2 }, selection: 5 }))).toEqual({ type: "peer", cursor: null, selection: null, view: null, chat: null });
  });
});
