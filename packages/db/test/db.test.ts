import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { SAMPLE_PRODUCTS, sampleDesign } from "@signal/core";
import {
  ConflictError,
  InvalidTransitionError,
  NotFoundError,
  getOption,
  getProjectTree,
  listProducts,
  openDb,
  saveDesign,
  seed,
  setStatus,
  DEMO_PROJECT_ID,
  type DbHandle,
} from "../src";

let h: DbHandle;
beforeAll(async () => {
  h = await openDb();
  await seed(h.db);
  await seed(h.db); // idempotent
});
afterAll(() => h.close());

describe("db", () => {
  it("seeds the catalog", async () => {
    expect(await listProducts(h.db)).toHaveLength(SAMPLE_PRODUCTS.length);
    const cables = await listProducts(h.db, { category: "cable" });
    expect(cables.length).toBeGreaterThan(0);
    expect(cables.every((p) => p.category === "cable")).toBe(true);
  });

  it("returns the project tree without design bodies", async () => {
    const tree = await getProjectTree(h.db, DEMO_PROJECT_ID);
    expect(tree.rooms.map((r) => r.name)).toContain("Conference Room 4.02");
    const cr = tree.rooms.find((r) => r.id === "rm_cr402")!;
    expect(cr.options.map((o) => o.name)).toEqual(["Option A · Standard", "Option B · Premium"]);
    expect(cr.options[0]).not.toHaveProperty("design");
  });

  it("stores the design document and versions it", async () => {
    const opt = await getOption(h.db, "opt_cr402_a");
    expect(opt.design).toEqual(sampleDesign());
    const design = { ...opt.design, areas: [...opt.design.areas, { id: "ar_new", name: "South Wall", kind: "wall" as const, notes: "" }] };
    const saved = await saveDesign(h.db, opt.id, opt.version, design);
    expect(saved.version).toBe(opt.version + 1);
    expect(saved.design.areas.at(-1)!.name).toBe("South Wall");
  });

  it("rejects a stale save with the current version", async () => {
    const opt = await getOption(h.db, "opt_cr402_b");
    await saveDesign(h.db, opt.id, opt.version, opt.design);
    const err = await saveDesign(h.db, opt.id, opt.version, opt.design).catch((e) => e);
    expect(err).toBeInstanceOf(ConflictError);
    expect(err.currentVersion).toBe(opt.version + 1);
  });

  it("enforces workflow transitions", async () => {
    await expect(setStatus(h.db, "opt_huddle_a", "approved")).rejects.toBeInstanceOf(InvalidTransitionError);
    expect((await setStatus(h.db, "opt_huddle_a", "survey_submitted")).status).toBe("survey_submitted");
    expect((await setStatus(h.db, "opt_huddle_a", "mapping")).status).toBe("mapping");
  });

  it("reports missing records", async () => {
    await expect(getOption(h.db, "nope")).rejects.toBeInstanceOf(NotFoundError);
    await expect(getProjectTree(h.db, "nope")).rejects.toBeInstanceOf(NotFoundError);
  });
});
