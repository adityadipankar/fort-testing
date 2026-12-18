import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { openDb, seed, type DbHandle } from "@signal/db";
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

/** A project with one room and two flowmaps. */
async function project(token: string) {
  const p = await json("POST", "/projects", token, { name: "Studio" });
  const room = await json("POST", `/projects/${p.id}/rooms`, token, { name: "Boardroom", code: "BR-1" });
  const a = await json("POST", `/rooms/${room.id}/options`, token, { name: "Option A" });
  const b = await json("POST", `/rooms/${room.id}/options`, token, { name: "Option B" });
  return { projectId: p.id as string, roomId: room.id as string, a: a.id as string, b: b.id as string };
}

describe("dashboard: recent files and favorites", () => {
  it("lists files the person opened, newest first, and what they starred", async () => {
    const token = await signUp("recent@acme.test");
    const { projectId, roomId, a, b } = await project(token);
    expect(await json("GET", "/me/files", token)).toEqual({ recent: [], favorites: [], starredProjects: [] });

    await req("POST", `/options/${a}/opened`, token);
    await new Promise((r) => setTimeout(r, 5));
    await req("POST", `/rooms/${roomId}/opened`, token);
    await new Promise((r) => setTimeout(r, 5));
    await req("POST", `/options/${b}/opened`, token);
    let files = await json("GET", "/me/files", token);
    expect(files.recent.map((f: { kind: string; id: string }) => `${f.kind}:${f.id}`)).toEqual([`option:${b}`, `survey:${roomId}`, `option:${a}`]);
    expect(files.recent[1]).toMatchObject({ name: "Site survey", projectId, projectName: "Studio", roomName: "Boardroom", roomCode: "BR-1", starred: false });

    // Opening again moves it to the top.
    await req("POST", `/options/${a}/opened`, token);
    files = await json("GET", "/me/files", token);
    expect(files.recent[0].id).toBe(a);

    // Stars
    expect((await req("PUT", `/options/${b}/star`, token, { starred: true })).status).toBe(200);
    await req("PUT", `/projects/${projectId}/star`, token, { starred: true });
    files = await json("GET", "/me/files", token);
    expect(files.favorites.map((f: { id: string }) => f.id)).toEqual([b]);
    expect(files.starredProjects).toEqual([projectId]);
    expect(files.recent.find((f: { id: string }) => f.id === b).starred).toBe(true);
    await req("PUT", `/options/${b}/star`, token, { starred: false });
    files = await json("GET", "/me/files", token);
    expect(files.favorites).toEqual([]);
    expect(files.recent).toHaveLength(3);
  });

  it("is private to each person and refuses other teams' files", async () => {
    const owner = await signUp("owner@acme.test");
    const { a } = await project(owner);
    await req("POST", `/options/${a}/opened`, owner);
    const stranger = await signUp("stranger@other.test");
    expect((await req("POST", `/options/${a}/opened`, stranger)).status).toBe(404);
    expect((await req("PUT", `/options/${a}/star`, stranger, { starred: true })).status).toBe(404);
    expect((await json("GET", "/me/files", stranger)).recent).toEqual([]);
  });

});
