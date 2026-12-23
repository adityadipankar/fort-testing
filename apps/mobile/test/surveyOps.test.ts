import { describe, expect, it } from "vitest";
import { emptyDesign, sampleDesign, surveyOnly, type RoomDesign, type Shape } from "@signal/core";
import {
  addAreaForShape,
  addShape,
  areaAt,
  commit,
  defaultAreaName,
  deleteShape,
  duplicateObject,
  historyOf,
  isDefaultName,
  nextName,
  moveObject,
  moveShape,
  placeObject,
  redo,
  setEdgeLength,
  undo,
} from "../src/lib/surveyOps";
import { mergeDesigns } from "../src/lib/merge";

let n = 0;
const newId = () => `t${++n}`;
const rect = (id: string, x: number, y: number, w: number, h: number): Shape => ({
  id, kind: "rectangle", closed: false, edgeLengthsMm: {}, points: [{ x, y }, { x: x + w, y: y + h }],
});

function room(): RoomDesign {
  let d = addShape(emptyDesign(), rect("s1", 0, 0, 4000, 2000));
  d = addAreaForShape(d, "s1", "wall", "North Wall", newId).design;
  d = addShape(d, rect("s2", 0, 3000, 4000, 2000));
  return addAreaForShape(d, "s2", "floor", "Floor", newId).design;
}

describe("survey editing", () => {
  it("places objects in the area under the tap with a fresh reference", () => {
    const d = room();
    const r = placeObject(d, "flat_panel_display", { x: 1000, y: 1000 }, newId);
    if ("error" in r) throw new Error(r.error);
    expect(r.object.ref).toBe("FP-01");
    expect(r.object.mount).toBe("wall");
    expect(r.object.placement).toMatchObject({ kind: "area", areaId: areaAt(d, { x: 1, y: 1 })!.id });
    // Outside every area the object sits loose in the room ("Room (no area)").
    const loose = placeObject(d, "flat_panel_display", { x: 9000, y: 9000 }, () => "ob_2");
    if ("error" in loose) throw new Error(loose.error);
    expect(loose.object.placement).toEqual({ kind: "room", position: { x: 9000, y: 9000 } });
  });

  it("re-homes an object dragged into another area", () => {
    const d = room();
    const r = placeObject(d, "wall_object", { x: 1000, y: 1000 }, newId);
    if ("error" in r) throw new Error(r.error);
    const moved = moveObject(r.design, r.object.id, { x: 1000, y: 4000 });
    const floor = moved.areas.find((a) => a.name === "Floor")!;
    expect(moved.objects[0]!.placement).toMatchObject({ areaId: floor.id, position: { x: 1000, y: 4000 } });
  });

  it("moves a shape with its contents and deletes it with them", () => {
    let d = room();
    const r = placeObject(d, "wall_object", { x: 1000, y: 1000 }, newId);
    if ("error" in r) throw new Error(r.error);
    d = moveShape(r.design, "s1", 500, 0);
    expect(d.sketch.shapes[0]!.points[0]).toEqual({ x: 500, y: 0 });
    expect(d.objects[0]!.placement).toMatchObject({ position: { x: 1500, y: 1000 } });
    d = deleteShape(d, "s1");
    expect(d.objects).toHaveLength(0);
    expect(d.areas.map((a) => a.name)).toEqual(["Floor"]);
  });

  it("duplicates with a new reference and records measured edges", () => {
    const r = placeObject(room(), "ceiling_speaker", { x: 1000, y: 1000 }, newId);
    if ("error" in r) throw new Error(r.error);
    const d = duplicateObject(r.design, r.object.id, newId);
    expect(d.objects.map((o) => o.ref)).toEqual(["SP-01", "SP-02"]);
    const m = setEdgeLength(d, "s1", 0, 4120);
    expect(m.sketch.shapes[0]!.edgeLengthsMm["0"]).toBe(4120);
    expect(setEdgeLength(m, "s1", 0, null).sketch.shapes[0]!.edgeLengthsMm).toEqual({});
  });

  it("undoes and redoes", () => {
    const a = emptyDesign();
    const b = room();
    let h = commit(historyOf(a), b);
    h = undo(h);
    expect(h.present).toBe(a);
    h = redo(h);
    expect(h.present).toBe(b);
    expect(undo(undo(h)).present).toBe(a);
  });
});

