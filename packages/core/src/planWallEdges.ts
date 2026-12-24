import type { PlanOpening } from "./drawingPackage";
import type { Point } from "./model";
import { onWall, wallLine } from "./planOpenings";
import type { PlanPicture } from "./planOutline";

/**
 * What the drawing shows along a room's walls, read from the plan as a picture
 * like its outline (planOutline.ts): where lines cross a wall, for an
 * opening's edges to land on, and which way a drawn door swings. A help while
 * openings are marked by hand; nothing is placed from it.
 */

const DARK = 215;
/** Less than this across a wall is a line's own thickness, more than the second is something behind it. */
const THIN_MM = 60;
const THICK_MM = 650;
/** How far off the outline a wall's face may be. */
const OFF_MM = 120;
/** One leaf, at its narrowest and widest. */
const LEAF_MM = [450, 1400] as const;

function reader({ width: w, height: h, light }: PlanPicture) {
  const at = (x: number, y: number) => {
    const [u, v] = [Math.floor(x), Math.floor(y)];
    return u >= 0 && v >= 0 && u < w && v < h && light[v * w + u]! < DARK;
  };
  /** A pixel of slack, for lines that aren't quite straight. */
  return (p: Point) => at(p.x, p.y) || at(p.x - 1, p.y) || at(p.x + 1, p.y) || at(p.x, p.y - 1) || at(p.x, p.y + 1);
}

/** Where something is drawn across each wall: how far along from its first corner, in the picture's pixels. */
export function wallEdges(picture: PlanPicture, mmPerPx: number, room: Point[]): number[][] {
  const drawn = reader(picture);
  const px = (mm: number) => mm / mmPerPx;
  const gap = Math.max(1, Math.round(px(20)));
  return room.map((_, wall) => {
    const line = wallLine(room, wall);
    if (!line) return [];
    /** How far a line runs without a break from near the outline at `s`, to one side of it. */
    const across = (s: number, side: 1 | -1) => {
      let first = -1;
      let last = -1;
      for (let t = -gap; t <= px(THICK_MM); t++) {
        if (drawn(onWall(line, s, t * side))) (first < 0 && (first = t), (last = t));
        else if (first < 0 ? t > px(OFF_MM) : t - last > gap) break;
      }
      return first < 0 ? 0 : last - first;
    };
    const runs: { from: number; to: number }[] = [];
    for (let s = 0; s <= Math.floor(line.long); s++) {
      if (across(s, 1) < px(THIN_MM) && across(s, -1) < px(THIN_MM)) continue;
      const last = runs[runs.length - 1];
      if (last && s - last.to <= 1) last.to = s;
      else runs.push({ from: s, to: s });
    }
    // A line has one place, a solid length of wall has two ends.
    return runs.flatMap(({ from, to }) => (to - from > Math.max(5, px(THIN_MM)) ? [from + 1, to] : [(from + to + 1) / 2]));
  });
}

export type DoorLeaf = Pick<PlanOpening, "a" | "b" | "flipX" | "flipY">;

/** The door drawn between two points of a wall: its swing gives the hinge and the way it opens. Two leaves are two doors, and nothing clear is null. */
export function doorSwing(picture: PlanPicture, mmPerPx: number, room: Point[], wall: number, from: number, to: number): DoorLeaf[] | null {
  const drawn = reader(picture);
  const line = wallLine(room, wall);
  if (!line) return null;
  const px = (mm: number) => mm / mmPerPx;
  /** How much of a leaf's quarter circle is drawn, and by how much it stands out from the circles around it. */
  const arc = (hinge: number, dir: 1 | -1, out: 1 | -1, radius: number) => {
    let best = 0;
    for (let face = -300; face <= 300; face += 50) {
      const on: number[] = [];
      const off: number[] = [];
      for (let k = 0.6; k <= 1.3; k += Math.max(0.01, 1 / radius)) {
        let hits = 0;
        for (let deg = 12; deg <= 78; deg += 2) {
          const g = (deg * Math.PI) / 180;
          if (drawn(onWall(line, hinge + dir * Math.cos(g) * radius * k, px(face) + out * Math.sin(g) * radius * k))) hits++;
        }
        (k >= 0.88 && k <= 1.12 ? on : off).push(hits / 34);
      }
      const usual = off.reduce((a, b) => a + b, 0) / Math.max(1, off.length);
      const top = Math.max(...on);
      if (top >= 0.6 && top - usual >= 0.3) best = Math.max(best, top - usual);
    }
    return best;
  };
  const best = <T,>(ways: { score: number; is: T }[]) => {
    const top = ways.reduce((a, b) => (b.score > a.score ? b : a));
    return top.score > 0 ? top : null;
  };
  const leaf = (s: number, t: number, flipX: boolean, flipY: boolean): DoorLeaf => ({ a: onWall(line, s), b: onWall(line, t), ...(flipX ? { flipX } : {}), ...(flipY ? { flipY } : {}) });
  const fits = (wide: number) => wide >= px(LEAF_MM[0]) && wide <= px(LEAF_MM[1]);
  const [wide, mid] = [to - from, (from + to) / 2];
  const sides = [-1, 1] as const;
  const one = fits(wide)
    ? best(sides.flatMap((out) => [
        { score: arc(from, 1, out, wide), is: [leaf(from, to, false, out > 0)] },
        { score: arc(to, -1, out, wide), is: [leaf(from, to, true, out > 0)] },
      ]))
    : null;
  const two = fits(wide / 2) ? best(sides.map((out) => ({ score: Math.min(arc(from, 1, out, wide / 2), arc(to, -1, out, wide / 2)), is: [leaf(from, mid, false, out > 0), leaf(mid, to, true, out > 0)] }))) : null;
  return (one && two ? (two.score > one.score ? two : one) : (one ?? two))?.is ?? null;
}
