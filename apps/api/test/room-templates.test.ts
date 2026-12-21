import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { openDb, requestEmailVerification, seed, type DbHandle } from "@signal/db";
import { createApp } from "../src/app";

let h: DbHandle;
let app: ReturnType<typeof createApp>;
beforeAll(async () => {
  h = await openDb();
  await seed(h.db);
  app = createApp(h.db, { media: false, mailer: false, sampleProject: false });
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

const survey = {
  sketch: {
    shapes: [],
    fixtures: [],
    annotations: [],
    background: { key: "plans/p/plan.png", name: "Level 4.pdf", widthPx: 1000, heightPx: 800, origin: { x: 0, y: 0 }, mmPerPx: 10 },
  },
  areas: [{ id: "a1", name: "Ceiling", kind: "ceiling" }],
  objects: [
    {
      id: "o1",
      ref: "SP-01",
      name: "Speaker",
      objectType: "ceiling_speaker",
      placement: { kind: "area", areaId: "a1" },
      media: [{ id: "m1", kind: "photo", uri: "file:///photo.jpg" }],
    },
  ],
  comments: [{ id: "c1", target: { kind: "canvas", position: { x: 0, y: 0 } }, author: "Sam", text: "Check the ceiling height", createdAt: "2026-12-19T08:00:00Z" }],
};

describe("room templates", () => {
  it("saves a room's sketch and flowmaps as a team template and starts new rooms from it", async () => {
    const owner = await signUp("tpl-owner@studio.test", { teamName: "Studio" });
    const { code } = await json("POST", "/team/invites", owner, { role: "member" });
    const anna = await signUp("tpl-anna@studio.test", { inviteCode: code });
    const outsider = await signUp("tpl-out@other.test", { teamName: "Other" });

    const p1 = await json("POST", "/projects", anna, { name: "HQ" });
    const room = await json("POST", `/projects/${p1.id}/rooms`, anna, { name: "Huddle room", description: "6 seats" });
    const saved = await json("PUT", `/rooms/${room.id}/survey`, anna, { baseVersion: room.surveyVersion, survey });
    expect(saved.survey?.objects, JSON.stringify(saved).slice(0, 600)).toHaveLength(1);
    await json("POST", `/rooms/${room.id}/options`, anna, { name: "Option A" });
    await json("POST", `/rooms/${room.id}/options`, anna, { name: "Option B" });

    const res = await req("POST", `/rooms/${room.id}/template`, anna, { name: "Standard huddle" });
    expect(res.status).toBe(201);
    const t = await res.json();
    expect(t).toMatchObject({ name: "Standard huddle", description: "6 seats", areaCount: 1, objectCount: 1, flowmaps: ["Option A", "Option B"], createdByName: "tpl-anna" });

    // The whole team sees it; another team doesn't.
    expect((await json("GET", "/templates", owner)).map((x: { id: string }) => x.id)).toEqual([t.id]);
    expect(await json("GET", "/templates", outsider)).toEqual([]);

    // A new room in another project of the team.
    const p2 = await json("POST", "/projects", owner, { name: "Branch office" });
    const made = await req("POST", `/projects/${p2.id}/rooms/from-template`, owner, { templateId: t.id, name: "Huddle 2.01" });
    expect(made.status).toBe(201);
    const newRoom = await made.json();
    expect(newRoom).toMatchObject({ name: "Huddle 2.01", description: "6 seats", surveyStatus: "surveying", sketchRev: 0, sketchName: "BO Sketch 01" });

    const tree = await json("GET", `/projects/${p2.id}`, owner);
    expect(tree.rooms[0].options.map((o: { name: string; status: string }) => [o.name, o.status])).toEqual([
      ["Option A", "mapping"],
      ["Option B", "mapping"],
    ]);
    // What belongs to the old site stays behind.
    const got = await json("GET", `/rooms/${newRoom.id}`, owner);
    expect(got.survey.objects[0]).toMatchObject({ ref: "SP-01", media: [] });
    expect(got.survey.sketch.background).toBeUndefined();
    expect(got.survey.comments).toEqual([]);
    const option = await json("GET", `/options/${tree.rooms[0].options[0].id}`, owner);
    expect(option.design.objects[0].ref).toBe("SP-01");
    // Flowmaps from a template are based on the new room's sketch as it starts (v1).
    expect(option.basedOnRev).toBe(1);

    // Without a name, the room takes the template's.
    const plain = await json("POST", `/projects/${p2.id}/rooms/from-template`, owner, { templateId: t.id });
    expect(plain.name).toBe("Standard huddle");

    // "Add from template" in a flowmap reads the template's first flowmap, or a starter's.
    expect((await json("GET", `/templates/${t.id}/design`, owner)).objects[0].ref).toBe("SP-01");
    expect((await json("GET", "/templates/starter:meeting-room/design", owner)).racks.length).toBeGreaterThan(0);
    expect((await req("GET", `/templates/${t.id}/design`, outsider)).status).toBe(404);

    // Another team can neither use nor delete it.
    const op = await json("POST", "/projects", outsider, { name: "X" });
    expect((await req("POST", `/projects/${op.id}/rooms/from-template`, outsider, { templateId: t.id })).status).toBe(404);
    expect((await req("DELETE", `/templates/${t.id}`, outsider)).status).toBe(404);

    // Renaming works for the team; the audit log records saving and using it.
    expect((await json("PATCH", `/templates/${t.id}`, owner, { name: "Huddle (6)" })).name).toBe("Huddle (6)");
    const audit = (await json("GET", "/team/audit", owner)).events as { action: string; details: Record<string, unknown> }[];
    expect(audit.find((e) => e.action === "team.template_saved")?.details).toMatchObject({ fromRoom: "Huddle room" });
    expect(audit.some((e) => e.action === "sketch.created" && e.details.fromTemplate === "Standard huddle")).toBe(true);

    // Deleting leaves rooms made from it alone.
    expect((await req("DELETE", `/templates/${t.id}`, owner)).status).toBe(200);
    expect(await json("GET", "/templates", anna)).toEqual([]);
    expect((await json("GET", `/projects/${p2.id}`, owner)).rooms).toHaveLength(2);
  });

  it("lets only whoever saved a template, or an owner or admin, delete it", async () => {
    const owner = await signUp("del-owner@studio.test", { teamName: "Studio" });
    const join = async (who: string) => signUp(`del-${who}@studio.test`, { inviteCode: (await json("POST", "/team/invites", owner, { role: "member" })).code });
    const anna = await join("anna");
    const ben = await join("ben");
    const p = await json("POST", "/projects", anna, { name: "P" });
    const room = await json("POST", `/projects/${p.id}/rooms`, anna, { name: "R" });
    const t = await json("POST", `/rooms/${room.id}/template`, anna, { name: "T" });
    expect((await req("DELETE", `/templates/${t.id}`, ben)).status).toBe(403);
    expect((await req("DELETE", `/templates/${t.id}`, anna)).status).toBe(200);
  });

  it("needs edit access to the room to save it as a template", async () => {
    const owner = await signUp("view-owner@studio.test", { teamName: "Studio" });
    const viewer = await signUp("view-guest@else.test", { teamName: "Else" });
    const p = await json("POST", "/projects", owner, { name: "P" });
    const room = await json("POST", `/projects/${p.id}/rooms`, owner, { name: "R" });
    const me = await json("GET", "/auth/me", viewer);
    const v = await requestEmailVerification(h.db, me.user.id);
    await app.request("/auth/verify", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token: v!.token }) });
    await json("POST", `/projects/${p.id}/share/invites`, owner, { emails: ["view-guest@else.test"], role: "view" });
    expect((await req("POST", `/rooms/${room.id}/template`, viewer, { name: "T" })).status).toBe(403);
  });
});
