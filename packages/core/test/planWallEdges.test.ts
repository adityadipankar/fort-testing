import { describe, expect, it } from "vitest";
import { doorSwing, nearestWall, withinWall, wallEdges, type PlanPicture, type Point } from "../src";

/** A room 300 by 200 px at 10 mm to a pixel, its walls 14 px thick, with something drawn in the top one. */
function drawing(draw: (dot: (x: number, y: number) => void) => void): PlanPicture {
  const [width, height] = [400, 320];
  const light = new Uint8Array(width * height).fill(255);
  const dot = (x: number, y: number) => void (light[Math.round(y) * width + Math.round(x)] = 0);
  for (let x = 50; x <= 350; x++) (dot(x, 100), dot(x, 86));
  draw(dot);
  return { width, height, light };
}
const room: Point[] = [{ x: 50, y: 100 }, { x: 350, y: 100 }, { x: 350, y: 300 }, { x: 50, y: 300 }];
const quarter = (dot: (x: number, y: number) => void, hinge: number, y: number, r: number, dx: 1 | -1, dy: 1 | -1) => {
  for (let g = 0; g <= Math.PI / 2; g += 0.004) dot(hinge + dx * r * Math.cos(g), y + dy * r * Math.sin(g));
};

describe("what a drawing shows along a room's walls", () => {
  it("finds where lines cross a wall, inside or outside the outline", () => {
    const picture = drawing((dot) => {
      for (let y = 86; y <= 100; y++) (dot(120, y), dot(200, y));
    });
    const edges = wallEdges(picture, 10, room);
    expect(edges[0]!.map((s) => Math.round(s))).toEqual([71, 151]);
    // The same wall outlined along its outer face.
    expect(wallEdges(picture, 10, room.map((p) => (p.y === 100 ? { ...p, y: 86 } : p)))[0]).toHaveLength(2);
  });

  it("finds both ends of a solid length of wall", () => {
    const picture = drawing((dot) => {
      for (let x = 120; x <= 200; x++) for (let y = 86; y <= 100; y++) dot(x, y);
    });
    const [from, to] = wallEdges(picture, 10, room)[0]!;
    expect(Math.abs(from! - 70)).toBeLessThanOrEqual(1);
    expect(Math.abs(to! - 151)).toBeLessThanOrEqual(1);
  });

  it("reads a door's hinge and the way it opens from its swing", () => {
    const inward = drawing((dot) => quarter(dot, 120, 100, 80, 1, 1));
    expect(doorSwing(inward, 10, room, 0, 70, 150)).toEqual([{ a: { x: 120, y: 100 }, b: { x: 200, y: 100 } }]);
    const outward = drawing((dot) => quarter(dot, 200, 86, 80, -1, -1));
    expect(doorSwing(outward, 10, room, 0, 70, 150)![0]).toMatchObject({ flipX: true, flipY: true });
  });

  it("makes two doors of two leaves, and none of nothing", () => {
    const double = drawing((dot) => (quarter(dot, 120, 100, 80, 1, 1), quarter(dot, 280, 100, 80, -1, 1)));
    expect(doorSwing(double, 10, room, 0, 70, 230)).toEqual([
      { a: { x: 120, y: 100 }, b: { x: 200, y: 100 } },
      { a: { x: 200, y: 100 }, b: { x: 280, y: 100 }, flipX: true },
    ]);
    expect(doorSwing(drawing(() => undefined), 10, room, 0, 70, 150)).toBeNull();
  });

  it("knows the nearest wall", () => {
    expect(nearestWall(room, { x: 340, y: 150 })).toEqual({ wall: 1, along: 50, far: 10, outward: -10 });
  });

  it("takes a press anywhere across a wall's thickness, and a little beyond", () => {
    // Inside the room: only within the slack.
    expect(withinWall(nearestWall(room, { x: 340, y: 150 })!, 30, 12)).toBe(true);
    expect(withinWall(nearestWall(room, { x: 330, y: 150 })!, 30, 12)).toBe(false);
    // Out through the wall: its thickness, then the slack.
    expect(withinWall(nearestWall(room, { x: 375, y: 150 })!, 30, 12)).toBe(true);
    expect(withinWall(nearestWall(room, { x: 390, y: 150 })!, 30, 12)).toBe(true);
    expect(withinWall(nearestWall(room, { x: 395, y: 150 })!, 30, 12)).toBe(false);
    // A wall of no known thickness: the slack alone.
    expect(withinWall(nearestWall(room, { x: 375, y: 150 })!, null, 12)).toBe(false);
  });
});
