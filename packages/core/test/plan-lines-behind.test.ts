import { describe, expect, it } from "vitest";
import { linesBehindWalls } from "../src/index";

const W = 200;
/** White, with these boxes filled. */
const picture = (...boxes: [number, number, number, number][]) => {
  const light = new Uint8Array(W * W).fill(255);
  for (const [x0, y0, x1, y1] of boxes) for (let y = y0; y < y1; y++) light.fill(0, y * W + x0, y * W + x1);
  return { width: W, height: W, light };
};
const room = [{ x: 50, y: 50 }, { x: 150, y: 50 }, { x: 150, y: 150 }, { x: 50, y: 150 }];

describe("the lines behind a room's walls", () => {
  it("has the end of a solid wall, and each line of a hollow one", () => {
    const [top, right, bottom] = linesBehindWalls(picture([50, 38, 150, 50], [150, 50, 151, 150], [160, 50, 161, 150]), room, 30, 2);
    expect(top).toHaveLength(1);
    expect(Math.abs(top![0]! - 12)).toBeLessThan(1);
    expect(right).toHaveLength(1);
    expect(Math.abs(right![0]! - 10.5)).toBeLessThan(1);
    expect(bottom).toEqual([]);
  });
  it("leaves out what is only beside a part of the wall", () => {
    expect(linesBehindWalls(picture([60, 30, 75, 40]), room, 30, 2)[0]).toEqual([]);
  });
});
