import { describe, expect, it } from "vitest";
import { wallLine, type Point } from "@signal/core";
import { caughtAlong, caughtMove } from "../src/drawings/openingCatch";

const room: Point[] = [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 80 }, { x: 0, y: 80 }];
const top = wallLine(room, 0)!;
const right = wallLine(room, 1)!;

describe("lining up a door, window or gap", () => {
  it("slides along its wall into line with a point on the opposite wall", () => {
    expect(caughtAlong(top, 37, 0, 5, [0, 100], [{ x: 40, y: 80 }])).toEqual({ along: 40, to: { x: 40, y: 80 } });
    expect(caughtAlong(right, 33, 0, 5, [0, 80], [{ x: 0, y: 30 }])).toEqual({ along: 30, to: { x: 0, y: 30 } });
  });
  it("puts the wall's own ends and neighbors first", () => {
    expect(caughtAlong(top, 37, 0, 5, [0, 100, 33], [{ x: 38, y: 80 }])).toEqual({ along: 33, to: null });
  });
  it("shows the nearest of several in the same line, and none out of reach", () => {
    expect(caughtAlong(top, 39, 0, 5, [], [{ x: 40, y: 80 }, { x: 40, y: 20 }])?.to).toEqual({ x: 40, y: 20 });
    expect(caughtAlong(top, 60, 0, 5, [], [{ x: 40, y: 80 }])).toBeNull();
    expect(caughtAlong(top, 40, 0, 0, [0, 40], [{ x: 40, y: 80 }])).toBeNull();
  });
  it("lines up the point on the outer edge of a slanted wall", () => {
    const slant = wallLine([{ x: 0, y: 0 }, { x: 60, y: 60 }, { x: 0, y: 60 }], 0)!;
    const c = caughtAlong(slant, 40, 10, 8, [], [{ x: 34, y: 60 }])!;
    expect(slant.p.x + slant.u.x * c.along + slant.out.x * 10).toBeCloseTo(34);
  });
  it("moves a whole opening by the end with the least to go", () => {
    expect(caughtMove(top, 21, 20, 5, [0, 100], [{ x: 40, y: 80 }, { x: 25, y: 80 }])).toEqual({ from: 20, to: { x: 40, y: 80 }, end: "to" });
    expect(caughtMove(top, 78, 20, 5, [0, 100], [{ x: 79, y: 80 }])).toEqual({ from: 80, to: null, end: "to" });
  });
});
