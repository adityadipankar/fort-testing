import { describe, expect, it } from "vitest";
import { emptyDesign, nudgeItem, scaleShape, type RoomDesign } from "../src";

function design(): RoomDesign {
  const d = emptyDesign();
  const obj = (id: string, position?: { x: number; y: number }) =>
    ({ id, ref: "CA-01", name: "Camera", objectType: "camera", placement: { kind: "area", areaId: "a", ...(position ? { position } : {}) }, notes: "", media: [], bomQuantity: 1, ports: [] }) as unknown as RoomDesign["objects"][number];
  return {
    ...d,
    sketch: {
      ...d.sketch,
      shapes: [{ id: "r", kind: "rectangle", points: [{ x: 0, y: 0 }, { x: 4000, y: 2000 }], closed: false, edgeLengthsMm: {} }],
      fixtures: [{ id: "w", kind: "window", position: { x: 1000, y: 0 }, rotationDeg: 0 }],
      annotations: [{ id: "n", kind: "info", position: { x: 10, y: 10 }, text: "" }],
      guides: [{ id: "g", axis: "x", at: 500 }],
    },
    areas: [{ id: "a", shapeId: "r", kind: "floor", name: "Floor" } as RoomDesign["areas"][number]],
    objects: [obj("placed", { x: 500, y: 500 }), obj("unplaced")],
  };
}
const pos = (d: RoomDesign, id: string) => (d.objects.find((o) => o.id === id)!.placement as { position?: { x: number; y: number } }).position;

describe("arrow-key nudges", () => {
  it("moves a placed object", () => {
    expect(pos(nudgeItem(design(), { kind: "object", id: "placed" }, 10, -100), "placed")).toEqual({ x: 510, y: 400 });
  });
  it("starts an object that was never placed from the middle of its area", () => {
    expect(pos(nudgeItem(design(), { kind: "object", id: "unplaced" }, 10, 0), "unplaced")).toEqual({ x: 2010, y: 1000 });
  });
  it("slides a window along its wall and ignores a nudge across it", () => {
    const d = design();
    expect(nudgeItem(d, { kind: "fixture", id: "w" }, 100, 0).sketch.fixtures[0]!.position).toEqual({ x: 1100, y: 0 });
    expect(nudgeItem(d, { kind: "fixture", id: "w" }, 0, 100)).toBe(d);
  });
  it("moves an area with its contents and keeps the guides", () => {
    const n = nudgeItem(design(), { kind: "shape", id: "r" }, 0, 10);
    expect(n.sketch.shapes[0]!.points[0]).toEqual({ x: 0, y: 10 });
    expect(n.sketch.guides).toHaveLength(1);
  });
  it("moves a note", () => {
    expect(nudgeItem(design(), { kind: "annotation", id: "n" }, 1, 1).sketch.annotations[0]!.position).toEqual({ x: 11, y: 11 });
  });
});

describe("moving an area", () => {
  it("takes the doors and windows on its walls with it", () => {
    const d = design();
    const n = nudgeItem({ ...d, sketch: { ...d.sketch, fixtures: [...d.sketch.fixtures, { id: "far", kind: "door", position: { x: 9000, y: 0 }, rotationDeg: 0 }] } }, { kind: "shape", id: "r" }, 0, 10);
    expect(n.sketch.fixtures.map((f) => f.position)).toEqual([{ x: 1000, y: 10 }, { x: 9000, y: 0 }]);
    expect(n.sketch.annotations[0]!.position).toEqual({ x: 10, y: 20 });
    expect(pos(n, "placed")).toEqual({ x: 500, y: 510 });
  });
});

describe("scaling an area", () => {
  it("stretches it about the opposite edge and keeps what is on and in it in place", () => {
    const n = scaleShape(design(), "r", { x: 0, y: 0 }, 2, 1);
    expect(n.sketch.shapes[0]!.points).toEqual([{ x: 0, y: 0 }, { x: 8000, y: 2000 }]);
    expect(n.sketch.fixtures[0]!.position).toEqual({ x: 2000, y: 0 });
    expect(pos(n, "placed")).toEqual({ x: 1000, y: 500 });
    expect(n.sketch.guides).toHaveLength(1);
  });
  it("flips past the origin without breaking a rectangle", () => {
    const n = scaleShape(design(), "r", { x: 4000, y: 0 }, -1, 1);
    expect(n.sketch.shapes[0]!.points).toEqual([{ x: 4000, y: 0 }, { x: 8000, y: 2000 }]);
  });
});
