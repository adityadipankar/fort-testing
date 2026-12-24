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
  it("goes from one standard scale to the next, with the opposite corner staying put", () => {
    expect(resizeOnSheet(was, 100, "se", 4, 3, scales)).toEqual({ ...was, scale: 100 });
    expect(resizeOnSheet(was, 100, "se", 90, 70, scales)).toEqual({ x: 100, y: 50, width: 200, height: 160, scale: 50 });
    expect(resizeOnSheet(was, 100, "nw", 50, 40, scales)).toEqual({ x: 150, y: 90, width: 50, height: 40, scale: 200 });
  });
  it("stays the smallest it can be when pulled past its other corner", () => {
    expect(resizeOnSheet(was, 100, "se", -500, -500, scales).scale).toBe(200);
  });
});
