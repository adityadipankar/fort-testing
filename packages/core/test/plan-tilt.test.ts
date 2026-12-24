import { describe, expect, it } from "vitest";
import { tiltOf } from "../src/index";

/** Two rooms side by side, turned clockwise by `deg`. */
function drawing(deg: number) {
  const [width, height] = [500, 400];
  const light = new Uint8Array(width * height).fill(255);
  const [c, s] = [Math.cos((deg * Math.PI) / 180), Math.sin((deg * Math.PI) / 180)];
  const line = (x0: number, y0: number, x1: number, y1: number) => {
    const n = Math.hypot(x1 - x0, y1 - y0) * 2;
    for (let i = 0; i <= n; i++) {
      const [x, y] = [x0 + ((x1 - x0) * i) / n, y0 + ((y1 - y0) * i) / n];
      light[Math.round(height / 2 + x * s + y * c) * width + Math.round(width / 2 + x * c - y * s)] = 0;
    }
  };
  for (const [x0, y0, x1, y1] of [[-180, -120, 180, -120], [180, -120, 180, 120], [180, 120, -180, 120], [-180, 120, -180, -120], [20, -120, 20, 120], [20, 10, 180, 10]] as const) line(x0, y0, x1, y1);
  return { width, height, light };
}

describe("how far a drawing is from straight", () => {
  it("turns it back the other way", () => {
    for (const deg of [3.2, -1.5, 8]) expect(Math.abs(tiltOf(drawing(deg))! + deg)).toBeLessThan(0.35);
  });
  it("says nothing of one that is straight, stands at an angle, or is empty", () => {
    expect(tiltOf(drawing(0))).toBeNull();
    expect(tiltOf(drawing(30))).toBeNull();
    expect(tiltOf({ width: 100, height: 100, light: new Uint8Array(10000).fill(255) })).toBeNull();
  });
});
