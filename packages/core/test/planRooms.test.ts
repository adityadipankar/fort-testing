import { describe, expect, it } from "vitest";
import { insideOf, inOutline, roomsAmong, sameOutline, type PlanPicture, type Point } from "../src";

const W = 1200;
const H = 900;
const box = (x: number, y: number, w: number, h: number): Point[] => [{ x, y }, { x: x + w, y }, { x: x + w, y: y + h }, { x, y: y + h }];
/** White paper, with solid parts. At 10 mm to a pixel. */
function paper(...solid: [number, number, number, number][]): PlanPicture {
  const light = new Uint8Array(W * H).fill(255);
  for (const [x, y, w, h] of solid) for (let j = y; j < y + h; j++) light.fill(0, j * W + x, j * W + x + w);
  return { width: W, height: H, light };
}
/** The four walls around a room, 20 px thick. */
const walls = (x: number, y: number, w: number, h: number): [number, number, number, number][] => [[x - 20, y - 20, w + 40, 20], [x - 20, y + h, w + 40, 20], [x - 20, y, 20, h], [x + w, y, 20, h]];

describe("the rooms among a drawing's closed shapes", () => {
  const picture = paper(...walls(100, 100, 400, 300), ...walls(520, 100, 300, 300));
  const [a, b] = [box(100, 100, 400, 300), box(520, 100, 300, 300)];

  it("are those with walls around them, not the building they are in or what stands in them", () => {
    const building = box(80, 80, 760, 340);
    const table = box(200, 200, 160, 160);
    expect(roomsAmong(picture, 10, [building, table, b, a])).toEqual([a, b]);
  });
  it("count once when a wall has two faces, and leave out the page's frame, strips and boxes without walls", () => {
    const frame = box(5, 5, W - 10, H - 10);
    const strip = box(100, 420, 720, 40);
    const legend = box(850, 500, 300, 300);
    expect(roomsAmong(picture, 10, [a, box(98, 98, 404, 304), frame, strip, legend])).toEqual([a]);
  });
  it("are none without a scale to go by", () => expect(roomsAmong(picture, 0, [a])).toEqual([]));
});

it("finds a point inside an outline that bends around its own middle", () => {
  const u = [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 100 }, { x: 90, y: 100 }, { x: 90, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 110 }, { x: 0, y: 110 }];
  expect(inOutline(u, insideOf(u))).toBe(true);
  expect(inOutline(u, { x: 50, y: 50 })).toBe(false);
});

describe("the same outline, found again", () => {
  const a = box(100, 100, 400, 300);
  it("matches corner for corner, a little rounding aside, and nothing else", () => {
    expect(sameOutline(a, box(100.4, 99.7, 400.2, 300.5))).toBe(true);
    expect(sameOutline(a, [a[2]!, a[3]!, a[0]!, a[1]!])).toBe(true);
    expect(sameOutline(a, box(100, 100, 400, 310))).toBe(false);
    expect(sameOutline(a, [...a, { x: 300, y: 400 }])).toBe(false);
    expect(sameOutline(a, box(102, 100, 400, 300), 0.5)).toBe(false);
  });
});
