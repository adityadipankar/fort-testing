import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { openDb, purgeTrash, seed, type DbHandle } from "@signal/db";
import { createApp } from "../src/app";

let h: DbHandle;
let app: ReturnType<typeof createApp>;
beforeAll(async () => {
  h = await openDb();
  await seed(h.db);
  app = createApp(h.db, { media: false, mailer: false });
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
    body: JSON.stringify({ email, password: "plum kettle orbit 42", name: "Sam", client: "app" }),
  });
  return ((await res.json()) as { token: string }).token;
}

async function project(token: string) {
  const p = await json("POST", "/projects", token, { name: "Studio West" });
  const room = await json("POST", `/projects/${p.id}/rooms`, token, { name: "Boardroom", code: "BR-1" });
  const a = await json("POST", `/rooms/${room.id}/options`, token, { name: "Option A" });
  return { projectId: p.id as string, roomId: room.id as string, a: a.id as string };
}

describe("card menu: rename, duplicate, trash, recent", () => {
  it("renames projects and flowmaps", async () => {
    const token = await signUp("rename@acme.test");
    const { projectId, a } = await project(token);
    expect((await json("PATCH", `/projects/${projectId}`, token, { name: "Studio East" })).name).toBe("Studio East");
    expect((await json("PATCH", `/options/${a}`, token, { name: "Lean" })).name).toBe("Lean");
    expect((await req("PATCH", `/options/${a}`, token, { name: "  " })).status).toBe(400);
  });

  it("duplicates a flowmap, a sketch and a whole project", async () => {
    const token = await signUp("copy@acme.test");
    const { projectId, roomId, a } = await project(token);
    const opt = await json("POST", `/options/${a}/duplicate`, token);
    expect(opt).toMatchObject({ name: "Option A (copy)", roomId });
    const room = await json("POST", `/rooms/${roomId}/duplicate`, token);
    expect(room).toMatchObject({ name: "Boardroom (copy)", code: "BR-1", sketchName: "SW Sketch 02", projectId });
    // A room copy brings its flowmaps.
    const roomCopy = (await json("GET", `/projects/${projectId}`, token)).rooms.find((r: { id: string }) => r.id === room.id);
    expect(roomCopy.options.map((o: { name: string }) => o.name).sort()).toEqual(["Option A", "Option A (copy)"]);
    const copy = await json("POST", `/projects/${projectId}/duplicate`, token);
    expect(copy).toMatchObject({ name: "Studio West (copy)", roomCount: 2, optionCount: 4 });
    const tree = await json("GET", `/projects/${copy.id}`, token);
    expect(tree.rooms.map((r: { name: string }) => r.name).sort()).toEqual(["Boardroom", "Boardroom (copy)"]);
  });

  it("moves things to the Trash, hides them everywhere, restores them, and purges after 30 days", async () => {
    const token = await signUp("trash@acme.test");
    const { projectId, roomId, a } = await project(token);
    await req("POST", `/options/${a}/opened`, token);
    await req("PUT", `/rooms/${roomId}/star`, token, { starred: true });

    // A flowmap on its own.
    expect((await req("POST", `/options/${a}/trash`, token)).status).toBe(200);
    expect((await json("GET", `/projects/${projectId}`, token)).rooms[0].options).toEqual([]);
    expect((await json("GET", "/me/files", token)).recent).toEqual([]);
    expect((await req("GET", `/options/${a}`, token)).status).toBe(404);
    expect(await json("GET", "/trash", token)).toMatchObject([{ kind: "option", id: a, name: "Option A", roomName: "Boardroom" }]);
    await req("POST", `/options/${a}/restore`, token);
    expect((await json("GET", `/projects/${projectId}`, token)).rooms[0].options).toHaveLength(1);
    expect(await json("GET", "/trash", token)).toEqual([]);

    // A sketch takes its room and flowmaps with it.
    await req("POST", `/rooms/${roomId}/trash`, token);
    expect((await json("GET", `/projects/${projectId}`, token)).rooms).toEqual([]);
    expect((await json("GET", "/me/files", token)).favorites).toEqual([]);
    expect(await json("GET", "/trash", token)).toMatchObject([{ kind: "survey", id: roomId, name: "Boardroom", flowmapCount: 1 }]);
    await req("POST", `/rooms/${roomId}/restore`, token);

    // A project leaves the list; what's inside it isn't listed on its own.
    await req("POST", `/options/${a}/trash`, token);
    await req("POST", `/projects/${projectId}/trash`, token);
    expect((await json("GET", "/projects", token)).map((p: { id: string }) => p.id)).not.toContain(projectId);
    expect((await req("GET", `/projects/${projectId}`, token)).status).toBe(404);
    expect((await json("GET", "/trash", token)).map((t: { kind: string }) => t.kind)).toEqual(["project"]);

    // Still there at 29 days, gone for good after 30.
    const day = 24 * 60 * 60 * 1000;
    await purgeTrash(h.db, new Date(Date.now() + 29 * day));
    expect(await json("GET", "/trash", token)).toHaveLength(1);
    await purgeTrash(h.db, new Date(Date.now() + 31 * day));
    expect(await json("GET", "/trash", token)).toEqual([]);
    expect((await req("POST", `/projects/${projectId}/restore`, token)).status).toBe(404);
  });

  it("removes a file from Recent but keeps its star", async () => {
    const token = await signUp("recent2@acme.test");
    const { a } = await project(token);
    await req("POST", `/options/${a}/opened`, token);
    await req("PUT", `/options/${a}/star`, token, { starred: true });
    expect((await req("DELETE", `/me/recent/option/${a}`, token)).status).toBe(200);
    const files = await json("GET", "/me/files", token);
    expect(files.recent).toEqual([]);
    expect(files.favorites).toHaveLength(1);
  });

  it("keeps other teams out", async () => {
    const owner = await signUp("owner@acme.test");
    const other = await signUp("other@acme.test");
    const { projectId, a } = await project(owner);
    expect((await req("POST", `/projects/${projectId}/trash`, other)).status).toBe(404);
    expect((await req("POST", `/options/${a}/duplicate`, other)).status).toBe(404);
    expect((await req("PATCH", `/projects/${projectId}`, other, { name: "Mine" })).status).toBe(404);
  });
});
