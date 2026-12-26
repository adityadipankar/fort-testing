import { createHash, randomBytes, randomInt, randomUUID, timingSafeEqual } from "node:crypto";
import { and, asc, eq, gt, inArray, isNull, lt, sql } from "drizzle-orm";
import { commentAudience, notificationPrefs, wantsEmail, type NotificationReason, type PackageComment, type PackagePerson, type SheetSpot } from "@signal/core";
import type { Db } from "./client";
import { AuthError, normalizeEmail } from "./accounts";
import { addNotifications, peopleWithAccess, prefsOf, type NotificationRow } from "./notifications";
import { NotFoundError } from "./repo";
import { drawingPackageIssues, drawingPackages, guestSessions, guestSignIns, packageComments, packageGuests, packageShares, projects, roomOptions, users } from "./schema";

/*
 * Sharing a drawing package with people outside the team: who it is shared
 * with, how they sign in without a Rigg account, and the comments they and the
 * team leave on its sheets. A guest's session is not a user's session: it is
 * only ever looked at by the shared package page (/d/<id>).
 */

const MINUTE = 60 * 1000;
const DAY = 24 * 60 * MINUTE;
export const GUEST_INVITE_DAYS = 7;
export const GUEST_LINK_MINUTES = 15;
export const GUEST_SESSION_DAYS = 30;
/** Wrong codes before a sign-in email's code stops working. Its link still does. */
export const GUEST_CODE_TRIES = 5;

const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");
const token = () => randomBytes(32).toString("base64url");
const id = (prefix: string) => `${prefix}_${randomUUID().replace(/-/g, "").slice(0, 20)}`;
const EXPIRED = "This link has been used or has expired. Ask for a new one.";

// ---------------------------------------------------------------- who has access

export interface PackageShare {
  id: string;
  email: string;
  /** Once they have signed in. */
  name: string;
  createdAt: Date;
  lastOpenedAt: Date | null;
}

/** People the package is shared with, in the order they were invited. */
export async function listPackageShares(db: Db, packageId: string): Promise<PackageShare[]> {
  const rows = await db
    .select({ s: packageShares, guest: packageGuests.name, user: users.name, verified: users.emailVerifiedAt })
    .from(packageShares)
    .leftJoin(packageGuests, eq(packageGuests.email, packageShares.email))
    .leftJoin(users, eq(users.email, packageShares.email))
    .where(eq(packageShares.packageId, packageId))
    .orderBy(asc(packageShares.createdAt));
  return rows.map(({ s, guest, user, verified }) => ({ id: s.id, email: s.email, name: (verified && user) || guest || "", createdAt: s.createdAt, lastOpenedAt: s.lastOpenedAt }));
}

/** Share with one more email. Sharing with the same one again changes nothing. */
export async function sharePackage(db: Db, packageId: string, email: string, invitedBy: string): Promise<{ added: boolean }> {
  const made = await db
    .insert(packageShares)
    .values({ id: id("dps"), packageId, email: normalizeEmail(email), invitedBy })
    .onConflictDoNothing()
    .returning({ id: packageShares.id });
  return { added: made.length > 0 };
}

/** Take the access away. The sign-in emails they still have for this package stop working too. */
export async function unsharePackage(db: Db, packageId: string, shareId: string): Promise<{ email: string } | null> {
  return db.transaction(async (tx) => {
    const [gone] = await tx
      .delete(packageShares)
      .where(and(eq(packageShares.id, shareId), eq(packageShares.packageId, packageId)))
      .returning({ email: packageShares.email });
    if (gone) await tx.delete(guestSignIns).where(and(eq(guestSignIns.packageId, packageId), eq(guestSignIns.email, gone.email)));
    return gone ?? null;
  });
}

/** The package, when it is shared with this email and neither it nor its project is gone. */
async function shareFor(db: Db, packageId: string, email: string) {
  const [s] = await db
    .select({ id: packageShares.id, email: packageShares.email })
    .from(packageShares)
    .innerJoin(drawingPackages, eq(drawingPackages.id, packageShares.packageId))
    .innerJoin(projects, eq(projects.id, drawingPackages.projectId))
    .where(and(eq(packageShares.packageId, packageId), eq(packageShares.email, normalizeEmail(email)), isNull(projects.deletedAt)));
  return s ?? null;
}
export const isSharedWith = async (db: Db, packageId: string, email: string) => (await shareFor(db, packageId, email)) !== null;

