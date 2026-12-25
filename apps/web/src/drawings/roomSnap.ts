/**
 * How a room's corners snap while its outline is drawn or changed, the way the
 * sketch does it. In units of the page; `tol` and `closeTol` are a few screen
 * pixels in those units, so it feels the same at every zoom.
 */
import { snapBox, snapOrthogonal, snapPolygonPoint, snapToGrid, type Point, type SnapGuide } from "@signal/core";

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

/**
 * Where an end of a measured line lands on a traced room: on a corner or the
 * edge of a door or window (`spots`), else on a wall, else level, plumb or in
 * line with a corner. `from` is the line's other end, once there is one.
 */
export function measuredEnd(room: Point[], spots: Point[], at: Point, from: Point | undefined, tol: number, spotTol: number): CornerSnap {
  const off = (p: Point) => Math.hypot(p.x - at.x, p.y - at.y);
  const other = (p: Point) => !from || Math.hypot(p.x - from.x, p.y - from.y) > spotTol;
  const spot = [...room, ...spots].filter(other).sort((a, b) => off(a) - off(b))[0];
  if (spot && off(spot) <= spotTol) return { point: { ...spot }, guides: [], closes: false };
  const square = from ? snapOrthogonal(from, at) : null;
  const walls = room.map((a, i) => {
    const b = room[(i + 1) % room.length]!;
    const [dx, dy] = [b.x - a.x, b.y - a.y];
    const on = (t: number) => ({ x: a.x + Math.min(1, Math.max(0, t)) * dx, y: a.y + Math.min(1, Math.max(0, t)) * dy });
    const nearest = on(((at.x - a.x) * dx + (at.y - a.y) * dy) / (dx * dx + dy * dy || 1));
    // Straight across to the wall, where the line is held level or plumb and meets it nearby.
    const level = square?.snapped && square.point.y === from!.y;
    const across = !square?.snapped ? null : level ? (dy ? on((from!.y - a.y) / dy) : null) : dx ? on((from!.x - a.x) / dx) : null;
    const meets = across && off(across) <= spotTol && Math.abs(level ? across.y - from!.y : across.x - from!.x) < 1e-6;
    return meets ? across : nearest;
  });
  const wall = walls.sort((a, b) => off(a) - off(b))[0];
  if (wall && off(wall) <= spotTol) return { point: wall, guides: [], closes: false };
  if (from) return { ...snapPolygonPoint([...room, from], at, tol, false, 0), closes: false };
  return movedCorner([...room, at], room.length, at, tol, null);
}
