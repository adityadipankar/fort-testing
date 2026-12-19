import { and, count, gte, inArray, isNull, max, min, sql } from "drizzle-orm";
import { EXPLORE_FIRST, ORGANIZATION_TYPES, PLANS, TEAM_SIZES, effectivePlan, type PlanId } from "@signal/core";
import type { Db } from "./client";
import { billingEvents, projects, sessions, teamMembers, teams, users } from "./schema";

/**
 * Numbers for RiggStudio's own staff: sign-ups, paying teams and revenue,
 * across every team. Only the server's ADMIN_EMAILS may read them (see
 * apps/api/src/app.ts). Nothing here is scoped to a team.
 *
 * Everything is worked out from a handful of whole-table reads, which is
 * simple and quick for tens of thousands of accounts. Move the sums into SQL
 * if RiggStudio ever outgrows that.
 */

export const INSIGHT_RANGES = [7, 30, 90, 365] as const;
export type InsightRange = (typeof INSIGHT_RANGES)[number];

export interface InsightsOptions {
  days: InsightRange;
  /** Emails that count as RiggStudio's own (staff, tests). Left out of every number unless includeInternal. */
  internal: (email: string) => boolean;
  includeInternal: boolean;
  now?: Date;
}

export interface InsightCount {
  value: string;
  label: string;
  count: number;
}

export interface InsightUser {
  id: string;
  name: string;
  email: string;
  createdAt: string;
  verified: boolean;
  method: "google" | "password" | "both";
  onboarded: boolean;
  organization: string | null;
  teamSize: string | null;
  lastSeenAt: string | null;
  internal: boolean;
  /** The team they made, or their first; with its plan. */
  team: { id: string; name: string; plan: PlanId; projects: number } | null;
}

export interface InsightSubscription {
  teamId: string;
  teamName: string;
  plan: PlanId;
  /** What it gets now (free once paused or canceled). */
  effective: PlanId;
  interval: "month" | "year" | null;
  status: string | null;
  seats: number;
  /** List-price monthly revenue in USD, 0 when not paying. */
  mrr: number;
  members: number;
  projects: number;
  owner: { name: string; email: string } | null;
  since: string | null;
  currentPeriodEnd: string | null;
  cancelAt: string | null;
  internal: boolean;
}

export interface Insights {
  generatedAt: string;
  days: InsightRange;
  includeInternal: boolean;
  /** Accounts left out because they are internal (0 when included). */
  internalHidden: number;
  totals: {
    users: number;
    verified: number;
    onboarded: number;
    /** Answered at least one of the sign-up questions (onboarded also counts those who skipped). */
    answered: number;
    teams: number;
    payingTeams: number;
    paidSeats: number;
    /** USD a month at list price, before tax and Paddle's fee. */
    mrr: number;
    activeUsers7: number;
    activeUsers30: number;
    projects: number;
  };
  /** The chosen range, and the same length of time just before it. */
  period: {
    signups: number;
    signupsPrev: number;
    newSubscriptions: number;
    newSubscriptionsPrev: number;
    cancellations: number;
    cancellationsPrev: number;
    projectsCreated: number;
    projectsCreatedPrev: number;
    activeUsers: number;
    /** Of those who signed up in the range, how many finished onboarding / verified their email. */
    signupsOnboarded: number;
    signupsVerified: number;
  };
  /** One bucket per day (a week each for the 365-day range), oldest first; `date` is its first UTC day. */
  series: { date: string; signups: number; subscriptions: number; cancellations: number }[];
  plans: { plan: PlanId; interval: "month" | "year"; teams: number; seats: number; mrr: number }[];
  statuses: { status: string; teams: number }[];
  signupMethods: InsightCount[];
  onboarding: { organization: InsightCount[]; teamSize: InsightCount[]; explore: InsightCount[] };
  /** Sign-ups in the range, newest first (at most 200). */
  signups: InsightUser[];
  /** Every team that has or had a subscription, paying first. */
  subscriptions: InsightSubscription[];
}

const DAY = 24 * 60 * 60 * 1000;
const iso = (d: Date | null | undefined) => (d ? d.toISOString() : null);
const dayKey = (d: Date) => d.toISOString().slice(0, 10);
const startOfUtcDay = (d: Date) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));

/** Monthly list-price revenue of a subscription, in USD. */
export function monthlyRevenue(plan: PlanId, interval: string | null, seats: number): number {
  if (plan === "free") return 0;
  return PLANS[plan].price[interval === "year" ? "year" : "month"] * seats;
}

