import { describe, expect, it } from "vitest";
import { FloorPlan, PackageDoc, packagePlanKeys, SAMPLE_PRODUCTS, defaultPackageFlowmaps, deviceSchedule, insertInRooms, insertParts, moveRoom, packageDesign, packageParts, packageWarnings, productLookup, remapPackageDoc, planOfPart, sampleDesign, withCeilingParts, withFloorParts, withPlanOfPart, withRoomOrder, withViewParts } from "../src/index";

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

  it("get a 3D view for each floor plan once, which stays off when deleted", () => {
    let n = 0;
    const newId = () => `v${++n}`;
    const start = withViewParts(withFloorParts(PackageDoc.parse({ parts: packageParts(["a", "b"], newId) }), ["a", "b"], newId), newId);
    expect(start.parts.slice(0, 5).map((p) => p.kind)).toEqual(["floor", "floor", "view", "view", "elevations"]);
    expect(start.views).toBe(true);
    expect(withViewParts(start, newId).parts).toEqual(start.parts);
  });

  it("have everything for one room together, then the next room, until someone moves a sheet", () => {
    const rooms = [["b", "b2"], ["c"], ["a"]];
    const short = (parts: readonly { kind: string; optionId: string }[]) => parts.map((p) => `${p.optionId}:${p.kind}`);
    const kinds = ["floor", "view", "elevations", "flowmap"] as const;
    const start = PackageDoc.parse({ parts: packageParts(["a", "b", "gone"], newId, [...kinds].reverse()) });
    const doc = withRoomOrder(start, rooms);
    expect(short(doc.parts)).toEqual(["b", "a", "gone"].flatMap((o) => kinds.map((k) => `${o}:${k}`)));
    expect(PackageDoc.parse(doc).byRoom).toBe(true);
    const moved = { ...doc, parts: [...doc.parts].reverse() };
    expect(withRoomOrder(moved, rooms)).toBe(moved);
    // A sheet that ended up among another room's goes back to its own.
    const strayed = { ...doc, parts: [...doc.parts.slice(1), doc.parts[0]!] };
    expect(short(withRoomOrder(strayed, rooms).parts).slice(0, 5)).toEqual(["b:view", "b:elevations", "b:flowmap", "b:floor", "a:floor"]);

    const order = (id: string, before: string | null) => [...new Set(moveRoom(doc.parts, rooms, id, before).map((p) => p.optionId))];
    const [b, a, gone] = [doc.parts[1]!.id, doc.parts[5]!.id, doc.parts[9]!.id];
    expect(order(a, b)).toEqual(["a", "b", "gone"]);
    expect(order(b, gone)).toEqual(["a", "b", "gone"]);
    expect(order(b, null)).toEqual(["a", "gone", "b"]);
    expect(moveRoom(doc.parts, rooms, b, doc.parts[2]!.id)).toEqual(doc.parts);
    expect(short(moveRoom(doc.parts, rooms, a, b)).slice(0, 4)).toEqual(kinds.map((k) => `a:${k}`));

    const add = (optionId: string, kind: "racks" | "ceiling" | "floor", after?: string) => short(insertInRooms(doc.parts, [{ id: "x", kind, optionId }], rooms, after));
    expect(add("b", "ceiling").slice(1, 4)).toEqual(["b:view", "b:ceiling", "b:elevations"]);
    // Another flowmap of the same room is with it, and a room that had no sheets takes its place in the project.
    expect(add("b2", "racks").indexOf("b2:racks")).toBe(4);
    expect(add("c", "racks").indexOf("c:racks")).toBe(4);
    // A picked sheet only says where when it is of the same room.
    expect(add("b", "racks", doc.parts[0]!.id).indexOf("b:racks")).toBe(1);
    expect(add("a", "racks", doc.parts[0]!.id).indexOf("a:racks")).toBe(8);
    expect(insertInRooms(doc.parts, packageParts(["b"], newId, ["racks", "site"]), rooms, doc.parts[0]!.id).slice(0, 3).map((p) => p.kind)).toEqual(["floor", "racks", "site"]);
  });

  it("keep the room on the cover when they are copied", () => {
    const doc = PackageDoc.parse({ parts: [], coverView: "a" });
    expect(remapPackageDoc(doc, new Map([["a", "z"]])).coverView).toBe("z");
    expect(remapPackageDoc(doc, new Map()).coverView).toBeUndefined();
    expect(remapPackageDoc({ ...doc, coverView: null }, new Map()).coverView).toBeNull();
  });

  it("draw a room's ceiling plan on its floor plan until it has a page of its own", () => {
    const plan = FloorPlan.parse({ key: "plans/p/1.svg", width: 842, height: 595, crop: { x: 0, y: 0, width: 842, height: 595 }, mmPerUnit: 23, unlocked: true });
    const start = withCeilingParts(withFloorParts(PackageDoc.parse({ parts: packageParts(["a", "b"], newId) }), ["a", "b"], newId), newId);
    expect(start.parts.slice(0, 5).map((p) => p.kind)).toEqual(["floor", "floor", "ceiling", "ceiling", "elevations"]);
    expect(withCeilingParts(start, newId).parts).toEqual(start.parts);
    const [floor, , above, other] = start.parts;
    const doc = withPlanOfPart(start, floor!, plan);
    expect([planOfPart(doc, above!)?.key, planOfPart(doc, above!)?.unlocked, planOfPart(doc, other!)]).toEqual([plan.key, undefined, undefined]);
    // What is put on it is kept with the floor plan, which stays unlocked.
    const placed = [{ key: "cs", x: 1, y: 2, angle: 0 }];
    const now = withPlanOfPart(doc, above!, { ...planOfPart(doc, above!)!, placed });
    expect([now.parts[0]!.plan, now.parts[2]!.plan]).toEqual([{ ...plan, placed }, undefined]);
    const own = { ...above!, plan: { ...plan, key: "plans/p/2.svg" } };
    const swapped = { ...now, parts: now.parts.map((p) => (p.id === own.id ? own : p)) };
    expect(planOfPart(swapped, own)!.key).toBe("plans/p/2.svg");
    expect(PackageDoc.parse(swapped)).toEqual(swapped);
    expect(packagePlanKeys(swapped)).toEqual(["plans/p/1.svg", "plans/p/2.svg"]);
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
