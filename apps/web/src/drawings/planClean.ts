import type { FloorPlan, Point } from "@signal/core";
import type { StoredPlan } from "./PlanEditor";
import { uploadPackagePlan } from "./planFile";
import { goneFrom, readPlanShapes, shapesInside, writePlanShapes, type PlanShapes } from "./planShapes";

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

/**
 * The plan without what was drawn inside its rooms (Aditya, 2026-12-25),
 * stored: its new key, the whole page it is a part of, and the file, to show
 * before there is a link to it. Null when there was nothing inside.
 */
export async function cleanedUp(packageId: string, s: StoredPlan): Promise<{ key: string; full: string; blob: Blob } | null> {
  const found = await insideOf(s);
  if (!found?.inside.length) return null;
  const blob = new Blob([writePlanShapes(found.lines, new Set([...found.gone, ...found.inside]))], { type: "image/svg+xml" });
  return { key: await uploadPackagePlan(packageId, blob), full: found.whole, blob };
}
