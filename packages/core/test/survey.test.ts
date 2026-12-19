import { describe, expect, it } from "vitest";
import { addAreaForShape, addShape, duplicateObject, emptyDesign, looseObjects, moveObject, placeObject, sketchHasContent } from "../src";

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
