import type { Point } from "@signal/core";
import type { PictureLine } from "./planFile";

/** What a corner landed on: a corner or a crossing when no line is given, else somewhere along that line. */
export interface Caught {
  point: Point;
  caught: PictureLine | null;
}
/** The wall a corner is the end of, by its other ends. */
export interface Wall {
  from: readonly Point[];
  /** Held straight, as with Shift: it only lands where the wall meets a line. */
  held?: boolean;
}
/**
 * What there is to land on within `tol` of a point: a corner, an end or a
 * crossing before a line, and the nearest of those. A wall that comes straight
 * at a line, or runs level or plumb into it, stays so (Aditya, 2026-12-26).
 */
export type Catch = (at: Point, tol: number, wall?: Wall) => Caught | null;

/** Nearer than this part of the reach, a corner goes before a wall's square end. */
const RIGHT_ON = 0.5;

/** The cells across the longer side that lines are looked up by. */
const CELLS = 200;
/** Of so many lines, the nearest, crossings are looked for. More only meet in a hatch. */
const MOST_CROSSING = 60;
const SAME = 1e-6;

/** Where on a line is nearest to a point. */
function nearestOn({ a, b }: PictureLine, at: Point): Point {
  const [dx, dy] = [b.x - a.x, b.y - a.y];
  const t = Math.min(1, Math.max(0, ((at.x - a.x) * dx + (at.y - a.y) * dy) / (dx * dx + dy * dy || 1)));
  return { x: a.x + t * dx, y: a.y + t * dy };
}

/** Where two lines cross. Null where they only meet end to end, as the pieces of a curve do: a real corner there is known already. */
export function crossingOf(p: PictureLine, q: PictureLine): Point | null {
  const [u, v] = [{ x: p.b.x - p.a.x, y: p.b.y - p.a.y }, { x: q.b.x - q.a.x, y: q.b.y - q.a.y }];
  const turn = u.x * v.y - u.y * v.x;
  const [lu, lv] = [Math.hypot(u.x, u.y), Math.hypot(v.x, v.y)];
  if (Math.abs(turn) <= 0.02 * lu * lv) return null;
  const w = { x: q.a.x - p.a.x, y: q.a.y - p.a.y };
  const [s, t] = [(w.x * v.y - w.y * v.x) / turn, (w.x * u.y - w.y * u.x) / turn];
  const [es, et] = [SAME / lu, SAME / lv];
  if (s < -es || s > 1 + es || t < -et || t > 1 + et) return null;
  const end = (k: number, e: number) => k < e || k > 1 - e;
  if (end(s, es) && end(t, et)) return null;
  return { x: p.a.x + s * u.x, y: p.a.y + s * u.y };
}

/** Where on a line a wall from `from` meets it square, or null when that is off its ends. */
function squareOn({ a, b }: PictureLine, from: Point): Point | null {
  const [dx, dy] = [b.x - a.x, b.y - a.y];
  const t = ((from.x - a.x) * dx + (from.y - a.y) * dy) / (dx * dx + dy * dy || 1);
  const foot = { x: a.x + t * dx, y: a.y + t * dy };
  // From the line itself there is no wall to be square.
  return t < 0 || t > 1 || Math.hypot(foot.x - from.x, foot.y - from.y) < SAME ? null : foot;
}

/** Where a line crosses the one through `p` and `q`, however far that runs. */
function meets({ a, b }: PictureLine, p: Point, q: Point): Point | null {
  const side = (c: Point) => (q.x - p.x) * (c.y - p.y) - (q.y - p.y) * (c.x - p.x);
  const [sa, sb] = [side(a), side(b)];
  if (sa === sb || sa * sb > 0) return null;
  const t = sa / (sa - sb);
  return { x: a.x + t * (b.x - a.x), y: a.y + t * (b.y - a.y) };
}

