import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { openDb, seed, type DbHandle } from "@signal/db";
import { createApp } from "../src/app";

let h: DbHandle;
let app: ReturnType<typeof createApp>;
beforeAll(async () => {
  h = await openDb();
  await seed(h.db);
  app = createApp(h.db);
});
afterAll(() => h.close());

const json = (method: string, body: unknown) => ({
  method,
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body),
});

describe("api", () => {
  it("serves the catalog", async () => {
    const res = await app.request("/catalog/products?category=display");
    expect(res.status).toBe(200);
    const list = await res.json();
    expect(list[0].brand).toBe("NEC");
    expect((await app.request("/catalog/products?category=toaster")).status).toBe(400);
    expect((await (await app.request("/catalog/object-types")).json()).length).toBeGreaterThan(10);
  });

  it("creates a project, room and option, then syncs the design", async () => {
    const project = await (await app.request("/projects", json("POST", { name: "Mumbai Office" }))).json();
    const room = await (await app.request(`/projects/${project.id}/rooms`, json("POST", { name: "Board Room" }))).json();
    const optRes = await app.request(`/rooms/${room.id}/options`, json("POST", { name: "Option A" }));
    expect(optRes.status).toBe(201);
    const option = await optRes.json();
    expect(option.version).toBe(1);
    expect(option.status).toBe("surveying");

    const design = { ...option.design, areas: [{ id: "a1", name: "East Wall", kind: "wall" }] };
    const saved = await app.request(`/options/${option.id}/design`, json("PUT", { baseVersion: 1, design }));
    expect(saved.status).toBe(200);
    expect((await saved.json()).version).toBe(2);

    const stale = await app.request(`/options/${option.id}/design`, json("PUT", { baseVersion: 1, design }));
    expect(stale.status).toBe(409);
    expect((await stale.json()).currentVersion).toBe(2);

    const tree = await (await app.request(`/projects/${project.id}`)).json();
    expect(tree.rooms[0].options[0].version).toBe(2);
  });

  it("rejects invalid designs", async () => {
    const bad = { baseVersion: 1, design: { objects: [{ id: "x" }] } };
    const res = await app.request("/options/opt_boardroom_a/design", json("PUT", bad));
    expect(res.status).toBe(400);
  });

  it("moves through the workflow", async () => {
    const bad = await app.request("/options/opt_training_a/status", json("POST", { status: "approved" }));
    expect(bad.status).toBe(422);
    const ok = await app.request("/options/opt_training_a/status", json("POST", { status: "survey_submitted" }));
    expect((await ok.json()).status).toBe("survey_submitted");
  });

  it("derives the BOM and issues for the demo room", async () => {
    const bom = await (await app.request("/options/opt_cr402_a/bom")).json();
    expect(bom.lines.length).toBeGreaterThan(10);
    expect(bom.grandTotal.currency).toBe("USD");
    const csv = await app.request("/options/opt_cr402_a/bom?format=csv");
    expect(csv.headers.get("content-type")).toContain("text/csv");
    expect(await csv.text()).toMatch(/^Product,Brand/);
    const issues = await (await app.request("/options/opt_cr402_a/issues")).json();
    expect(issues.every((i: { severity: string }) => i.severity === "warning")).toBe(true);
  });

  it("returns 404 for unknown records", async () => {
    expect((await app.request("/options/nope")).status).toBe(404);
    expect((await app.request("/projects/nope/rooms", json("POST", { name: "X" }))).status).toBe(404);
  });
});
