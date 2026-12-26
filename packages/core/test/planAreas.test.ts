import { describe, expect, it } from "vitest";
import { acrossOpenings, closedAt, areaOf, closedAreas, pictureAreas, withoutHatching, type PlanLine, type Point } from "../src";

const p = (x: number, y: number): Point => ({ x, y });
const path = (...pts: [number, number][]): PlanLine[] => pts.slice(1).map((b, i) => ({ a: p(...pts[i]!), b: p(...b) }));
const box = (x: number, y: number, w: number, h: number) => path([x, y], [x + w, y], [x + w, y + h], [x, y + h], [x, y]);
const sizeOf = (a: { ring: Point[]; holes: Point[][] } | null) => (a ? areaOf(a.ring) - a.holes.reduce((s, h) => s + areaOf(h), 0) : null);

describe("the closed areas of a drawing's lines", () => {
  it("fills a thin wall apart from the room beside it", () => {
    const areas = closedAreas([...box(0, 0, 5000, 4000), ...box(-150, -150, 5300, 4300)], 5);
    expect(sizeOf(closedAt(areas, p(2500, 2000)))).toBeCloseTo(5000 * 4000);
    expect(sizeOf(closedAt(areas, p(-75, 2000)))).toBeCloseTo(5300 * 4300 - 5000 * 4000);
    expect(closedAt(areas, p(-500, 0))).toBeNull();
  });

  it("goes around what stands in a room, which is an area of its own", () => {
    const areas = closedAreas([...box(0, 0, 5000, 4000), ...box(1000, 1000, 1000, 500)], 5);
    expect(sizeOf(closedAt(areas, p(100, 100)))).toBeCloseTo(5000 * 4000 - 1000 * 500);
    expect(sizeOf(closedAt(areas, p(1500, 1200)))).toBeCloseTo(1000 * 500);
  });

  it("closes lines that cross, and ones that just miss each other", () => {
    // Four lines that run past the corners, one of them a little short.
    const areas = closedAreas([...path([-50, 0], [1050, 0]), ...path([1000, -50], [1000, 1050]), ...path([1050, 1000], [-50, 1000]), ...path([0, 996], [0, 3])], 5);
    expect(sizeOf(closedAt(areas, p(500, 500)))! / 1e6).toBeCloseTo(1, 1);
  });

  it("has nothing for a shape that is open", () => {
    expect(closedAt(closedAreas(path([0, 0], [1000, 0], [1000, 1000], [0, 1000], [0, 300]), 5), p(500, 500))).toBeNull();
  });

  it("splits what a line cuts in two", () => {
    const areas = closedAreas([...box(0, 0, 1000, 1000), ...path([400, 0], [400, 1000])], 5);
    expect(sizeOf(closedAt(areas, p(100, 500)))).toBeCloseTo(400_000);
    expect(sizeOf(closedAt(areas, p(700, 500)))).toBeCloseTo(600_000);
  });

  it("leaves a wall's hatching out, and keeps a few slanted lines", () => {
    const wall = box(0, 0, 3000, 150);
    const hatch = Array.from({ length: 40 }, (_, i) => path([i * 70, 0], [i * 70 + 150, 150])).flat();
    expect(withoutHatching([...wall, ...hatch])).toHaveLength(4);
    expect(sizeOf(closedAt(closedAreas(withoutHatching([...wall, ...hatch]), 5), p(1500, 70)))).toBeCloseTo(3000 * 150);
    const few = [...wall, ...path([0, 0], [150, 150]), ...path([500, 0], [650, 150])];
    expect(withoutHatching(few)).toHaveLength(few.length);
  });

  it("closes a doorway between two rooms", () => {
    // Two rooms side by side, 3 x 3 m, a 150 mm wall between them with a 900 mm opening in it.
    const lines = [
      ...path([3000, 1000], [3000, 0], [0, 0], [0, 3000], [3000, 3000], [3000, 1900], [3150, 1900], [3150, 3000], [6150, 3000], [6150, 0], [3150, 0], [3150, 1000], [3000, 1000]),
    ];
    expect(sizeOf(closedAt(closedAreas(lines, 5), p(1500, 1500)))).toBeGreaterThan(18e6);
    const areas = closedAreas([...lines, ...acrossOpenings(lines, 1, 5)], 5);
    expect(sizeOf(closedAt(areas, p(1500, 1500)))).toBeCloseTo(9e6);
    expect(sizeOf(closedAt(areas, p(4500, 1500)))).toBeCloseTo(9e6);
  });

  it("doesn't take a row of chairs for walls with openings", () => {
    expect(acrossOpenings([...box(0, 0, 450, 450), ...box(1050, 0, 450, 450), ...box(2100, 0, 450, 450)], 1, 5)).toEqual([]);
  });
});

describe("the closed areas of a picture", () => {
  const picture = (w: number, h: number, boxes: [number, number, number, number][], gaps: [number, number, number, number][] = []) => {
    const light = new Uint8Array(w * h).fill(255);
    const at = (x: number, y: number, v: number) => (light[y * w + x] = v);
    for (const [x, y, bw, bh] of boxes) for (let t = 0; t < 2; t++) (Array.from({ length: bw }, (_, i) => (at(x + i, y + t, 0), at(x + i, y + bh - 1 - t, 0))), Array.from({ length: bh }, (_, i) => (at(x + t, y + i, 0), at(x + bw - 1 - t, y + i, 0))));
    for (const [x, y, bw, bh] of gaps) for (let v = y; v < y + bh; v++) for (let u = x; u < x + bw; u++) at(u, v, 255);
    return { width: w, height: h, light };
  };

  it("finds a room, the table in it and the wall around it", () => {
    const areas = pictureAreas(picture(400, 300, [[20, 20, 360, 260], [32, 32, 336, 236], [100, 100, 60, 40]]), []);
    expect(sizeOf(closedAt(areas, p(300, 200)))! / (336 * 236 - 60 * 40)).toBeCloseTo(1, 1);
    expect(sizeOf(closedAt(areas, p(130, 120)))! / (60 * 40)).toBeGreaterThan(0.85);
    const wall = closedAt(areas, p(200, 27));
    expect(wall?.holes).toHaveLength(1);
    expect(closedAt(areas, p(5, 5))).toBeNull();
  });

  it("ends at a room's doorway once the room is known, and has nothing for an open one that isn't", () => {
    const open = picture(400, 300, [[20, 20, 360, 260]], [[18, 100, 6, 40]]);
    expect(closedAt(pictureAreas(open, []), p(200, 150))).toBeNull();
    expect(sizeOf(closedAt(pictureAreas(open, [[p(22, 22), p(378, 22), p(378, 278), p(22, 278)]]), p(200, 150)))! / (360 * 260)).toBeCloseTo(1, 1);
  });
});
