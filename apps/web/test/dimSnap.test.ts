import { describe, expect, it } from "vitest";
import type { DimSheet } from "@signal/report";
import { dimEnd, placeDim } from "../src/drawings/dimSnap";

const sheet: DimSheet = {
  spot: (e) => ({ x: e.x, y: e.y }),
  free: (p) => ({ x: p.x, y: p.y }),
  perMm: 1,
  points: [{ at: { x: 0, y: 0 }, end: { x: 0, y: 0 } }],
  lines: [{ a: { x: 0, y: 0 }, b: { x: 100, y: 0 }, end: (p) => p }],
};
const px = 4;

describe("a dimension's points", () => {
  it("take hold of a corner before the wall it is on", () => {
    expect(dimEnd(sheet, { x: 1.5, y: 1 }, px)).toMatchObject({ end: { x: 0, y: 0 }, exact: true });
    expect(dimEnd(sheet, { x: 40, y: 1 }, px)).toMatchObject({ end: { x: 40, y: 0 }, exact: true });
    expect(dimEnd(sheet, { x: 1.5, y: 1 }, px, { free: true })).toMatchObject({ end: { x: 1.5, y: 1 }, exact: false });
  });
  it("go straight across to a wall, and stay level with the first", () => {
    const from = { x: 50, y: 30 };
    expect(dimEnd(sheet, { x: 51.5, y: 1 }, px, { from }).end).toEqual({ x: 50, y: 0 });
    expect(dimEnd(sheet, { x: 80, y: 31 }, px, { from }).end).toEqual({ x: 80, y: 30 });
    const s = dimEnd(sheet, { x: 53, y: 1 }, px, { from, straight: true });
    expect(s.exact).toBe(true);
    expect(s.end.x).toBeCloseTo(50);
    expect(s.end.y).toBeCloseTo(0);
  });
});

describe("a dimension's line", () => {
  const [a, b] = [{ x: 10, y: 10 }, { x: 50, y: 40 }];
  it("measures across above them, up beside them, and straight between them", () => {
    expect(placeDim(sheet, a, b, { x: 30, y: 0 })).toEqual({ way: "x", off: -10 });
    expect(placeDim(sheet, a, b, { x: 70, y: 20 })).toEqual({ way: "y", off: 60 });
    expect(placeDim(sheet, a, b, { x: 30, y: 25 })).toEqual({ off: 0 });
    expect(placeDim(sheet, a, { x: 50, y: 10 }, { x: 80, y: 22 })).toEqual({ way: "x", off: 12 });
  });
  it("goes on from another in line with it", () => {
    expect(placeDim(sheet, a, b, { x: 30, y: 1 }, [{ a: { x: 60, y: 20 }, b: { x: 90, y: 20 }, way: "x", off: -20 }])).toEqual({ way: "x", off: -10 });
  });
});

describe("a dimension on a turned plan", () => {
  const turned = { ...sheet, angle: 30 };
  it("is level on the sheet, and remembers how the plan was turned", () => {
    expect(placeDim(turned, { x: 0, y: 0 }, { x: 100, y: 20 }, { x: 50, y: 40 })).toEqual({ way: "x", turn: -30, off: 40 });
  });
  it("keeps to its own way when it is moved", () => {
    expect(placeDim(turned, { x: 0, y: 0 }, { x: 100, y: 20 }, { x: 50, y: 40 }, [], { way: "x", turn: -30 })).toEqual({ way: "x", turn: -30, off: 40 });
  });
});
