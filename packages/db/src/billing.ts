import { createHash } from "node:crypto";
import { and, count, eq, gt, inArray, isNull, lte, or, sql } from "drizzle-orm";
import { ACTIVE_SUBSCRIPTION, effectivePlan, onTrial, PLANS, TRIAL_REMINDER_DAYS, type BillingInterval, type PlanId } from "@signal/core";
import type { Db } from "./client";
import { billingEvents, invites, projects, teamMembers, teams, users } from "./schema";

/** A team's subscription as stored, and what it gets. */
export interface TeamBilling {
  teamId: string;
  /** What the team pays for. */
  plan: PlanId;
  /** What it gets now: "free" once a subscription is paused or canceled (and no trial runs). */
  effective: PlanId;
  /** End of the free trial (no card), or null. */
  trialEndsAt: Date | null;
  /** True while the trial, not a subscription, gives the team its plan. */
  trialing: boolean;
  status: string | null;
  interval: BillingInterval | null;
  seats: number;
  customerId: string | null;
  subscriptionId: string | null;
  currentPeriodEnd: Date | null;
  cancelAt: Date | null;
}

export class PlanLimitError extends Error {
  constructor(
    message: string,
    readonly limit: "editors" | "projects",
  ) {
    super(message);
  }
}

const asPlan = (p: string): PlanId => (p === "pro" || p === "team" ? p : "free");

export async function getTeamBilling(db: Db, teamId: string): Promise<TeamBilling | null> {
  const [t] = await db.select().from(teams).where(eq(teams.id, teamId));
  if (!t) return null;
  return {
    teamId,
    plan: asPlan(t.plan),
    effective: effectivePlan(t.plan, t.billingStatus, t.trialEndsAt),
    trialEndsAt: t.trialEndsAt,
    trialing: effectivePlan(t.plan, t.billingStatus) === "free" && onTrial(t.trialEndsAt),
    status: t.billingStatus,
    interval: t.billingInterval === "month" || t.billingInterval === "year" ? t.billingInterval : null,
    seats: t.seats,
    customerId: t.paddleCustomerId,
    subscriptionId: t.paddleSubscriptionId,
    currentPeriodEnd: t.currentPeriodEnd,
    cancelAt: t.cancelAt,
  };
}

/** Editors (members with an editor seat; viewers are free) and active projects (not in the Trash). */
export async function teamUsage(db: Db, teamId: string): Promise<{ editors: number; projects: number }> {
  const [[e], [p]] = await Promise.all([
    db
      .select({ n: count() })
      .from(teamMembers)
      .where(and(eq(teamMembers.teamId, teamId), or(eq(teamMembers.seat, "editor"), inArray(teamMembers.role, ["owner", "admin"])))),
    db.select({ n: count() }).from(projects).where(and(eq(projects.teamId, teamId), isNull(projects.deletedAt))),
  ]);
  return { editors: Number(e?.n ?? 0), projects: Number(p?.n ?? 0) };
}

/** Members on a free viewer seat. */
export async function teamViewers(db: Db, teamId: string): Promise<number> {
  const [v] = await db
    .select({ n: count() })
    .from(teamMembers)
    .where(and(eq(teamMembers.teamId, teamId), eq(teamMembers.seat, "viewer"), eq(teamMembers.role, "member")));
  return Number(v?.n ?? 0);
}

/** The team an open invite code is for, or null. */
export async function inviteTeamId(db: Db, code: string): Promise<string | null> {
  return (await inviteFor(db, code))?.teamId ?? null;
}

/** The team an open invite code is for and whether it gives an editor seat (which counts against the plan). */
export async function inviteFor(db: Db, code: string): Promise<{ teamId: string; editor: boolean } | null> {
  const [row] = await db
    .select({ teamId: invites.teamId, role: invites.role, seat: invites.seat })
    .from(invites)
    .where(and(eq(invites.codeHash, createHash("sha256").update(code).digest("hex")), isNull(invites.acceptedAt), gt(invites.expiresAt, new Date())));
  return row ? { teamId: row.teamId, editor: row.role !== "member" || row.seat !== "viewer" } : null;
}

/**
 * Throws PlanLimitError when the team's plan doesn't allow one more editor
 * seat or project. Within the limit a new editor adds a seat to the bill;
 * viewer seats are free and never limited. Nothing here ever hides or locks
 * what a team already has: a team over its limit (after a downgrade) keeps
 * its editors but can't add more.
 */
export async function assertCanAdd(db: Db, teamId: string, what: "editors" | "projects"): Promise<void> {
  const billing = await getTeamBilling(db, teamId);
  if (!billing) return;
  const plan = PLANS[billing.effective];
  const max = what === "editors" ? plan.maxEditors : plan.maxProjects;
  if (max === null) return;
  const used = (await teamUsage(db, teamId))[what];
  if (used < max) return;
  throw new PlanLimitError(
    what === "editors"
      ? billing.effective === "free"
        ? `The ${plan.name} plan includes ${max} editor seat. Upgrade to Pro to add teammates who edit, or give them a free viewer seat. People you share a project with stay free.`
        : `The ${plan.name} plan includes up to ${max} editor seats and all ${used} are taken. Move someone to a viewer seat, or upgrade to Team for unlimited editors.`
      : `The ${plan.name} plan includes ${max} active projects. Upgrade to Pro for unlimited projects, or delete one.`,
    what,
  );
}

