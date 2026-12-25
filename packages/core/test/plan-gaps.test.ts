import { describe, expect, it } from "vitest";
import { isGap, isOpen, joinWalls, noWallSpans, openingsOnWalls, splitWall } from "../src/planOpenings";

// A 10 by 6 room, drawn clockwise on the page, with walls of two thicknesses.
const room = [
  { x: 0, y: 0 },
  { x: 10, y: 0 },
  { x: 10, y: 6 },
  { x: 0, y: 6 },
];
const walls = [0.3, 0.2, 0.3, 0.2];

describe("a gap cut out of a wall (Aditya, 2026-12-25)", () => {
  it("splits the wall into two, with no wall between the gap's corners", () => {
    const cut = splitWall({ room, walls }, 0, 4, 5);
    expect(cut.room).toEqual([{ x: 0, y: 0 }, { x: 4, y: 0 }, { x: 5, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 6 }, { x: 0, y: 6 }]);
    expect(cut.walls).toEqual([0.3, 0, 0.3, 0.2, 0.3, 0.2]);
    expect(isGap(cut, 1)).toBe(true);
    expect(isGap(cut, 0)).toBe(false);
    expect(isOpen(cut)).toBe(false);
    expect(noWallSpans(cut.room, cut)).toEqual([[{ x: 4, y: 0 }, { x: 5, y: 0 }]]);
  });
  it("adds no corner where the gap starts or ends at one", () => {
    expect(splitWall({ room, walls }, 1, 0, 2).room).toEqual([{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 2 }, { x: 10, y: 6 }, { x: 0, y: 6 }]);
    expect(splitWall({ room, walls }, 1, 0, 2).walls).toEqual([0.3, 0, 0.2, 0.3, 0.2]);
    // The whole of the last wall gone is an open outline.
    const open = splitWall({ room, walls }, 3, 0, 6);
    expect(open.room).toEqual(room);
    expect(open.walls).toEqual([0.3, 0.2, 0.3, 0]);
    expect(isOpen(open)).toBe(true);
    expect(isGap(open, 3)).toBe(false);
  });
  it("keeps the doors on the parts", () => {
    const openings = [{ kind: "door" as const, a: { x: 7, y: 0 }, b: { x: 8, y: 0 } }];
    const cut = splitWall({ room, walls }, 0, 4, 5);
    const on = openingsOnWalls({ ...cut, openings, mmPerUnit: 1000 });
    expect(on.map((o) => o.wall)).toEqual([2]);
  });
  it("joins the two parts back into one wall, with the first part's thickness", () => {
    const cut = splitWall({ room, walls }, 0, 4, 5);
    const thicker = { ...cut, walls: cut.walls.map((w, i) => (i === 2 ? 0.5 : w)) };
    expect(joinWalls(thicker, 1)).toEqual({ room, walls });
    expect(joinWalls(thicker, 0)).toBeNull();
  });
  it("is no gap where the parts are not in line", () => {
    const bent = { room: [{ x: 0, y: 0 }, { x: 4, y: 0 }, { x: 5, y: 1 }, { x: 10, y: 1 }, { x: 10, y: 6 }, { x: 0, y: 6 }], walls: [0.3, 0, 0.3, 0.2, 0.3, 0.2] };
    expect(isGap(bent, 1)).toBe(false);
  });
});
