import type { Shape } from "@signal/core";
import { describe, expect, it } from "vitest";
import { resizeCursor, vertexCursor } from "../src/ui/resizeCursor";

const shape = (kind: Shape["kind"], points: [number, number][], closed = false): Shape => ({ id: "s", kind, points: points.map(([x, y]) => ({ x, y })), closed, edgeLengthsMm: {} });

describe("resizeCursor", () => {
  it("picks the pointer nearest to the direction, either way along it", () => {
    expect([resizeCursor(1, 0), resizeCursor(-1, 0), resizeCursor(0, 1), resizeCursor(0, -1)]).toEqual(["ew", "ew", "ns", "ns"]);
    expect([resizeCursor(1, 1), resizeCursor(-1, -1), resizeCursor(1, -1), resizeCursor(-1, 1)]).toEqual(["nwse", "nwse", "nesw", "nesw"]);
    expect(resizeCursor(10, 2)).toBe("ew");
  });
});

describe("vertexCursor", () => {
  it("follows a rectangle's diagonals, however long and thin it is", () => {
    const r = shape("rectangle", [[0, 0], [1000, 10]]);
    expect([0, 1, 2, 3].map((i) => vertexCursor(r, i))).toEqual(["nwse", "nesw", "nwse", "nesw"]);
  });
  it("points out of a polygon's corners, turned with them", () => {
    const box = shape("polygon", [[0, 0], [10, 0], [10, 10], [0, 10]], true);
    expect([0, 1, 2, 3].map((i) => vertexCursor(box, i))).toEqual(["nwse", "nesw", "nwse", "nesw"]);
    const diamond = shape("polygon", [[0, -10], [10, 0], [0, 10], [-10, 0]], true);
    expect([0, 1, 2, 3].map((i) => vertexCursor(diamond, i))).toEqual(["ns", "ew", "ns", "ew"]);
  });
  it("pulls across a straight side", () => {
    expect(vertexCursor(shape("polygon", [[0, 0], [5, 0], [10, 0], [10, 10]], true), 1)).toBe("ns");
  });
  it("runs along a line and a circle's radius", () => {
    expect(vertexCursor(shape("line", [[0, 0], [10, 0]]), 1)).toBe("ew");
    expect(vertexCursor(shape("line", [[0, 0], [0, 10]]), 0)).toBe("ns");
    expect(vertexCursor(shape("circle", [[0, 0], [7, 7]]), 1)).toBe("nwse");
  });
});