/** Looks up what is near a point quickly, however many lines there are. */
export function catchAmong(corners: readonly Point[], lines: readonly PictureLine[], crossings: boolean): Catch {
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  const seen = (p: Point) => ([x0, y0, x1, y1] = [Math.min(x0, p.x), Math.min(y0, p.y), Math.max(x1, p.x), Math.max(y1, p.y)]);
  corners.forEach(seen);
  for (const l of lines) (seen(l.a), seen(l.b));
  if (x0 > x1) return () => null;
  const cell = Math.max(x1 - x0, y1 - y0, SAME) / CELLS;
  const [across, down] = [Math.floor((x1 - x0) / cell) + 1, Math.floor((y1 - y0) / cell) + 1];
  const col = (x: number) => Math.min(across - 1, Math.max(0, Math.floor((x - x0) / cell)));
  const row = (y: number) => Math.min(down - 1, Math.max(0, Math.floor((y - y0) / cell)));
  const cells = new Map<number, { corners: number[]; lines: number[] }>();
  const cellAt = (k: number) => {
    let c = cells.get(k);
    if (!c) cells.set(k, (c = { corners: [], lines: [] }));
    return c;
  };
  corners.forEach((p, i) => cellAt(row(p.y) * across + col(p.x)).corners.push(i));
  lines.forEach(({ a, b }, i) => {
    // Close enough together that no cell it goes through is further than the next one.
    const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / (cell / 2)));
    let was = -1;
    for (let k = 0; k <= n; k++) {
      const at = row(a.y + ((b.y - a.y) * k) / n) * across + col(a.x + ((b.x - a.x) * k) / n);
      if (at !== was) cellAt(at).lines.push(i);
      was = at;
    }
  });
  return (at, tol, wall) => {
    const off = (p: Point) => Math.hypot(p.x - at.x, p.y - at.y);
    const near: { line: PictureLine; point: Point; off: number }[] = [];
    const had = new Set<number>();
    let corner: Point | null = null;
    let least = tol;
    if (at.x < x0 - tol || at.y < y0 - tol || at.x > x1 + tol || at.y > y1 + tol) return null;
    for (let r = Math.max(0, row(at.y - tol) - 1); r <= Math.min(down - 1, row(at.y + tol) + 1); r++)
      for (let c = Math.max(0, col(at.x - tol) - 1); c <= Math.min(across - 1, col(at.x + tol) + 1); c++) {
        const here = cells.get(r * across + c);
        if (!here) continue;
        for (const i of here.corners) {
          const d = off(corners[i]!);
          if (d <= least) [corner, least] = [corners[i]!, d];
        }
        for (const i of here.lines) {
          if (had.has(i)) continue;
          had.add(i);
          const point = nearestOn(lines[i]!, at);
          if (off(point) <= tol) near.push({ line: lines[i]!, point, off: off(point) });
        }
      }
    near.sort((a, b) => a.off - b.off);
    /** The nearest of the places a wall's end has on the lines about. */
    const nearest = (on: (line: PictureLine) => (Point | null)[]) => {
      let best: Caught | null = null;
      let far = tol;
      for (const { line } of near) for (const p of on(line)) if (p && off(p) <= far) [best, far] = [{ point: p, caught: line }, off(p)];
      return best as Caught | null;
    };
    if (wall?.held) return nearest((l) => wall.from.map((f) => meets(l, f, at)));
    if (crossings) {
      const some = near.slice(0, MOST_CROSSING);
      for (const [i, p] of some.entries())
        for (let k = i + 1; k < some.length; k++) {
          const x = crossingOf(p.line, some[k]!.line);
          if (x && off(x) < least) [corner, least] = [x, off(x)];
        }
    }
    const square = wall && nearest((l) => wall.from.map((f) => squareOn(l, f)));
    if (square && (!corner || (least > tol * RIGHT_ON && off(square.point) < least))) return square;
    if (corner) return { point: { x: corner.x, y: corner.y }, caught: null };
    const level = wall && nearest((l) => wall.from.flatMap((f) => [meets(l, f, { x: f.x + 1, y: f.y }), meets(l, f, { x: f.x, y: f.y + 1 })]));
    if (level) return level;
    return near[0] ? { point: near[0].point, caught: near[0].line } : null;
  };
}

/** How far a line may lean and still run along a wall, and how much of the wall it has to. */
const [LEAN, ALONG] = [0.02, 0.1];

/** How far behind each of a room's walls the drawing has a line along it, up to `most`: what the back of a wall catches on when it is pulled. */
export function behindWalls(lines: readonly PictureLine[], walls: readonly ({ p: Point; u: Point; out: Point; long: number } | null)[], most: number): number[][] {
  return walls.map((w) => {
    if (!w) return [];
    const found: number[] = [];
    for (const { a, b } of lines) {
      const at = [a, b].map((q) => ({ along: (q.x - w.p.x) * w.u.x + (q.y - w.p.y) * w.u.y, out: (q.x - w.p.x) * w.out.x + (q.y - w.p.y) * w.out.y }));
      const [s, t] = [at[0]!, at[1]!];
      if (Math.abs(t.out - s.out) > LEAN * Math.abs(t.along - s.along)) continue;
      if (Math.min(w.long, Math.max(s.along, t.along)) - Math.max(0, Math.min(s.along, t.along)) < ALONG * w.long) continue;
      const out = (s.out + t.out) / 2;
      if (out > SAME && out <= most && !found.some((f) => Math.abs(f - out) < SAME)) found.push(out);
    }
    return found.sort((a, b) => a - b);
  });
}
