import { describe, expect, it } from "vitest";
import { moveFixtureSnapped, type RoomDesign } from "../src";

const room = { id: "s1", kind: "rectangle" as const, points: [{ x: 0, y: 0 }, { x: 5000, y: 4000 }], closed: false, edgeLengthsMm: {} };
const design = (f: RoomDesign["sketch"]["fixtures"][number]) => ({ sketch: { shapes: [room], fixtures: [f], annotations: [] } }) as unknown as RoomDesign;
const fx = (d: RoomDesign) => d.sketch.fixtures[0]!;

describe("moveFixtureSnapped", () => {
  it("snaps a door near a wall onto it, centred on the drop", () => {
    const r = moveFixtureSnapped(design({ id: "d", kind: "door", position: { x: 0, y: 0 }, rotationDeg: 0, widthMm: 900 }), "d", { x: 2000, y: 150 }, 300);
    expect(r.wall).toBe("s1:0");
    expect(fx(r.design).position).toEqual({ x: 1550, y: 0 });
    expect(fx(r.design).rotationDeg).toBe(0);
  });
  it("turns a window to run along a side wall", () => {
    const r = moveFixtureSnapped(design({ id: "w", kind: "window", position: { x: 0, y: 0 }, rotationDeg: 0, widthMm: 1200 }), "w", { x: 4900, y: 2000 }, 300);
    expect(r.wall).not.toBeNull();
    expect(fx(r.design).position).toEqual({ x: 5000, y: 2000 });
    expect([90, 270]).toContain(fx(r.design).rotationDeg);
  });
  it("moves freely away from walls", () => {
    const r = moveFixtureSnapped(design({ id: "w", kind: "window", position: { x: 0, y: 0 }, rotationDeg: 30, widthMm: 1200 }), "w", { x: 2500, y: 2000 }, 300);
    expect(r.wall).toBeNull();
    expect(fx(r.design)).toMatchObject({ position: { x: 2500, y: 2000 }, rotationDeg: 30 });
  });
  it("snaps to any wall with an unlimited reach", () => {
    expect(moveFixtureSnapped(design({ id: "w", kind: "window", position: { x: 0, y: 0 }, rotationDeg: 0, widthMm: 1200 }), "w", { x: 2500, y: 1500 }, Infinity).wall).not.toBeNull();
  });
});
