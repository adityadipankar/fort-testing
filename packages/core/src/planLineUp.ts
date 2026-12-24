import type { Point } from "./model";
import { onWall, wallLine } from "./planOpenings";
import type { PlanPicture } from "./planOutline";

/**
 * Finding an older floor plan in the file that replaces it (Aditya,
 * 2026-12-24), so that the crop, the room and the devices stay where they
 * were. Both are pictures at the same scale; what is looked for is only how
 * far the one has moved on the other.
 */

const DARK = 200;
/** How much smaller the first look is, and the ones after it. */
const COARSE = 8;
const POINTS = 400;
const FINE_POINTS = 2500;
/** How many of the likeliest places get a closer look. */
const PLACES = 30;
/** Staying where it was wins over a place that is hardly better: a floor can have the same room twice. */
const STAY = 0.05;

export interface LinedUp {
  /** Where the old picture's corner is on the new one, in pixels. */
  dx: number;
  dy: number;
  /** How much of what is drawn is on both, 0 to 1. */
  fit: number;
}

type Grid = { w: number; h: number; on: Uint8Array };

/** Which squares of `by` pixels have anything drawn in them. */
function pooled({ width, height, light }: PlanPicture, by: number): Grid {
  const [w, h] = [Math.ceil(width / by), Math.ceil(height / by)];
  const on = new Uint8Array(w * h);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) if (light[y * width + x]! < DARK) on[Math.floor(y / by) * w + Math.floor(x / by)] = 1;
  return { w, h, on };
}
/** With a pixel of slack around everything. */
function widened({ w, h, on }: Grid): Grid {
  const out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) if (on[y * w + x]) for (let v = Math.max(0, y - 1); v <= Math.min(h - 1, y + 1); v++) for (let u = Math.max(0, x - 1); u <= Math.min(w - 1, x + 1); u++) out[v * w + u] = 1;
  return { w, h, on: out };
}
/** So many of what is drawn, spread evenly over it. */
function some({ w, on }: Grid, most: number, inside: (x: number, y: number) => boolean = () => true): Point[] {
  const all: number[] = [];
  for (let i = 0; i < on.length; i++) if (on[i] && inside(i % w, Math.floor(i / w))) all.push(i);
  const every = Math.max(1, all.length / most);
  return Array.from({ length: Math.min(all.length, Math.floor(all.length / every)) }, (_, k) => all[Math.floor(k * every)]!).map((i) => ({ x: i % w, y: Math.floor(i / w) }));
}
const hits = ({ w, h, on }: Grid, points: readonly Point[], dx: number, dy: number) => {
  let n = 0;
  for (const p of points) {
    const [x, y] = [p.x + dx, p.y + dy];
    if (x >= 0 && y >= 0 && x < w && y < h && on[y * w + x]) n++;
  }
  return n;
};