const tally = <T extends { value: string; label: string }>(options: readonly T[], values: (string | undefined | null)[]): InsightCount[] => {
  const counts = new Map<string, number>();
  for (const v of values) if (v) counts.set(v, (counts.get(v) ?? 0) + 1);
  return options.map((o) => ({ value: o.value, label: o.label, count: counts.get(o.value) ?? 0 }));
};

export async function platformInsights(db: Db, opts: InsightsOptions): Promise<Insights> {
  const now = opts.now ?? new Date();
  const since = new Date(now.getTime() - opts.days * DAY);
  const prevSince = new Date(since.getTime() - opts.days * DAY);
  const yearAgo = new Date(now.getTime() - 2 * 365 * DAY);

  const [userRows, teamRows, memberRows, seenRows, projectRows, recentProjects, events] = await Promise.all([
    db
      .select({
        id: users.id,
        email: users.email,
        name: users.name,
        createdAt: users.createdAt,
        verifiedAt: users.emailVerifiedAt,
        googleId: users.googleId,
        hasPassword: sql<boolean>`${users.passwordHash} <> ''`,
        onboarding: users.onboarding,
        onboardedAt: users.onboardedAt,
      })
      .from(users),
    db.select().from(teams),
    db.select({ teamId: teamMembers.teamId, userId: teamMembers.userId, role: teamMembers.role, createdAt: teamMembers.createdAt }).from(teamMembers),
    db.select({ userId: sessions.userId, at: max(sessions.updatedAt) }).from(sessions).groupBy(sessions.userId),
    db.select({ teamId: projects.teamId, n: count() }).from(projects).where(isNull(projects.deletedAt)).groupBy(projects.teamId),
    db.select({ teamId: projects.teamId, createdAt: projects.createdAt }).from(projects).where(gte(projects.createdAt, prevSince)),
    db
      .select({ type: billingEvents.type, teamId: billingEvents.teamId, at: billingEvents.createdAt })
      .from(billingEvents)
      .where(and(inArray(billingEvents.type, ["subscription.created", "subscription.canceled"]), gte(billingEvents.createdAt, yearAgo))),
  ]);
  const firstSubscribed = new Map(
    (
      await db
        .select({ teamId: billingEvents.teamId, at: min(billingEvents.createdAt) })
        .from(billingEvents)
        .where(sql`${billingEvents.teamId} is not null and ${billingEvents.type} = 'subscription.created'`)
        .groupBy(billingEvents.teamId)
    ).map((r) => [r.teamId!, r.at]),
  );

  // Who is internal: by email; a team is internal when one of its owners is.
  const userById = new Map(userRows.map((u) => [u.id, u]));
  const internalUser = new Set(userRows.filter((u) => opts.internal(u.email)).map((u) => u.id));
  const internalTeam = new Set(memberRows.filter((m) => m.role === "owner" && internalUser.has(m.userId)).map((m) => m.teamId));
  const keepUser = (id: string) => opts.includeInternal || !internalUser.has(id);
  const keepTeam = (id: string | null) => !id || opts.includeInternal || !internalTeam.has(id);

  const people = userRows.filter((u) => keepUser(u.id));
  const teamList = teamRows.filter((t) => keepTeam(t.id));
  const teamById = new Map(teamRows.map((t) => [t.id, t]));
  const projectsOf = new Map(projectRows.map((r) => [r.teamId, Number(r.n)]));
  const seen = new Map(seenRows.map((r) => [r.userId, r.at]));
  const membersOf = new Map<string, typeof memberRows>();
  const teamsOfUser = new Map<string, typeof memberRows>();
  for (const m of memberRows) {
    membersOf.set(m.teamId, [...(membersOf.get(m.teamId) ?? []), m]);
    teamsOfUser.set(m.userId, [...(teamsOfUser.get(m.userId) ?? []), m]);
  }

  const inRange = (d: Date | null | undefined, from: Date, to: Date = now) => !!d && d >= from && d < to;
  const activeSince = (from: Date) => people.filter((u) => inRange(seen.get(u.id) ?? null, from, new Date(now.getTime() + DAY))).length;
  const paying = teamList.filter((t) => effectivePlan(t.plan, t.billingStatus) !== "free");
  const keptEvents = events.filter((e) => keepTeam(e.teamId));
  const eventsIn = (type: string, from: Date, to: Date) => keptEvents.filter((e) => e.type === type && inRange(e.at, from, to)).length;
  const newSignups = people.filter((u) => inRange(u.createdAt, since));
  const keptProjects = recentProjects.filter((p) => keepTeam(p.teamId));

  // The chart: one bucket per day, or per week for the year view.
  const step = opts.days === 365 ? 7 : 1;
  const buckets = Math.ceil(opts.days / step);
  const firstDay = startOfUtcDay(new Date(now.getTime() - (buckets * step - 1) * DAY));
  const series = Array.from({ length: buckets }, (_, i) => ({
    date: dayKey(new Date(firstDay.getTime() + i * step * DAY)),
    signups: 0,
    subscriptions: 0,
    cancellations: 0,
  }));
  const bucketOf = (d: Date) => {
    const i = Math.floor((startOfUtcDay(d).getTime() - firstDay.getTime()) / (step * DAY));
    return i >= 0 && i < buckets ? series[i] : undefined;
  };
  for (const u of people) {
    const b = bucketOf(u.createdAt);
    if (b) b.signups++;
  }
  for (const e of keptEvents) {
    const b = bucketOf(e.at);
    if (b) b[e.type === "subscription.created" ? "subscriptions" : "cancellations"]++;
  }

  // Plans and statuses.
  const planRows = new Map<string, { plan: PlanId; interval: "month" | "year"; teams: number; seats: number; mrr: number }>();
  for (const t of paying) {
    const plan = effectivePlan(t.plan, t.billingStatus);
    const interval = t.billingInterval === "year" ? "year" : "month";
    const row = planRows.get(`${plan}:${interval}`) ?? { plan, interval, teams: 0, seats: 0, mrr: 0 };
    row.teams++;
    row.seats += t.seats;
    row.mrr += monthlyRevenue(plan, interval, t.seats);
    planRows.set(`${plan}:${interval}`, row);
  }
  const statusCounts = new Map<string, number>();
  for (const t of teamList) if (t.billingStatus) statusCounts.set(t.billingStatus, (statusCounts.get(t.billingStatus) ?? 0) + 1);

  const methodOf = (u: (typeof userRows)[number]): InsightUser["method"] => (u.googleId ? (u.hasPassword ? "both" : "google") : "password");
  const homeTeam = (userId: string) => {
    const mine = (teamsOfUser.get(userId) ?? []).slice().sort((a, b) => (a.role === "owner" ? 0 : 1) - (b.role === "owner" ? 0 : 1) || a.createdAt.getTime() - b.createdAt.getTime());
    const t = mine[0] && teamById.get(mine[0].teamId);
    return t ? { id: t.id, name: t.name, plan: effectivePlan(t.plan, t.billingStatus), projects: projectsOf.get(t.id) ?? 0 } : null;
  };

  const signups: InsightUser[] = newSignups
    .slice()
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
    .slice(0, 200)
    .map((u) => ({
      id: u.id,
      name: u.name,
      email: u.email,
      createdAt: u.createdAt.toISOString(),
      verified: !!u.verifiedAt,
      method: methodOf(u),
      onboarded: !!u.onboardedAt,
      organization: u.onboarding?.organization ?? null,
      teamSize: u.onboarding?.teamSize ?? null,
      lastSeenAt: iso(seen.get(u.id)),
      internal: internalUser.has(u.id),
      team: homeTeam(u.id),
    }));

  const subscriptions: InsightSubscription[] = teamList
    .filter((t) => t.plan !== "free" || t.paddleSubscriptionId)
    .map((t): InsightSubscription => {
      const effective = effectivePlan(t.plan, t.billingStatus);
      const owner = (membersOf.get(t.id) ?? []).find((m) => m.role === "owner");
      const o = owner && userById.get(owner.userId);
      return {
        teamId: t.id,
        teamName: t.name,
        plan: t.plan === "pro" || t.plan === "team" ? t.plan : ("free" as PlanId),
        effective,
        interval: t.billingInterval === "year" || t.billingInterval === "month" ? t.billingInterval : null,
        status: t.billingStatus,
        seats: t.seats,
        mrr: monthlyRevenue(effective, t.billingInterval, t.seats),
        members: membersOf.get(t.id)?.length ?? 0,
        projects: projectsOf.get(t.id) ?? 0,
        owner: o ? { name: o.name, email: o.email } : null,
        since: iso(firstSubscribed.get(t.id)),
        currentPeriodEnd: iso(t.currentPeriodEnd),
        cancelAt: iso(t.cancelAt),
        internal: internalTeam.has(t.id),
      };
    })
    .sort((a, b) => b.mrr - a.mrr || (b.since ?? "").localeCompare(a.since ?? ""));

  return {
    generatedAt: now.toISOString(),
    days: opts.days,
    includeInternal: opts.includeInternal,
    internalHidden: opts.includeInternal ? 0 : internalUser.size,
    totals: {
      users: people.length,
      verified: people.filter((u) => u.verifiedAt).length,
      onboarded: people.filter((u) => u.onboardedAt).length,
      answered: people.filter((u) => u.onboarding && Object.values(u.onboarding).some(Boolean)).length,
      teams: teamList.length,
      payingTeams: paying.length,
      paidSeats: paying.reduce((s, t) => s + t.seats, 0),
      mrr: paying.reduce((s, t) => s + monthlyRevenue(effectivePlan(t.plan, t.billingStatus), t.billingInterval, t.seats), 0),
      activeUsers7: activeSince(new Date(now.getTime() - 7 * DAY)),
      activeUsers30: activeSince(new Date(now.getTime() - 30 * DAY)),
      projects: teamList.reduce((s, t) => s + (projectsOf.get(t.id) ?? 0), 0),
    },
    period: {
      signups: newSignups.length,
      signupsPrev: people.filter((u) => inRange(u.createdAt, prevSince, since)).length,
      newSubscriptions: eventsIn("subscription.created", since, now),
      newSubscriptionsPrev: eventsIn("subscription.created", prevSince, since),
      cancellations: eventsIn("subscription.canceled", since, now),
      cancellationsPrev: eventsIn("subscription.canceled", prevSince, since),
      projectsCreated: keptProjects.filter((p) => inRange(p.createdAt, since)).length,
      projectsCreatedPrev: keptProjects.filter((p) => inRange(p.createdAt, prevSince, since)).length,
      activeUsers: activeSince(since),
      signupsOnboarded: newSignups.filter((u) => u.onboardedAt).length,
      signupsVerified: newSignups.filter((u) => u.verifiedAt).length,
    },
    series,
    plans: [...planRows.values()].sort((a, b) => b.mrr - a.mrr),
    statuses: [...statusCounts.entries()].map(([status, n]) => ({ status, teams: n })).sort((a, b) => b.teams - a.teams),
    signupMethods: tally(
      [
        { value: "password", label: "Email and password" },
        { value: "google", label: "Google" },
        { value: "both", label: "Both" },
      ],
      people.map(methodOf),
    ),
    onboarding: {
      organization: tally(ORGANIZATION_TYPES, people.map((u) => u.onboarding?.organization)),
      teamSize: tally(TEAM_SIZES, people.map((u) => u.onboarding?.teamSize)),
      explore: tally(EXPLORE_FIRST, people.map((u) => u.onboarding?.explore)),
    },
    signups,
    subscriptions,
  };
}

