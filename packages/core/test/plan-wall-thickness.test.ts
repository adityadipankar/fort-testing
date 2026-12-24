import { describe, expect, it } from "vitest";
import { keepWalls, wallThickness, type PlanPicture, type Point } from "../src";

/** A room 300 by 200 px at 10 mm to a pixel. */
const room: Point[] = [{ x: 60, y: 100 }, { x: 360, y: 100 }, { x: 360, y: 300 }, { x: 60, y: 300 }];
function drawing(draw: (box: (x0: number, y0: number, x1: number, y1: number) => void) => void): PlanPicture {
  const [width, height] = [440, 380];
  const light = new Uint8Array(width * height).fill(255);
  draw((x0, y0, x1, y1) => {
    for (let y = y0; y <= y1; y++) light.fill(0, y * width + x0, y * width + x1 + 1);
  });
  return { width, height, light };
}

describe("how thick walls are drawn", () => {
  it("measures each: two lines, a filled one, one with a door and furniture behind it, and none", () => {
    const picture = drawing((box) => {
      // Top: two lines 14 px apart, and a cabinet behind part of it.
      box(60, 100, 360, 100), box(60, 86, 360, 86), box(100, 60, 200, 60);
      // Right: solid, 30 px.
      box(360, 100, 390, 300);
      // Bottom: two lines 20 px apart, with a gap for a door and its jambs.
      box(60, 300, 150, 300), box(240, 300, 360, 300), box(60, 320, 150, 320), box(240, 320, 360, 320), box(150, 300, 150, 320), box(240, 300, 240, 320);
      // Left: a line by itself.
      box(60, 100, 60, 300);
    });
    const [top, right, bottom, left] = wallThickness(picture, 10, room);
    expect(top).toBeCloseTo(14, 0);
    expect(Math.abs(right! - 30)).toBeLessThan(1.1);
    expect(bottom).toBeCloseTo(20, 0);
    expect(left).toBeNull();
  });

  it("stays with its wall when a corner is added, moved or taken away", () => {
    const walls = [1, 2, 3, 4];
    const added = [room[0]!, { x: 200, y: 100 }, ...room.slice(1)];
    expect(keepWalls(room, added, walls)).toEqual([1, 1, 2, 3, 4]);
    expect(keepWalls(added, room, [1, 1, 2, 3, 4])).toEqual(walls);
    // Pulled out, the right wall is another wall; those beside it only got longer.
    expect(keepWalls(room, room.map((p) => (p.x === 360 ? { ...p, x: 420 } : p)), walls)).toEqual([1, undefined, 3, 4]);
  });
});