export async function touchPackageShare(db: Db, packageId: string, email: string): Promise<void> {
  await db
    .update(packageShares)
    .set({ lastOpenedAt: new Date() })
    .where(and(eq(packageShares.packageId, packageId), eq(packageShares.email, normalizeEmail(email))));
}

// ---------------------------------------------------------------- signing in

/** A link token and a code for one person and one package. It takes the place of the earlier ones of its kind. */
export async function startGuestSignIn(db: Db, packageId: string, emailRaw: string, kind: "invite" | "request"): Promise<{ token: string; code: string }> {
  const email = normalizeEmail(emailRaw);
  const t = token();
  const code = String(randomInt(1_000_000)).padStart(6, "0");
  const hash = sha256(t);
  await db.transaction(async (tx) => {
    await tx.delete(guestSignIns).where(and(eq(guestSignIns.packageId, packageId), eq(guestSignIns.email, email), eq(guestSignIns.kind, kind)));
    await tx.insert(guestSignIns).values({
      id: hash,
      packageId,
      email,
      kind,
      codeHash: sha256(`${hash}:${code}`),
      expiresAt: new Date(Date.now() + (kind === "invite" ? GUEST_INVITE_DAYS * DAY : GUEST_LINK_MINUTES * MINUTE)),
    });
  });
  return { token: t, code };
}

export interface Guest {
  id: string;
  email: string;
  name: string;
}
export interface GuestSignedIn {
  token: string;
  expiresAt: Date;
  guest: Guest;
}

/** A confirmed email becomes a guest with a session. Whatever else was sent for this package is used up. */
async function openGuestSession(db: Db, packageId: string, email: string): Promise<GuestSignedIn> {
  if (!(await isSharedWith(db, packageId, email))) throw new AuthError(EXPIRED);
  await db.delete(guestSignIns).where(and(eq(guestSignIns.packageId, packageId), eq(guestSignIns.email, email)));
  await db.insert(packageGuests).values({ id: id("gst"), email }).onConflictDoNothing();
  const [g] = await db.select().from(packageGuests).where(eq(packageGuests.email, email));
  const t = token();
  const expiresAt = new Date(Date.now() + GUEST_SESSION_DAYS * DAY);
  await db.insert(guestSessions).values({ id: sha256(t), guestId: g!.id, expiresAt });
  return { token: t, expiresAt, guest: { id: g!.id, email: g!.email, name: g!.name } };
}

/** Who a sign-in link is for, without using it up: mail scanners open links too. */
export async function guestSignInEmail(db: Db, packageId: string, t: string): Promise<string | null> {
  const [row] = await db
    .select({ email: guestSignIns.email })
    .from(guestSignIns)
    .where(and(eq(guestSignIns.id, sha256(t)), eq(guestSignIns.packageId, packageId), gt(guestSignIns.expiresAt, new Date())));
  return row && (await isSharedWith(db, packageId, row.email)) ? row.email : null;
}

export async function signInGuestByLink(db: Db, packageId: string, t: string): Promise<GuestSignedIn> {
  const [row] = await db
    .delete(guestSignIns)
    .where(and(eq(guestSignIns.id, sha256(t)), eq(guestSignIns.packageId, packageId)))
    .returning();
  if (!row || row.expiresAt < new Date()) throw new AuthError(EXPIRED);
  return openGuestSession(db, packageId, row.email);
}

export async function signInGuestByCode(db: Db, packageId: string, emailRaw: string, code: string): Promise<GuestSignedIn> {
  const email = normalizeEmail(emailRaw);
  // Counted before it is looked at, so many tries at once don't get past the limit.
  const rows = await db
    .update(guestSignIns)
    .set({ attempts: sql`${guestSignIns.attempts} + 1` })
    .where(and(eq(guestSignIns.packageId, packageId), eq(guestSignIns.email, email), gt(guestSignIns.expiresAt, new Date()), lt(guestSignIns.attempts, GUEST_CODE_TRIES)))
    .returning();
  const right = rows.find((r) => timingSafeEqual(Buffer.from(r.codeHash), Buffer.from(sha256(`${r.id}:${code}`))));
  if (!right) throw new AuthError("That code isn't right, or it has expired. Check the newest email, or ask for a new one.");
  // Only one of two requests with the same code gets in.
  const [used] = await db.delete(guestSignIns).where(eq(guestSignIns.id, right.id)).returning({ id: guestSignIns.id });
  if (!used) throw new AuthError(EXPIRED);
  return openGuestSession(db, packageId, email);
}

