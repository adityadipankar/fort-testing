import { describe, expect, it } from "vitest";
import type { PlanShapes } from "../src/drawings/planShapes";
import { pointTurner, toLevel, turnedSize, turnPath, turnPlanShapes } from "../src/drawings/planTurn";

describe("straightening a plan", () => {
  it("turns a line to level or upright, whichever is nearer and whichever end came first", () => {
    expect(toLevel({ x: 0, y: 0 }, { x: 100, y: 10 })).toBeCloseTo(-5.71, 2);
    expect(toLevel({ x: 100, y: 10 }, { x: 0, y: 0 })).toBeCloseTo(-5.71, 2);
    expect(toLevel({ x: 0, y: 0 }, { x: -10, y: 100 })).toBeCloseTo(-5.71, 2);
    const [a, b] = [{ x: 20, y: 30 }, { x: 80, y: 45 }];
    const turn = pointTurner(toLevel(a, b), { width: 100, height: 60 }, { width: 120, height: 90 });
    expect(turn(a).y).toBeCloseTo(turn(b).y);
  });

  it("keeps all of the page", () => {
    const from = { width: 200, height: 100 };
    const to = turnedSize(from, 20);
    const corners = [{ x: 0, y: 0 }, { x: 200, y: 0 }, { x: 200, y: 100 }, { x: 0, y: 100 }].map(pointTurner(20, from, to));
    expect(Math.min(...corners.map((p) => p.x))).toBeCloseTo(0);
    expect(Math.max(...corners.map((p) => p.y))).toBeCloseTo(to.height);
  });

  it("follows every kind of path, back to where a shape started", () => {
    const turn = pointTurner(90, { width: 100, height: 100 }, { width: 100, height: 100 });
    expect(turnPath("M10 20l30 0 0 10zm5 5c1 0 2 0 3 1", turn)).toEqual({ d: "M80 10l0 30 -10 0zm-5 5c0 1 0 2 -1 3", box: [70, 10, 80, 40] });
    expect(turnPath("M10 20H40V30H10z", turn).d).toBe("M80 10L80 40L70 40L70 10z");
  });

  it("turns words and clips too, and the page's own size", () => {
    const page: PlanShapes = {
      width: 100, height: 50, steps: 10,
      open: '<svg width="100" height="50" viewBox="0 0 1000 500" stroke-width="3">',
      defs: '<defs><clipPath id="b0"><path d="M0 0H100V100H0z"/></clipPath></defs>',
      shapes: [{ style: null, d: '<text transform="matrix(1 0 0 1 100 50)">A</text>', wrap: "", box: [100, 0, 200, 50], look: "words", line: 0, words: true }],
    };
    const t = turnPlanShapes(page, 90);
    expect(t.open).toBe('<svg width="50" height="100" viewBox="0 0 500 1000" stroke-width="3">');
    expect(t.defs).toContain('d="M500 0L500 100L400 100L400 0z"');
    expect(t.shapes[0]).toMatchObject({ d: '<text transform="matrix(0 1 -1 0 450 100)">A</text>', box: [450, 100, 500, 200] });
  });
});
