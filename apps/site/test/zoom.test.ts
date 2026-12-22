import { describe, expect, it } from "vitest";
import { isWide, zoomSize } from "../src/zoom-size";

describe("enlarged pictures", () => {
  it("offers it for wide pictures only", () => {
    expect(isWide(1440, 900)).toBe(true);
    expect(isWide(540, 316)).toBe(true);
    expect(isWide(300, 575)).toBe(false); // a panel
    expect(isWide(540, 792)).toBe(false); // a tall dialog
    expect(isWide(420, 209)).toBe(false);
  });

  it("fills a phone's height, so there is only sideways to scroll", () => {
    expect(zoomSize(1440, 900, 780)).toEqual({ w: 1248, h: 780 });
  });

  it("never shows a picture larger than in the app, or too small to read", () => {
    for (const [w, h] of [[1440, 900], [1280, 890], [1280, 365], [540, 209], [2919, 1540], [1920, 1120]] as const)
      for (const room of [200, 320, 500, 780, 900]) {
        const app = Math.min(w, 1440);
        const to = zoomSize(w, h, room);
        expect(to.w).toBeLessThanOrEqual(app);
        expect(to.w).toBeGreaterThanOrEqual(Math.floor(app * 0.8));
        expect(to.w / to.h).toBeCloseTo(w / h, 1);
      }
  });
});
