import type { FloorPlan, PlanOpening } from "./drawingPackage";

type Pt = { x: number; y: number };

export interface OpeningOnWall {
  opening: PlanOpening;
  /** The wall it is in: from this corner to the next. */
  wall: number;
  /** Its edges on that wall, in the corners' order. */
  from: Pt;
  to: Pt;
  /** Whether `a` is the later of the two along the wall. */
  turned: boolean;
}

/** An opening further from every wall than this belongs to an outline that has since moved away. */
const FAR_MM = 600;

/** One wall of an outline: its first corner, the way along it, the way out of the room, and its length. */
export interface WallLine {
  p: Pt;
  u: Pt;
  out: Pt;
  long: number;
}

/** Null for a wall with no length. */
export function wallLine(room: readonly Pt[], wall: number): WallLine | null {
  const [p, q] = [room[wall]!, room[(wall + 1) % room.length]!];
  const long = Math.hypot(q.x - p.x, q.y - p.y);
  if (long < 1e-6) return null;
  const u = { x: (q.x - p.x) / long, y: (q.y - p.y) / long };
  const turn = room.reduce((sum, a, i) => sum + a.x * room[(i + 1) % room.length]!.y - room[(i + 1) % room.length]!.x * a.y, 0) > 0 ? 1 : -1;
  return { p, u, out: { x: u.y * turn, y: -u.x * turn }, long };
}

/** The point so far along a wall, and so far out of the room from it. */
export const onWall = ({ p, u, out }: WallLine, along: number, off = 0): Pt => ({ x: p.x + u.x * along + out.x * off, y: p.y + u.y * along + out.y * off });

/** How far along a wall the nearest point to `at` is, never past its corners. */
export const alongWall = ({ p, u, long }: WallLine, at: Pt) => Math.min(long, Math.max(0, (at.x - p.x) * u.x + (at.y - p.y) * u.y));

/** The wall nearest to a point, how far along it that is, and how far away. */
export function nearestWall(room: readonly Pt[], at: Pt): { wall: number; along: number; far: number } | null {
  let best: { wall: number; along: number; far: number } | null = null;
  room.forEach((_, wall) => {
    const line = wallLine(room, wall);
    if (!line) return;
    const along = alongWall(line, at);
    const p = onWall(line, along);
    const far = Math.hypot(p.x - at.x, p.y - at.y);
    if (!best || far < best.far) best = { wall, along, far };
  });
  return best;
}

/** Where each opening is in the room's walls. One that is no longer near a wall is left out, and comes back if a wall does. */
export function openingsOnWalls(plan: Pick<FloorPlan, "room" | "openings" | "mmPerUnit">): OpeningOnWall[] {
  if (plan.room.length < 3) return [];
  return (plan.openings ?? []).flatMap((opening) => {
    const [a, b] = [opening.a, opening.b];
    let best: (OpeningOnWall & { far: number }) | undefined;
    plan.room.forEach((_, wall) => {
      const line = wallLine(plan.room, wall);
      if (!line) return;
      const [s, t] = [alongWall(line, a), alongWall(line, b)];
      if (Math.abs(t - s) < 1e-6) return;
      const [sa, tb] = [onWall(line, s), onWall(line, t)];
      // Both edges count, so an opening near a corner stays in its own wall.
      const far = Math.max(Math.hypot(sa.x - a.x, sa.y - a.y), Math.hypot(tb.x - b.x, tb.y - b.y));
      if (!best || far < best.far) best = { opening, wall, from: s < t ? sa : tb, to: s < t ? tb : sa, turned: s > t, far };
    });
    if (!best || best.far * plan.mmPerUnit > FAR_MM) return [];
    const { far: _far, ...found } = best;
    return [found];
  });
}
