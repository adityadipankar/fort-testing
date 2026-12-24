import type { Point } from "./model";
import { nearestWall, onWall, wallLine } from "./planOpenings";
import type { PlanPicture } from "./planOutline";

/**
 * How thick a room's walls are drawn (Aditya, 2026-12-24), read from the plan
 * as a picture like its outline: the way from a wall's face in the room to the
 * next line behind it, or through a wall that is filled in.
 */

const DARK = 215;
/** The thinnest and thickest a wall can be. Less is a finish or a line's own width, more is the room behind it. */
const [THIN_MM, THICK_MM] = [50, 650];
/** How far off the outline a wall's face may be. */
const OFF_MM = 120;
const SAMPLES = 120;
/** Lines this close are the same one. */
const SAME_MM = 20;
/** Of the places along a wall where something is behind its face, how many have to agree. Doors and windows are among them. */
const AGREE = 0.4;
/** And of the whole wall. */
const SEEN = 0.2;

/** In the picture's pixels, one for each of the room's sides. Null where it can't be told. */
export function wallThickness({ width: w, height: h, light }: PlanPicture, mmPerPx: number, room: readonly Point[]): (number | null)[] {
  const px = (mm: number) => mm / mmPerPx;
  const dark = (p: Point) => {
    const [x, y] = [Math.floor(p.x), Math.floor(p.y)];
    return x >= 0 && y >= 0 && x < w && y < h && light[y * w + x]! < DARK;
  };
  const same = Math.max(1.5, px(SAME_MM));
  return room.map((_, wall) => {
    const line = wallLine(room, wall);
    if (!line) return null;
    /** At each place along it, how far behind its face there is a line, or the end of a solid wall. */
    const places: number[][] = [];
    for (let i = 0; i < SAMPLES; i++) {
      const s = line.long * (0.04 + (0.92 * (i + 0.5)) / SAMPLES);
      const runs: { from: number; to: number }[] = [];
      for (let t = -px(OFF_MM); t <= px(OFF_MM + THICK_MM); t += 0.5) {
        if (!dark(onWall(line, s, t))) continue;
        const last = runs[runs.length - 1];
        if (last && t - last.to <= 1) last.to = t;
        else runs.push({ from: t, to: t });
      }
      const face = runs[0];
      if (!face || face.from > px(OFF_MM)) continue;
      const solid = face.to - face.from >= px(THIN_MM);
      const start = solid ? face.from : (face.from + face.to) / 2;
      const ends = solid ? [face.to] : runs.slice(1).map((r) => (r.to - r.from >= px(THIN_MM) ? r.to : (r.from + r.to) / 2));
      places.push(ends.map((t) => t - start).filter((t) => t >= px(THIN_MM) && t <= px(THICK_MM)));
    }
    const some = places.filter((p) => p.length);
    const all = some.flat().sort((a, b) => a - b);
    // The nearest line most of the wall has: past it is what stands in the next room.
    for (const t of all) {
      const on = some.flatMap((p) => p.find((e) => e >= t && e <= t + same) ?? []);
      if (on.length < Math.max(some.length * AGREE, SAMPLES * SEEN)) continue;
      return on[Math.floor(on.length / 2)]!;
    }
    return null;
  });
}

/** Further than this from where a wall was, it is another wall. */
const MOVED = 0.01;

/** What is known of each wall once corners were moved, added or removed. A wall that is no longer where it was is undefined. */
export function keepWalls<T>(was: readonly Point[], now: readonly Point[], walls: readonly (T | undefined)[]): (T | undefined)[] {
  const near = (p: Point) => nearestWall(was, p);
  return now.map((_, wall) => {
    const line = wallLine(now, wall);
    if (!line || was.length < 3) return undefined;
    const mid = near(onWall(line, line.long / 2));
    const along = mid && wallLine(was, mid.wall)!;
    const off = line.long * MOVED;
    if (!along || mid.far > off || Math.abs(along.u.x * line.u.y - along.u.y * line.u.x) > 2 * MOVED) return undefined;
    return walls[mid.wall];
  });
}
