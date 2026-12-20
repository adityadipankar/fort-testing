import { describe, expect, it } from "vitest";
import { lead, nextCableMode, revealed, stubs } from "../src/editor/cableView";

describe("cable view", () => {
  it("cycles Show, Hint, Hide", () => {
    expect(nextCableMode("show")).toBe("hint");
    expect(nextCableMode("hint")).toBe("hide");
    expect(nextCableMode("hide")).toBe("show");
  });

  it("cuts a stub from each end, round corners included", () => {
    const route = [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 50 }, { x: 60, y: 50 }];
    const a0 = lead(route, 24);
    expect(a0).toHaveLength(3);
    expect(a0[2]!.x).toBeCloseTo(10);
    expect(a0[2]!.y).toBeCloseTo(14);
    const [a, b] = stubs(route, 24);
    expect(a[0]).toEqual({ x: 0, y: 0 });
    expect(b[0]).toEqual({ x: 60, y: 50 });
    expect(b[1]!.x).toBeCloseTo(36);
    expect(b[1]!.y).toBeCloseTo(50);
  });

  it("keeps a short cable whole", () => {
    const route = [{ x: 0, y: 0 }, { x: 5, y: 0 }];
    expect(lead(route, 24)).toEqual(route);
  });

  it("opens a cable for its ports, its stub or a selection", () => {
    const c = { id: "c1", from: "o1:p1", to: "o2:p3" };
    expect(revealed(c, {})).toBe(false);
    expect(revealed(c, { hoverPort: "o2:p3" })).toBe(true);
    expect(revealed(c, { hoverPort: "o9:p1" })).toBe(false);
    expect(revealed(c, { hoverCable: "c1" })).toBe(true);
    expect(revealed(c, { active: true })).toBe(true);
  });
});
