import { describe, expect, it } from "vitest";
import { movedCorner, nextCorner, onGrid } from "../src/drawings/roomSnap";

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
