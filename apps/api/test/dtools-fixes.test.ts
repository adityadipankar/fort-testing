import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { assignCableIds, lockIds, sampleDesign, type RoomDesign } from "@signal/core";
import { openDb, schema, seed, type DbHandle } from "@signal/db";
import { createApp } from "../src/app";

let h: DbHandle;
let app: ReturnType<typeof createApp>;
beforeAll(async () => {
  h = await openDb();
  await seed(h.db);
  app = createApp(h.db, { media: false, mailer: false });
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
  const p = await json("POST", "/projects", owner, { name: "Hotel", client: "Acme" });
  const room = await json("POST", `/projects/${p.id}/rooms`, owner, { name: "Ballroom" });
  const opt = await json("POST", `/rooms/${room.id}/options`, owner, { name: "Option A" });
  return { owner, projectId: p.id as string, roomId: room.id as string, optionId: opt.id as string };
}

async function save(token: string, optionId: string, design: RoomDesign) {
  const o = await json("GET", `/options/${optionId}`, token);
  const res = await req("PUT", `/options/${optionId}/design`, token, { baseVersion: o.version, design });
  expect(res.status).toBe(200);
  return (await res.json()).design as RoomDesign;
}

describe("locked cable and device IDs", () => {
  it("the server keeps locked IDs, retires deleted ones and keeps the lock from older apps", async () => {
    const s = await studio("idlock");
    const d = lockIds(assignCableIds(sampleDesign()), "test");
    await save(s.owner, s.optionId, d);
    const o = d.objects[0]!;
    const c = d.connections[0]!;
    // Retyped IDs are put back; a deleted cable's ID is retired.
    const gone = d.connections[1]!;
    const tried: RoomDesign = {
      ...d,
      objects: d.objects.map((x) => (x.id === o.id ? { ...x, ref: "ZZ-01" } : x)),
      connections: d.connections.filter((x) => x.id !== gone.id).map((x) => (x.id === c.id ? { ...x, cable: { ...x.cable, tag: "MINE" } } : x)),
    };
    const saved = await save(s.owner, s.optionId, tried);
    expect(saved.objects.find((x) => x.id === o.id)!.ref).toBe(o.ref);
    expect(saved.connections.find((x) => x.id === c.id)!.cable.tag).toBe(c.cable.tag);
    expect(saved.idLock!.retired).toContainEqual({ id: gone.cable.tag, item: gone.id });
    // An app that doesn't know the lock can't drop it.
    const { idLock: _l, ...older } = saved;
    expect((await save(s.owner, s.optionId, older as RoomDesign)).idLock).toMatchObject({ by: "test" });
    // Unlocking is allowed.
    expect((await save(s.owner, s.optionId, { ...saved, idLock: null })).idLock).toBeNull();
  });

  it("keeps revision tables an older app drops", async () => {
    const s = await studio("revs");
    const revisions = [{ id: "r1", rev: "A", date: "2026-12-21", description: "Issued", by: "Asha" }];
    await save(s.owner, s.optionId, { ...sampleDesign(), revisions });
    const { revisions: _r, ...older } = await save(s.owner, s.optionId, { ...sampleDesign(), revisions });
    expect((await save(s.owner, s.optionId, older as RoomDesign)).revisions).toEqual(revisions);
  });
});

describe("library: discontinued and merging duplicates", () => {
  it("saves the discontinued flag, merges duplicates into one and logs it", async () => {
    const s = await studio("libmerge");
    const other = await studio("libmerge2");
    const a = { id: "lib_a", brand: "Shure", model: "MXA920", name: "Ceiling mic", category: "microphone", sku: "", unitPrice: { amount: 500000, currency: "USD" }, priceUpdatedAt: "2026-01-01T00:00:00.000Z", priceSource: "Old list" };
    const b = { id: "lib_b", brand: "SHURE", model: "MXA 920", name: "Mic", category: "microphone", sku: "MXA920W-S", powerW: 12, unitPrice: { amount: 520000, currency: "USD" }, priceUpdatedAt: "2026-11-01T00:00:00.000Z", priceSource: "Midwich" };
    expect((await req("PUT", "/library/lib_a", s.owner, a)).status).toBe(200);
    expect((await req("PUT", "/library/lib_b", s.owner, { ...b, discontinued: true })).status).toBe(200);
    expect((await json("GET", "/library", s.owner)).find((p: { id: string }) => p.id === "lib_b").discontinued).toBe(true);

    // Not across teams, and not with nothing to merge.
    expect((await req("POST", "/library/merge", other.owner, { keepId: "lib_a", ids: ["lib_b"] })).status).toBe(404);
    expect((await req("POST", "/library/merge", s.owner, { keepId: "lib_a", ids: ["lib_a"] })).status).toBe(400);

    const merged = await json("POST", "/library/merge", s.owner, { keepId: "lib_a", ids: ["lib_b"] });
    expect(merged).toMatchObject({ id: "lib_a", brand: "Shure", sku: "MXA920W-S", powerW: 12, priceSource: "Midwich", unitPrice: { amount: 520000 } });
    expect(merged.discontinued).toBeUndefined();
    expect((await json("GET", "/library", s.owner)).map((p: { id: string }) => p.id)).toEqual(["lib_a"]);
    const line = (await json("GET", "/team/audit", s.owner)).events.find((e: { action: string }) => e.action === "team.library_merged");
    expect(line).toMatchObject({ target: { name: "Shure MXA920" }, details: { merged: 1 } });
  });
});

describe("MCP server", () => {
  const rpc = (key: string | null, body: unknown) => req("POST", "/mcp", key, body);
  it("needs a team API key and answers the MCP handshake and read-only tools", async () => {
    const s = await studio("mcp");
    const { key } = await json("POST", "/team/api-keys", s.owner, { name: "Claude" });
    await save(s.owner, s.optionId, assignCableIds(sampleDesign()));

    const denied = await rpc(null, { jsonrpc: "2.0", id: 1, method: "initialize", params: {} });
    expect(denied.status).toBe(401);
    expect(denied.headers.get("WWW-Authenticate")).toContain("Bearer");
    expect((await req("GET", "/mcp", key)).status).toBe(405);

    const init = await (await rpc(key, { jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "test", version: "1" } } })).json();
    expect(init.result).toMatchObject({ protocolVersion: "2025-06-18", capabilities: { tools: {} }, serverInfo: { name: "rigg" } });
    expect((await rpc(key, { jsonrpc: "2.0", method: "notifications/initialized" })).status).toBe(202);

    const listed = await (await rpc(key, { jsonrpc: "2.0", id: 2, method: "tools/list" })).json();
    const names = listed.result.tools.map((t: { name: string }) => t.name);
    expect(names).toEqual(["list_projects", "get_project", "get_sketch", "get_flowmap", "get_bom", "get_cable_schedule", "search_library", "list_device_types"]);
    expect(listed.result.tools.every((t: { annotations: { readOnlyHint: boolean } }) => t.annotations.readOnlyHint)).toBe(true);

    const call = async (name: string, args: Record<string, unknown> = {}) => (await (await rpc(key, { jsonrpc: "2.0", id: 3, method: "tools/call", params: { name, arguments: args } })).json()).result;
    const projects = await call("list_projects");
    expect(projects.isError).toBe(false);
    expect(projects.structuredContent.data.map((p: { id: string }) => p.id)).toContain(s.projectId);
    expect(JSON.parse(projects.content[0].text)).toEqual(projects.structuredContent);
    for (const p of projects.structuredContent.data) expect(Object.keys(p.owner ?? { name: "" })).toEqual(["name"]);
    expect((await call("get_project", { project_id: s.projectId })).structuredContent.rooms[0].flowmaps[0].id).toBe(s.optionId);
    expect((await call("get_bom", { flowmap_id: s.optionId })).structuredContent.lines.length).toBeGreaterThan(0);

    // Nothing has a cost, so there is no margin to report. Team currency and taxes count, as in RiggStudio.
    const plain = (await call("get_bom", { flowmap_id: s.optionId })).structuredContent;
    expect(plain).toMatchObject({ cost: null, margin: null, marginPercent: null, taxes: [], subtotal: { currency: "USD" } });
    expect(plain.uncosted).toBe(plain.lines.length);
    await json("PATCH", "/team/settings", s.owner, { currency: "INR", exchangeRates: { USD: 80 }, taxRates: [{ id: "gst", name: "GST", percent: 18, default: true }] });
    const taxed = (await call("get_bom", { flowmap_id: s.optionId })).structuredContent;
    expect(taxed.subtotal.currency).toBe("INR");
    expect(taxed.taxes).toMatchObject([{ name: "GST", percent: 18 }]);
    expect(taxed.grandTotal.amount).toBe(taxed.subtotal.amount + taxed.taxes[0].amount.amount);
    expect((await json("GET", `/v1/flowmaps/${s.optionId}/bom`, key)).grandTotal).toEqual(taxed.grandTotal);
    const cables = (await call("get_cable_schedule", { flowmap_id: s.optionId })).structuredContent;
    expect(cables.cables[0].id).toMatch(/^C-\d{3}$/);

    // A flowmap comes as names and references; the whole document only when asked for.
    const design = sampleDesign();
    const short = (await call("get_flowmap", { flowmap_id: s.optionId })).structuredContent;
    expect(short.design).toBeUndefined();
    expect(short.devices.map((d: { ref: string }) => d.ref)).toEqual(design.objects.map((o) => o.ref));
    expect(short.connections.length).toBe(design.connections.length);
    expect(short.connections[0]).toMatchObject({ cable: expect.stringMatching(/^C-\d{3}$/), from: expect.any(String), to: expect.any(String), signal: expect.any(String) });
    const full = (await call("get_flowmap", { flowmap_id: s.optionId, detail: "full" })).structuredContent;
    expect(full.design.objects.length).toBe(design.objects.length);
    expect(JSON.stringify(short).length).toBeLessThan(JSON.stringify(full).length / 2);
    expect((await call("get_flowmap", { flowmap_id: s.optionId, detail: "tiny" })).isError).toBe(true);

    // What Claude's directory asks of every tool.
    for (const t of listed.result.tools) {
      expect(t.title, t.name).toBeTruthy();
      expect(t.name.length, t.name).toBeLessThanOrEqual(64);
      expect(t.annotations, t.name).toMatchObject({ title: t.title, readOnlyHint: true, destructiveHint: false });
    }

    // Every answer has what its tool says it has: apps check the answer against outputSchema.
    const roomId = (await call("get_project", { project_id: s.projectId })).structuredContent.rooms[0].id;
    const samples: Record<string, unknown> = { get_project: { project_id: s.projectId }, get_sketch: { room_id: roomId }, get_flowmap: { flowmap_id: s.optionId }, get_bom: { flowmap_id: s.optionId }, get_cable_schedule: { flowmap_id: s.optionId } };
    const typeOf = (v: unknown) => (v === null ? "null" : Array.isArray(v) ? "array" : Number.isInteger(v) ? "integer" : typeof v);
    for (const t of listed.result.tools) {
      const out = (await call(t.name, (samples[t.name] ?? {}) as Record<string, unknown>)).structuredContent;
      for (const [k, p] of Object.entries(t.outputSchema.properties as Record<string, { type: string | string[] }>)) expect([p.type].flat(), `${t.name}.${k}`).toContain(typeOf(out[k]));
    }

    // Another team's flowmap, bad arguments and unknown tools are errors the assistant can read.
    const other = await studio("mcp-other");
    const theirs = await call("get_flowmap", { flowmap_id: other.optionId });
    expect(theirs).toMatchObject({ isError: true, content: [{ text: "Flowmap not found" }] });
    expect((await call("get_project", {})).isError).toBe(true);
    const unknown = await (await rpc(key, { jsonrpc: "2.0", id: 4, method: "tools/call", params: { name: "delete_project", arguments: {} } })).json();
    expect(unknown.error.code).toBe(-32602);
    const nope = await (await rpc(key, { jsonrpc: "2.0", id: 5, method: "resources/list" })).json();
    expect(nope.error.code).toBe(-32601);

    // A fault on our side is an answer the assistant can pass on, not a bare "Internal error".
    const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
    await h.db.update(schema.roomOptions).set({ design: {} as RoomDesign });
    const broken = await call("get_flowmap", { flowmap_id: s.optionId });
    expect(broken).toMatchObject({ isError: true, content: [{ text: expect.stringContaining("Try again in a minute") }] });
    expect(quiet).toHaveBeenCalled();
    quiet.mockRestore();
  });
});
