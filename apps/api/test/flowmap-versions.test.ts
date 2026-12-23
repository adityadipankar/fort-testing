import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { openDb, seed, type DbHandle } from "@signal/db";
import { createApp } from "../src/app";
import type { LiveHub } from "../src/live";

let h: DbHandle;
let app: ReturnType<typeof createApp>;
const pushed: { version: number; except: string | null }[] = [];
beforeAll(async () => {
  h = await openDb();
  await seed(h.db);
  const live = { broadcast: (_id: string, m: { version: number }, except: string | null = null) => void pushed.push({ version: m.version, except }) } as unknown as LiveHub;
  app = createApp(h.db, { media: false, live });
});
afterAll(() => h.close());

const req = (method: string, path: string, token: string, body?: unknown) =>
  app.request(path, {
    method,
    headers: { Authorization: `Bearer ${token}`, ...(body === undefined ? {} : { "Content-Type": "application/json" }) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
const json = async (method: string, path: string, token: string, body?: unknown) => (await req(method, path, token, body)).json();

async function signUp(email: string) {
  const res = await app.request("/auth/signup", {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-forwarded-for": email },
    body: JSON.stringify({ email, password: "plum kettle orbit 42", name: email.split("@")[0], client: "app", teamName: "Studio" }),
  });
  return ((await res.json()) as { token: string }).token;
}
async function flowmap(who: string) {
  const t = await signUp(`${who}@studio.test`);
  const p = await json("POST", "/projects", t, { name: "Hotel" });
  const room = await json("POST", `/projects/${p.id}/rooms`, t, { name: "Ballroom" });
  const o = await json("POST", `/rooms/${room.id}/options`, t, { name: "Main" });
  /** Save the map with these areas. */
  const save = async (...areas: string[]) => {
    const cur = await json("GET", `/options/${o.id}`, t);
    const res = await req("PUT", `/options/${o.id}/design`, t, { baseVersion: cur.version, design: { ...cur.design, areas: areas.map((name) => ({ id: `ar_${name}`, name, kind: "wall", notes: "" })) } });
    expect(res.status).toBe(200);
    return res.json();
  };
  const versions = async () => (await json("GET", `/options/${o.id}/versions`, t)).versions as { id: string; name: string; reason: string; version: number; editedBy: string; design?: unknown }[];
  const areas = async (id = o.id as string) => ((await json("GET", `/options/${id}`, t)).design.areas as { name: string }[]).map((a) => a.name);
  return { t, projectId: p.id as string, id: o.id as string, save, versions, areas };
}

describe("flowmap version history", () => {
  it("keeps the first state, then one per half hour or break, not one per save", async () => {
    const f = await flowmap("auto");
    expect(await f.versions()).toEqual([]);
    await f.save("A");
    await f.save("A", "B");
    expect(await f.versions()).toMatchObject([{ version: 1, reason: "auto", name: "" }]);
    vi.useFakeTimers({ toFake: ["Date"], now: Date.now() + 45 * 60_000 });
    await f.save("A", "B", "C");
    await f.save("A", "B", "C", "D");
    vi.useRealTimers();
    // How the last session left it, by whoever saved it.
    const list = await f.versions();
    expect(list.map((v) => v.version)).toEqual([3, 1]);
    expect(list[0]).toMatchObject({ editedBy: "auto" });
    expect(list[0]!.design).toBeUndefined();
    const full = await json("GET", `/options/${f.id}/versions/${list[0]!.id}`, f.t);
    expect(full.design.areas.map((a: { name: string }) => a.name)).toEqual(["A", "B"]);
  });

  it("saves the current version with a name, and names, renames and clears an older one", async () => {
    const f = await flowmap("names");
    await f.save("A");
    const v = await json("POST", `/options/${f.id}/versions`, f.t, { name: " Before client review ", description: "Two screens" });
    expect(v).toMatchObject({ name: "Before client review", description: "Two screens", reason: "saved", version: 2 });
    // The same save under a second name is a version of its own.
    await json("POST", `/options/${f.id}/versions`, f.t, { name: "Again" });
    expect((await f.versions()).map((x) => x.name)).toEqual(["Again", "Before client review", ""]);
    const old = (await f.versions())[2]!;
    expect(await json("PATCH", `/options/${f.id}/versions/${old.id}`, f.t, { name: "Start" })).toMatchObject({ name: "Start", version: 1 });
    expect(await json("PATCH", `/options/${f.id}/versions/${old.id}`, f.t, { name: "", description: "" })).toMatchObject({ name: "" });
    expect((await req("POST", `/options/${f.id}/versions`, f.t, { name: "  " })).status).toBe(400);
    const { events } = await json("GET", `/options/${f.id}/history`, f.t);
    expect(events.filter((e: { action: string }) => e.action === "flowmap.version_named")).toHaveLength(3);
  });

  it("restores as a new save, keeping the state before it, comments, revisions and the BOM file", async () => {
    const f = await flowmap("restore");
    await f.save("A");
    const good = await json("POST", `/options/${f.id}/versions`, f.t, { name: "Good" });
    const cur = await f.save("A", "B");
    const comments = [{ id: "cm1", author: "Me", text: "Keep me", createdAt: new Date().toISOString(), target: { kind: "canvas", position: { x: 0, y: 0 } }, resolved: false }];
    const bom = { name: "Main BOM", createdAt: new Date().toISOString() };
    const res = await req("PUT", `/options/${f.id}/design`, f.t, { baseVersion: cur.version, design: { ...cur.design, comments, bom } });
    expect(res.status).toBe(200);
    pushed.length = 0;
    const back = await json("POST", `/options/${f.id}/versions/${good.id}/restore`, f.t, { liveId: "me" });
    expect(back.version).toBe(5);
    expect(await f.areas()).toEqual(["A"]);
    expect(back.design.comments).toMatchObject([{ id: "cm1" }]);
    expect(back.design.bom).toMatchObject({ name: "Main BOM" });
    // Teammates get it live; the restorer's own editor takes the reply instead.
    expect(pushed).toEqual([{ version: 5, except: "me" }]);
    // Nothing lost: what was there can be restored in turn.
    const kept = (await f.versions()).find((v) => v.reason === "before_restore")!;
    await json("POST", `/options/${f.id}/versions/${kept.id}/restore`, f.t, {});
    expect(await f.areas()).toEqual(["A", "B"]);
  });

  it("copies a version into a new flowmap in the same room and leaves the original alone", async () => {
    const f = await flowmap("copy");
    await f.save("A");
    const v = await json("POST", `/options/${f.id}/versions`, f.t, { name: "One screen" });
    await f.save("A", "B");
    const copy = await json("POST", `/options/${f.id}/versions/${v.id}/copy`, f.t, {});
    expect(copy.name).toBe("Main (One screen)");
    expect(await f.areas(copy.id)).toEqual(["A"]);
    expect(await f.areas()).toEqual(["A", "B"]);
    expect(await json("GET", `/options/${copy.id}/versions`, f.t)).toMatchObject({ current: { editedBy: "copy" }, versions: [] });
  });

  it("keeps what is sent to the client, and won't restore over an approved flowmap", async () => {
    const f = await flowmap("sent");
    await f.save("A");
    await json("POST", `/options/${f.id}/approval-links`, f.t, {});
    const [sent] = await f.versions();
    expect(sent).toMatchObject({ reason: "sent", version: 2 });
    await req("POST", `/options/${f.id}/status`, f.t, { status: "bom_review" });
    await req("POST", `/options/${f.id}/status`, f.t, { status: "approved" });
    expect((await req("POST", `/options/${f.id}/versions/${sent!.id}/restore`, f.t, {})).status).toBe(409);
  });

  it("lets viewers look but not save, name, restore or copy, and strangers see nothing", async () => {
    const f = await flowmap("owner");
    await f.save("A");
    const v = await json("POST", `/options/${f.id}/versions`, f.t, { name: "V" });
    const viewer = await signUp("looker@elsewhere.test");
    expect((await req("GET", `/options/${f.id}/versions`, viewer)).status).toBe(404);
    await req("PUT", `/projects/${f.projectId}/share`, f.t, { generalAccess: "link", generalRole: "view" });
    expect((await req("GET", `/options/${f.id}/versions/${v.id}`, viewer)).status).toBe(200);
    for (const [m, p, b] of [["POST", "", { name: "x" }], ["PATCH", `/${v.id}`, { name: "x" }], ["POST", `/${v.id}/restore`, {}], ["POST", `/${v.id}/copy`, {}]] as const)
      expect((await req(m, `/options/${f.id}/versions${p}`, viewer, b)).status).toBe(403);
    // A version is only reachable through its own flowmap.
    const other = await flowmap("other");
    expect((await req("GET", `/options/${other.id}/versions/${v.id}`, other.t)).status).toBe(404);
  });
});
