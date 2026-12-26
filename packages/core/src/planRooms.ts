import type { Point } from "./model";
import type { PlanPicture } from "./planOutline";
import { wallThickness } from "./planWallThickness";

/**
 * Which closed shapes of an architect's drawing are rooms (Aditya, 2026-12-24):
 * they are outlined as soon as the page lands, to pick from. A shape in the
 * drawing is exact, where a room found from a picture is a guess, so only these
 * are offered; anywhere else, a click looks for the walls (planOutline.ts).
 */

/** A closet is left out, and so are most tables. */
const LEAST_M2 = 2.5;
/** One that takes up more of the page than this is the page's own frame. */
const PAGE_SHARE = 0.6;
/** Of the box around it, a room fills at least this much. */
const LEAST_FILL = 0.35;
/** Narrower than this all along, it is a wall or a line in a table. */
const LEAST_WIDE_MM = 1000;
/** At least this much of what is around it is drawn as a wall, with a thickness. A legend's box and an elevation have one line. */
const LEAST_WALLED = 0.35;
/** Two outlines around each other of about one size are the same room: a wall's two faces. */
const SAME = 0.75;
/** The least that the rooms in a building take up of it. */
const ROOMS_FILL = 0.5;

interface Sized {
  corners: Point[];
  area: number;
}

/** The rooms among closed shapes, largest first. All in the picture's pixels. */
export function roomsAmong(picture: PlanPicture, mmPerPx: number, shapes: readonly Point[][]): Point[][] {
  if (!(mmPerPx > 0)) return [];
  const rooms: Sized[] = [];
  for (const corners of shapes) {
    const r = { corners, area: areaOf(corners) };
    if (isRoom(picture, mmPerPx, r) && !rooms.some((o) => sameRoom(o, r))) rooms.push(r);
  }
  return withoutParts(rooms).map((r) => r.corners);
}

function isRoom(picture: PlanPicture, mmPerPx: number, { corners, area }: Sized): boolean {
  if (area * mmPerPx * mmPerPx < LEAST_M2 * 1e6 || area > PAGE_SHARE * picture.width * picture.height) return false;
  const [xs, ys] = [corners.map((p) => p.x), corners.map((p) => p.y)];
  if (area < LEAST_FILL * (Math.max(...xs) - Math.min(...xs)) * (Math.max(...ys) - Math.min(...ys))) return false;
  const long = corners.map((p, k) => Math.hypot(corners[(k + 1) % corners.length]!.x - p.x, corners[(k + 1) % corners.length]!.y - p.y));
  const round = long.reduce((n, l) => n + l, 0);
  if ((2 * area) / round < LEAST_WIDE_MM / mmPerPx / 2) return false;
  const thick = wallThickness(picture, mmPerPx, corners);
  return long.reduce((n, l, k) => (thick[k] ? n + l : n), 0) >= LEAST_WALLED * round;
}

const sameRoom = (a: Sized, b: Sized) => Math.min(a.area, b.area) > SAME * Math.max(a.area, b.area) && inOutline(a.corners, insideOf(b.corners)) && inOutline(b.corners, insideOf(a.corners));

/** Without what is only a part of a room, such as a table, and without what is several rooms, such as the building. */
function withoutParts(all: Sized[]): Sized[] {
  const left = [...all].sort((a, b) => b.area - a.area);
  const out: Sized[] = [];
  while (left.length) {
    const r = left.shift()!;
    const inside = left.filter((o) => inOutline(r.corners, insideOf(o.corners)));
    const direct = inside.filter((o) => !inside.some((p) => p !== o && p.area > o.area && inOutline(p.corners, insideOf(o.corners))));
    // Rooms fill most of a building; furniture never fills a room.
    if (direct.length > 1 && direct.reduce((n, o) => n + o.area, 0) > ROOMS_FILL * r.area) continue;
    out.push(r);
    for (const o of inside) left.splice(left.indexOf(o), 1);
  }
  return out;
}

/**
 * The rooms among a drawing's closed shapes together with those found by its
 * walls. A shape around several of those is the building, not a room; and where
 * both have a room, the shape is the surer one.
 */
export function roomsTogether(closed: readonly Point[][], walled: readonly Point[][]): Point[][] {
  const within = (o: readonly Point[], r: readonly Point[]) => inOutline(o, insideOf(r)) && areaOf(r) < areaOf(o);
  const sure = closed.filter((o) => walled.filter((r) => within(o, r)).length < 2);
  const has = (o: readonly Point[], r: readonly Point[]) => inOutline(o, insideOf(r)) || inOutline(r, insideOf(o));
  return [...sure, ...walled.filter((r) => !sure.some((o) => has(o, r)))];
}

/** Whether two outlines are the same room, corner for corner, as one found again on the same page may be rounded a little differently. `near` is in the outlines' units. */
export const sameOutline = (a: readonly Point[], b: readonly Point[], near = 1) => a.length === b.length && a.every((p) => b.some((q) => Math.hypot(p.x - q.x, p.y - q.y) <= near));

export const areaOf = (pts: readonly Point[]) => Math.abs(pts.reduce((sum, a, i) => sum + a.x * pts[(i + 1) % pts.length]!.y - pts[(i + 1) % pts.length]!.x * a.y, 0)) / 2;

/** Whether a point is inside an outline. */
export const inOutline = (pts: readonly Point[], p: Point) =>
  pts.reduce((inside, a, i) => {
    const b = pts[(i + 1) % pts.length]!;
    return a.y > p.y !== b.y > p.y && p.x < a.x + ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) ? !inside : inside;
  }, false);

