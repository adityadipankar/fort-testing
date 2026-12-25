import { describe, expect, it } from "vitest";
import { moveOnSheet, resizeOnSheet } from "../src/drawings/planDrag";

const space = { width: 400, height: 240 };
const was = { x: 100, y: 50, width: 100, height: 80 };
const scales = [20, 25, 50, 75, 100, 200].map((n) => ({ n }));

describe("a floor plan dragged on its sheet", () => {
  it("follows the pointer, and stops in the middle", () => {
    expect(moveOnSheet(was, 7, 9, space, false)).toEqual({ ...was, x: 107, y: 59 });
    expect(moveOnSheet(was, 48.5, 31, space, false)).toEqual({ ...was, x: 150, y: 80 });
    expect(moveOnSheet(was, 48.5, 31, space, true)).toEqual({ ...was, x: 148.5, y: 81 });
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