export async function getGuest(db: Db, sessionToken: string): Promise<Guest | null> {
  if (!sessionToken) return null;
  const sid = sha256(sessionToken);
  const [row] = await db
    .select({ s: guestSessions, g: packageGuests })
    .from(guestSessions)
    .innerJoin(packageGuests, eq(packageGuests.id, guestSessions.guestId))
    .where(and(eq(guestSessions.id, sid), gt(guestSessions.expiresAt, new Date())));
  return row ? { id: row.g.id, email: row.g.email, name: row.g.name } : null;
}

/** Keep a session that is used going, at most once a day. Null when it has long enough left. */
export async function extendGuestSession(db: Db, sessionToken: string): Promise<Date | null> {
  const expiresAt = new Date(Date.now() + GUEST_SESSION_DAYS * DAY);
  const done = await db
    .update(guestSessions)
    .set({ expiresAt, updatedAt: new Date() })
    .where(and(eq(guestSessions.id, sha256(sessionToken)), gt(guestSessions.expiresAt, new Date()), lt(guestSessions.expiresAt, new Date(expiresAt.getTime() - DAY))))
    .returning({ id: guestSessions.id });
  return done.length ? expiresAt : null;
}

export async function endGuestSession(db: Db, sessionToken: string): Promise<void> {
  await db.delete(guestSessions).where(eq(guestSessions.id, sha256(sessionToken)));
}

/** The name their comments carry. What they wrote before gets it too. */
export async function nameGuest(db: Db, guestId: string, name: string): Promise<void> {
  await db.update(packageGuests).set({ name, updatedAt: new Date() }).where(eq(packageGuests.id, guestId));
  await db.update(packageComments).set({ authorName: name }).where(eq(packageComments.authorId, guestId));
}

/** Housekeeping: sign-in emails and sessions that have run out. */
export async function pruneGuests(db: Db): Promise<void> {
  const now = new Date();
  await db.delete(guestSignIns).where(lt(guestSignIns.expiresAt, now));
  await db.delete(guestSessions).where(lt(guestSessions.expiresAt, now));
}

// ---------------------------------------------------------------- what changed

/** When the sheets last changed: the package itself, or a flowmap it draws. `stamp` also moves when a version is saved, renamed or removed. */
export async function packageChanged(db: Db, packageId: string): Promise<{ changedAt: Date; stamp: string }> {
  const [p] = await db.select({ doc: drawingPackages.doc, name: drawingPackages.name, updatedAt: drawingPackages.updatedAt }).from(drawingPackages).where(eq(drawingPackages.id, packageId));
  if (!p) throw new NotFoundError(`Drawing package ${packageId} not found`);
  const ids = [...new Set((p.doc.parts ?? []).map((x) => x.optionId))];
  const maps = ids.length ? await db.select({ editedAt: roomOptions.editedAt, updatedAt: roomOptions.updatedAt, deletedAt: roomOptions.deletedAt }).from(roomOptions).where(inArray(roomOptions.id, ids)) : [];
  const versions = await db.select({ id: drawingPackageIssues.id, name: drawingPackageIssues.name, description: drawingPackageIssues.description }).from(drawingPackageIssues).where(eq(drawingPackageIssues.packageId, packageId)).orderBy(asc(drawingPackageIssues.createdAt));
  const times = [p.updatedAt, ...maps.flatMap((m) => [m.editedAt ?? m.updatedAt, ...(m.deletedAt ? [m.deletedAt] : [])])].map((d) => d.getTime());
  const changedAt = new Date(Math.max(...times));
  return { changedAt, stamp: sha256(JSON.stringify([times, p.name, versions])).slice(0, 16) };
}

// ---------------------------------------------------------------- comments

type CommentRow = typeof packageComments.$inferSelect;

