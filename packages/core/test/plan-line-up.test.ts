import { describe, expect, it } from "vitest";
import { lineUp, wallsDrawn, type PlanPicture } from "../src";

type Box = [number, number, number, number];
/** Rooms as outlines, on a page of some size, moved by so much. */
function drawing(width: number, height: number, boxes: Box[], dx = 0, dy = 0): PlanPicture {
  const light = new Uint8Array(width * height).fill(255);
  const dot = (x: number, y: number) => x >= 0 && y >= 0 && x < width && y < height && (light[y * width + x] = 0);
  for (const [x0, y0, x1, y1] of boxes) {
    for (let x = x0; x <= x1; x++) (dot(x + dx, y0 + dy), dot(x + dx, y1 + dy));
    for (let y = y0; y <= y1; y++) (dot(x0 + dx, y + dy), dot(x1 + dx, y + dy));
  }
  return { width, height, light };
}
const floor: Box[] = [[20, 20, 180, 140], [180, 20, 300, 90], [180, 90, 300, 140], [60, 60, 100, 75], [20, 140, 120, 230]];

describe("lining a new floor plan up with the old one", () => {
  const old = drawing(320, 250, floor);
  it("finds it where it moved to, with rooms added around it", () => {
    const now = drawing(700, 600, [...floor, [300, 20, 420, 140], [20, 230, 300, 330]], 203, 117);
    const at = lineUp(old, now, { dx: 0, dy: 0 })!;
    expect([at.dx, at.dy]).toEqual([203, 117]);
    expect(at.fit).toBeGreaterThan(0.85);
  });
  it("leaves it where it was when that fits as well as another place", () => {
    const now = drawing(700, 600, [...floor, ...floor.map(([a, b, c, d]) => [a + 330, b, c + 330, d] as Box)], 10, 5);
    expect(lineUp(old, now, { dx: 341, dy: 4 })).toMatchObject({ dx: 340, dy: 5 });
    expect(lineUp(old, now, { dx: 9, dy: 6 })).toMatchObject({ dx: 10, dy: 5 });
  });
  it("says so when it is another floor, and nothing of an empty page", () => {
    expect(lineUp(old, drawing(700, 600, [[50, 50, 400, 70], [90, 200, 130, 580], [300, 100, 640, 500]]), { dx: 0, dy: 0 })!.fit).toBeLessThan(0.55);
    expect(lineUp(drawing(100, 100, []), old, { dx: 0, dy: 0 })).toBeNull();
  });
  it("tells which walls are no longer drawn where they were", () => {
    const room = [{ x: 20, y: 20 }, { x: 200, y: 20 }, { x: 200, y: 140 }, { x: 20, y: 140 }];
    const drawn = wallsDrawn(old, 20, room);
    expect(drawn.map((d) => d > 0.6)).toEqual([true, false, true, true]);
  });
});