/** Where the old picture is on the new one, starting from where it would be if nothing had moved. Null when there is nothing to go by. */
export function lineUp(old: PlanPicture, now: PlanPicture, still: { dx: number; dy: number }): LinedUp | null {
  const [a, b] = [pooled(old, COARSE), pooled(now, COARSE)];
  const points = some(a, POINTS);
  if (points.length < 20) return null;
  // How much is drawn on the new one up to each square, to tell a match from a dense spot that everything matches.
  const sum = new Float64Array((b.w + 1) * (b.h + 1));
  for (let y = 0; y < b.h; y++) for (let x = 0; x < b.w; x++) sum[(y + 1) * (b.w + 1) + x + 1] = b.on[y * b.w + x]! + sum[y * (b.w + 1) + x + 1]! + sum[(y + 1) * (b.w + 1) + x]! - sum[y * (b.w + 1) + x]!;
  const within = (x0: number, y0: number, x1: number, y1: number) => {
    const [l, r] = [x0, x1].map((v) => Math.min(b.w, Math.max(0, v))) as [number, number];
    const [t, d] = [y0, y1].map((v) => Math.min(b.h, Math.max(0, v))) as [number, number];
    return sum[d * (b.w + 1) + r]! - sum[t * (b.w + 1) + r]! - sum[d * (b.w + 1) + l]! + sum[t * (b.w + 1) + l]!;
  };
  const places: { x: number; y: number; score: number }[] = [];
  for (let y = -Math.floor(a.h / 2); y < b.h - a.h / 2; y++)
    for (let x = -Math.floor(a.w / 2); x < b.w - a.w / 2; x++) {
      const drawn = within(x, y, x + a.w, y + a.h);
      if (drawn) places.push({ x, y, score: hits(b, points, x, y) / Math.sqrt(drawn) });
    }
  places.sort((p, q) => q.score - p.score);
  const likely: typeof places = [];
  for (const p of places) {
    if (likely.length >= PLACES) break;
    if (!likely.some((q) => Math.abs(p.x - q.x) <= 1 && Math.abs(p.y - q.y) <= 1)) likely.push(p);
  }

  const [thinA, thinB] = [pooled(old, 1), pooled(now, 1)];
  const [wideA, wideB] = [widened(thinA), widened(thinB)];
  const [fineA, few] = [some(thinA, FINE_POINTS), some(thinA, POINTS)];
  /** The best place within so many pixels, looking closer each time. */
  const settle = (dx: number, dy: number, far: number) => {
    let at = { dx, dy };
    for (let step = Math.max(1, Math.floor(far / 4)), reach = far; ; reach = step, step = Math.max(1, Math.floor(step / 3))) {
      let best = { ...at, n: -1 };
      for (let y = -reach; y <= reach; y += step) for (let x = -reach; x <= reach; x += step) {
        const n = hits(step > 1 ? wideB : thinB, step > 1 ? few : fineA, at.dx + x, at.dy + y);
        if (n > best.n || (n === best.n && Math.abs(x) + Math.abs(y) < Math.abs(best.dx - at.dx) + Math.abs(best.dy - at.dy))) best = { dx: at.dx + x, dy: at.dy + y, n };
      }
      at = { dx: best.dx, dy: best.dy };
      if (step === 1) return at;
    }
  };
  const judge = ({ dx, dy }: { dx: number; dy: number }): LinedUp => {
    const back = some(thinB, FINE_POINTS, (x, y) => x >= dx && y >= dy && x < dx + thinA.w && y < dy + thinA.h);
    const [there, here] = [hits(wideB, fineA, dx, dy) / fineA.length, back.length ? hits(wideA, back, -dx, -dy) / back.length : 0];
    return { dx, dy, fit: there + here ? (2 * there * here) / (there + here) : 0 };
  };
  const stayed = judge(settle(Math.round(still.dx), Math.round(still.dy), COARSE));
  const best = likely.map((p) => judge(settle(p.x * COARSE, p.y * COARSE, COARSE + 2))).reduce((x, y) => (y.fit > x.fit + 1e-9 ? y : x), stayed);
  return best.fit > stayed.fit + STAY ? best : stayed;
}

/** A wall's face may be this far from its outline. */
const NEAR_MM = 60;
const WALL_SAMPLES = 100;

/** How much of each of the room's walls has a line drawn along it, 0 to 1. Low where a wall has moved away. */
export function wallsDrawn({ width: w, height: h, light }: PlanPicture, mmPerPx: number, room: readonly Point[]): number[] {
  const reach = Math.max(2, Math.round(NEAR_MM / mmPerPx));
  return room.map((_, wall) => {
    const line = wallLine(room, wall);
    if (!line) return 1;
    // For each distance from the outline, how much of the wall has something there: a line that only crosses it is there once.
    const bins = 2 * reach + 2;
    const [count, last] = [new Array<number>(bins).fill(0), new Array<number>(bins).fill(-1)];
    for (let i = 0; i < WALL_SAMPLES; i++)
      for (let t = -reach; t <= reach; t++) {
        const p = onWall(line, line.long * (0.02 + (0.96 * (i + 0.5)) / WALL_SAMPLES), t);
        const [x, y] = [Math.floor(p.x), Math.floor(p.y)];
        if (x < 0 || y < 0 || x >= w || y >= h || light[y * w + x]! >= DARK) continue;
        // Two pixels to each, for lines that fall between them.
        for (const bin of [t + reach, t + reach + 1]) if (last[bin] !== i) (count[bin]!++, (last[bin] = i));
      }
    return Math.max(...count) / WALL_SAMPLES;
  });
}
