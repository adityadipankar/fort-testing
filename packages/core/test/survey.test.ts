import { describe, expect, it } from "vitest";
import { addAreaForShape, addShape, deriveOptionDesign, duplicateObject, shapeToObject, emptyDesign, fitAreaCorner, looseObjects, moveObject, placeObject, sketchHasContent } from "../src";

let n = 0;
const id = () => `id${++n}`;

/** A room with one 1000 x 1000 floor area at the origin. */
function withArea() {
  const d = addShape(emptyDesign(), { id: "sh1", kind: "rectangle", points: [{ x: 0, y: 0 }, { x: 1000, y: 1000 }], closed: true, edgeLengthsMm: {} });
  return addAreaForShape(d, "sh1", "floor", "Floor", id).design;
}

describe("objects without an area", () => {
  it("places an object loose in the room when no area is under it", () => {
    const r = placeObject(emptyDesign(), "display", { x: 50, y: 50 }, id);
    if ("error" in r) throw new Error(r.error);
    expect(r.object.placement).toEqual({ kind: "room", position: { x: 50, y: 50 } });
    expect(looseObjects(r.design).map((o) => o.id)).toEqual([r.object.id]);
    expect(sketchHasContent(r.design)).toBe(true);
  });

  it("still places into the area under the tap", () => {
    const d = withArea();
    const r = placeObject(d, "display", { x: 500, y: 500 }, id);
    if ("error" in r) throw new Error(r.error);
    expect(r.object.placement).toMatchObject({ kind: "area", areaId: d.areas[0]!.id });
    expect(looseObjects(r.design)).toEqual([]);
  });

  it("moves between an area and the room, and duplicates loose objects", () => {
    const d = withArea();
    const r = placeObject(d, "display", { x: 2000, y: 2000 }, id);
    if ("error" in r) throw new Error(r.error);
    const inArea = moveObject(r.design, r.object.id, { x: 100, y: 100 });
    expect(inArea.objects[0]!.placement).toMatchObject({ kind: "area", areaId: d.areas[0]!.id });
    const out = moveObject(inArea, r.object.id, { x: 3000, y: 3000 });
    expect(out.objects[0]!.placement).toEqual({ kind: "room", position: { x: 3000, y: 3000 } });
    const dup = duplicateObject(out, r.object.id, id);
    expect(dup.objects).toHaveLength(2);
    expect(dup.objects[1]!.placement).toEqual({ kind: "room", position: { x: 3400, y: 3000 } });
  });
});

describe("fitting an area to its objects", () => {
  const twoObjects = () => {
    let d = withArea();
    for (const at of [{ x: 200, y: 300 }, { x: 600, y: 700 }]) {
      const r = placeObject(d, "display", at, id);
      if ("error" in r) throw new Error(r.error);
      d = r.design;
    }
    return d;
  };
  const rect = (d: ReturnType<typeof withArea>) => d.sketch.shapes[0]!.points;

  it("moves the two edges at the double-tapped corner to hug the objects; the opposite corner stays", () => {
    const d = twoObjects();
    expect(rect(fitAreaCorner(d, "sh1", 2, 100))).toEqual([{ x: 0, y: 0 }, { x: 700, y: 800 }]); // bottom-right
    expect(rect(fitAreaCorner(d, "sh1", 0, 100))).toEqual([{ x: 100, y: 200 }, { x: 1000, y: 1000 }]); // top-left
    expect(rect(fitAreaCorner(d, "sh1", 1, 100))).toEqual([{ x: 0, y: 200 }, { x: 700, y: 1000 }]); // top-right
    expect(rect(fitAreaCorner(d, "sh1", 3, 100))).toEqual([{ x: 100, y: 0 }, { x: 1000, y: 800 }]); // bottom-left
  });

  it("leaves an empty area, a shape that isn't an area, or an inside-out snap alone", () => {
    const empty = withArea();
    expect(fitAreaCorner(empty, "sh1", 2, 100)).toBe(empty);
    const d = twoObjects();
    expect(fitAreaCorner(d, "nope", 2, 100)).toBe(d);
    expect(fitAreaCorner(d, "sh1", 2, -1000)).toBe(d);
  });
});

describe("area or object", () => {
  it("turns an area into a plain shape; its devices join the area underneath, or the room", () => {
    // A floor with a table area inside it, a device on the table and one beside it.
    let d = withArea();
    d = addShape(d, { id: "tbl", kind: "rectangle", points: [{ x: 200, y: 200 }, { x: 400, y: 400 }], closed: true, edgeLengthsMm: {} });
    d = addAreaForShape(d, "tbl", "table", "Table", id).design;
    const table = d.areas.find((a) => a.shapeId === "tbl")!;
    const floor = d.areas.find((a) => a.shapeId === "sh1")!;
    const on = placeObject(d, "display", { x: 300, y: 300 }, id);
    if ("error" in on) throw new Error(on.error);
    expect(on.object.placement).toMatchObject({ areaId: table.id });
    let next = shapeToObject(on.design, "tbl");
    expect(next.areas.map((a) => a.id)).toEqual([floor.id]);
    expect(next.sketch.shapes.map((s) => s.id)).toContain("tbl");
    expect(next.objects[0]!.placement).toEqual({ kind: "area", areaId: floor.id, position: { x: 300, y: 300 } });
    // The flowmap starts from areas only: the table is left out.
    expect(deriveOptionDesign(next, (p) => `${p}${++n}`).areas.map((a) => a.name)).toEqual(["Floor"]);
    // With nothing underneath, the device sits loose in the room.
    next = shapeToObject(next, "sh1");
    expect(next.areas).toEqual([]);
    expect(next.objects[0]!.placement).toEqual({ kind: "room", position: { x: 300, y: 300 } });
    expect(shapeToObject(next, "sh1")).toBe(next);
  });
});
