import type { FloorPlan, Point } from "@signal/core";
import type { StoredPlan } from "./PlanEditor";
import { goneFrom, readPlanShapes, shapesInside, type PlanShapes } from "./planShapes";

/** The rooms a plan shows, each by its outline. */
export const roomsOf = (plan: Pick<FloorPlan, "room" | "moreRooms">): Point[][] => [plan.room, ...(plan.moreRooms ?? []).map((r) => r.room)].filter((r) => r.length >= 3);

const read = async (link: string): Promise<PlanShapes | null> => {
  const res = await fetch(link);
  return res.ok ? readPlanShapes(await res.text()) : null;
};

/** A stored plan's lines: the whole page, what is gone from it, and the key of the whole page. Null for one that isn't lines. */
async function linesOf(s: StoredPlan): Promise<{ lines: PlanShapes; gone: Set<number>; whole: string } | null> {
  if (s.plan.full && !s.full) throw new Error("The floor plan is still loading. Try again in a moment.");
  const kept = await read(s.link);
  if (!kept) return null;
  const all = s.full ? await read(s.full) : null;
  const gone = all && goneFrom(all, kept);
  return all && gone ? { lines: all, gone, whole: s.plan.full! } : { lines: kept, gone: new Set(), whole: s.plan.key };
}

/** What is drawn inside a stored plan's rooms, with the page it is on. Null for a plan that isn't lines. */
export async function insideOf(s: StoredPlan): Promise<{ lines: PlanShapes; gone: Set<number>; whole: string; inside: number[] } | null> {
  const found = await linesOf(s);
  return found && { ...found, inside: shapesInside(found.lines, found.gone, roomsOf(s.plan)) };
}
