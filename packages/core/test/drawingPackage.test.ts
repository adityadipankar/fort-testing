import { describe, expect, it } from "vitest";
import { FloorPlan, PackageDoc, packagePlanKeys, SAMPLE_PRODUCTS, defaultPackageFlowmaps, deviceSchedule, insertParts, packageDesign, packageParts, packageWarnings, productLookup, remapPackageDoc, sampleDesign, withFloorParts } from "../src/index";

const lookup = productLookup(SAMPLE_PRODUCTS);
let n = 0;
const newId = (p: string) => `${p}_${++n}`;

describe("drawing packages", () => {
  it("start on A3 with every room's approved flowmap, a kind at a time", () => {
    const at = (d: number) => `2026-12-0${d}T00:00:00Z`;
    const ids = defaultPackageFlowmaps([
      { flowmaps: [{ id: "a", approved: true, updatedAt: at(1) }, { id: "b", approved: false, updatedAt: at(2) }] },
      { flowmaps: [] },
      { flowmaps: [{ id: "c", approved: false, updatedAt: at(1) }, { id: "d", approved: false, updatedAt: at(2) }] },
    ]);
    expect(ids).toEqual(["a", "d"]);
    expect(packageParts(ids, newId).slice(0, 4).map((p) => [p.kind, p.optionId])).toEqual([["elevations", "a"], ["elevations", "d"], ["flowmap", "a"], ["flowmap", "d"]]);
    expect(PackageDoc.parse({}).paper).toBe("A3");
  });

  it("carry no prices, costs, notes or comments", () => {
    const design = sampleDesign();
    const out = packageDesign(design, lookup);
    const used = design.objects.flatMap((o) => o.productId ?? []);
    expect(Object.keys(out.products ?? {})).toEqual(expect.arrayContaining(used));
    for (const p of Object.values(out.products ?? {})) {
      expect(p.unitPrice.amount).toBe(0);
      expect(p.unitCost).toBeUndefined();
      expect(p.labourHours).toBeUndefined();
    }
    for (const k of ["bom", "bomExtras", "bomNotes", "tiers", "budgetLock", "revisions"]) expect(out).not.toHaveProperty(k);
    expect(out.comments ?? []).toEqual([]);
  });

  it("list devices by tag in counting order", () => {
    const design = sampleDesign();
    const o = design.objects[0]!;
    design.objects = [{ ...o, id: "1", ref: "SP-10" }, { ...o, id: "2", ref: "SP-9" }];
    expect(deviceSchedule(design, lookup).map((r) => r.ref)).toEqual(["SP-9", "SP-10"]);
  });

  it("take a new part beside the others of its kind, or after the picked one", () => {
    const part = (id: string, kind: "elevations" | "flowmap" | "racks") => ({ id, kind, optionId: "a" });
    const had = [part("1", "elevations"), part("2", "flowmap"), part("3", "racks")];
    const ids = (after?: string) => insertParts(had, [part("x", "elevations"), part("y", "flowmap")], after).map((p) => p.id);
    expect(ids()).toEqual(["1", "x", "2", "y", "3"]);
    expect(ids("3")).toEqual(["1", "2", "3", "x", "y"]);
  });

  it("have a floor plan sheet for every room from the start, and say which still wait for their plan", () => {
    const doc = withFloorParts(PackageDoc.parse({ parts: packageParts(["a", "b"], newId) }), ["a", "b"], newId);
    expect(doc.parts.slice(0, 3).map((p) => [p.kind, p.optionId])).toEqual([["floor", "a"], ["floor", "b"], ["elevations", "a"]]);
    expect(PackageDoc.parse(doc).floors).toBe(true);
    expect(packagePlanKeys(doc)).toEqual([]);
    const flowmap = { name: "A", roomName: "Room", roomCode: "", status: "approved", design: { ...sampleDesign(), objects: [] } };
    const content = { doc, project: { name: "P", client: "", site: "" }, companyName: "", flowmaps: { a: flowmap } };
    expect(packageWarnings(content)).toMatchObject([{ optionId: "a", noPlan: true, toPlace: 0 }]);
  });

  it("keep a room's floor plan ahead of the elevations, in a copied project too", () => {
    const plan = FloorPlan.parse({ key: "plans/p/1.svg", width: 842, height: 595, crop: { x: 0, y: 0, width: 842, height: 595 }, mmPerUnit: 23 });
    const parts = insertParts(packageParts(["a"], newId), [{ id: "f", kind: "floor", optionId: "a", plan }]);
    expect(parts.slice(0, 2).map((p) => p.kind)).toEqual(["floor", "elevations"]);
    const doc = remapPackageDoc(PackageDoc.parse({ parts }), new Map([["a", "a2"]]));
    expect(doc.parts[0]).toMatchObject({ optionId: "a2", plan });
    expect(packagePlanKeys(doc)).toEqual(["plans/p/1.svg"]);
    expect(FloorPlan.safeParse({ ...plan, mmPerUnit: 0 }).success).toBe(false);
  });

  it("point at the copied flowmaps in a copied project, dropping the rest", () => {
    const doc = PackageDoc.parse({ parts: packageParts(["a", "b"], newId, ["racks"]) });
    expect(remapPackageDoc(doc, new Map([["a", "a2"]])).parts.map((p) => p.optionId)).toEqual(["a2"]);
  });
});
