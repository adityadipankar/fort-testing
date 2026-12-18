import { describe, expect, it } from "vitest";
import { revealViewport } from "../src/lib/reveal";

const box = { left: 0, top: 100, right: 400, bottom: 500 };
const v = { tx: 0, ty: 0, scale: 0.1 };

describe("revealViewport", () => {
  it("leaves the view alone when the item is already visible", () => {
    expect(revealViewport(v, { minX: 1000, minY: 2000, maxX: 2000, maxY: 3000 }, box, 20)).toBe(v);
  });

  it("pans just far enough to lift an item out from under a sheet", () => {
    // Item at screen y 600–700, sheet starts at 500.
    const next = revealViewport(v, { minX: 1000, minY: 6000, maxX: 2000, maxY: 7000 }, box, 20);
    expect(next.scale).toBe(0.1);
    expect(next.tx).toBe(0);
    expect(7000 * next.scale + next.ty).toBeCloseTo(480);
  });

  it("zooms out when the item can't fit at the current scale", () => {
    const next = revealViewport(v, { minX: 0, minY: 6000, maxX: 10000, maxY: 9000 }, box, 20);
    expect(next.scale).toBeCloseTo(0.036);
    const top = 6000 * next.scale + next.ty;
    const bottom = 9000 * next.scale + next.ty;
    expect(top).toBeGreaterThanOrEqual(119.9);
    expect(bottom).toBeLessThanOrEqual(480.1);
  });
});
