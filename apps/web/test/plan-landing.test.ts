import { describe, expect, it } from "vitest";
import { cropToRooms, isShown } from "../src/drawings/crop";
import { printedMm } from "../src/drawings/planFile";
import { quarterCircles, type PlanShapes } from "../src/drawings/planShapes";

const PT = 25.4 / 72;
const box = (x: number, y: number, w: number, h: number) => [{ x, y }, { x: x + w, y }, { x: x + w, y: y + h }, { x, y: y + h }];

describe("a page that lands as it is", () => {
  it("guesses its size by the scale written on it", () => {
    expect(printedMm(["PLAN", "SCALE 1:50"])).toBeCloseTo(50 * PT);
    expect(printedMm([`1/4" = 1'-0"`])).toBeCloseTo(48 * PT);
    // The plan is drawn smaller than its details.
    expect(printedMm(["1:100", "1:20"])).toBeCloseTo(100 * PT);
    expect(printedMm(["Room 1", "10:30"])).toBeUndefined();
  });

  it("crops right around every room picked, and never past the page", () => {
    const plan = { room: box(100, 100, 200, 100), walls: [10, 10, 10, 10], moreRooms: [{ room: box(400, 300, 100, 100), walls: [10, 10, 10, 10] }], mmPerUnit: 10, width: 515, height: 1000 };
    expect(cropToRooms(plan)).toEqual({ x: 90, y: 90, width: 420, height: 320 });
    // As far around them as was set, walls or not.
    expect(cropToRooms({ ...plan, around: 50 })).toEqual({ x: 50, y: 50, width: 465, height: 400 });
  });

  it("knows what of the page the sheet hides", () => {
    const plan = { room: box(100, 100, 200, 100), walls: [10, 10, 10, 10], mmPerUnit: 10, fade: 100 };
    const crop = { x: 0, y: 0, width: 500, height: 500 };
    const seen = (x: number, y: number, change = {}) => isShown({ ...plan, ...change }, crop, { x, y });
    expect([seen(200, 150), seen(305, 150), seen(320, 150)]).toEqual([true, true, false]);
    expect([seen(320, 150, { around: 30 }), seen(340, 150, { around: 30 })]).toEqual([true, false]);
    expect([seen(400, 400, { fade: 65 }), seen(600, 150, { fade: 65 })]).toEqual([true, false]);
  });

  const shape = (d: string): PlanShapes["shapes"][number] => ({ style: 'fill="none"', d, wrap: "", box: [0, 0, 1000, 1000], look: "", line: 1, words: false });
  const page = (...d: string[]): PlanShapes => ({ width: 100, height: 100, steps: 10, open: "<svg>", defs: "", shapes: d.map(shape) });
  const round = (p: { x: number; y: number }) => [Math.round(p.x), Math.round(p.y)];

  it("reads a door's swing from a curve, and which end the leaf is at", () => {
    const [arc, ...rest] = quarterCircles(page("M500 100c0 221-179 400-400 400", "M100 100l0 400"), new Set());
    expect(rest).toEqual([]);
    expect(round(arc!.center)).toEqual([10, 10]);
    expect(arc!.ends.map(round)).toEqual([[50, 10], [10, 50]]);
    expect(arc!.open).toBe(1);
    expect(quarterCircles(page("M500 100c0 221-179 400-400 400"), new Set([0]))).toEqual([]);
  });

  it("reads one drawn in dashes", () => {
    const at = (deg: number) => [Math.round(100 + 400 * Math.cos((deg * Math.PI) / 180)), Math.round(100 + 400 * Math.sin((deg * Math.PI) / 180))] as const;
    const dash = (from: number) => {
      const [a, b, c] = [at(from), at(from + 3), at(from + 6)];
      return `M${a[0]} ${a[1]}l${b[0] - a[0]} ${b[1] - a[1]}l${c[0] - b[0]} ${c[1] - b[1]}`;
    };
    const arcs = quarterCircles(page(...[0, 12, 24, 36, 48, 60, 72, 84].map(dash)), new Set());
    expect(arcs).toHaveLength(1);
    expect(Math.hypot(arcs[0]!.center.x - 10, arcs[0]!.center.y - 10)).toBeLessThan(1);
  });
});