/**
 * Remembers a Paddle event. Returns false when it was already handled, so a
 * redelivered webhook does nothing twice.
 */
export async function recordBillingEvent(db: Db, id: string, type: string, teamId: string | null): Promise<boolean> {
  const rows = await db.insert(billingEvents).values({ id, type, teamId }).onConflictDoNothing().returning();
  return rows.length > 0;
}

export async function teamOfSubscription(db: Db, subscriptionId: string): Promise<string | null> {
  const [t] = await db.select({ id: teams.id }).from(teams).where(eq(teams.paddleSubscriptionId, subscriptionId));
  return t?.id ?? null;
}

export interface SubscriptionUpdate {
  plan: PlanId;
  status: string;
  interval: BillingInterval | null;
  seats: number;
  customerId: string | null;
  subscriptionId: string;
  currentPeriodEnd: Date | null;
  cancelAt: Date | null;
  /** When Paddle says the change happened; older updates than the last one applied are ignored. */
  occurredAt: Date;
}

/** Applies a subscription's state to its team. Returns false when it was stale. */
export async function applySubscription(db: Db, teamId: string, u: SubscriptionUpdate): Promise<boolean> {
  const [t] = await db.select().from(teams).where(eq(teams.id, teamId));
  if (!t) return false;
  if (t.billingUpdatedAt && t.billingUpdatedAt > u.occurredAt) return false;
  // A canceled old subscription mustn't overwrite a newer one the team has since bought.
  if (t.paddleSubscriptionId && t.paddleSubscriptionId !== u.subscriptionId && u.status === "canceled") return false;
  await db
    .update(teams)
    .set({
      plan: u.status === "canceled" ? "free" : u.plan,
      billingStatus: u.status,
      billingInterval: u.interval,
      seats: u.status === "canceled" ? 0 : u.seats,
      paddleCustomerId: u.customerId ?? t.paddleCustomerId,
      paddleSubscriptionId: u.subscriptionId,
      currentPeriodEnd: u.currentPeriodEnd,
      cancelAt: u.cancelAt,
      billingUpdatedAt: u.occurredAt,
      updatedAt: new Date(),
    })
    .where(eq(teams.id, teamId));
  return true;
}

/** Records the seat count right after the app changed it in Paddle (the webhook confirms it later). */
export async function setSeats(db: Db, teamId: string, seats: number): Promise<void> {
  await db.update(teams).set({ seats, updatedAt: new Date() }).where(eq(teams.id, teamId));
}

/** Sets when a team's free trial ends (null = no trial). Used by tests and support. */
export async function setTrialEnd(db: Db, teamId: string, trialEndsAt: Date | null): Promise<void> {
  await db.update(teams).set({ trialEndsAt, updatedAt: new Date() }).where(eq(teams.id, teamId));
}

/** A team whose trial ends soon, and the owners and admins to tell. */
export interface TrialReminder {
  teamId: string;
  teamName: string;
  trialEndsAt: Date;
  to: { email: string; name: string }[];
}

/**
 * Claims the teams whose free trial ends within TRIAL_REMINDER_DAYS, that
 * haven't subscribed and haven't been reminded: marks them reminded (so
 * another server or pass skips them) and returns who to email.
 */
export async function claimTrialReminders(db: Db, now: Date = new Date(), limit = 50): Promise<TrialReminder[]> {
  const soon = new Date(now.getTime() + TRIAL_REMINDER_DAYS * 86_400_000);
  const due = await db
    .select({ id: teams.id })
    .from(teams)
    .where(
      and(
        gt(teams.trialEndsAt, now),
        lte(teams.trialEndsAt, soon),
        isNull(teams.trialReminderSentAt),
        or(isNull(teams.billingStatus), sql`${teams.billingStatus} not in ${[...ACTIVE_SUBSCRIPTION]}`),
      ),
    )
    .limit(limit);
  if (!due.length) return [];
  const claimed = await db
    .update(teams)
    .set({ trialReminderSentAt: now })
    .where(and(inArray(teams.id, due.map((d) => d.id)), isNull(teams.trialReminderSentAt)))
    .returning({ id: teams.id, name: teams.name, trialEndsAt: teams.trialEndsAt });
  if (!claimed.length) return [];
  const people = await db
    .select({ teamId: teamMembers.teamId, email: users.email, name: users.name })
    .from(teamMembers)
    .innerJoin(users, eq(users.id, teamMembers.userId))
    .where(and(inArray(teamMembers.teamId, claimed.map((t) => t.id)), inArray(teamMembers.role, ["owner", "admin"])));
  return claimed.map((t) => ({
    teamId: t.id,
    teamName: t.name,
    trialEndsAt: t.trialEndsAt!,
    to: people.filter((p) => p.teamId === t.id).map(({ email, name }) => ({ email, name })),
  }));
}

/** Lets a team be reminded again (after the email couldn't be sent). */
export async function unclaimTrialReminder(db: Db, teamId: string): Promise<void> {
  await db.update(teams).set({ trialReminderSentAt: null }).where(eq(teams.id, teamId));
}
