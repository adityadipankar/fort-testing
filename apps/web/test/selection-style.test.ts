import type { Shape } from "@signal/core";
import { describe, expect, it } from "vitest";
import { bearing, HANDLE_DEG, menuPosition, polar, ROTATE_HANDLE_GAP, selectionRing, shapeHandle } from "../src/ui/selectionStyle";

describe("sketch selection", () => {
  it("keeps the dashed ring clear of the symbol, more as it grows", () => {
    expect(selectionRing(6)).toBe(6 + 4 + 8);
    expect(selectionRing(24)).toBe(24 + 14 + 8);
  });
  it("hangs an area's handle straight below its bottom edge", () => {
    const s: Shape = { id: "s", kind: "rectangle", points: [{ x: 0, y: 0 }, { x: 1000, y: 600 }], closed: false, edgeLengthsMm: {} };
    const h = shapeHandle(s, { scale: 0.1, tx: 5, ty: 0 });
    const at = polar(h.pivot, h.reach, HANDLE_DEG);
    expect(at.x).toBeCloseTo(55);
    expect(at.y).toBeCloseTo(60 + 2 * ROTATE_HANDLE_GAP);
  });
  it("reads back the angle a point was put at", () => {
    const c = { x: 10, y: 10 };
    for (const deg of [0, 45, 90, 170]) expect(bearing(c, polar(c, 50, deg))).toBeCloseTo(deg);
  });
  it("puts the menu above, on the canvas, and below when there is no room", () => {
    const menu = { w: 100, h: 40 };
    const canvas = { w: 800, inset: 20 };
    expect(menuPosition({ x: 400, top: 300, bottom: 400 }, menu, canvas)).toEqual({ x: 350, y: 252 });
    expect(menuPosition({ x: 30, top: 300, bottom: 400 }, menu, canvas).x).toBe(28);
    expect(menuPosition({ x: 790, top: 300, bottom: 400 }, menu, canvas).x).toBe(692);
    expect(menuPosition({ x: 400, top: 50, bottom: 400 }, menu, canvas).y).toBe(408);
    expect(menuPosition({ x: 400, top: -900, bottom: -500 }, menu, canvas).y).toBe(28);
  });
});