/** Every account as CSV, for a spreadsheet or a mailing tool. Internal accounts follow the same switch. */
export async function usersCsv(db: Db, opts: Pick<InsightsOptions, "internal" | "includeInternal">): Promise<string> {
  const rows = await db
    .select({ id: users.id, name: users.name, email: users.email, createdAt: users.createdAt, verifiedAt: users.emailVerifiedAt, onboarding: users.onboarding })
    .from(users)
    .orderBy(users.createdAt);
  const members = await db.select({ teamId: teamMembers.teamId, userId: teamMembers.userId, role: teamMembers.role }).from(teamMembers);
  const teamRows = await db.select().from(teams);
  const teamById = new Map(teamRows.map((t) => [t.id, t]));
  const emailOf = new Map(rows.map((r) => [r.id, r.email]));
  const internalTeams = new Set(members.filter((m) => m.role === "owner" && opts.internal(emailOf.get(m.userId) ?? "")).map((m) => m.teamId));
  const membersOf = new Map<string, typeof members>();
  for (const m of members) membersOf.set(m.userId, [...(membersOf.get(m.userId) ?? []), m]);
  const cell = (v: unknown) => {
    const s = v === null || v === undefined ? "" : String(v);
    // Guard against spreadsheet formulas, and quote anything with a comma, quote or line break.
    const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
    return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
  };
  const lines = [["name", "email", "signed_up", "email_verified", "organization", "team_size", "team", "role", "plan", "status", "seats"].join(",")];
  for (const u of rows) {
    if (!opts.includeInternal && opts.internal(u.email)) continue;
    const m = membersOf.get(u.id) ?? [];
    for (const mm of m.length ? m : [null]) {
      const t = mm ? teamById.get(mm.teamId) : undefined;
      if (t && !opts.includeInternal && internalTeams.has(t.id)) continue;
      lines.push(
        [
          u.name,
          u.email,
          u.createdAt.toISOString(),
          u.verifiedAt ? "yes" : "no",
          u.onboarding?.organization ?? "",
          u.onboarding?.teamSize ?? "",
          t?.name ?? "",
          mm?.role ?? "",
          t ? effectivePlan(t.plan, t.billingStatus) : "",
          t?.billingStatus ?? "",
          t?.seats ?? "",
        ]
          .map(cell)
          .join(","),
      );
    }
  }
  return lines.join("\r\n") + "\r\n";
}