/** The middle of the widest part of a room, however it bends, and how far its nearest wall is from there. */
export function roomMiddle(pts: readonly Point[]): Point & { clear: number } {
  const [xs, ys] = [pts.map((p) => p.x), pts.map((p) => p.y)];
  const [x0, y0] = [Math.min(...xs), Math.min(...ys)];
  const [w, h] = [Math.max(...xs) - x0, Math.max(...ys) - y0];
  const clear = (p: Point) =>
    Math.min(
      ...pts.map((a, i) => {
        const b = pts[(i + 1) % pts.length]!;
        const [dx, dy] = [b.x - a.x, b.y - a.y];
        const t = Math.min(1, Math.max(0, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1)));
        return Math.hypot(a.x + t * dx - p.x, a.y + t * dy - p.y);
      }),
    );
  const n = 24;
  let best = { ...insideOf(pts), clear: 0, off: Infinity };
  best.clear = clear(best);
  for (let i = 1; i < n; i++)
    for (let j = 1; j < n; j++) {
      const p = { x: x0 + (w * i) / n, y: y0 + (h * j) / n };
      if (!inOutline(pts, p)) continue;
      // Along a long room many spots are as clear: the one nearest the middle is taken.
      const [c, off] = [clear(p), Math.hypot(i / n - 0.5, j / n - 0.5)];
      if (c > best.clear * 1.02 || (c > best.clear * 0.98 && off < best.off)) best = { ...p, clear: Math.max(c, best.clear), off };
    }
  return { x: best.x, y: best.y, clear: best.clear };
}

/** A point inside an outline, however it bends: halfway along the widest line across its middle. */
export function insideOf(pts: readonly Point[]): Point {
  const ys = pts.map((p) => p.y);
  // Off the middle by a hair, where a corner may be.
  const y = (Math.min(...ys) + Math.max(...ys)) / 2 + (Math.max(...ys) - Math.min(...ys)) * 1e-3;
  const hits = pts.flatMap((a, i) => {
    const b = pts[(i + 1) % pts.length]!;
    return a.y > y !== b.y > y ? [a.x + ((b.x - a.x) * (y - a.y)) / (b.y - a.y)] : [];
  });
  hits.sort((a, b) => a - b);
  let best = [pts[0]!.x, pts[0]!.x] as [number, number];
  for (let i = 0; i + 1 < hits.length; i += 2) if (hits[i + 1]! - hits[i]! > best[1] - best[0]) best = [hits[i]!, hits[i + 1]!];
  return { x: (best[0] + best[1]) / 2, y };
}

/** Darker than this, something is drawn there. */
const DRAWN = 170;
/** A room is looked over in about this many squares, whatever its size and however thin its lines. */
const SQUARES = 400;

/**
 * How much of a room's floor has something drawn on it, 0 to 1. `room` is in
 * pixels of the picture. The squares beside its walls don't count: the walls'
 * own lines reach into them.
 */
export function roomClutter({ width, height, light }: PlanPicture, room: readonly Point[]): number {
  const size = Math.max(2, Math.sqrt(areaOf(room) / SQUARES));
  const [xs, ys] = [room.map((p) => p.x), room.map((p) => p.y)];
  const [x0, y0, x1, y1] = [Math.max(0, Math.min(...xs)), Math.max(0, Math.min(...ys)), Math.min(width, Math.max(...xs)), Math.min(height, Math.max(...ys))];
  let [seen, drawn] = [0, 0];
  for (let y = y0; y + size <= y1; y += size)
    for (let x = x0; x + size <= x1; x += size) {
      const around = [-1, 0.5, 2].flatMap((i) => [-1, 0.5, 2].map((j) => ({ x: x + i * size, y: y + j * size })));
      if (!around.every((p) => inOutline(room, p))) continue;
      seen++;
      let dark = false;
      for (let v = Math.floor(y); v < y + size && !dark; v++) for (let u = Math.floor(x); u < x + size && !dark; u++) dark = light[v * width + u]! < DRAWN;
      if (dark) drawn++;
    }
  return seen ? drawn / seen : 1;
}

/** Of a room's longest side: a side shorter than the first is a step, and one shorter than the second that runs askew is a tooth. */
const [STEP, TOOTH] = [0.08, 0.15];
/** Off the way its longest wall runs, or square to that, by more than this, a side is askew. */
const ASKEW_DEG = 5;

/**
 * Whether an outline that was found follows something other than walls, such as
 * zigzag tiles (Aditya, 2026-12-25): mostly steps, or teeth. A few of either are
 * a pillar or a bay.
 */
export function isJagged(room: readonly Point[]): boolean {
  const sides = room.map((p, i) => {
    const q = room[(i + 1) % room.length]!;
    return { long: Math.hypot(q.x - p.x, q.y - p.y), deg: (Math.atan2(q.y - p.y, q.x - p.x) * 180) / Math.PI };
  });
  const [xs, ys] = [room.map((p) => p.x), room.map((p) => p.y)];
  const long = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
  const main = sides.reduce((a, b) => (b.long > a.long ? b : a), { long: 0, deg: 0 });
  const steps = sides.filter((s) => s.long < STEP * long).length;
  const teeth = sides.filter((s) => {
    const off = (((s.deg - main.deg) % 90) + 90) % 90;
    return s.long < TOOTH * long && Math.min(off, 90 - off) > ASKEW_DEG;
  }).length;
  return (steps > 4 && steps > room.length / 2) || teeth > 2;
}
