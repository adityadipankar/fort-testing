import { noWall, type FloorPlan, type Point, type SnapGuide } from "@signal/core";
import { catchAmong, type Catch } from "./lineCatch";
import { pictureLines, type PictureLine, type PlanPage } from "./planFile";
import { linesToCatch, readPlanShapes } from "./planShapes";
import { nextCorner } from "./roomSnap";

/*
 * How a point put on a floor plan snaps. Trace and Set scale share it, so an
 * end of the measured line lands just where a room's corner would (Aditya,
 * 2026-12-26). `px` is the screen's pixels to one of the plan's units.
 */

/** A click this close to the first corner, in pixels, is on it; this close to being level or in line, it is. */
export const NEAR_PX = 12;
export const SNAP_PX = 6;
/** A corner this close to a wall corner or wall line in the picture lands on it (Aditya, 2026-12-25). */
export const CATCH_PX = 10;

export interface Landing {
  point: Point;
  guides: SnapGuide[];
  /** The picture's line it is on. */
  caught: PictureLine | null;
  closes: boolean;
}
type Keys = Pick<PointerEvent, "shiftKey" | "metaKey" | "ctrlKey">;
/** ⌘/Ctrl puts a point anywhere. */
export const isFree = (e: Pick<Keys, "metaKey" | "ctrlKey">) => e.metaKey || e.ctrlKey;

/** Level, upright or at 45° from `from`. */
export function straight(p: Point, from: Point): Point {
  const len = Math.hypot(p.x - from.x, p.y - from.y);
  const angle = (Math.round(Math.atan2(p.y - from.y, p.x - from.x) / (Math.PI / 4)) * Math.PI) / 4;
  return { x: from.x + len * Math.cos(angle), y: from.y + len * Math.sin(angle) };
}

/** The guides through the corners that `point` is level or plumb with, wherever it was put (Aditya, 2026-12-25). */
export function linedUp(corners: Point[], point: Point, px: number): SnapGuide[] {
  const tol = 0.5 / px;
  const guides: SnapGuide[] = [];
  for (const axis of ["x", "y"] as const) {
    const q = corners.find((c) => Math.abs(c[axis] - point[axis]) <= tol);
    if (q) guides.push(axis === "x" ? { axis, at: q.x, from: q.y, to: point.y } : { axis, at: q.y, from: q.x, to: point.x });
  }
  return guides;
}

/** Where the next point after `points` lands. `find` is what the picture has to catch on, once it is read. */
export function landing(points: Point[], at: Point, px: number, e: Keys, find?: Catch | null): Landing {
  const prev = points[points.length - 1];
  if (isFree(e)) return { point: at, guides: [], caught: null, closes: false };
  if (prev && e.shiftKey) {
    // Shift keeps the wall level, upright or at 45°.
    const held = straight(at, prev);
    const on = find?.(held, CATCH_PX / px, { from: [prev], held: true });
    const point = on?.point ?? held;
    return { point, guides: linedUp(points, point, px), caught: on?.caught ?? null, closes: false };
  }
  const snap = nextCorner(points, at, SNAP_PX / px, NEAR_PX / px, null);
  if (snap.closes) return { ...snap, caught: null };
  const on = find?.(at, CATCH_PX / px, prev && { from: [prev] });
  const point = on?.point ?? snap.point;
  return { point, guides: linedUp(points, point, px), caught: on?.caught ?? null, closes: false };
}

/** What a page has to catch on. A drawing's own lines are caught exactly (Aditya, 2026-12-26). A scan has none, so Rigg goes by the walls it can make out. */
export async function catchOnPage(page: PlanPage, plan: Pick<FloorPlan, "crop" | "mmPerUnit" | "unscaled" | "picture">): Promise<Catch> {
  const shapes = page.svg ? readPlanShapes(page.svg) : null;
  const own = shapes && linesToCatch(shapes, plan.crop);
  if (own?.lines.length && !own.scan) return catchAmong(own.corners, own.lines, true);
  const seen = await pictureLines(page, plan.crop, plan.unscaled && plan.picture ? null : plan.mmPerUnit);
  return catchAmong([...(own?.corners ?? []), ...seen.corners], [...(own?.lines ?? []), ...seen.lines], !!own?.lines.length);
}

/** What a traced room has to catch on: both faces of its walls, their corners, and the edges of its doors and windows (`spots`). */
export function catchOnTrace(plan: Pick<FloorPlan, "room" | "walls">, outer: Point[], spots: Point[]): Catch {
  const sides = (r: Point[]): PictureLine[] => r.flatMap((a, i) => (noWall(plan, i) ? [] : [{ a, b: r[(i + 1) % r.length]! }]));
  return catchAmong([...plan.room, ...outer, ...spots], [...sides(plan.room), ...(outer.length === plan.room.length ? sides(outer) : [])], true);
}

/** Catches on any of these: a corner before a line, and an earlier one of them before a later. */
export const catchOnAny =
  (finds: readonly Catch[]): Catch =>
  (at, tol, wall) => {
    const on = finds.flatMap((find) => find(at, tol, wall) ?? []);
    return on.find((c) => !c.caught) ?? on[0] ?? null;
  };
