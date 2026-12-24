import type { PlanOpening } from "./drawingPackage";
import type { Point } from "./model";
import { onWall, wallLine } from "./planOpenings";

/**
 * The doors in a room's walls, from the swings an architect draws: a quarter
 * circle around the hinge, from the wall to the open leaf (Aditya,
 * 2026-12-24). Read from the drawing's own lines, where looking for them in a
 * picture took hatches and dimensions for doors too.
 */

/** A part of a circle in the drawing. */
export interface PlanArc {
  center: Point;
  /** Its two ends. */
  ends: [Point, Point];
  /** The end the open leaf is drawn to, when that is clear. */
  open?: 0 | 1;
}

/** One leaf, at its narrowest and widest. Generous, as the scale may be a guess. */
const LEAF_MM = [450, 1500] as const;
/** How far off the wall's face the hinge may be: on the other side of a thick wall. */
const OFF_MM = 450;
/** A shut door is in line with its wall to within this, and an open one stands square to it. */
const TURN = 0.2;
/** Nearer than this to one already found, it is the same door: drawn twice, or once from each room. */
const SAME = 0.5;

/** The rest of a circle's points, when these are a quarter of one. */
export function quarterCircle(points: readonly Point[]): PlanArc | null {
  if (points.length < 4) return null;
  const [a, b, c] = [points[0]!, points[points.length >> 1]!, points[points.length - 1]!];
  const d = 2 * (a.x * (b.y - c.y) + b.x * (c.y - a.y) + c.x * (a.y - b.y));
  if (Math.abs(d) < 1e-9) return null;
  const sq = (p: Point) => p.x * p.x + p.y * p.y;
  const center = { x: (sq(a) * (b.y - c.y) + sq(b) * (c.y - a.y) + sq(c) * (a.y - b.y)) / d, y: (sq(a) * (c.x - b.x) + sq(b) * (a.x - c.x) + sq(c) * (b.x - a.x)) / d };
  const from = (p: Point) => Math.hypot(p.x - center.x, p.y - center.y);
  const r = from(a);
  if (points.some((p) => Math.abs(from(p) - r) > 0.03 * r)) return null;
  // Its ends are square to each other, and its middle is between them.
  const [u, v, m] = [a, c, b].map((p) => ({ x: (p.x - center.x) / r, y: (p.y - center.y) / r })) as [Point, Point, Point];
  return Math.abs(u.x * v.x + u.y * v.y) < 0.2 && m.x * (u.x + v.x) + m.y * (u.y + v.y) > 0.5 ? { center, ends: [a, c] } : null;
}

/** The doors whose swing starts in one of the room's walls. */
export function doorsInWalls(arcs: readonly PlanArc[], room: Point[], mmPerUnit: number): PlanOpening[] {
  const found: { wall: number; from: number; to: number; off: number; door: PlanOpening }[] = [];
  for (const { center, ends, open: leaf } of arcs) {
    const r = Math.hypot(ends[0].x - center.x, ends[0].y - center.y);
    if (r * mmPerUnit < LEAF_MM[0] || r * mmPerUnit > LEAF_MM[1]) continue;
    const ways = room.flatMap((a, wall) => {
      const line = wallLine(room, wall);
      if (!line) return [];
      const { u, out } = line;
      const far = (p: Point) => (p.x - a.x) * out.x + (p.y - a.y) * out.y;
      const off = far(center);
      // Through the wall, or a hair into the room.
      if (off * mmPerUnit > OFF_MM || off < -0.15 * r) return [];
      return ([0, 1] as const).flatMap((k) => {
        if (leaf === k) return [];
        const [shut, open] = [ends[k], ends[1 - k]!];
        if (Math.abs(far(shut) - off) > TURN * r || Math.abs((open.x - center.x) * u.x + (open.y - center.y) * u.y) > TURN * r) return [];
        // Out of the room, it may as well be a door in the wall beside this one: the leaf has to tell.
        if (leaf === undefined && far(open) > off) return [];
        const along = (p: Point) => (p.x - a.x) * u.x + (p.y - a.y) * u.y;
        const [h, s] = [along(center), along(shut)];
        const [from, to] = [Math.min(h, s), Math.max(h, s)];
        if (from < -0.1 * r || to > line.long + 0.1 * r) return [];
        const door: PlanOpening = { kind: "door", a: onWall(line, Math.max(0, from)), b: onWall(line, Math.min(line.long, to)), ...(h > s ? { flipX: true } : {}), ...(far(open) > off ? { flipY: true } : {}) };
        return [{ wall, from, to, off: Math.abs(off), door }];
      });
    });
    if (ways.length) found.push(ways.reduce((a, b) => (b.off < a.off ? b : a)));
  }
  const kept: typeof found = [];
  for (const f of found.sort((a, b) => a.off - b.off)) if (!kept.some((k) => k.wall === f.wall && Math.min(k.to, f.to) - Math.max(k.from, f.from) > SAME * (f.to - f.from))) kept.push(f);
  return kept.map((k) => k.door);
}
