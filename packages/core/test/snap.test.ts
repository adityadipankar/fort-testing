import { describe, expect, it } from "vitest";
import { snapBox } from "../src/snap";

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
