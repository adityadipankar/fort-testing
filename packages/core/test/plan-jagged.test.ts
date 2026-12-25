import { describe, expect, it } from "vitest";
import { doorsAmong, isJagged, type PlanOpening } from "../src/index";

const pts = (...xy: number[]) => Array.from({ length: xy.length / 2 }, (_, i) => ({ x: xy[2 * i]!, y: xy[2 * i + 1]! }));

describe("an outline that follows something other than walls", () => {
  it("is mostly steps, or has teeth", () => {
    const stairs = pts(0, 0, 600, 0, 600, 400, 200, 400, 200, 370, 160, 370, 160, 340, 120, 340, 120, 310, 80, 310, 80, 280, 0, 280);
    const teeth = pts(0, 0, 600, 0, 600, 400, 300, 400, 260, 360, 220, 400, 180, 360, 140, 400, 0, 400);
    expect([isJagged(stairs), isJagged(teeth)]).toEqual([true, true]);
  });
  it("isn't a room with a pillar, a bay, or turned on the page", () => {
    const pillars = pts(0, 0, 600, 0, 600, 180, 580, 180, 580, 220, 600, 220, 600, 400, 320, 400, 320, 380, 280, 380, 280, 400, 0, 400);
    const bay = pts(0, 0, 600, 0, 600, 400, 400, 400, 350, 440, 250, 440, 200, 400, 0, 400);
    const turned = pts(0, 0, 500, 100, 420, 500, -80, 400);
    expect([isJagged(pillars), isJagged(bay), isJagged(turned)]).toEqual([false, false, false]);
  });
});

describe("doors in a picture", () => {
  // 10 mm to a pixel: a wall along y = 200 with a door's opening from x = 200 to 290.
  const [width, height] = [500, 320];
  const room = pts(50, 20, 450, 20, 450, 200, 50, 200);
  const gap: PlanOpening = { kind: "gap", a: { x: 200, y: 200 }, b: { x: 290, y: 200 } };
  const draw = (swing: boolean) => {
    const light = new Uint8Array(width * height).fill(255);
    const dot = (x: number, y: number) => (light[Math.floor(y) * width + Math.floor(x)] = 0);
    if (swing) for (let d = 0; d <= 90; d += 0.2) dot(200 + 90 * Math.cos((d * Math.PI) / 180), 200 - 90 * Math.sin((d * Math.PI) / 180));
    if (swing) for (let y = 110; y <= 200; y++) dot(200, y);
    return { width, height, light };
  };
  it("are the openings with a swing beside them", () => {
    expect(doorsAmong(draw(true), 10, room, [gap]).map((o) => o.kind)).toEqual(["door"]);
    expect(doorsAmong(draw(false), 10, room, [gap])).toEqual([gap]);
  });
});
