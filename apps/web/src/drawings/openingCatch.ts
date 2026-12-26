import { onWall, type Point, type WallLine } from "@signal/core";

/** A door's, window's or gap's end that is caught while it is placed or dragged. */
export interface Caught {
  along: number;
  /** The point straight above, below, left or right of it that it lined up with. None when the wall's own end or a neighbor on it caught it. */
  to: Point | null;
}

/** A wall closer than this to square with a direction can't be slid into line that way. */
const LEAST_SLOPE = 0.2;

/**
 * Where an end lands along its wall. The wall's own ends and the openings on
 * it (`marks`) go first; else it slides into line with the nearest of the
 * points straight above, below, left or right of it (`others`; Aditya,
 * 2026-12-26). `off` is how far out from the inner edge its point shows, and
 * `reach` how far it may slide.
 */
export function caughtAlong(line: WallLine, along: number, off: number, reach: number, marks: readonly number[], others: readonly Point[]): Caught | null {
  let mark: number | null = null;
  for (const m of marks) if (Math.abs(m - along) < Math.min(reach, mark === null ? Infinity : Math.abs(mark - along))) mark = m;
  if (mark !== null) return { along: mark, to: null };
  const from = onWall(line, 0, off);
  let best: (Caught & { slid: number; far: number }) | null = null;
  for (const to of others) {
    for (const axis of ["x", "y"] as const) {
      if (Math.abs(line.u[axis]) < LEAST_SLOPE) continue;
      const at = (to[axis] - from[axis]) / line.u[axis];
      const slid = Math.abs(at - along);
      if (at < 0 || at > line.long || slid >= reach) continue;
      const p = onWall(line, at, off);
      const far = Math.hypot(p.x - to.x, p.y - to.y);
      // Several in the same line: the nearest one is shown.
      if (!best || slid < best.slid - 1e-6 || (slid <= best.slid + 1e-6 && far < best.far)) best = { along: at, to, slid, far };
    }
  }
  return best && { along: best.along, to: best.to };
}

/** The same for a whole opening that is moved: whichever of its ends has the least to go takes it along, a wall's end or a neighbor first. */
export function caughtMove(line: WallLine, from: number, wide: number, reach: number, marks: readonly number[], others: readonly Point[]): { from: number; to: Point | null; end: "from" | "to" } | null {
  const ends = (["from", "to"] as const).flatMap((end) => {
    const at = end === "from" ? from : from + wide;
    const caught = caughtAlong(line, at, 0, reach, marks, others);
    const start = caught && caught.along - (end === "to" ? wide : 0);
    return caught && start !== null && start >= -1e-6 && start + wide <= line.long + 1e-6 ? [{ from: start, to: caught.to, end }] : [];
  });
  ends.sort((a, b) => Number(!!a.to) - Number(!!b.to) || Math.abs(a.from - from) - Math.abs(b.from - from));
  return ends[0] ?? null;
}
