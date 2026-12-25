import { describe, expect, it } from "vitest";
import { moveOnSheet, resizeCursor, resizeOnSheet, resizeTurned, spunTo } from "../src/drawings/planDrag";

const space = { width: 400, height: 240 };
const was = { x: 100, y: 50, width: 100, height: 80 };
const scales = [20, 25, 50, 75, 100, 200].map((n) => ({ n }));

describe("a floor plan dragged on its sheet", () => {
  it("follows the pointer, and stops in the middle", () => {
    expect(moveOnSheet(was, 7, 9, space, false)).toEqual({ ...was, x: 107, y: 59 });
    expect(moveOnSheet(was, 48.5, 31, space, false)).toEqual({ ...was, x: 150, y: 80 });
    expect(moveOnSheet(was, 48.5, 31, space, true)).toEqual({ ...was, x: 148.5, y: 81 });
  });
  it("stops with the room itself in the middle, however its walls and the space around lie", () => {
    // The room's middle is 10 right and 4 up of the box's.
    expect(moveOnSheet(was, 40, 34, space, false, { x: 10, y: -4 })).toEqual({ ...was, x: 140, y: 84 });
    expect(moveOnSheet(was, 48.5, 31, space, false, { x: 10, y: -4 })).toEqual({ ...was, x: 148.5, y: 81 });
  });
  it("follows the pointer, with the opposite corner staying put", () => {
    const at = resizeOnSheet(was, 100, "se", 25, 20, scales);
    expect(at).toMatchObject({ x: 100, y: 50, scale: 80 });
    expect(at.width).toBeCloseTo(125);
    expect(at.height).toBeCloseTo(100);
  });
  it("holds on to a standard scale it comes close to, unless told not to", () => {
    expect(resizeOnSheet(was, 100, "se", 1, 0.8, scales)).toEqual({ ...was, scale: 100 });
    expect(resizeOnSheet(was, 100, "se", 1, 0.8, scales, true).scale).toBe(99);
    expect(resizeOnSheet(was, 100, "se", 99, 79, scales)).toEqual({ x: 100, y: 50, width: 200, height: 160, scale: 50 });
    expect(resizeOnSheet(was, 100, "nw", 50, 40, scales)).toEqual({ x: 150, y: 90, width: 50, height: 40, scale: 200 });
  });
  it("grows and shrinks around its middle with Alt, whichever corner is pulled", () => {
    const bigger = { x: 50, y: 10, width: 200, height: 160, scale: 50 };
    expect(resizeOnSheet(was, 100, "se", 50, 40, scales, false, true)).toEqual(bigger);
    expect(resizeOnSheet(was, 100, "nw", -50, -40, scales, false, true)).toEqual(bigger);
  });
  it("never turns over when pulled past its other corner", () => {
    expect(resizeOnSheet(was, 100, "se", -500, -500, scales).scale).toBe(5000);
  });
});

describe("a turned floor plan", () => {
  it("is resized along its own sides, with the opposite corner staying put", () => {
    // On its side, its right is down: the corner at the bottom right of the page is at the bottom left.
    const to = resizeTurned(was, 100, "se", -20, 25, scales, true, false, 90);
    expect(to.width).toBeCloseTo(125);
    const corner = (b: { x: number; y: number; width: number; height: number }) => ({ x: b.x + b.width / 2 + b.height / 2, y: b.y + b.height / 2 - b.width / 2 });
    expect(corner(to).x).toBeCloseTo(corner(was).x);
    expect(corner(to).y).toBeCloseTo(corner(was).y);
  });
  it("turns a degree at a time, or in steps of 15", () => {
    expect(spunTo(350, 12.4, false)).toBe(2);
    expect(spunTo(0, -8, true)).toBe(345);
    expect(spunTo(20, 20, true)).toBe(45);
  });
  it("has arrows that point the way a corner goes", () => {
    expect([315, 45, 90, 180, 360 + 20].map(resizeCursor)).toEqual(["nwse-resize", "nesw-resize", "ew-resize", "ns-resize", "ns-resize"]);
  });
});
