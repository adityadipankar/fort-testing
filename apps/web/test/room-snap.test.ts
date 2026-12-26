import { describe, expect, it } from "vitest";
import { movedCorner, nextCorner, onGrid, measuredEnd } from "../src/drawings/roomSnap";

const A = { x: 100, y: 100 };
const B = { x: 500, y: 100 };
const C = { x: 500, y: 400 };

describe("snapping a room's corners", () => {
  it("squares the next wall up and lines its end up with the first corner", () => {
    expect(nextCorner([A], { x: 480, y: 110 }, 5, 10, null).point).toEqual({ x: 480, y: 100 });
    const last = nextCorner([A, B, C], { x: 103, y: 408 }, 5, 10, null);
    expect(last.point).toEqual({ x: 100, y: 400 });
    expect(last.guides).toEqual([{ axis: "x", at: 100, from: 100, to: 400 }]);
  });
  it("closes on the first corner", () => {
    expect(nextCorner([A, B, C], { x: 106, y: 105 }, 5, 10, null)).toMatchObject({ point: A, closes: true });
  });
  it("lands on a grid that starts at the first corner, without leaving a wall's line", () => {
    const grid = { step: 30, origin: { x: 100, y: 110 } };
    expect(onGrid({ x: 171, y: 129 }, grid)).toEqual({ x: 160, y: 140 });
    expect(nextCorner([A], { x: 171, y: 103 }, 5, 10, grid).point).toEqual({ x: 160, y: 100 });
  });
  it("lines a dragged corner up with the others", () => {
    const m = movedCorner([A, B, C, { x: 90, y: 380 }], 3, { x: 102, y: 397 }, 5, null);
    expect(m.point).toEqual({ x: 100, y: 400 });
    expect(m.guides).toHaveLength(2);
    expect(movedCorner([A, B, C], 2, { x: 450, y: 300 }, 5, null)).toMatchObject({ point: { x: 450, y: 300 }, guides: [] });
  });
});

describe("an end of a line measured on a traced room", () => {
  const room = [{ x: 0, y: 0 }, { x: 400, y: 0 }, { x: 400, y: 300 }, { x: 0, y: 300 }];
  const door = [{ x: 100, y: 0 }, { x: 190, y: 0 }];
  const end = (x: number, y: number, from?: { x: number; y: number }) => measuredEnd(room, door, { x, y }, from, 6, 12);

  it("lands on a corner or the edge of a door, so a wall is measured end to end", () => {
    expect(end(7, 5).point).toEqual({ x: 0, y: 0 });
    expect(end(393, 8, { x: 0, y: 0 }).point).toEqual({ x: 400, y: 0 });
    expect(end(185, 6).point).toEqual({ x: 190, y: 0 });
  });
  it("lands on a wall between them, straight across from the other end", () => {
    expect(end(300, 9).point).toEqual({ x: 300, y: 0 });
    expect(end(252, 294, { x: 250, y: 0 }).point).toEqual({ x: 250, y: 300 });
  });
  it("is held level, plumb or in line away from the walls", () => {
    expect(end(200, 153, { x: 60, y: 150 }).point).toEqual({ x: 200, y: 150 });
    expect(end(403, 380)).toMatchObject({ point: { x: 400, y: 380 }, guides: [{ axis: "x", at: 400 }] });
  });
  it("never lands on the end it started from", () => expect(end(5, 5, { x: 0, y: 0 }).point).not.toEqual({ x: 0, y: 0 }));
});
