import { describe, expect, it } from "vitest";
import { behindWalls, catchAmong, crossingOf } from "../src/drawings/lineCatch";
import { linesToCatch, type PlanShapes } from "../src/drawings/planShapes";

type Shape = PlanShapes["shapes"][number];
const shape = (d: string, box: Shape["box"], more: Partial<Shape> = {}): Shape => ({ style: 'fill="none"', d, wrap: "", box, look: "thin", line: 1, words: false, ...more });
const page = (...shapes: Shape[]): PlanShapes => ({ width: 100, height: 100, steps: 10, open: "<svg>", defs: "", shapes });
const all = { x: 0, y: 0, width: 100, height: 100 };

describe("what a traced corner lands on in a drawing with its own lines", () => {
  const l = page(shape("M100 100l300 0l0 200", [100, 100, 400, 300]));

  it("has the lines where the file has them, with their ends and corners", () => {
    const { lines, corners } = linesToCatch(l, all);
    expect(lines).toEqual([{ a: { x: 10, y: 10 }, b: { x: 40, y: 10 } }, { a: { x: 40, y: 10 }, b: { x: 40, y: 30 } }]);
    expect(corners).toEqual([{ x: 10, y: 10 }, { x: 40, y: 30 }, { x: 40, y: 10 }]);
  });

  it("goes to a corner before a line, then anywhere along the line, and nowhere further off", () => {
    const { lines, corners } = linesToCatch(l, all);
    const near = catchAmong(corners, lines, true);
    expect(near({ x: 39.2, y: 10.1 }, 1)).toEqual({ point: { x: 40, y: 10 }, caught: null });
    expect(near({ x: 25.3, y: 10.4 }, 1)).toEqual({ point: { x: 25.3, y: 10 }, caught: lines[0] });
    expect(near({ x: 25, y: 14 }, 1)).toBeNull();
  });

  it("has a corner wherever the angle changes, however little, but not along a curve", () => {
    // 6 degrees, then 45, then straight on.
    const { corners } = linesToCatch(page(shape("M100 100l200 0l200 21l100 100l100 100", [100, 100, 700, 321])), all);
    expect(corners).toEqual([{ x: 10, y: 10 }, { x: 70, y: 32.1 }, { x: 30, y: 10 }, { x: 50, y: 12.1 }]);
    // Rounded to the file's steps, a straight line isn't quite.
    expect(linesToCatch(page(shape("M100 100l30 1l30 0", [100, 100, 160, 101])), all).corners).toHaveLength(2);
    // Where a straight line becomes a curve, and nowhere on the curve.
    expect(linesToCatch(page(shape("M100 100l200 0c110 0 200 90 200 200", [100, 100, 500, 300])), all).corners).toEqual([{ x: 10, y: 10 }, { x: 50, y: 30 }, { x: 30, y: 10 }]);
  });

  it("goes to a slanted corner a wall comes at, though its square end is nearer", () => {
    const { lines, corners } = linesToCatch(page(shape("M500 0l0 400l-300 300", [200, 0, 500, 700])), all);
    expect(catchAmong(corners, lines, true)({ x: 48.4, y: 41 }, 3, { from: [{ x: 10, y: 5 }] })).toEqual({ point: { x: 50, y: 40 }, caught: null });
  });

  it("finds where two lines cross, but not where the pieces of a curve meet", () => {
    const [a, b] = [{ a: { x: 0, y: 5 }, b: { x: 10, y: 5 } }, { a: { x: 4, y: 0 }, b: { x: 4, y: 10 } }];
    expect(catchAmong([], [a, b], true)({ x: 4.3, y: 5.2 }, 1)).toEqual({ point: { x: 4, y: 5 }, caught: null });
    expect(crossingOf(a, { a: { x: 10, y: 5 }, b: { x: 19, y: 7 } })).toBeNull();
    // One that ends on the other, as walls that meet in a T.
    expect(crossingOf(a, { a: { x: 6, y: 5 }, b: { x: 6, y: 9 } })).toEqual({ x: 6, y: 5 });
    const { corners } = linesToCatch(page(shape("M100 300c0 -110 90 -200 200 -200", [100, 100, 300, 300])), all);
    expect(corners).toEqual([{ x: 10, y: 30 }, { x: 30, y: 10 }]);
  });

  it("comes straight at a line, and stays level or held by Shift, when that is near", () => {
    const up = { a: { x: 50, y: 0 }, b: { x: 50, y: 100 } };
    const slant = { a: { x: 0, y: 0 }, b: { x: 60, y: 60 } };
    const near = catchAmong([], [up], true);
    const from = [{ x: 10, y: 40 }];
    expect(near({ x: 49.5, y: 42 }, 3, { from })).toEqual({ point: { x: 50, y: 40 }, caught: up });
    expect(near({ x: 49.5, y: 60 }, 3, { from })?.point).toEqual({ x: 50, y: 60 });
    // Square to a line at an angle, before level.
    const p = catchAmong([], [slant], true)({ x: 25.5, y: 25 }, 3, { from })!.point;
    expect([p.x, p.y].map((v) => +v.toFixed(6))).toEqual([25, 25]);
    expect(catchAmong([], [slant], true)({ x: 39.5, y: 41 }, 3, { from })?.point.y).toBeCloseTo(40);
    // A corner within reach goes first, also when the square end is nearer.
    expect(catchAmong([{ x: 50, y: 41 }], [up], true)({ x: 50, y: 41.2 }, 3, { from })?.point.y).toBe(41);
    expect(catchAmong([{ x: 50, y: 42.5 }], [up], true)({ x: 50, y: 40.2 }, 3, { from })?.point.y).toBe(42.5);
    expect(catchAmong([{ x: 50, y: 44 }], [up], true)({ x: 50, y: 40.2 }, 3, { from })?.point.y).toBe(40);
    // Held at 45 degrees it lands where it meets the line, and never off its way.
    expect(near({ x: 49, y: 79 }, 3, { from, held: true })?.point).toEqual({ x: 50, y: 80 });
    expect(near({ x: 40, y: 70 }, 3, { from, held: true })).toBeNull();
  });

  it("leaves out words, hatching and what was cropped away", () => {
    const { lines } = linesToCatch(page(shape("M100 100l100 0", [100, 100, 200, 100], { words: true }), shape("M100 200l100 0", [100, 200, 200, 200], { whole: true }), shape("M100 300l100 0", [100, 300, 200, 300]), shape("M100 900l100 0", [100, 900, 200, 900])), { x: 0, y: 0, width: 15, height: 50 });
    expect(lines).toEqual([{ a: { x: 10, y: 30 }, b: { x: 15, y: 30 } }]);
  });

  it("finds the lines behind a wall, along it only", () => {
    const wall = { p: { x: 0, y: 0 }, u: { x: 1, y: 0 }, out: { x: 0, y: -1 }, long: 20 };
    const at = (y: number, from = 0, to = 20) => ({ a: { x: from, y }, b: { x: to, y } });
    expect(behindWalls([at(-2), at(-2), at(-3.5, 5, 9), at(3), at(-9), at(-1, 0, 1), { a: { x: 3, y: 0 }, b: { x: 3, y: -2 } }], [wall, null], 5)).toEqual([[2, 3.5], []]);
  });
});
