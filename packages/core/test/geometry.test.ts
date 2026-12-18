import { describe, expect, it } from "vitest";
import {
  pointOnFixture,
  angleAt,
  edgeLength,
  fitViewport,
  pointInShape,
  shapeEdges,
  snapOrthogonal,
  toScreen,
  toWorld,
  zoomAt,
  type Shape,
} from "../src";

const rect: Shape = { id: "r", kind: "rectangle", points: [{ x: 0, y: 0 }, { x: 4000, y: 2000 }], closed: false, edgeLengthsMm: {} };
const lShape: Shape = {
  id: "l", kind: "polygon", closed: true, edgeLengthsMm: { "0": 6100 },
  points: [{ x: 0, y: 0 }, { x: 6000, y: 0 }, { x: 6000, y: 800 }, { x: 4800, y: 800 }, { x: 4800, y: 2600 }, { x: 0, y: 2600 }],
};

describe("geometry", () => {
  it("converts between world and screen", () => {
    const v = { tx: 10, ty: 20, scale: 0.05 };
    const p = { x: 1000, y: 2000 };
    expect(toScreen(p, v)).toEqual({ x: 60, y: 120 });
    expect(toWorld(toScreen(p, v), v)).toEqual(p);
  });

  it("zooms around a fixed focus point", () => {
    const v = { tx: 0, ty: 0, scale: 0.05 };
    const focus = { x: 100, y: 100 };
    const before = toWorld(focus, v);
    const z = zoomAt(v, focus, 2);
    expect(z.scale).toBe(0.1);
    expect(toWorld(focus, z)).toEqual(before);
  });

  it("fits bounds into the screen", () => {
    const v = fitViewport({ minX: 0, minY: 0, maxX: 6000, maxY: 9400 }, 375, 600, 20);
    const br = toScreen({ x: 6000, y: 9400 }, v);
    expect(br.x).toBeLessThanOrEqual(375);
    expect(br.y).toBeLessThanOrEqual(600);
  });

  it("lists edges, closing closed shapes, and prefers measured lengths", () => {
    expect(shapeEdges(rect)).toHaveLength(4);
    expect(shapeEdges(lShape)).toHaveLength(6);
    expect(edgeLength(lShape, 0)).toEqual({ mm: 6100, measured: true });
    expect(edgeLength(lShape, 1)).toEqual({ mm: 800, measured: false });
  });

  it("tests containment", () => {
    expect(pointInShape({ x: 5500, y: 2000 }, lShape)).toBe(false); // the notch
    expect(pointInShape({ x: 2000, y: 2000 }, lShape)).toBe(true);
    expect(pointInShape({ x: 2000, y: 1000 }, rect)).toBe(true);
  });

  it("snaps near-orthogonal edges and measures angles", () => {
    expect(snapOrthogonal({ x: 0, y: 0 }, { x: 1000, y: 60 })).toEqual({ point: { x: 1000, y: 0 }, snapped: true });
    expect(snapOrthogonal({ x: 0, y: 0 }, { x: 50, y: 1000 }).point).toEqual({ x: 0, y: 1000 });
    expect(snapOrthogonal({ x: 0, y: 0 }, { x: 1000, y: 1000 }).snapped).toBe(false);
    expect(angleAt({ x: 0, y: 0 }, { x: 1000, y: 0 }, { x: 1000, y: 1000 })).toBeCloseTo(90);
  });
});

describe("pointOnFixture", () => {
  const c = { x: 100, y: 100 };
  it("hits a door anywhere on its leaf or swing, not beside it", () => {
    expect(pointOnFixture({ x: 140, y: 101 }, c, 0, "door", 50, 6)).toBe(true); // leaf
    expect(pointOnFixture({ x: 120, y: 120 }, c, 0, "door", 50, 6)).toBe(true); // swing
    expect(pointOnFixture({ x: 120, y: 80 }, c, 0, "door", 50, 6)).toBe(false); // behind the wall
    expect(pointOnFixture({ x: 180, y: 100 }, c, 0, "door", 50, 6)).toBe(false);
  });
  it("follows rotation", () => {
    // Rotated 90° clockwise, the leaf points down the screen.
    expect(pointOnFixture({ x: 101, y: 140 }, c, 90, "door", 50, 6)).toBe(true);
    expect(pointOnFixture({ x: 140, y: 101 }, c, 90, "door", 50, 6)).toBe(false);
  });
  it("hits a window along its whole length", () => {
    expect(pointOnFixture({ x: 70, y: 103 }, c, 0, "window", 70, 6)).toBe(true);
    expect(pointOnFixture({ x: 100, y: 120 }, c, 0, "window", 70, 6)).toBe(false);
    expect(pointOnFixture({ x: 103, y: 70 }, c, 90, "window", 70, 6)).toBe(true);
  });
});
