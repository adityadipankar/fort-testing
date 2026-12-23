import { FIRST_DESIGN_ROOMS, type ExploreFirst, type FirstDesignRoom, type OnboardingAnswers, type TourId } from "@signal/core";
import { randomUUID } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import type { Db } from "./client";
import { createOption, createProject, createRoom } from "./repo";
import { users } from "./schema";

/** Save what someone answered after sign-up (or that they skipped), so they aren't asked again. */
export async function saveOnboarding(db: Db, userId: string, answers: OnboardingAnswers): Promise<void> {
  await db.update(users).set({ onboarding: answers, onboardedAt: new Date(), updatedAt: new Date() }).where(eq(users.id, userId));
}

export async function getOnboarding(db: Db, userId: string): Promise<{ answers: OnboardingAnswers | null; onboardedAt: Date | null }> {
  const [row] = await db.select({ answers: users.onboarding, onboardedAt: users.onboardedAt }).from(users).where(eq(users.id, userId));
  return { answers: row?.answers ?? null, onboardedAt: row?.onboardedAt ?? null };
}

/** Remember that a guided tour was shown to someone. Added in one statement, so two tabs can't undo each other. */
export async function markTourSeen(db: Db, userId: string, tour: TourId): Promise<void> {
  const one = sql`${JSON.stringify([tour])}::jsonb`;
  await db
    .update(users)
    .set({ toursSeen: sql`${users.toursSeen} || ${one}` })
    .where(and(eq(users.id, userId), sql`not ${users.toursSeen} @> ${one}`));
}

const newId = (prefix: string) => `${prefix}_${randomUUID().replace(/-/g, "").slice(0, 16)}`;

/**
 * "Let's create your first design": a project with one room of the chosen
 * type, its (empty) sketch and a first flowmap, so Sketch, Flowmap and BOM
 * all have something to open.
 */
export async function createFirstDesign(db: Db, teamId: string, roomType: FirstDesignRoom, ownerId?: string) {
  const kind = FIRST_DESIGN_ROOMS.find((r) => r.value === roomType)!;
  const project = await createProject(db, { id: newId("prj"), teamId, ownerId, name: `My first ${kind.label.toLowerCase()}` });
  const room = await createRoom(db, { id: newId("rm"), projectId: project.id, name: kind.roomName });
  const option = await createOption(db, { id: newId("opt"), roomId: room.id, name: "Option A" });
  return { projectId: project.id, roomId: room.id, optionId: option.id };
}

/** The page to open for what they chose to explore first, in a design made by `createFirstDesign`. */
export function firstDesignPath(d: { roomId: string; optionId: string }, explore: ExploreFirst | undefined): string {
  if (explore === "sketch") return `/rooms/${d.roomId}/survey`;
  if (explore === "bom") return `/options/${d.optionId}/bom`;
  return `/options/${d.optionId}`;
}
