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

const area = (id: string, name: string) => ({ id, name, kind: "wall" });

describe("sketch versions", () => {
  it("keeps a version when a flowmap is started; flowmaps record theirs and never change", async () => {
    const t = await signUp("versions@acme.test");
    const p = await json("POST", "/projects", t, { name: "Studio West" });
    let room = await json("POST", `/projects/${p.id}/rooms`, t, { name: "Boardroom" });
    expect(room.sketchRev).toBe(0);

    // Starting a flowmap keeps the sketch as it is as v1, and the flowmap records it.
    room = await json("PUT", `/rooms/${room.id}/survey`, t, { baseVersion: room.surveyVersion, survey: { areas: [area("a1", "North wall")] } });
    const a = await json("POST", `/rooms/${room.id}/options`, t, { name: "Option A" });
    expect(a.basedOnRev).toBe(1);
    expect(a.design.areas.map((x: { name: string }) => x.name)).toEqual(["North wall"]);

    // Another flowmap from the unchanged sketch makes no new version.
    const b = await json("POST", `/rooms/${room.id}/options`, t, { name: "Option B" });
    expect(b.basedOnRev).toBe(1);
    expect((await json("GET", `/rooms/${room.id}`, t)).sketchRev).toBe(1);

    // Editing the sketch: Option A's site says it changed and shows the sketch as it is now.
    room = await json("PUT", `/rooms/${room.id}/survey`, t, {
      baseVersion: (await json("GET", `/rooms/${room.id}`, t)).surveyVersion,
      survey: { areas: [area("a1", "North wall"), area("a2", "Ceiling")] },
    });
    expect(room.sketchRev).toBe(1);
    let site = await json("GET", `/options/${a.id}/site`, t);
    expect(site).toMatchObject({ basedOnRev: 1, latestRev: 1, changed: true, draft: null, sketchName: room.sketchName });
    expect(site.base.survey.areas).toHaveLength(1);
    expect(site.current.areas).toHaveLength(2);
    expect((await json("GET", `/options/${a.id}`, t)).design.areas).toHaveLength(1);

    // A new flowmap from the edited sketch keeps it as v2.
    const c = await json("POST", `/rooms/${room.id}/options`, t, { name: "Option C" });
    expect(c.basedOnRev).toBe(2);
    expect(c.design.areas).toHaveLength(2);

    // Marking A reviewed moves it to the sketch as it is now (v2) without touching its design.
    const reviewed = await json("POST", `/options/${a.id}/reviewed`, t, {});
    expect(reviewed).toMatchObject({ basedOnRev: 2 });
    expect(reviewed.design.areas).toHaveLength(1);
    site = await json("GET", `/options/${a.id}/site`, t);
    expect(site).toMatchObject({ basedOnRev: 2, changed: false, current: null });
    // A named version still works; an unknown one is refused.
    expect((await json("POST", `/options/${a.id}/reviewed`, t, { rev: 1 })).basedOnRev).toBe(1);
    expect((await req("POST", `/options/${a.id}/reviewed`, t, { rev: 9 })).status).toBe(404);

    // Older Rigg Survey builds still submit: that keeps the sketch as a version too.
    room = await json("PUT", `/rooms/${room.id}/survey`, t, {
      baseVersion: (await json("GET", `/rooms/${room.id}`, t)).surveyVersion,
      survey: { areas: [area("a1", "North wall"), area("a2", "Ceiling"), area("a3", "Floor")] },
    });
    room = await json("POST", `/rooms/${room.id}/survey/status`, t, { status: "submitted" });
    expect(room.sketchRev).toBe(3);

    // Copies keep the versions.
    const copy = await json("POST", `/rooms/${room.id}/duplicate`, t);
    expect(copy.sketchRev).toBe(3);
    const tree = await json("GET", `/projects/${p.id}`, t);
    const copied = tree.rooms.find((r: { id: string }) => r.id === copy.id).options.find((o: { name: string }) => o.name === "Option C");
    expect((await json("GET", `/options/${copied.id}/site`, t)).base.rev).toBe(2);
  });

  it("moves a room with its sketch and flowmaps to another project of the team", async () => {
    const t = await signUp("mover@acme.test");
    const other = await signUp("mover-other@acme.test");
    const p1 = await json("POST", "/projects", t, { name: "One" });
    const p2 = await json("POST", "/projects", t, { name: "Two" });
    const foreign = await json("POST", "/projects", other, { name: "Theirs" });
    const room = await json("POST", `/projects/${p1.id}/rooms`, t, { name: "Lab" });
    const o = await json("POST", `/rooms/${room.id}/options`, t, { name: "A" });
    expect((await req("POST", `/rooms/${room.id}/move`, t, { projectId: foreign.id })).status).toBe(404);
    expect((await req("POST", `/rooms/${room.id}/move`, other, { projectId: foreign.id })).status).toBe(404);
    const moved = await json("POST", `/rooms/${room.id}/move`, t, { projectId: p2.id });
    expect(moved.projectId).toBe(p2.id);
    expect((await json("GET", `/projects/${p1.id}`, t)).rooms).toHaveLength(0);
    const tree = await json("GET", `/projects/${p2.id}`, t);
    expect(tree.rooms[0].options.map((x: { id: string }) => x.id)).toEqual([o.id]);
    expect((await json("GET", `/options/${o.id}/site`, t)).basedOnRev).toBe(1);    const hist = (await json("GET", `/options/${o.id}/history`, t)).events.map((e: { action: string }) => e.action);
    expect(hist).toEqual(expect.arrayContaining(["flowmap.created", "sketch.version_created", "sketch.moved"]));
    expect((await req("GET", `/options/${o.id}/history`, other)).status).toBe(404);
  });

  it("keeps other teams out of a flowmap's site", async () => {
    const owner = await signUp("site-owner@acme.test");
    const other = await signUp("site-other@acme.test");
    const p = await json("POST", "/projects", owner, { name: "Private" });
    const room = await json("POST", `/projects/${p.id}/rooms`, owner, { name: "Lab" });
    const o = await json("POST", `/rooms/${room.id}/options`, owner, { name: "A" });
    expect((await req("GET", `/options/${o.id}/site`, other)).status).toBe(404);
    expect((await req("POST", `/options/${o.id}/reviewed`, other, { rev: 1 })).status).toBe(404);
  });
});
