import { z } from "zod";
import type { FloorPlan } from "./drawingPackage";
import { alongWall, hasWalls, isGap, nearestWall, noWall, onWall, wallLine } from "./planOpenings";

/*
 * Colors on a floor plan (Aditya, 2026-12-26): any closed area can be filled
 * with a solid color, whether it is a room, a wall or an object. One of the
 * drawing's own areas is kept as its outline. The room or a wall that was
 * traced is kept as that, so its color goes along when a wall is moved.
 */

export const FILL_COLORS = ["green", "blue", "violet", "red", "amber", "gray"] as const;
export type FillColor = (typeof FILL_COLORS)[number];

const at = z.number().finite().min(-1e6).max(1e6);
const spot = z.object({ x: at, y: at });
/** An outline with more corners than this is made simpler before it is kept. */
export const MOST_FILL_CORNERS = 3000;
/** An area is filled around this many shapes in it, the largest. */
export const MOST_FILL_HOLES = 300;
export const PlanFill = z.object({
  color: z.enum(FILL_COLORS),
  /** Where it was clicked, in the file's units. A traced wall is the one there. */
  at: spot,
  /** The area's outline, then those of the shapes in it that it goes around. */
  rings: z.array(z.array(spot).min(3).max(MOST_FILL_CORNERS)).min(1).max(MOST_FILL_HOLES + 1).optional(),
  /** The traced room's floor, or one of its walls, as far as it goes on without an opening. Absent for an area of the drawing itself. */
  traced: z.enum(["room", "wall"]).optional(),
});
export type PlanFill = z.infer<typeof PlanFill>;

type Pt = { x: number; y: number };

/** Whether a traced room goes all the way around. A gap in one of its walls is a doorway, which counts as closed. */
export const isClosedRoom = (plan: Pick<FloorPlan, "room"> & Partial<Pick<FloorPlan, "walls">>) => plan.room.length >= 3 && plan.room.every((_, i) => !noWall(plan, i) || isGap(plan, i));

/** The colors of a plan whose outline was changed on the same drawing. A wall's goes with the wall. */
export function carryFills(before: Pick<FloorPlan, "room" | "walls" | "fills">, after: Pick<FloorPlan, "room" | "walls">): PlanFill[] | undefined {
  if (!before.fills || before.room === after.room) return before.fills;
  const kept = before.fills.flatMap((f): PlanFill[] => {
    if (!f.traced) return [f];
    if (!hasWalls(after)) return [];
    // With a corner more or less, the walls are counted differently, but this one is still where it was.
    const near = f.traced === "wall" && before.room.length === after.room.length ? nearestWall(before.room, f.at, before.walls) : null;
    const [was, now] = near ? [wallLine(before.room, near.wall), wallLine(after.room, near.wall)] : [null, null];
    return [was && now ? { ...f, at: onWall(now, (alongWall(was, f.at) / was.long) * now.long) } : f];
  });
  return kept.length ? kept : undefined;
}

/** The same colors on a drawing that was moved or turned, their places going where `to` says. */
export const movedFills = (fills: readonly PlanFill[] | undefined, to: (p: Pt) => Pt): PlanFill[] | undefined => fills?.map((f) => ({ ...f, at: to(f.at), ...(f.rings ? { rings: f.rings.map((r) => r.map(to)) } : {}) }));
