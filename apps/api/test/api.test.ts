import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { DEMO_PROJECT_ID, openDb, seed, setProjectTeam, type DbHandle } from "@signal/db";
import { createApp } from "../src/app";

let h: DbHandle;
let app: ReturnType<typeof createApp>;
let token = "";
/** Requests as the signed-in test user. */
const req = (path: string, init: RequestInit = {}) =>
  app.request(path, { ...init, headers: { ...(init.headers as Record<string, string>), Authorization: `Bearer ${token}` } });
beforeAll(async () => {
  h = await openDb();
  await seed(h.db);
  app = createApp(h.db, { sampleProject: false });
  const res = await app.request("/auth/signup", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: "asha@example.com", password: "amber tidal lantern 7", name: "Asha", teamName: "Acme AV", client: "app" }),
  });
  const out = await res.json();
  token = out.token;
  // The seeded demo project has no team; give it to the test team.
  await setProjectTeam(h.db, DEMO_PROJECT_ID, out.session.team.id);
});
afterAll(() => h.close());

const json = (method: string, body: unknown) => ({
  method,
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body),
});

describe("api", () => {
  it("serves the catalog", async () => {
    const res = await req("/catalog/products?category=display");
    expect(res.status).toBe(200);
    const list = await res.json();
    expect(list.map((p: { brand: string }) => p.brand)).toContain("NEC");
    expect((await req("/catalog/products?category=toaster")).status).toBe(400);
    expect((await (await req("/catalog/object-types")).json()).length).toBeGreaterThan(10);
  });

  it("creates a project and room, syncs the survey, then derives an option", async () => {
    const project = await (await req("/projects", json("POST", { name: "Mumbai Office" }))).json();
    const room = await (
      await req(`/projects/${project.id}/rooms`, json("POST", { name: "Board Room", surveyedBy: "Asha" }))
    ).json();
    expect(room.surveyStatus).toBe("surveying");

    const survey = {
      areas: [{ id: "a1", name: "East Wall", kind: "wall" }],
      objects: [{ id: "o1", ref: "WO-01", name: "Display", objectType: "wall_object", placement: { kind: "area", areaId: "a1" } }],
    };
    const savedSurvey = await req(`/rooms/${room.id}/survey`, json("PUT", { baseVersion: 1, survey }));
    expect(savedSurvey.status).toBe(200);
    expect((await savedSurvey.json()).surveyVersion).toBe(2);
    expect(await (await req(`/rooms/${room.id}/version`)).json()).toEqual({ surveyVersion: 2 });
    const stamp = (await (await req(`/projects/${project.id}/stamp`)).json()).stamp;
    expect(typeof stamp).toBe("string");
    await req(`/rooms/${room.id}/survey`, json("PUT", { baseVersion: 2, survey }));
    expect((await (await req(`/projects/${project.id}/stamp`)).json()).stamp).not.toBe(stamp);
    expect(await (await req(`/rooms/${room.id}/version`)).json()).toEqual({ surveyVersion: 3 });
    const stale = await req(`/rooms/${room.id}/survey`, json("PUT", { baseVersion: 1, survey }));
    expect(stale.status).toBe(409);
    const submitted = await req(`/rooms/${room.id}/survey/status`, json("POST", { status: "submitted" }));
    expect((await submitted.json()).surveyStatus).toBe("submitted");

    const optRes = await req(`/rooms/${room.id}/options`, json("POST", { name: "Option A" }));
    expect(optRes.status).toBe(201);
    const option = await optRes.json();
    expect(option.version).toBe(1);
    expect(option.status).toBe("mapping");
    expect(option.design.objects[0].ref).toBe("WO-01");

    const design = { ...option.design, areas: [...option.design.areas, { id: "a2", name: "Ceiling", kind: "ceiling" }] };
    const saved = await req(`/options/${option.id}/design`, json("PUT", { baseVersion: 1, design }));
    expect(saved.status).toBe(200);
    expect((await saved.json()).version).toBe(2);

    const staleDesign = await req(`/options/${option.id}/design`, json("PUT", { baseVersion: 1, design }));
    expect(staleDesign.status).toBe(409);
    expect((await staleDesign.json()).currentVersion).toBe(2);

    const tree = await (await req(`/projects/${project.id}`)).json();
    expect(tree.rooms[0].objectCount).toBe(1);
    expect(tree.rooms[0].options[0].version).toBe(2);
  });

  it("rejects invalid designs", async () => {
    const bad = { baseVersion: 1, design: { objects: [{ id: "x" }] } };
    const res = await req("/options/opt_cr402_b/design", json("PUT", bad));
    expect(res.status).toBe(400);
  });

  it("moves through the workflow", async () => {
    const bad = await req("/options/opt_cr402_b/status", json("POST", { status: "approved" }));
    expect(bad.status).toBe(422);
    const ok = await req("/options/opt_cr402_b/status", json("POST", { status: "bom_review" }));
    expect((await ok.json()).status).toBe("bom_review");
  });

  it("derives the BOM and issues for the demo room", async () => {
    const bom = await (await req("/options/opt_cr402_a/bom")).json();
    expect(bom.lines.length).toBeGreaterThan(10);
    expect(bom.grandTotal.currency).toBe("USD");
    const csv = await req("/options/opt_cr402_a/bom?format=csv");
    expect(csv.headers.get("content-type")).toContain("text/csv");
    expect(await csv.text()).toMatch(/^Product,Brand/);
    const issues = await (await req("/options/opt_cr402_a/issues")).json();
    expect(issues.every((i: { severity: string }) => i.severity === "warning")).toBe(true);
  });

  it("accepts client-generated ids and rejects duplicates", async () => {
    const res = await req("/projects/prj_frankfurt_hq/rooms", json("POST", { id: "rm_offline_1", name: "Lobby" }));
    expect(res.status).toBe(201);
    expect((await res.json()).id).toBe("rm_offline_1");
    const again = await req("/projects/prj_frankfurt_hq/rooms", json("POST", { id: "rm_offline_1", name: "Lobby" }));
    expect(again.status).toBe(409);
  });

  it("renames a room without touching its survey version", async () => {
    const room = await (await req("/projects/prj_frankfurt_hq/rooms", json("POST", { name: "Old name" }))).json();
    const res = await req(`/rooms/${room.id}`, json("PATCH", { name: "  Training Room  " }));
    expect(res.status).toBe(200);
    const renamed = await res.json();
    expect(renamed.name).toBe("Training Room");
    expect(renamed.surveyVersion).toBe(room.surveyVersion);
    expect((await req(`/rooms/${room.id}`, json("PATCH", { name: "  " }))).status).toBe(400);
    expect((await req("/rooms/nope", json("PATCH", { name: "X" }))).status).toBe(404);
  });

  it("keeps a room's type: plain room by default, set on create and changed later", async () => {
    const plain = await (await req("/projects/prj_frankfurt_hq/rooms", json("POST", { name: "Lobby AV" }))).json();
    expect(plain.type).toBe("room");
    const stage = await (await req("/projects/prj_frankfurt_hq/rooms", json("POST", { name: "Main stage", type: "stage" }))).json();
    expect(stage.type).toBe("stage");
    const res = await req(`/rooms/${plain.id}`, json("PATCH", { type: "outdoor" }));
    expect(res.status).toBe(200);
    const changed = await res.json();
    expect(changed.type).toBe("outdoor");
    expect(changed.name).toBe("Lobby AV");
    expect(changed.surveyVersion).toBe(plain.surveyVersion);
    expect((await req(`/rooms/${plain.id}`, json("PATCH", { type: "spaceship" }))).status).toBe(400);
    const tree = await (await req("/projects/prj_frankfurt_hq")).json();
    expect(tree.rooms.find((r: { id: string }) => r.id === stage.id).type).toBe("stage");
    // A room made from a starter takes the starter's type; duplicating keeps it.
    const meeting = await (await req("/projects/prj_frankfurt_hq/rooms/from-template", json("POST", { templateId: "starter:meeting-room" }))).json();
    expect(meeting.type).toBe("meeting");
    const copy = await (await req(`/rooms/${stage.id}/duplicate`, json("POST", {}))).json();
    expect(copy.type).toBe("stage");
  });

  it("returns 404 for unknown records", async () => {
    expect((await req("/options/nope")).status).toBe(404);
    expect((await req("/projects/nope/rooms", json("POST", { name: "X" }))).status).toBe(404);
  });
});
