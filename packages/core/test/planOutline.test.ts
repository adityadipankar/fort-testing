import { describe, expect, it } from "vitest";
import { outlineRoom, type PlanPicture } from "../src/index";

/** A plan at 20 mm a pixel, on paper. */
const MM = 20;
function sheet(width: number, height: number) {
  const light = new Uint8Array(width * height).fill(255);
  const box = (x: number, y: number, w: number, h: number, gray = 0) => {
    for (let v = y; v < y + h; v++) for (let u = x; u < x + w; u++) light[v * width + u] = gray;
  };
  return { picture: { width, height, light } as PlanPicture, box };
}
/** 6 × 4 m inside, with walls 200 mm thick and its corner at (50, 50). */
function room(gray = 0) {
  const s = sheet(420, 320);
  s.box(40, 40, 320, 10, gray);
  s.box(40, 250, 320, 10, gray);
  s.box(40, 40, 10, 220, gray);
  s.box(350, 40, 10, 220, gray);
  return s;
}
const bounds = (r: { x: number; y: number }[]) => [Math.min(...r.map((p) => p.x)), Math.min(...r.map((p) => p.y)), Math.max(...r.map((p) => p.x)), Math.max(...r.map((p) => p.y))];
/** Within a couple of pixels: 40 mm. */
const near = (found: number[], want: number[]) => found.forEach((v, i) => expect(Math.abs(v - want[i]!)).toBeLessThanOrEqual(2));

describe("a room's walls from one click", () => {
  it("finds the four corners, in black or in light gray", () => {
    for (const gray of [0, 200]) {
      const r = outlineRoom(room(gray).picture, MM, { x: 200, y: 150 })!;
      expect(r).toHaveLength(4);
      near(bounds(r), [50, 50, 350, 250]);
    }
  });

  it("closes a doorway and looks past furniture and letters", () => {
    const { picture, box } = room();
    box(150, 250, 45, 10, 255);
    box(100, 100, 100, 1);
    box(100, 140, 100, 1);
    box(100, 100, 1, 41);
    box(200, 100, 1, 41);
    for (let i = 0; i < 8; i++) box(230 + i * 8, 200, 4, 6);
    const r = outlineRoom(picture, MM, { x: 280, y: 100 })!;
    expect(r).toHaveLength(4);
    near(bounds(r), [50, 50, 350, 250]);
    // On the table itself, the same room.
    near(bounds(outlineRoom(picture, MM, { x: 150, y: 120 })!), [50, 50, 350, 250]);
  });

  it("follows an L", () => {
    const { picture, box } = room();
    box(250, 40, 10, 110);
    box(250, 140, 110, 10);
    const r = outlineRoom(picture, MM, { x: 100, y: 200 })!;
    expect(r).toHaveLength(6);
  });

  it("says nothing when no walls close around the click", () => {
    const { picture } = room();
    expect(outlineRoom(picture, MM, { x: 400, y: 300 })).toBeNull();
    expect(outlineRoom(picture, MM, { x: -5, y: 10 })).toBeNull();
    expect(outlineRoom(sheet(100, 100).picture, MM, { x: 50, y: 50 })).toBeNull();
  });
});
