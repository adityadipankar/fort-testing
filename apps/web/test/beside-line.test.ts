import { describe, expect, it } from "vitest";
import { besideLine } from "../src/drawings/besideLine";

const box = { w: 200, h: 40 };
const view = { w: 1000, h: 600 };
const at = (a: [number, number], b: [number, number]) => besideLine({ x: a[0], y: a[1] }, { x: b[0], y: b[1] }, box, view);

describe("where a line's length is asked for", () => {
  it("is above a level line, whichever end came first", () => {
    expect(at([300, 300], [700, 300])).toEqual({ x: 400, y: 244 });
    expect(at([700, 300], [300, 300])).toEqual({ x: 400, y: 244 });
  });
  it("is to the right of an upright line, or to its left where that has no room", () => {
    expect(at([500, 100], [500, 500])).toEqual({ x: 516, y: 280 });
    expect(at([900, 500], [900, 100])).toEqual({ x: 684, y: 280 });
  });
  it("goes below a line at the top, and stays in view beside one in a corner", () => {
    expect(at([300, 20], [700, 20])).toEqual({ x: 400, y: 36 });
    expect(at([0, 300], [60, 300])).toEqual({ x: 16, y: 244 });
  });
  it("stays by the part of the line that is in view", () => {
    expect(at([-3000, 300], [500, 300])).toEqual({ x: 150, y: 244 });
  });
});
