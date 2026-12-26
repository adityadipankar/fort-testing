import { FIRST_DESIGN_ROOMS, type ExploreFirst, type FirstDesignRoom, type OnboardingAnswers, type SeenId } from "@signal/core";
import { randomUUID } from "node:crypto";
import { and, asc, eq, isNotNull, isNull, sql } from "drizzle-orm";
import type { Db } from "./client";
import { createProject } from "./repo";
import { projects, roomOptions, rooms, users } from "./schema";
import { createRoomFromTemplate } from "./templates";

/** Save what someone answered after sign-up (or that they skipped), so they aren't asked again. */
export async function saveOnboarding(db: Db, userId: string, answers: OnboardingAnswers): Promise<void> {
  await db.update(users).set({ onboarding: answers, onboardedAt: new Date(), updatedAt: new Date() }).where(eq(users.id, userId));
}

export async function getOnboarding(db: Db, userId: string): Promise<{ answers: OnboardingAnswers | null; onboardedAt: Date | null }> {
  const [row] = await db.select({ answers: users.onboarding, onboardedAt: users.onboardedAt }).from(users).where(eq(users.id, userId));
  return { answers: row?.answers ?? null, onboardedAt: row?.onboardedAt ?? null };
}

/** Remember that a guided tour or a tip was shown to someone. Added in one statement, so two tabs can't undo each other. */
export async function markTourSeen(db: Db, userId: string, tour: SeenId): Promise<void> {
  const one = sql`${JSON.stringify([tour])}::jsonb`;
  await db
    .update(users)
    .set({ toursSeen: sql`${users.toursSeen} || ${one}` })
    .where(and(eq(users.id, userId), sql`not ${users.toursSeen} @> ${one}`));
}

const newId = (prefix: string) => `${prefix}_${randomUUID().replace(/-/g, "").slice(0, 16)}`;

/**
 * "Let's create your first design": a project with one finished room of the
 * chosen type, from the built-in template for it, so the sketch, flowmap and
 * BOM they open first show a real design to change.
 */
export async function createFirstDesign(db: Db, teamId: string, roomType: FirstDesignRoom, ownerId?: string) {
  const kind = FIRST_DESIGN_ROOMS.find((r) => r.value === roomType)!;
  const project = await createProject(db, { id: newId("prj"), teamId, ownerId, name: `My first ${kind.label.toLowerCase()}` });
  const room = await createRoomFromTemplate(db, { templateId: kind.template, teamId, projectId: project.id, name: kind.roomName, newId });
  return { projectId: project.id, roomId: room.id, optionId: room.optionIds[0]! };
}

/** The page to open for what they chose to explore first, in a design made by `createFirstDesign`. */
export function firstDesignPath(d: { roomId: string; optionId: string }, explore: ExploreFirst | undefined): string {
  if (explore === "sketch") return `/rooms/${d.roomId}/survey`;
  if (explore === "bom") return `/options/${d.optionId}/bom`;
  return `/options/${d.optionId}`;
}

/**
 * Claims the welcome email for someone who has confirmed their address and
 * answered (or skipped) the questions after sign-up, whichever came last.
 * Once per person, and never for people who joined a team or project by
 * invite. Returns who to write to and the page their first design opens on
 * (null when they skipped it), or null when no email is due.
 */
export async function claimWelcome(db: Db, userId: string): Promise<{ email: string; name: string; designPath: string | null } | null> {
  const [user] = await db
    .update(users)
    .set({ welcomeSentAt: new Date() })
    .where(and(eq(users.id, userId), isNull(users.welcomeSentAt), isNotNull(users.emailVerifiedAt), isNotNull(users.onboardedAt), isNotNull(users.onboarding)))
    .returning({ email: users.email, name: users.name, answers: users.onboarding });
  if (!user) return null;
  const [first] = user.answers?.roomType
    ? await db
        .select({ roomId: rooms.id, optionId: roomOptions.id })
        .from(projects)
        .innerJoin(rooms, eq(rooms.projectId, projects.id))
        .innerJoin(roomOptions, eq(roomOptions.roomId, rooms.id))
        .where(and(eq(projects.ownerId, userId), isNull(projects.deletedAt), isNull(rooms.deletedAt), isNull(roomOptions.deletedAt)))
        .orderBy(asc(projects.createdAt), asc(rooms.createdAt), asc(roomOptions.createdAt))
        .limit(1)
    : [];
  return { email: user.email, name: user.name, designPath: first ? firstDesignPath(first, user.answers?.explore) : null };
}

/** The welcome email couldn't be sent: due again. */
export async function unclaimWelcome(db: Db, userId: string): Promise<void> {
  await db.update(users).set({ welcomeSentAt: null }).where(eq(users.id, userId));
}
