import { describe, expect, it } from "vitest";
import { addScannedRoom, describeScan, emptyDesign, objectLabel, outlineFromWalls, RoomDesign, shapeBounds } from "../src";

let n = 0;
const id = () => `id${++n}`;

/** A RoomPlan-style 4x4 transform (column by column): turned `deg` about y, at (x, y, z) metres. */
function tf(x: number, y: number, z: number, deg = 0): number[] {
  const r = (deg * Math.PI) / 180;
  const c = Math.cos(r);
  const s = Math.sin(r);
  // Column 0 = local x axis, column 1 = y (up), column 2 = local z.
  return [c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, x, y, z, 1];
}

/** A 5 m x 4 m room, 2.7 m high: walls along x at z = 0 and z = 4, along z at x = 0 and x = 5. */
function boxRoom(turnDeg = 0) {
  const t = (x: number, y: number, z: number, deg: number) => {
    const r = (turnDeg * Math.PI) / 180;
    // Turn the whole room about the origin.
    return tf(x * Math.cos(r) + z * Math.sin(r), y, -x * Math.sin(r) + z * Math.cos(r), deg + turnDeg);
  };
  return {
    version: 1,
    walls: [
      { category: "wall", dimensions: [5, 2.7, 0], transform: t(2.5, 1.35, 0, 0) },
      { category: "wall", dimensions: [4, 2.7, 0], transform: t(5, 1.35, 2, 90) },
      { category: "wall", dimensions: [5, 2.7, 0], transform: t(2.5, 1.35, 4, 0) },
      { category: "wall", dimensions: [4, 2.7, 0], transform: t(0, 1.35, 2, 90) },
    ],
    doors: [{ category: "door", dimensions: [0.9, 2.1, 0], transform: t(1, 1.05, 4, 0) }],
    windows: [{ category: "window", dimensions: [1.2, 1.2, 0], transform: t(3, 1.5, 0, 0) }],
    objects: [
      { category: "table", dimensions: [2.4, 0.75, 1.2], transform: t(2.5, 0.375, 2, 0) },
      { category: "television", dimensions: [1.4, 0.8, 0.1], transform: t(2.5, 1.4, 0.1, 0) },
    ],
  };
}

const byKind = (d: RoomDesign, kind: string) => d.areas.filter((a) => a.kind === kind);
const shapeOf = (d: RoomDesign, shapeId?: string) => d.sketch.shapes.find((s) => s.id === shapeId)!;

