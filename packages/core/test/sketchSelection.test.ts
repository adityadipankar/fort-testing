import { describe, expect, it } from "vitest";
import { allSketchItems, deleteSketchItems, duplicateSketchItems, moveSketchItems, sampleDesign, sketchItemsInBox, type RoomDesign, type SketchItem } from "../src";

const rect = (id: string, x: number) => ({ id, kind: "rectangle" as const, points: [{ x, y: 0 }, { x: x + 4000, y: 4000 }], closed: false, edgeLengthsMm: {} });
const base = sampleDesign();
const proto = base.objects[0]!;
const object = (id: string, placement: object, more: object = {}) => ({ ...proto, id, locked: undefined, ...more, placement }) as RoomDesign["objects"][number];

/** Two areas sharing the wall x = 4000 with a door on it, an object in the first, and a loose and a locked one to the right. */
const design: RoomDesign = {
  ...base,
  areas: ["a", "b"].map((id) => ({ ...base.areas[0]!, id: `ar_${id}`, name: id, shapeId: `s_${id}` })),
  objects: [
    object("in", { kind: "area", areaId: "ar_a", position: { x: 2000, y: 2000 } }),
    object("loose", { kind: "room", position: { x: 12000, y: 2000 } }),
    object("locked", { kind: "room", position: { x: 14000, y: 2000 } }, { locked: true }),
  ],
  connections: [],
  sketch: {
    ...base.sketch,
    shapes: [rect("s_a", 0), rect("s_b", 4000)],
    fixtures: [{ id: "door", kind: "door", position: { x: 4000, y: 1000 }, rotationDeg: 90, widthMm: 900 }],
    annotations: [{ id: "note", kind: "text", position: { x: 12000, y: 5000 }, text: "Hi" }],
  },
};
const ids = (items: SketchItem[]) => items.map((i) => i.id).sort();
const at = (d: RoomDesign, id: string) => (d.objects.find((o) => o.id === id)!.placement as { position: { x: number; y: number } }).position;

describe("sketch selection box", () => {
  it("picks what it touches, areas only when wholly inside, and never locked objects", () => {
    expect(ids(sketchItemsInBox(design, { x: 1000, y: 1500, w: 14000, h: 4000 }))).toEqual(["door", "in", "loose", "note"]);
    expect(ids(sketchItemsInBox(design, { x: -10, y: -10, w: 4020, h: 4020 }))).toEqual(["s_a"]);
    expect(sketchItemsInBox(design, { x: 9000, y: 0, w: 100, h: 100 })).toEqual([]);
  });
  it("selects all without what the areas carry", () => {
    expect(ids(allSketchItems(design))).toEqual(["loose", "note", "s_a", "s_b"]);
  });
});

describe("several sketch items", () => {
  const all: SketchItem[] = [{ kind: "shape", id: "s_a" }, { kind: "shape", id: "s_b" }, { kind: "object", id: "in" }, { kind: "object", id: "loose" }, { kind: "object", id: "locked" }];
  it("move once each, and locked objects stay", () => {
    const d = moveSketchItems(design, all, 1000, 0);
    expect(d.sketch.shapes.map((s) => s.points[0]!.x)).toEqual([1000, 5000]);
    expect([at(d, "in").x, at(d, "loose").x, at(d, "locked").x]).toEqual([3000, 13000, 14000]);
    expect(d.sketch.fixtures[0]!.position.x).toBe(5000);
    expect(d.sketch.annotations[0]!.position.x).toBe(12000);
  });
  it("copy and delete together", () => {
    let n = 0;
    const r = duplicateSketchItems(design, all.slice(2, 4), (p) => `${p}_${n++}`, 100, 0)!;
    expect(r.items).toHaveLength(2);
    expect(r.design.objects).toHaveLength(5);
    const d = deleteSketchItems(design, all.slice(0, 2));
    expect(d.sketch.shapes).toEqual([]);
    expect(d.objects.map((o) => o.id)).toEqual(["loose", "locked"]);
  });
});
