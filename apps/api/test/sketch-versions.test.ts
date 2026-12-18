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
  it("freezes a version on submit; flowmaps record theirs and never change", async () => {
    const t = await signUp("versions@acme.test");
    const p = await json("POST", "/projects", t, { name: "Studio West" });
    let room = await json("POST", `/projects/${p.id}/rooms`, t, { name: "Boardroom" });
    expect(room.sketchRev).toBe(0);

    // A flowmap from a sketch that was never submitted is based on no version.
    const early = await json("POST", `/rooms/${room.id}/options`, t, { name: "Early" });
    expect(early.basedOnRev).toBeNull();

    // Draw, submit: v1.
    room = await json("PUT", `/rooms/${room.id}/survey`, t, { baseVersion: room.surveyVersion, survey: { areas: [area("a1", "North wall")] } });
    room = await json("POST", `/rooms/${room.id}/survey/status`, t, { status: "submitted" });
    expect(room.sketchRev).toBe(1);
    const a = await json("POST", `/rooms/${room.id}/options`, t, { name: "Option A" });
    expect(a.basedOnRev).toBe(1);
    expect(a.design.areas.map((x: { name: string }) => x.name)).toEqual(["North wall"]);

    // Reopen, edit the draft: new flowmaps still start from v1, not the draft.
    room = await json("POST", `/rooms/${room.id}/survey/status`, t, { status: "surveying" });
    room = await json("PUT", `/rooms/${room.id}/survey`, t, {
      baseVersion: room.surveyVersion,
      survey: { areas: [area("a1", "North wall"), area("a2", "Ceiling")] },
    });
    const b = await json("POST", `/rooms/${room.id}/options`, t, { name: "Option B" });
    expect(b).toMatchObject({ basedOnRev: 1 });
    expect(b.design.areas).toHaveLength(1);

    // Submit again: v2. Option A is untouched and its site shows both versions.
    room = await json("POST", `/rooms/${room.id}/survey/status`, t, { status: "submitted" });
    expect(room.sketchRev).toBe(2);
    const site = await json("GET", `/options/${a.id}/site`, t);
    expect(site).toMatchObject({ basedOnRev: 1, latestRev: 2, draft: null, sketchName: room.sketchName });
    expect(site.base.survey.areas).toHaveLength(1);
    expect(site.latest.survey.areas).toHaveLength(2);
    expect((await json("GET", `/options/${a.id}`, t)).design.areas).toHaveLength(1);

    // Editing a submitted sketch puts it back to draft; submitting again makes v3.
    room = await json("PUT", `/rooms/${room.id}/survey`, t, {
      baseVersion: room.surveyVersion,
      survey: { areas: [area("a1", "North wall"), area("a2", "Ceiling"), area("a3", "Floor")] },
    });
    expect(room).toMatchObject({ surveyStatus: "surveying", sketchRev: 2 });
    room = await json("POST", `/rooms/${room.id}/survey/status`, t, { status: "submitted" });
    expect(room.sketchRev).toBe(3);
    // Saving it unchanged keeps it submitted.
    room = await json("PUT", `/rooms/${room.id}/survey`, t, { baseVersion: room.surveyVersion, survey: (await json("GET", `/rooms/${room.id}`, t)).survey });
    expect(room.surveyStatus).toBe("submitted");

    // Reopening and resubmitting without a change makes no new version.
    await json("POST", `/rooms/${room.id}/survey/status`, t, { status: "surveying" });
    room = await json("POST", `/rooms/${room.id}/survey/status`, t, { status: "submitted" });
    expect(room.sketchRev).toBe(3);

    // Marking it reviewed moves the flowmap to v3 without touching its design.
    const reviewed = await json("POST", `/options/${a.id}/reviewed`, t, { rev: 3 });
    expect(reviewed).toMatchObject({ basedOnRev: 3 });
    expect(reviewed.design.areas).toHaveLength(1);
    expect((await req("POST", `/options/${a.id}/reviewed`, t, { rev: 9 })).status).toBe(404);

    // The early flowmap shows the draft-era sketch as missing and the latest version.
    expect(await json("GET", `/options/${early.id}/site`, t)).toMatchObject({ basedOnRev: null, latestRev: 3, base: null });

    // Copies keep the versions.
    const copy = await json("POST", `/rooms/${room.id}/duplicate`, t);
    expect(copy.sketchRev).toBe(3);
    const tree = await json("GET", `/projects/${p.id}`, t);
    const copied = tree.rooms.find((r: { id: string }) => r.id === copy.id).options.find((o: { name: string }) => o.name === "Option A");
    expect((await json("GET", `/options/${copied.id}/site`, t)).base.rev).toBe(3);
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
