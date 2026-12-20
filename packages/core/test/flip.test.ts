import { describe, expect, it } from "vitest";
import { fixtureOnEdge, keepNewerSketchFields, emptyDesign, flipFixture, flipShape, resizeFixture, setFixtureWidth, type RoomDesign } from "../src";

function design(): RoomDesign {
  const d = emptyDesign();
  return {
    ...d,
    sketch: {
      ...d.sketch,
      shapes: [
        { id: "r", kind: "rectangle", points: [{ x: 0, y: 0 }, { x: 4000, y: 2000 }], closed: false, edgeLengthsMm: { 1: 2010 } },
        { id: "p", kind: "polygon", points: [{ x: 0, y: 0 }, { x: 3000, y: 0 }, { x: 0, y: 1000 }], closed: true, edgeLengthsMm: {} },
      ],
      fixtures: [{ id: "door", kind: "door", position: { x: 1000, y: 0 }, rotationDeg: 0 }],
      annotations: [],
    },
    areas: [{ id: "a", shapeId: "r", kind: "floor", name: "Floor" } as RoomDesign["areas"][number]],
    objects: [
      { id: "o", ref: "CA-01", name: "Camera", objectType: "camera", placement: { kind: "area", areaId: "a", position: { x: 500, y: 500 } }, rotationDeg: 45, coverage: { directionDeg: 90 }, notes: "", media: [], bomQuantity: 1, ports: [] } as RoomDesign["objects"][number],
    ],
  };
}

describe("flipping", () => {
  it("flips a door's hinge and swing in place", () => {
    let d = flipFixture(design(), "door", "x");
    expect(d.sketch.fixtures[0]).toMatchObject({ flipX: true, position: { x: 1000, y: 0 } });
    d = flipFixture(flipFixture(d, "door", "y"), "door", "x");
    expect(d.sketch.fixtures[0]!.flipX).toBe(false);
    expect(d.sketch.fixtures[0]!.flipY).toBe(true);
  });

  it("mirrors an area left–right with its door, objects and measured sides", () => {
    const d = flipShape(design(), "r", "x");
    const r = d.sketch.shapes[0]!;
    expect(r.points).toEqual([{ x: 0, y: 0 }, { x: 4000, y: 2000 }]);
    expect(r.edgeLengthsMm).toEqual({ 3: 2010 });
    const door = d.sketch.fixtures[0]!;
    expect(door.position).toEqual({ x: 3000, y: 0 });
    expect(door.rotationDeg).toBe(180);
    expect(door.flipY).toBe(true);
    const o = d.objects[0]!;
    expect(o.placement).toMatchObject({ position: { x: 3500, y: 500 } });
    expect(o.rotationDeg).toBe(315);
    expect(o.coverage?.directionDeg).toBe(270);
  });

  it("mirrors a polygon top–bottom about its middle", () => {
    const d = flipShape(design(), "p", "y");
    expect(d.sketch.shapes[1]!.points).toEqual([{ x: 0, y: 1000 }, { x: 3000, y: 1000 }, { x: 0, y: 0 }]);
  });
});

describe("resizing doors and windows", () => {
  const withWindow = (): RoomDesign => {
    const d = design();
    return { ...d, sketch: { ...d.sketch, fixtures: [...d.sketch.fixtures, { id: "win", kind: "window", position: { x: 2000, y: 2000 }, rotationDeg: 0, widthMm: 1200 }] } };
  };

  it("drags a door's far end along its wall, keeping its hinge", () => {
    const f = resizeFixture(design(), "door", 1, { x: 2213, y: 340 }).sketch.fixtures[0]!;
    expect(f).toMatchObject({ position: { x: 1000, y: 0 }, widthMm: 1210 });
  });

  it("drags a door's hinge end, keeping its far end", () => {
    const f = resizeFixture(design(), "door", 0, { x: 1300, y: 0 }).sketch.fixtures[0]!;
    expect(f).toMatchObject({ position: { x: 1300, y: 0 }, widthMm: 600 });
  });

  it("narrows a window from one end, keeping the other, and never below the minimum", () => {
    const f = resizeFixture(withWindow(), "win", 0, { x: 2000, y: 2000 }).sketch.fixtures[1]!;
    expect(f).toMatchObject({ position: { x: 2300, y: 2000 }, widthMm: 600 });
    expect(resizeFixture(withWindow(), "win", 1, { x: 0, y: 2000 }).sketch.fixtures[1]!.widthMm).toBe(300);
    expect(setFixtureWidth(withWindow(), "win", 800).sketch.fixtures[1]).toMatchObject({ position: { x: 2000, y: 2000 }, widthMm: 800 });
  });
});

describe("an older build saving", () => {
  it("keeps a door's flips it doesn't know about", () => {
    const saved = flipFixture(design(), "door", "x");
    const out = keepNewerSketchFields(saved, design());
    expect(out.sketch.fixtures[0]!.flipX).toBe(true);
  });
});

describe("placing a door or window", () => {
  it("lands on the nearest wall, centred on the drop and along it", () => {
    expect(fixtureOnEdge(design(), "door", { x: 4050, y: 1000 }, 900, 100)).toEqual({ position: { x: 4000, y: 550 }, rotationDeg: 90 });
    expect(fixtureOnEdge(design(), "window", { x: 2000, y: 1960 }, 1200, 100)).toMatchObject({ position: { x: 2000, y: 2000 } });
    expect(fixtureOnEdge(design(), "window", { x: 9000, y: 9000 }, 1200, 100)).toEqual({ position: { x: 9000, y: 9000 }, rotationDeg: 0 });
  });
});
