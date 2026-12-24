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

  it("follows the short walls of a bay", () => {
    const { picture, box } = room();
    // Out by 400 mm for 2 m of the bottom wall, drawn as two thin faces.
    box(40, 250, 320, 10, 255);
    for (const [y, by] of [[250, 0], [259, 9]] as const) {
      box(50, y, 101 - by, 1);
      box(250 + by, y, 101 - by, 1);
      box(150 - by, y, 1, 21);
      box(250 + by, y, 1, 21);
      box(150 - by, y + 20, 101 + 2 * by, 1);
    }
    const r = outlineRoom(picture, MM, { x: 200, y: 150 })!;
    expect(r).toHaveLength(8);
    expect(Math.abs(bounds(r)[3]! - 270)).toBeLessThanOrEqual(3);
  });

  it("closes a doorway beside a corner, where the wall goes on for less than its own thickness", () => {
    const { picture, box } = room();
    // Two rooms side by side, and the door between them right against the top wall. The other room is open to the page.
    box(200, 95, 10, 155);
    box(350, 100, 10, 100, 255);
    box(350, 40, 70, 10);
    box(350, 250, 70, 10);
    box(350, 40, 10, 220, 255);
    const r = outlineRoom(picture, MM, { x: 100, y: 150 })!;
    expect(r).toHaveLength(4);
    near(bounds(r), [50, 50, 200, 250]);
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
