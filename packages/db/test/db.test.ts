import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { SAMPLE_PRODUCTS, builtInCatalog, embedProducts, productLookup, sampleDesign, surveyOnly } from "@signal/core";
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
  setOptionStatus,
  setSurveyStatus,
  getRoom,
  saveSurvey,
  createOption,
  DEMO_PROJECT_ID,
  projectStamp,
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
    expect(await listProducts(h.db)).toHaveLength(builtInCatalog().length);
    const cables = await listProducts(h.db, { category: "cable" });
    expect(cables.length).toBeGreaterThan(0);
    expect(cables.every((p) => p.category === "cable")).toBe(true);
  });

  it("returns the project tree as summaries", async () => {
    const tree = await getProjectTree(h.db, DEMO_PROJECT_ID, productLookup(SAMPLE_PRODUCTS));
    expect(tree.rooms.map((r) => r.name)).toContain("Conference Room 4.02");
    const cr = tree.rooms.find((r) => r.id === "rm_cr402")!;
    expect(cr).not.toHaveProperty("survey");
    expect(cr.areaCount).toBe(4);
    expect(cr.sketchRev).toBe(1); // kept as v1 when its first flowmap was started
    expect(cr.options.map((o) => o.name)).toEqual(["Option A · Standard", "Option B · Premium"]);
    expect(cr.options[0]).not.toHaveProperty("design");
    expect(cr.options[0]!.grandTotal!.amount).toBeGreaterThan(0);
    expect(cr.options[1]!.connectionCount).toBe(0); // derived from the survey
  });

  it("changes the project stamp when a sketch is saved, so open tabs can offer Sync", async () => {
    const before = await projectStamp(h.db, DEMO_PROJECT_ID);
    expect(await projectStamp(h.db, DEMO_PROJECT_ID)).toBe(before);
    const room = await getRoom(h.db, "rm_cr402");
    await new Promise((r) => setTimeout(r, 5));
    await saveSurvey(h.db, room.id, room.surveyVersion, room.survey);
    expect(await projectStamp(h.db, DEMO_PROJECT_ID)).not.toBe(before);
    await expect(projectStamp(h.db, "prj_missing")).rejects.toBeInstanceOf(NotFoundError);
  });

  it("saves the survey and derives new options from it", async () => {
    const room = await getRoom(h.db, "rm_boardroom");
    expect(room.survey.objects).toEqual([]);
    const survey = surveyOnly(sampleDesign());
    const saved = await saveSurvey(h.db, room.id, room.surveyVersion, survey);
    expect(saved.surveyVersion).toBe(room.surveyVersion + 1);
    await expect(saveSurvey(h.db, room.id, room.surveyVersion, survey)).rejects.toBeInstanceOf(ConflictError);
    const opt = await createOption(h.db, { id: "opt_br_x", roomId: room.id, name: "Option X" });
    expect(opt.status).toBe("mapping");
    expect(opt.design.objects.map((o) => o.ref)).toEqual(survey.objects.map((o) => o.ref));
  });

  it("stores the design document and versions it", async () => {
    const opt = await getOption(h.db, "opt_cr402_a");
    // The sample carries its own products (there is no catalog to look them up in).
    expect(opt.design).toEqual(embedProducts(sampleDesign(), productLookup(builtInCatalog())));
    expect(Object.keys(opt.design.products).length).toBeGreaterThan(5);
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
    await expect(setOptionStatus(h.db, "opt_cr402_b", "approved")).rejects.toBeInstanceOf(InvalidTransitionError);
    expect((await setOptionStatus(h.db, "opt_cr402_b", "bom_review")).status).toBe("bom_review");
    expect((await setOptionStatus(h.db, "opt_cr402_b", "approved")).status).toBe("approved");
    const room = await setSurveyStatus(h.db, "rm_huddle_21", "submitted");
    expect(room.surveySubmittedAt).toBeInstanceOf(Date);
  });

  it("reports missing records", async () => {
    await expect(getOption(h.db, "nope")).rejects.toBeInstanceOf(NotFoundError);
    await expect(getProjectTree(h.db, "nope")).rejects.toBeInstanceOf(NotFoundError);
  });
});
