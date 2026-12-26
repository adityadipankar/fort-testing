/**
 * How a room's corners snap while its outline is drawn or changed, the way the
 * sketch does it. In units of the page; `tol` and `closeTol` are a few screen
 * pixels in those units, so it feels the same at every zoom.
 */
import { snapBox, snapPolygonPoint, snapToGrid, type Point, type SnapGuide } from "@signal/core";

/** The grid corners land on: how far apart its lines are, and a point on it. */
export interface PlanGrid {
  step: number;
  origin: Point;
}
export interface CornerSnap {
  point: Point;
  guides: SnapGuide[];
  /** On the first corner: the outline is finished. */
  closes: boolean;
}

export function onGrid(p: Point, grid: PlanGrid | null): Point {
  if (!grid) return p;
  const q = snapToGrid({ x: p.x - grid.origin.x, y: p.y - grid.origin.y }, grid.step);
  return { x: q.x + grid.origin.x, y: q.y + grid.origin.y };
}

/** Where the next corner of an outline being drawn lands. */
export function nextCorner(corners: Point[], at: Point, tol: number, closeTol: number, grid: PlanGrid | null): CornerSnap {
  const s = snapPolygonPoint(corners, at, tol, false, closeTol);
  if (s.closes) return s;
  // A line it squared up or lined up on is held; the grid has the rest.
  const g = onGrid(s.point, grid);
  const prev = corners[corners.length - 1];
  const held = (axis: "x" | "y") => s.guides.some((l) => l.axis === axis) || (!!prev && s.point[axis] === prev[axis]);
  return { ...s, point: { x: held("x") ? s.point.x : g.x, y: held("y") ? s.point.y : g.y } };
}

/** Where corner `i` lands when it is dragged to `at`: in line with the other corners, so its walls come out square. */
export function movedCorner(corners: Point[], i: number, at: Point, tol: number, grid: PlanGrid | null): CornerSnap {
  const others = corners.filter((_, k) => k !== i).map((p) => ({ ...p, w: 0, h: 0 }));
  const s = snapBox({ ...at, w: 0, h: 0 }, others, tol);
  const g = onGrid(at, grid);
  const held = (axis: "x" | "y") => s.guides.some((l) => l.axis === axis);
  return { point: { x: held("x") ? at.x + s.dx : g.x, y: held("y") ? at.y + s.dy : g.y }, guides: s.guides, closes: false };
}
