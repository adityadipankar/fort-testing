import { describe, expect, it } from "vitest";
import { angleOf, pointAtLength, rectCorner } from "../src";

describe("typed lengths while drawing", () => {
  it("places the next point at the typed length towards the pointer", () => {
    expect(pointAtLength({ x: 0, y: 0 }, { x: 10, y: 0 }, 3200)).toEqual({ x: 3200, y: 0 });
    expect(pointAtLength({ x: 100, y: 100 }, { x: 100, y: 50 }, 2000)).toEqual({ x: 100, y: -1900 });
  });
  it("uses a typed angle (counter-clockwise from +x as seen on screen)", () => {
    expect(pointAtLength({ x: 0, y: 0 }, { x: 10, y: 0 }, 1000, 90)).toEqual({ x: 0, y: -1000 });
    const p = pointAtLength({ x: 0, y: 0 }, { x: 0, y: 0 }, 1000, 45);
    expect(p.x).toBeCloseTo(707.107, 2);
    expect(p.y).toBeCloseTo(-707.107, 2);
  });
  it("reads the pointer's angle", () => {
    expect(angleOf({ x: 0, y: 0 }, { x: 0, y: -5 })).toBe(90);
    expect(angleOf({ x: 0, y: 0 }, { x: -5, y: 0 })).toBe(180);
  });
  it("sizes a rectangle on the pointer's side", () => {
    expect(rectCorner({ x: 0, y: 0 }, { x: -50, y: 80 }, 4000, 3000)).toEqual({ x: -4000, y: 3000 });
    expect(rectCorner({ x: 0, y: 0 }, { x: 50, y: 80 }, 4000, null)).toEqual({ x: 4000, y: 80 });
  });
});