describe("mergeDesigns", () => {
  const base = surveyOnly(sampleDesign());

  it("keeps edits and additions from both sides", () => {
    const local = structuredClone(base);
    local.objects[0]!.notes = "local note";
    local.areas.push({ id: "local_area", name: "South Wall", kind: "wall", notes: "" });
    const remote = structuredClone(base);
    remote.objects[1]!.notes = "remote note";
    remote.areas.push({ id: "remote_area", name: "East Wall", kind: "wall", notes: "" });
    const m = mergeDesigns(base, local, remote);
    expect(m.objects[0]!.notes).toBe("local note");
    expect(m.objects[1]!.notes).toBe("remote note");
    expect(m.areas.map((a) => a.id)).toEqual([...base.areas.map((a) => a.id), "local_area", "remote_area"]);
  });

  it("applies deletions unless the other side edited the item", () => {
    const local = structuredClone(base);
    local.objects = local.objects.filter((o) => o.ref !== "FP-01" && o.ref !== "CA-01");
    const remote = structuredClone(base);
    remote.objects.find((o) => o.ref === "CA-01")!.notes = "keep me";
    const m = mergeDesigns(base, local, remote);
    expect(m.objects.find((o) => o.ref === "FP-01")).toBeUndefined();
    expect(m.objects.find((o) => o.ref === "CA-01")?.notes).toBe("keep me");
  });

  it("lets local win on a true conflict", () => {
    const local = structuredClone(base);
    local.objects[0]!.name = "Local";
    const remote = structuredClone(base);
    remote.objects[0]!.name = "Remote";
    expect(mergeDesigns(base, local, remote).objects[0]!.name).toBe("Local");
  });
});

describe("default names", () => {
  it("numbers names so new things never clash", () => {
    expect(nextName("Wall", [])).toBe("Wall 1");
    expect(nextName("Wall", ["Wall 1", "wall 2", "Wall 4"])).toBe("Wall 3");
    expect(isDefaultName("Wall 12", "Wall")).toBe(true);
    expect(isDefaultName("Wall", "Wall")).toBe(true);
    expect(isDefaultName("North wall", "Wall")).toBe(false);
    expect(isDefaultName("Wall (old)", "Wall (old)")).toBe(true);
  });

  it("names new areas and objects after their kind", () => {
    const d = room();
    expect(defaultAreaName(d, "wall")).toBe("Wall 1");
    expect(defaultAreaName(d, "other")).toBe("Area 1");
    const a = placeObject(d, "ceiling_speaker", { x: 1000, y: 1000 }, newId);
    if ("error" in a) throw new Error(a.error);
    const b = placeObject(a.design, "ceiling_speaker", { x: 1200, y: 1000 }, newId);
    if ("error" in b) throw new Error(b.error);
    expect([a.object.name, b.object.name]).toEqual(["Ceiling Speaker 1", "Ceiling Speaker 2"]);
    const copy = duplicateObject(b.design, b.object.id, newId);
    expect(copy.objects.at(-1)!.name).toBe("Ceiling Speaker 3");
  });
});

describe("mergeDesigns keeps the sketch's guides and unit", () => {
  it("merges guides added on each side and keeps a unit set here", () => {
    const base = emptyDesign();
    const local: RoomDesign = { ...base, sketch: { ...base.sketch, unit: "m", guides: [{ id: "a", axis: "x", at: 100 }] } };
    const remote: RoomDesign = { ...base, sketch: { ...base.sketch, guides: [{ id: "b", axis: "y", at: 200 }] } };
    const m = mergeDesigns(base, local, remote);
    expect(m.sketch.unit).toBe("m");
    expect(m.sketch.guides?.map((g) => g.id).sort()).toEqual(["a", "b"]);
  });
});

describe("mergeDesigns with pictures", () => {
  const pic = (id: string, x = 0) => ({ id, key: `images/p/${id}.png`, name: "", widthPx: 10, heightPx: 10, x, y: 0, w: 10, h: 10 });
  it("merges canvas pictures by id, and leaves them absent when no side has any", () => {
    const base = emptyDesign();
    expect(mergeDesigns(base, base, base).mapImages).toBeUndefined();
    const local: RoomDesign = { ...base, mapImages: [pic("a", 5)], sketch: { ...base.sketch, images: [pic("s")] } };
    const remote: RoomDesign = { ...base, mapImages: [pic("b")] };
    const m = mergeDesigns(base, local, remote);
    expect(m.mapImages?.map((i) => i.id)).toEqual(["a", "b"]);
    expect(m.sketch.images?.map((i) => i.id)).toEqual(["s"]);
    // Undo of a delete: the picture comes back.
    const withA: RoomDesign = { ...base, mapImages: [pic("a")] };
    expect(mergeDesigns(base, withA, base).mapImages?.map((i) => i.id)).toEqual(["a"]);
  });
});

describe("merging a flowmap's other BOMs", () => {
  it("keeps rows both sides added to the same BOM, and a rename", () => {
    const row = (id: string) => ({ id, name: id, unitPrice: { amount: 1, currency: "USD" } }) as never;
    const bom = { id: "b2", name: "BOM 2", createdAt: "2026-12-23" };
    const base: RoomDesign = { ...emptyDesign(), moreBoms: [{ ...bom, extras: [row("a")] }] };
    const local: RoomDesign = { ...base, moreBoms: [{ ...bom, extras: [row("a"), row("mine")] }] };
    const remote: RoomDesign = { ...base, moreBoms: [{ ...bom, name: "Audio", extras: [row("a"), row("theirs")] }] };
    const out = mergeDesigns(base, local, remote).moreBoms!;
    expect(out[0]!.name).toBe("Audio");
    expect(out[0]!.extras!.map((e) => e.id).sort()).toEqual(["a", "mine", "theirs"]);
  });
});