function asComment(r: CommentRow, spots: Map<string, SheetSpot | null>): PackageComment {
  const spot = r.spot ?? (r.parentId ? spots.get(r.parentId) : null) ?? null;
  return {
    id: r.id,
    target: { kind: "canvas", pinned: true, position: { x: spot?.x ?? 0, y: spot?.y ?? 0 } },
    ...(r.parentId ? { parentId: r.parentId } : {}),
    author: r.authorName || "Someone",
    authorId: r.authorId,
    text: r.text,
    ...(r.mentions.length ? { mentions: r.mentions } : {}),
    createdAt: r.createdAt.toISOString(),
    ...(r.editedAt ? { editedAt: r.editedAt.toISOString() } : {}),
    resolved: !!r.resolvedAt,
    ...(r.resolvedBy ? { resolvedBy: r.resolvedBy } : {}),
    ...(r.resolvedAt ? { resolvedAt: r.resolvedAt.toISOString() } : {}),
    ...(r.spot ? { spot: r.spot } : {}),
  };
}

export async function listPackageComments(db: Db, packageId: string): Promise<PackageComment[]> {
  const rows = await db.select().from(packageComments).where(eq(packageComments.packageId, packageId)).orderBy(asc(packageComments.createdAt));
  const spots = new Map(rows.map((r) => [r.id, r.spot]));
  return rows.map((r) => asComment(r, spots));
}

/** Someone writing on a package, from the team or a client. */
export interface CommentAuthor {
  id: string;
  name: string;
}

export async function addPackageComment(db: Db, packageId: string, by: CommentAuthor, input: { id: string; text: string; mentions: string[] } & ({ spot: SheetSpot } | { parentId: string })): Promise<void> {
  if ("spot" in input) {
    const [p] = await db.select({ doc: drawingPackages.doc }).from(drawingPackages).where(eq(drawingPackages.id, packageId));
    if (input.spot.part !== null && !p?.doc.parts.some((x) => x.id === input.spot.part)) throw new NotFoundError("That sheet is no longer in the package. Reload the page to see it as it is now.");
  }
  let parentId: string | null = null;
  if ("parentId" in input) {
    const [hit] = await db.select({ id: packageComments.id, parentId: packageComments.parentId }).from(packageComments).where(and(eq(packageComments.id, input.parentId), eq(packageComments.packageId, packageId)));
    if (!hit) throw new NotFoundError("That comment was deleted.");
    // A reply to a reply is one to its thread.
    parentId = hit.parentId ?? hit.id;
  }
  await db.insert(packageComments).values({ id: input.id, packageId, parentId, authorId: by.id, authorName: by.name, text: input.text, mentions: input.mentions, spot: "spot" in input ? input.spot : null });
}

/** Only the person who wrote it can change it. */
export async function editPackageComment(db: Db, packageId: string, commentId: string, by: CommentAuthor, text: string, mentions: string[]): Promise<void> {
  const done = await db
    .update(packageComments)
    .set({ text, mentions, editedAt: new Date(), updatedAt: new Date() })
    .where(and(eq(packageComments.id, commentId), eq(packageComments.packageId, packageId), eq(packageComments.authorId, by.id)))
    .returning({ id: packageComments.id });
  if (!done.length) throw new NotFoundError("That comment was deleted, or isn't yours to change.");
}

/** Only the person who wrote it can delete it. A thread's first comment takes its replies along. */
export async function deletePackageComment(db: Db, packageId: string, commentId: string, by: CommentAuthor): Promise<void> {
  const done = await db
    .delete(packageComments)
    .where(and(eq(packageComments.id, commentId), eq(packageComments.packageId, packageId), eq(packageComments.authorId, by.id)))
    .returning({ id: packageComments.id });
  if (!done.length) throw new NotFoundError("That comment was deleted, or isn't yours to delete.");
}

/** Anyone on the package can resolve a thread, or open it again. */
export async function resolvePackageThread(db: Db, packageId: string, threadId: string, by: CommentAuthor, resolved: boolean): Promise<void> {
  const done = await db
    .update(packageComments)
    .set(resolved ? { resolvedAt: new Date(), resolvedBy: by.name } : { resolvedAt: null, resolvedBy: null })
    .where(and(eq(packageComments.id, threadId), eq(packageComments.packageId, packageId), isNull(packageComments.parentId)))
    .returning({ id: packageComments.id });
  if (!done.length) throw new NotFoundError("That comment was deleted.");
}

// ---------------------------------------------------------------- people