describe("addScannedRoom", () => {
  it("draws the floor and ceiling outline with measured wall lengths", () => {
    const { design, summary } = addScannedRoom(emptyDesign(), boxRoom(), id);
    const floor = byKind(design, "floor")[0]!;
    const shape = shapeOf(design, floor.shapeId);
    expect(shape.kind).toBe("polygon");
    expect(shape.points).toHaveLength(4);
    expect(Object.values(shape.edgeLengthsMm).sort()).toEqual([4000, 4000, 5000, 5000]);
    expect(shapeBounds(shape)).toEqual({ minX: 0, minY: 0, maxX: 5000, maxY: 4000 });
    const ceiling = byKind(design, "ceiling")[0]!;
    expect(shapeBounds(shapeOf(design, ceiling.shapeId)).minX).toBe(6000);
    expect(ceiling.notes).toContain("2.70 m");
    expect(summary).toMatchObject({ walls: 4, doors: 1, windows: 1, objects: 2, ceilingHeightMm: 2700, floorAreaM2: 20 });
  });

  it("adds a wall elevation per wall, named round the room, with names on the plan", () => {
    const { design } = addScannedRoom(emptyDesign(), boxRoom(), id);
    const walls = byKind(design, "wall");
    expect(walls.map((w) => w.name)).toEqual(["Wall 1", "Wall 2", "Wall 3", "Wall 4"]);
    const sizes = walls.map((w) => shapeBounds(shapeOf(design, w.shapeId))).map((b) => [b.maxX - b.minX, b.maxY - b.minY]);
    // Clockwise from the top of the page: top (5 m), right (4 m), bottom, left.
    expect(sizes).toEqual([[5000, 2700], [4000, 2700], [5000, 2700], [4000, 2700]]);
    expect(design.sketch.annotations.map((a) => a.text)).toEqual(["Wall 1", "Wall 2", "Wall 3", "Wall 4"]);
    // Wall 1's label sits just inside the top wall.
    expect(design.sketch.annotations[0]!.position.y).toBeGreaterThan(0);
    expect(design.sketch.annotations[0]!.position.y).toBeLessThan(1000);
  });

  it("puts doors and windows on the floor plan walls, doors swinging into the room", () => {
    const { design } = addScannedRoom(emptyDesign(), boxRoom(), id);
    const door = design.sketch.fixtures.find((f) => f.kind === "door")!;
    const window = design.sketch.fixtures.find((f) => f.kind === "window")!;
    expect(door.widthMm).toBe(900);
    expect(door.position.y).toBe(4000);
    // The leaf swings to the door's +y side when turned: into the room (up the page) here.
    const r = (door.rotationDeg * Math.PI) / 180;
    const swingY = door.flipY ? -Math.cos(r) : Math.cos(r);
    expect(swingY).toBeLessThan(0);
    expect(window).toMatchObject({ position: { x: 3000, y: 0 }, widthMm: 1200 });
    expect(window.rotationDeg % 180).toBe(0);
  });

  it("makes tables into table areas and other furniture into labelled outlines", () => {
    const { design } = addScannedRoom(emptyDesign(), boxRoom(), id);
    const table = byKind(design, "table")[0]!;
    expect(shapeBounds(shapeOf(design, table.shapeId))).toEqual({ minX: 1300, minY: 1400, maxX: 3700, maxY: 2600 });
    const tv = design.sketch.shapes.find((s) => s.label === "TV")!;
    expect(tv).toBeDefined();
    expect(design.areas.some((a) => a.shapeId === tv.id)).toBe(false);
  });

  it("straightens a room scanned at an angle", () => {
    const { design } = addScannedRoom(emptyDesign(), boxRoom(30), id);
    const shape = shapeOf(design, byKind(design, "floor")[0]!.shapeId);
    const b = shapeBounds(shape);
    expect([b.maxX - b.minX, b.maxY - b.minY]).toEqual([5000, 4000]);
  });

  it("goes beside what is already drawn and keeps names free", () => {
    const first = addScannedRoom(emptyDesign(), boxRoom(), id).design;
    const { design } = addScannedRoom(first, boxRoom(), id);
    expect(byKind(design, "floor").map((a) => a.name)).toEqual(["Floor 1", "Floor 2"]);
    const second = shapeOf(design, byKind(design, "floor")[1]!.shapeId);
    const firstRight = Math.max(...first.sketch.shapes.map((s) => shapeBounds(s).maxX));
    expect(shapeBounds(second).minX).toBeGreaterThan(firstRight);
    expect(byKind(design, "wall")).toHaveLength(8);
  });

  it("uses the floor's own outline when RoomPlan gives one (L-shaped room)", () => {
    const scan = {
      version: 1,
      walls: [{ category: "wall", dimensions: [6, 2.5, 0], transform: tf(3, 1.25, 0) }],
      // Floor corners in the floor's own space (here: the plan itself, y = 0).
      floors: [{ category: "floor", dimensions: [6, 4, 0], transform: tf(0, 0, 0), corners: [[0, 0, 0], [6, 0, 0], [6, 0, 2], [3, 0, 2], [3, 0, 4], [0, 0, 4]] }],
    };
    const { design } = addScannedRoom(emptyDesign(), scan, id);
    expect(shapeOf(design, byKind(design, "floor")[0]!.shapeId).points).toHaveLength(6);
  });

  it("refuses a scan with nothing in it", () => {
    expect(() => addScannedRoom(emptyDesign(), { version: 1 }, id)).toThrow(/no walls/);
    expect(() => addScannedRoom(emptyDesign(), { version: 2 }, id)).toThrow();
  });
});

describe("outlineFromWalls", () => {
  it("joins wall ends that nearly meet into corners", () => {
    const out = outlineFromWalls([
      [{ x: 0, y: 0 }, { x: 5000, y: 40 }],
      [{ x: 5020, y: 0 }, { x: 5000, y: 4000 }],
      [{ x: 0, y: 4000 }, { x: 5000, y: 3980 }],
      [{ x: 0, y: 4000 }, { x: 0, y: 0 }],
    ]);
    expect(out).toHaveLength(4);
    expect(out[1]!.x).toBeCloseTo(5010);
  });
});

describe("labels", () => {
  it("names RoomPlan categories for people", () => {
    expect(objectLabel("sofa")).toBe("Sofa");
    expect(objectLabel("washerDryer")).toBe("Washer / dryer");
    expect(describeScan({ walls: 4, doors: 1, windows: 2, objects: 0 })).toBe("Added the floor, ceiling and 4 walls, 1 door and 2 windows.");
  });
});
