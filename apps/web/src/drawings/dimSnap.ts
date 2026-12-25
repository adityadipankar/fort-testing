import type { SheetDim, SheetDimEnd } from "@signal/core";
import { dimNormal, dimTurn, type DimSheet, type Pt } from "@signal/report";

/*
 * Where a dimension's points and its line land. A point takes hold of a corner,
 * an opening or a device; else of a wall, straight across from the first point
 * when that is near; else it stays level or upright with the first point.
 */

/** How near, in screen pixels. */
const [POINT_PX, LINE_PX, LEVEL_PX] = [10, 8, 6];
/** A line this near to its points runs through them, and this near to another dimension's goes on from it, in millimetres of paper. */
const LINE_MM = 1.5;
/** Nearly level is level. */
const LEVEL_MM = 0.05;

export interface Snapped {
  end: SheetDimEnd;
  at: Pt;
  /** On something. */
  exact: boolean;
}

const far = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y);
/** The nearest place to a point on a line that ends. */
function onto(p: Pt, a: Pt, b: Pt): Pt {
  const [dx, dy] = [b.x - a.x, b.y - a.y];
  const t = Math.min(1, Math.max(0, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1)));
  return { x: a.x + dx * t, y: a.y + dy * t };
}

/** A point under the pointer. `px`: screen pixels to a millimetre of paper. `free` takes hold of nothing; `straight` keeps to level, upright or 45 degrees. */
export function dimEnd(sheet: DimSheet, p: Pt, px: number, { from, free, straight }: { from?: SheetDimEnd; free?: boolean; straight?: boolean } = {}): Snapped {
  const start = from && sheet.spot(from);
  const loose = (at: Pt): Snapped => ({ at, end: sheet.free(at), exact: false });
  if (straight && start) {
    const turn = (Math.round(Math.atan2(p.y - start.y, p.x - start.x) / (Math.PI / 4)) * Math.PI) / 4;
    const u = { x: Math.cos(turn), y: Math.sin(turn) };
    const at = (long: number) => ({ x: start.x + u.x * long, y: start.y + u.y * long });
    const long = (p.x - start.x) * u.x + (p.y - start.y) * u.y;
    if (free) return loose(at(long));
    // Along that line, up to whatever wall it meets near the pointer.
    for (const l of sheet.lines) {
      const [dx, dy] = [l.b.x - l.a.x, l.b.y - l.a.y];
      const across = u.x * dy - u.y * dx;
      if (Math.abs(across) < 1e-9) continue;
      const [t, s] = [((l.a.x - start.x) * dy - (l.a.y - start.y) * dx) / across, ((l.a.x - start.x) * u.y - (l.a.y - start.y) * u.x) / across];
      if (s >= 0 && s <= 1 && Math.abs(t - long) * px <= LINE_PX) return { at: at(t), end: l.end(at(t)), exact: true };
    }
    return loose(at(long));
  }
  if (free) return loose(p);
  let best: (Snapped & { d: number }) | null = null;
  for (const { at, end } of sheet.points) {
    const d = far(at, p);
    if (d * px <= POINT_PX && (!best || d < best.d - 1e-6) && !(start && far(at, start) < 1e-6)) best = { at, end, exact: true, d };
  }
  if (best) return { at: best.at, end: best.end, exact: true };
  for (const l of sheet.lines) {
    const at = onto(p, l.a, l.b);
    const d = far(at, p);
    if (d * px > LINE_PX || (best && d >= best.d)) continue;
    // Straight across from the first point, so it measures how far away the wall is.
    const foot = start && far(l.a, l.b) > 0 ? onto(start, l.a, l.b) : null;
    const spot = foot && far(foot, at) * px <= POINT_PX && far(foot, start!) > 1e-6 ? foot : at;
    best = { at: spot, end: l.end(spot), exact: true, d };
  }
  if (best) return { at: best.at, end: best.end, exact: true };
  if (start && Math.abs(p.y - start.y) * px <= LEVEL_PX) return loose({ x: p.x, y: start.y });
  if (start && Math.abs(p.x - start.x) * px <= LEVEL_PX) return loose({ x: start.x, y: p.y });
  return loose(p);
}

/** Where the line goes, and what it measures: above or below two points, across; beside them, up; between them, straight from one to the other. `way` keeps to what it measures now. */
export function placeDim(sheet: DimSheet, a: SheetDimEnd, b: SheetDimEnd, p: Pt, others: readonly SheetDim[] = [], keep?: Pick<SheetDim, "way" | "turn">): Pick<SheetDim, "way" | "turn" | "off"> | null {
  const [from, to] = [sheet.spot(a), sheet.spot(b)];
  if (!from || !to) return null;
  const [wide, high] = [Math.abs(to.x - from.x), Math.abs(to.y - from.y)];
  const within = (v: number, u: number, w: number) => v >= Math.min(u, w) && v <= Math.max(u, w);
  const [inX, inY] = [within(p.x, from.x, to.x), within(p.y, from.y, to.y)];
  const way = keep ? keep.way : high < LEVEL_MM ? "x" : wide < LEVEL_MM ? "y" : inX && !inY ? "x" : inY && !inX ? "y" : undefined;
  // A new one is level or upright on the sheet, however the plan is turned.
  const deg = keep ? dimTurn(keep, sheet) : 0;
  const turn = keep ? keep.turn : way && sheet.angle ? -sheet.angle : undefined;
  const n = dimNormal(from, to, way, deg);
  const off = (q: Pt) => (q.x - from.x) * n.x + (q.y - from.y) * n.y;
  const at = off(p);
  const lines = way ? others.flatMap((o) => (o.way === way && Math.abs(dimTurn(o, sheet) - deg) < 0.01 ? [sheet.spot(o.a)].flatMap((s) => (s ? [off(s) + o.off] : [])) : [])) : [];
  const near = [0, ...lines].map((v) => ({ v, d: Math.abs(v - at) })).reduce((x, y) => (y.d < x.d ? y : x));
  return { ...(way ? { way } : {}), ...(turn ? { turn } : {}), off: Math.max(-2000, Math.min(2000, +(near.d <= LINE_MM ? near.v : at).toFixed(3))) };
}
