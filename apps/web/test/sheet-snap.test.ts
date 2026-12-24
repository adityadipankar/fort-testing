import { describe, expect, it } from "vitest";
import { guideLines, lineUp, turnedBox } from "../src/drawings/sheetSnap";

describe("lining up on a sheet", () => {
  it("measures a turned device by the box around it", () => {
    expect(turnedBox({ x: 10, y: 10 }, 8, 4, 0)).toEqual({ x: 6, y: 8, w: 8, h: 4 });
    const quarter = turnedBox({ x: 10, y: 10 }, 8, 4, 90);
    expect(quarter.w).toBeCloseTo(4);
    expect(quarter.h).toBeCloseTo(8);
  });

  const other = { x: 100, y: 100, w: 40, h: 20 };
  it("pulls a device to the middle of another, and shows it", () => {
    const { dx, dy, guides } = lineUp({ x: 113, y: 200, w: 10, h: 10 }, [other], 6);
    expect([dx, dy]).toEqual([2, 0]);
    expect(guides).toEqual([{ axis: "x", at: 120, from: 100, to: 210 }]);
    expect(guideLines(guides, 0.5)).toBe('<line class="fp-guide" x1="120" x2="120" y1="100" y2="210" stroke-width="0.5"/>');
  });

  it("leaves alone the way it can't go", () => {
    expect(lineUp({ x: 113, y: 200, w: 10, h: 10 }, [other], 6, { x: false, y: true })).toEqual({ dx: 0, dy: 0, guides: [] });
  });
});