/** The clients a package is shared with who have signed in: guests by their guest id, people with a Rigg account by their user id. */
async function packageClients(db: Db, packageId: string): Promise<PackagePerson[]> {
  const rows = await db
    .select({ email: packageShares.email, guestId: packageGuests.id, guestName: packageGuests.name, userId: users.id, userName: users.name, verified: users.emailVerifiedAt })
    .from(packageShares)
    .leftJoin(packageGuests, eq(packageGuests.email, packageShares.email))
    .leftJoin(users, eq(users.email, packageShares.email))
    .where(eq(packageShares.packageId, packageId));
  return rows.flatMap((r): PackagePerson[] => [
    ...(r.userId && r.verified ? [{ id: r.userId, name: r.userName ?? "", email: r.email, avatar: null }] : []),
    // Someone who made an account later may still be signed in as the guest they were.
    ...(r.guestId && r.guestName ? [{ id: r.guestId, name: r.guestName, email: r.email, avatar: null }] : []),
  ]);
}

/** One entry per email, an account ahead of the guest it once was. */
const oncePerEmail = (people: PackagePerson[]) => people.filter((p, i) => people.findIndex((x) => x.email === p.email) === i);

/** Who the team can mention on a package: everyone who can open the project, and its clients. */
export async function packagePeople(db: Db, packageId: string, projectId: string): Promise<PackagePerson[]> {
  return oncePerEmail([...(await peopleWithAccess(db, projectId)), ...(await packageClients(db, packageId))]);
}

/**
 * Who a client can mention: the people already on the package, by name only.
 * That is whoever shared it, whoever commented on it and the other clients,
 * never the team's whole list, and never an email address.
 */
export async function peopleForClients(db: Db, packageId: string, projectId: string): Promise<PackagePerson[]> {
  const sharers = (await db.select({ id: packageShares.invitedBy }).from(packageShares).where(eq(packageShares.packageId, packageId))).flatMap((r) => r.id ?? []);
  const authors = (await db.selectDistinct({ id: packageComments.authorId }).from(packageComments).where(eq(packageComments.packageId, packageId))).map((r) => r.id);
  const on = new Set([...sharers, ...authors]);
  const team = (await peopleWithAccess(db, projectId)).filter((p) => on.has(p.id) && p.name);
  return oncePerEmail([...team, ...(await packageClients(db, packageId)).filter((p) => p.name)]).map((p) => ({ ...p, email: "", avatar: null }));
}

// ---------------------------------------------------------------- notifications

export interface PackageCommentEmail {
  to: { email: string; name: string };
  reason: NotificationReason;
  /** They open it on the shared page, not in the app. */
  client: boolean;
}

/**
 * Someone commented on a package. The team hears in the inbox, and by email as
 * their settings allow. Clients hear by email, when they are mentioned or
 * someone writes in a thread they are in.
 */
export async function notifyPackageComment(
  db: Db,
  input: { packageId: string; projectId: string; packageName: string; comment: PackageComment; all: PackageComment[]; actor: CommentAuthor },
): Promise<{ emails: PackageCommentEmail[]; added: NotificationRow[] }> {
  const { comment, actor } = input;
  const team = await peopleWithAccess(db, input.projectId);
  const inTeam = new Map(team.map((p) => [p.id, p]));
  const clients = new Map((await packageClients(db, input.packageId)).filter((p) => !inTeam.has(p.id)).map((p) => [p.id, p]));
  const audience = commentAudience(comment, input.all, team.map((p) => p.id));
  const prefs = await prefsOf(db, [...audience.keys()].filter((x) => inTeam.has(x) || clients.has(x)));
  const emails: PackageCommentEmail[] = [];
  const rows: Parameters<typeof addNotifications>[1] = [];
  for (const [who, reason] of audience) {
    const member = inTeam.get(who);
    const client = clients.get(who);
    if (member) rows.push({ userId: who, reason, actorId: actor.id, actorName: actor.name, projectId: input.projectId, packageId: input.packageId, commentId: comment.parentId ?? comment.id, title: input.packageName, body: comment.text.slice(0, 280) });
    const to = member ?? client;
    // Guests have no settings: they are only told when something is meant for them.
    if (to && wantsEmail(prefs.get(who) ?? notificationPrefs(null), reason) && !emails.some((e) => e.to.email === to.email)) emails.push({ to: { email: to.email, name: to.name }, reason, client: !member });
  }
  return { emails, added: await addNotifications(db, rows) };
}
