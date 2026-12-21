import { and, eq, isNull, sql } from "drizzle-orm";
import type { Db } from "./client";
import { defaultHeir, handOverProjects } from "./audit";
import { invites, projectMembers, projects, teamMembers, teams, users } from "./schema";

/**
 * Deleting an account (App Store guideline 5.1.1(v): an app that lets people
 * sign up lets them delete the account too).
 *
 * For each team the person is in:
 * - alone in it: the team goes, with its projects, sketches and flowmaps;
 * - with others, and they're its only owner: deletion is blocked until they
 *   make someone else an owner (a team always keeps an owner);
 * - otherwise they leave it, as when leaving the team: their projects pass to
 *   its longest-standing owner who stays.
 * Then their own data goes: the user row (sessions, sign-in links, recent
 * items and memberships with it), project shares to their email and pending
 * invites to it.
 */
export interface DeletionPlan {
  /** Why it can't go ahead yet; empty when it can. */
  blockers: string[];
  /** Teams deleted with the account (they're its only member). */
  teamsDeleted: { id: string; name: string; projects: number; subscriptionId: string | null }[];
  /** Teams they leave; their projects there pass to `heir`. */
  teamsLeft: { id: string; name: string; heir: string | null; projects: number }[];
}

/** A Paddle subscription that still bills (or will): anything but none or canceled. */
const liveSubscription = (t: { paddleSubscriptionId: string | null; billingStatus: string | null }) =>
  t.paddleSubscriptionId && t.billingStatus && t.billingStatus !== "canceled" ? t.paddleSubscriptionId : null;

export async function planAccountDeletion(db: Db, userId: string): Promise<DeletionPlan> {
  const mine = await db
    .select({ team: teams, role: teamMembers.role })
    .from(teamMembers)
    .innerJoin(teams, eq(teams.id, teamMembers.teamId))
    .where(eq(teamMembers.userId, userId));
  const plan: DeletionPlan = { blockers: [], teamsDeleted: [], teamsLeft: [] };
  for (const { team, role } of mine) {
    const members = await db.select({ userId: teamMembers.userId, role: teamMembers.role }).from(teamMembers).where(eq(teamMembers.teamId, team.id));
    const [{ n }] = (await db
      .select({ n: sql<number>`count(*)::int` })
      .from(projects)
      .where(and(eq(projects.teamId, team.id), eq(projects.ownerId, userId)))) as [{ n: number }];
    if (members.length === 1) {
      const [{ all }] = (await db.select({ all: sql<number>`count(*)::int` }).from(projects).where(eq(projects.teamId, team.id))) as [{ all: number }];
      plan.teamsDeleted.push({ id: team.id, name: team.name, projects: all, subscriptionId: liveSubscription(team) });
      continue;
    }
    const otherOwners = members.filter((m) => m.role === "owner" && m.userId !== userId);
    if (role === "owner" && otherOwners.length === 0) {
      plan.blockers.push(`You're the only owner of ${team.name}. Make another member an owner first, or remove the other members, then delete your account.`);
      continue;
    }
    plan.teamsLeft.push({ id: team.id, name: team.name, heir: await defaultHeir(db, team.id, userId), projects: n });
  }
  return plan;
}

/** Carries out a plan with no blockers. Subscriptions must already be cancelled. */
export async function deleteAccount(db: Db, userId: string, plan: DeletionPlan): Promise<void> {
  if (plan.blockers.length) throw new Error("Account deletion is blocked");
  const [user] = await db.select({ email: users.email }).from(users).where(eq(users.id, userId));
  if (!user) return;
  for (const t of plan.teamsLeft) {
    await handOverProjects(db, t.id, userId, t.heir);
    await db.delete(teamMembers).where(and(eq(teamMembers.teamId, t.id), eq(teamMembers.userId, userId)));
  }
  // Projects, rooms, flowmaps, invites, keys and the team's audit log go with the team (cascade).
  for (const t of plan.teamsDeleted) await db.delete(teams).where(eq(teams.id, t.id));
  await db.delete(projectMembers).where(eq(projectMembers.email, user.email));
  await db.delete(invites).where(and(eq(invites.email, user.email), isNull(invites.acceptedAt)));
  // Sessions, sign-in links, memberships and recent items cascade; what they created elsewhere keeps no link to them.
  await db.delete(users).where(eq(users.id, userId));
}
