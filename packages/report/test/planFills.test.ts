import { carryFills, FloorPlan, type PlanFill } from "@signal/core";
import { describe, expect, it } from "vitest";
import { fillRings, floorPlanSvg, wallRun } from "../src";

const area = (rings: { x: number; y: number }[][]) => rings.reduce((sum, r) => sum + Math.abs(r.reduce((s, a, i) => s + a.x * r[(i + 1) % r.length]!.y - r[(i + 1) % r.length]!.x * a.y, 0)) / 2, 0);
const square = [{ x: 200, y: 200 }, { x: 600, y: 200 }, { x: 600, y: 500 }, { x: 200, y: 500 }];
const plan = (more: Partial<FloorPlan> = {}) => FloorPlan.parse({ key: "k.svg", width: 1000, height: 800, crop: { x: 0, y: 0, width: 1000, height: 800 }, mmPerUnit: 10, room: square, walls: [20, 20, 20, 20], ...more });
const floor: PlanFill = { color: "blue", at: { x: 400, y: 300 }, traced: "room" };
const wall: PlanFill = { color: "red", at: { x: 400, y: 200 }, traced: "wall" };

describe("colors on a floor plan", () => {
  it("fill the walls all the way around, or up to their openings", () => {
    expect(area(wallRun(plan(), wall.at))).toBeCloseTo(440 * 340 - 400 * 300);
    // Two openings in the top wall: only what is between them.
    const cut = plan({ openings: [{ kind: "door", a: { x: 250, y: 200 }, b: { x: 340, y: 200 } }, { kind: "window", a: { x: 460, y: 200 }, b: { x: 560, y: 200 } }] });
    expect(area(wallRun(cut, wall.at))).toBeCloseTo(120 * 20);
    // The rest, around the other three walls.
    expect(area(wallRun(cut, { x: 600, y: 300 }))).toBeCloseTo(440 * 340 - 400 * 300 - 310 * 20);
  });

  it("wait while a room is open, and count a gap as closed", () => {
    expect(fillRings(plan({ walls: [20, 20, 20, 0] }), floor)).toBeNull();
    const gap = plan({ room: [square[0]!, { x: 300, y: 200 }, { x: 400, y: 200 }, ...square.slice(1)], walls: [20, 0, 20, 20, 20, 20] });
    expect(fillRings(gap, floor)).toHaveLength(1);
  });

  it("go along when a wall is moved", () => {
    const before = plan({ fills: [floor, wall] });
    const after = { room: square.map((p) => (p.y === 200 ? { ...p, y: 100 } : p)), walls: before.walls };
    expect(carryFills(before, after)?.[1]?.at).toEqual({ x: 400, y: 100 });
    expect(carryFills(before, { room: [], walls: undefined })).toBeUndefined();
  });

  it("lie under a clean room's lines and over the architect's drawing", () => {
    const draw = (p: FloorPlan) => floorPlanSvg(p, { width: 400, height: 250 }, "mm", "plan.svg", [], { outlines: true, fades: true, softens: true, fills: true, lengths: true });
    const table: PlanFill = { color: "amber", at: { x: 50, y: 50 }, rings: [[{ x: 20, y: 20 }, { x: 90, y: 20 }, { x: 90, y: 90 }]] };
    const over = draw(plan({ fills: [floor, table] }));
    expect(over.match(/data-fill=/g)).toHaveLength(2);
    expect(over).toContain("mix-blend-mode:multiply");
    const clean = draw(plan({ clean: true, fills: [floor, table] }));
    expect(clean.match(/data-fill=/g)).toHaveLength(1);
    expect(clean.indexOf("fp-fills")).toBeLessThan(clean.indexOf("stroke-width=\"0.18\""));
    expect(draw(plan())).not.toContain("fp-fills");
  });

  it("fill one of several traced rooms, and none that is only outlined", () => {
    const next = square.map((p) => ({ ...p, x: p.x + 420 }));
    const several = plan({ moreRooms: [{ room: next, walls: [20, 20, 20, 20] }], traced: true, clean: true });
    expect(fillRings(several, { ...floor, at: { x: 800, y: 300 } })).toEqual([next]);
    expect(fillRings(several, floor)).toEqual([square]);
    expect(fillRings(plan({ traced: false }), floor)).toBeNull();
  });
});
