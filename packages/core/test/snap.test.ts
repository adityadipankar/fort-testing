import { describe, expect, it } from "vitest";
import { snapBox, snapPolygonPoint } from "../src/snap";

describe("snapBox", () => {
  const other = { x: 100, y: 100, w: 200, h: 100 };

  it("snaps left edges together and draws a guide spanning both boxes", () => {
    const r = snapBox({ x: 103, y: 300, w: 50, h: 50 }, [other], 6);
    expect(r.dx).toBe(-3);
    expect(r.dy).toBe(0);
    expect(r.guides).toEqual([{ axis: "x", at: 100, from: 100, to: 350 }]);
  });

  it("snaps centres", () => {
    // other's centre x = 200; moving centre = 172 + 25 = 197.
    const r = snapBox({ x: 172, y: 400, w: 50, h: 50 }, [other], 6);
    expect(r.dx).toBe(3);
    expect(r.guides.map((g) => g.at)).toEqual([200]);
  });

  it("snaps on both axes and picks the closest line", () => {
    const r = snapBox({ x: 302, y: 148, w: 40, h: 4 }, [other, { x: 0, y: 0, w: 301, h: 10 }], 6);
    expect(r.dx).toBe(-1); // 301 is closer than 300
    expect(r.dy).toBe(0); // 148+2=150 is already other's middle
    expect(r.guides.some((g) => g.axis === "y" && g.at === 150)).toBe(true);
  });

  it("leaves the box alone when nothing is close", () => {
    expect(snapBox({ x: 500, y: 500, w: 10, h: 10 }, [other], 6)).toEqual({ dx: 0, dy: 0, guides: [] });
  });

  it("treats points as boxes with no size", () => {
    const r = snapBox({ x: 98, y: 20, w: 0, h: 0 }, [{ x: 100, y: 500, w: 0, h: 0 }], 6);
    expect(r).toEqual({ dx: 2, dy: 0, guides: [{ axis: "x", at: 100, from: 20, to: 500 }] });
  });
});

import { arrangeBoxes, liveGroups } from "../src/snap";

describe("arrangeBoxes", () => {
  const boxes = { a: { x: 0, y: 0, w: 10, h: 10 }, b: { x: 30, y: 5, w: 20, h: 10 }, c: { x: 100, y: 40, w: 10, h: 30 } };
  it("aligns left, right and centres", () => {
    expect(arrangeBoxes(boxes, "left")).toEqual({ b: { x: 0, y: 5 }, c: { x: 0, y: 40 } });
    expect(arrangeBoxes(boxes, "right")).toEqual({ a: { x: 100, y: 0 }, b: { x: 90, y: 5 } });
    expect(arrangeBoxes(boxes, "vcenter")).toEqual({ a: { x: 0, y: 30 }, b: { x: 30, y: 30 }, c: { x: 100, y: 20 } });
  });
  it("spaces evenly, keeping the ends", () => {
    // total span 0..110, sizes 40 -> gaps of 35
    expect(arrangeBoxes(boxes, "hspace")).toEqual({ b: { x: 45, y: 5 } });
  });
  it("needs three to distribute", () => {
    expect(arrangeBoxes({ a: boxes.a, b: boxes.b }, "hspace")).toEqual({});
  });
});

describe("liveGroups", () => {
  it("drops groups with fewer than two members left", () => {
    const g = liveGroups([{ id: "g1", ids: ["a", "b", "x"] }, { id: "g2", ids: ["a", "x"] }], (id) => id !== "x");
    expect([...g]).toEqual([["g1", ["a", "b"]]]);
  });
});

describe("snapPolygonPoint", () => {
  // Three corners of a room drawn clockwise: (0,0) → (1000,0) → (1000,800).
  const pts = [
    { x: 0, y: 0 },
    { x: 1000, y: 0 },
    { x: 1000, y: 800 },
  ];
  it("lines the last corner up under the first point, squared to the previous wall", () => {
    const r = snapPolygonPoint(pts, { x: 30, y: 812 }, 50);
    expect(r.point).toEqual({ x: 0, y: 800 });
    expect(r.closes).toBe(false);
    expect(r.guides).toEqual([{ axis: "x", at: 0, from: 0, to: 800 }]);
  });
  it("lands on the first point to close the shape", () => {
    expect(snapPolygonPoint(pts, { x: 20, y: -10 }, 50)).toMatchObject({ point: { x: 0, y: 0 }, closes: true });
  });
  it("lines up with the first point even off the square", () => {
    const r = snapPolygonPoint(pts, { x: 25, y: 400 }, 50);
    expect(r.point.x).toBe(0);
  });
  it("does nothing with ⌘/Ctrl held", () => {
    expect(snapPolygonPoint(pts, { x: 30, y: 812 }, 50, true)).toEqual({ point: { x: 30, y: 812 }, guides: [], closes: false });
  });
});
