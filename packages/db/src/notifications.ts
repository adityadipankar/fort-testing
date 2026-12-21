import { randomUUID } from "node:crypto";
import { and, desc, eq, gt, inArray, isNotNull, isNull } from "drizzle-orm";
import { commentAudience, newComments, wantsEmail, notificationPrefs, type Comment, type NotificationPrefs, type NotificationReason } from "@signal/core";
import type { Db } from "./client";
import { avatarVersion } from "./accounts";
import { projectAccess } from "./sharing";
import { notifications, projectLinkVisits, projectMembers, projects, teamMembers, users } from "./schema";

export async function getNotificationPrefs(db: Db, userId: string): Promise<NotificationPrefs> {
  const [u] = await db.select({ p: users.notificationPrefs }).from(users).where(eq(users.id, userId));
  return notificationPrefs(u?.p);
}

export async function setNotificationPrefs(db: Db, userId: string, patch: Partial<NotificationPrefs>): Promise<NotificationPrefs> {
  const next = { ...(await getNotificationPrefs(db, userId)), ...patch };
  await db.update(users).set({ notificationPrefs: next, updatedAt: new Date() }).where(eq(users.id, userId));
  return next;
}

export interface Person {
  id: string;
  name: string;
  email: string;
  avatar: string | null;
}

/**
 * Everyone who can open a project: its team, people invited by email, and
 * people who opened its link. Used to @mention and to send comment notifications.
 */
export async function peopleWithAccess(db: Db, projectId: string): Promise<Person[]> {
  const [p] = await db.select({ teamId: projects.teamId }).from(projects).where(eq(projects.id, projectId));
  if (!p?.teamId) return [];
  const team = await db.select({ id: teamMembers.userId }).from(teamMembers).where(eq(teamMembers.teamId, p.teamId));
  const invitedEmails = (await db.select({ email: projectMembers.email }).from(projectMembers).where(eq(projectMembers.projectId, projectId))).map((r) => r.email);
  const invited = invitedEmails.length ? await db.select({ id: users.id }).from(users).where(inArray(users.email, invitedEmails)) : [];
  const visitors = await db.select({ id: projectLinkVisits.userId }).from(projectLinkVisits).where(eq(projectLinkVisits.projectId, projectId));
  const ids = [...new Set([...team, ...invited, ...visitors].map((r) => r.id))];
  if (!ids.length) return [];
  const rows = await db.select().from(users).where(inArray(users.id, ids));
  const out: Person[] = [];
  for (const u of rows) {
    const access = await projectAccess(db, { id: u.id, email: u.email, emailVerified: !!u.emailVerifiedAt }, projectId);
    if (access) out.push({ id: u.id, name: u.name, email: u.email, avatar: avatarVersion(u.avatarKey) });
  }
  return out.sort((a, b) => (a.name || a.email).localeCompare(b.name || b.email));
}

/** Someone to email about a comment (their email prefs let it through). */
export interface CommentEmail {
  to: { id: string; email: string; name: string };
  reason: NotificationReason;
  comment: Comment;
}

type NewNotification = Omit<typeof notifications.$inferInsert, "id" | "createdAt" | "updatedAt" | "readAt">;

export type NotificationRow = typeof notifications.$inferSelect;

/** Put notifications in people's inboxes. Returns them as saved (for push). */
export async function addNotifications(db: Db, rows: NewNotification[]): Promise<NotificationRow[]> {
  if (!rows.length) return [];
  return db
    .insert(notifications)
    .values(rows.map((r) => ({ ...r, id: `ntf_${randomUUID().replace(/-/g, "").slice(0, 16)}` })))
    .returning();
}

/** People's notification settings, by user id (defaults filled in). */
export async function prefsOf(db: Db, ids: string[]): Promise<Map<string, NotificationPrefs>> {
  if (!ids.length) return new Map();
  return new Map((await db.select({ id: users.id, p: users.notificationPrefs }).from(users).where(inArray(users.id, ids))).map((r) => [r.id, notificationPrefs(r.p)] as const));
}

/**
 * A flowmap was saved: every new comment goes in the inbox of the people it
 * concerns, and the result says who to email, as their email settings allow.
 * (The app decides on desktop pop-ups from the same settings; `added` is
 * what went in the inboxes, for phone pushes.)
 */
export async function notifyNewComments(
  db: Db,
  input: { projectId: string; optionId: string; fileName: string; before: Comment[] | undefined; after: Comment[] | undefined; actor: { id: string; name: string } },
): Promise<{ emails: CommentEmail[]; added: NotificationRow[] }> {
  const fresh = newComments(input.before, input.after).filter((c) => c.authorId === input.actor.id);
  if (!fresh.length) return { emails: [], added: [] };
  const people = await peopleWithAccess(db, input.projectId);
  const prefs = await prefsOf(db, people.map((p) => p.id));
  const emails: CommentEmail[] = [];
  const rows: NewNotification[] = [];
  for (const comment of fresh) {
    // Only people who can open the file hear about it, even when mentioned.
    for (const [userId, reason] of commentAudience(comment, input.after ?? [], people.map((p) => p.id))) {
      const person = people.find((x) => x.id === userId)!;
      rows.push({ userId, reason, actorId: input.actor.id, actorName: input.actor.name, projectId: input.projectId, optionId: input.optionId, commentId: comment.parentId ?? comment.id, title: input.fileName, body: comment.text.slice(0, 280) });
      if (wantsEmail(prefs.get(userId)!, reason)) emails.push({ to: { id: person.id, email: person.email, name: person.name }, reason, comment });
    }
  }
  const added = await addNotifications(db, rows);
  return { emails, added };
}

/** A person's newest notifications (with the actor's picture); with `after`, only those made since then. */
export async function listNotifications(db: Db, userId: string, after?: Date, unreadOnly = false) {
  const rows = await db
    .select({ n: notifications, actor: { email: users.email, avatarKey: users.avatarKey } })
    .from(notifications)
    .leftJoin(users, eq(users.id, notifications.actorId))
    .where(and(eq(notifications.userId, userId), after ? gt(notifications.createdAt, after) : undefined, unreadOnly ? isNull(notifications.readAt) : undefined))
    .orderBy(desc(notifications.createdAt))
    .limit(100);
  return rows.map(({ n, actor }) => ({ ...n, actorEmail: actor?.email ?? "", actorAvatar: avatarVersion(actor?.avatarKey) }));
}

/** Seat requests and other things waiting on a person, and how many are unread. */
export async function notificationCounts(db: Db, userId: string) {
  const rows = await db.select({ reason: notifications.reason, readAt: notifications.readAt }).from(notifications).where(and(eq(notifications.userId, userId), isNull(notifications.readAt)));
  return { unread: rows.length, requests: rows.filter((r) => r.reason === "seat_request").length };
}

export async function markNotificationsRead(db: Db, userId: string, ids?: string[]) {
  await db
    .update(notifications)
    .set({ readAt: new Date() })
    .where(and(eq(notifications.userId, userId), isNull(notifications.readAt), ids?.length ? inArray(notifications.id, ids) : undefined));
}

/** Accounts that have confirmed these email addresses (an unconfirmed sign-up may not be the address's owner). */
export async function usersByEmail(db: Db, emails: string[]) {
  const list = [...new Set(emails.map((e) => e.trim().toLowerCase()))];
  return list.length
    ? db.select({ id: users.id, email: users.email, name: users.name }).from(users).where(and(inArray(users.email, list), isNotNull(users.emailVerifiedAt)))
    : [];
}
