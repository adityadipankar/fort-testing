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

/** Where each opening is in the room's walls. One that is no longer near a wall is left out, and comes back if a wall does. */
export function openingsOnWalls(plan: Pick<FloorPlan, "room" | "openings" | "mmPerUnit">): OpeningOnWall[] {
  if (plan.room.length < 3) return [];
  return (plan.openings ?? []).flatMap((opening) => {
    const [a, b] = [opening.a, opening.b];
    let best: (OpeningOnWall & { far: number }) | undefined;
    plan.room.forEach((p, wall) => {
      const q = plan.room[(wall + 1) % plan.room.length]!;
      const long = Math.hypot(q.x - p.x, q.y - p.y);
      if (long < 1e-6) return;
      const u = { x: (q.x - p.x) / long, y: (q.y - p.y) / long };
      const along = (e: Pt) => Math.min(long, Math.max(0, (e.x - p.x) * u.x + (e.y - p.y) * u.y));
      const onWall = (t: number) => ({ x: p.x + u.x * t, y: p.y + u.y * t });
      const [s, t] = [along(a), along(b)];
      if (Math.abs(t - s) < 1e-6) return;
      const [sa, tb] = [onWall(s), onWall(t)];
      // Both edges count, so an opening near a corner stays in its own wall.
      const far = Math.max(Math.hypot(sa.x - a.x, sa.y - a.y), Math.hypot(tb.x - b.x, tb.y - b.y));
      if (!best || far < best.far) best = { opening, wall, from: s < t ? sa : tb, to: s < t ? tb : sa, turned: s > t, far };
    });
    if (!best || best.far * plan.mmPerUnit > FAR_MM) return [];
    const { far: _far, ...found } = best;
    return [found];
  });
}
