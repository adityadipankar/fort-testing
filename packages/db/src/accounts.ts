import { createHash, randomBytes, randomInt, randomUUID, scrypt as scryptCb, timingSafeEqual } from "node:crypto";
import { and, asc, desc, eq, gt, inArray, isNull, lt, ne, or, sql } from "drizzle-orm";
import type { Db } from "./client";
import { DEFAULT_AVATARS, defaultAvatarKey, domainAllowed, isDefaultAvatarKey, isPaidRights, rightsOf, seatTypeOf, trialEnd, type SeatRights, type SeenId } from "@signal/core";
import type { EmailTokenKind, TeamSettings } from "./schema";
import { emailTokens, invites, loginCodes, oauthGrants, projectMembers, projects, roomOptions, rooms, sessions, teamMembers, teams, users, type TeamRole, type TeamSeat } from "./schema";

/** The seat someone really has: owners and admins always have an editor seat. */
export const seatFor = (role: TeamRole, seat: string | null | undefined): TeamSeat => (role !== "member" || seat !== "viewer" ? "editor" : "viewer");

/**
 * Accounts: users sign in with email and password; everything they make
 * belongs to a team. Sessions are random tokens (only their SHA-256 is stored)
 * sent as a Bearer token (mobile) or an httpOnly cookie (web).
 */

export class AuthError extends Error {}
export class ForbiddenError extends Error {}

export type UserRow = typeof users.$inferSelect;
export type TeamRow = typeof teams.$inferSelect;
export type PublicUser = Pick<UserRow, "id" | "email" | "name"> & {
  emailVerified: boolean;
  onboarded: boolean;
  /** Guided tours and tips already shown to them in RiggStudio. */
  toursSeen: SeenId[];
  /** Changes when the profile picture changes (for cache-busting); null = no picture. */
  avatar: string | null;
  /** Whether the account has a password (false: signs in with Google or Apple only). */
  hasPassword: boolean;
};

export const SESSION_DAYS = 30;
const DAY = 24 * 60 * 60 * 1000;
const INVITE_DAYS = 14;

const id = (prefix: string) => `${prefix}_${randomUUID().replace(/-/g, "").slice(0, 16)}`;
const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");
const token = () => randomBytes(32).toString("base64url");
export const normalizeEmail = (email: string) => email.trim().toLowerCase();
/** The picture a new account starts with, picked at random from the built-in ones. */
const startingAvatar = () => defaultAvatarKey(DEFAULT_AVATARS[randomInt(DEFAULT_AVATARS.length)]!);
/** A short token naming one picture: the file name part of its key, or a built-in picture's whole key. */
export const avatarVersion = (key: string | null | undefined) => (key ? isDefaultAvatarKey(key) ? key : (key.split("/").pop() ?? "").split(".")[0]!.slice(0, 12) || null : null);
const publicUser = (u: UserRow): PublicUser => ({
  id: u.id,
  email: u.email,
  name: u.name,
  emailVerified: !!u.emailVerifiedAt,
  onboarded: !!u.onboardedAt,
  toursSeen: u.toursSeen,
  avatar: avatarVersion(u.avatarKey),
  hasPassword: !!u.passwordHash,
});

// ------------------------------------------------------------- passwords

const N = 16384, R = 8, P = 1, KEYLEN = 32;

function scrypt(password: string, salt: Buffer, n: number, r: number, p: number): Promise<Buffer> {
  return new Promise((resolve, reject) =>
    scryptCb(password.normalize("NFKC"), salt, KEYLEN, { N: n, r, p, maxmem: 64 * 1024 * 1024 }, (err, key) => (err ? reject(err) : resolve(key))),
  );
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await scrypt(password, salt, N, R, P);
  return `scrypt$${N}$${R}$${P}$${salt.toString("base64")}$${key.toString("base64")}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [alg, n, r, p, salt, hash] = stored.split("$");
  if (alg !== "scrypt" || !salt || !hash) return false;
  const expected = Buffer.from(hash, "base64");
  const key = await scrypt(password, Buffer.from(salt, "base64"), Number(n), Number(r), Number(p));
  return key.length === expected.length && timingSafeEqual(key, expected);
}

// A fixed hash to compare against when the email is unknown, so timing doesn't reveal which emails exist.
let dummyHash: Promise<string> | null = null;

// -------------------------------------------------------------- sessions

export interface SessionInfo {
  user: PublicUser;
  team: { id: string; name: string };
  role: TeamRole;
  /** This person's seat in the current team: viewers can open and comment, not edit. */
  seat: TeamSeat;
  /** What they may do with each kind of file in the current team (their seat type). */
  rights: SeatRights;
  teams: { id: string; name: string; role: TeamRole }[];
  expiresAt: Date;
}

async function startSession(db: Db, userId: string, teamId: string, userAgent = ""): Promise<{ token: string; expiresAt: Date }> {
  const t = token();
  const expiresAt = new Date(Date.now() + SESSION_DAYS * DAY);
  await db.insert(sessions).values({ id: sha256(t), userId, teamId, expiresAt, userAgent: userAgent.slice(0, 200) });
  return { token: t, expiresAt };
}

export async function teamsOf(db: Db, userId: string) {
  return db
    .select({ id: teams.id, name: teams.name, role: teamMembers.role, seat: teamMembers.seat, rights: teamMembers.rights })
    .from(teamMembers)
    .innerJoin(teams, eq(teams.id, teamMembers.teamId))
    .where(eq(teamMembers.userId, userId))
    .orderBy(asc(teams.name));
}

/** Who a session token belongs to, or null when it is unknown, expired or no longer a team member. */
export async function getSession(db: Db, sessionToken: string): Promise<SessionInfo | null> {
  if (!sessionToken) return null;
  const sid = sha256(sessionToken);
  const [row] = await db
    .select({ s: sessions, u: users })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .where(and(eq(sessions.id, sid), gt(sessions.expiresAt, new Date())));
  if (!row) return null;
  const memberships = await teamsOf(db, row.u.id);
  const current = memberships.find((m) => m.id === row.s.teamId) ?? memberships[0];
  if (!current) return null;
  let expiresAt = row.s.expiresAt;
  // Sliding expiry: extend sessions that are used, at most once a day.
  if (expiresAt.getTime() - Date.now() < (SESSION_DAYS - 1) * DAY || current.id !== row.s.teamId) {
    expiresAt = new Date(Date.now() + SESSION_DAYS * DAY);
    await db.update(sessions).set({ expiresAt, teamId: current.id, updatedAt: new Date() }).where(eq(sessions.id, sid));
  }
  return {
    user: publicUser(row.u),
    team: { id: current.id, name: current.name },
    role: current.role,
    seat: seatFor(current.role, current.seat),
    rights: rightsOf(current.role, seatFor(current.role, current.seat), current.rights),
    teams: memberships.map(({ id, name, role }) => ({ id, name, role })),
    expiresAt,
  };
}

export async function logOut(db: Db, sessionToken: string): Promise<void> {
  await db.delete(sessions).where(eq(sessions.id, sha256(sessionToken)));
}

export async function pruneSessions(db: Db): Promise<void> {
  await db.delete(sessions).where(lt(sessions.expiresAt, new Date()));
  await db.delete(loginCodes).where(lt(loginCodes.expiresAt, new Date()));
  await db.delete(emailTokens).where(lt(emailTokens.expiresAt, new Date()));
}

export async function switchTeam(db: Db, sessionToken: string, userId: string, teamId: string): Promise<void> {
  const [m] = await db.select().from(teamMembers).where(and(eq(teamMembers.userId, userId), eq(teamMembers.teamId, teamId)));
  if (!m) throw new ForbiddenError("You are not a member of that team");
  await db.update(sessions).set({ teamId, updatedAt: new Date() }).where(eq(sessions.id, sha256(sessionToken)));
}

// ------------------------------------------------------- sign up / log in

export interface SignUpInput {
  email: string;
  password: string;
  name: string;
  /** Name for a new team (ignored when joining with an invite). */
  teamName?: string;
  /** Join an existing team instead of creating one. */
  inviteCode?: string;
  userAgent?: string;
}

export interface SignedIn {
  token: string;
  expiresAt: Date;
  user: PublicUser;
  teamId: string;
  /** True when a new team was created (the caller may add sample data to it). */
  newTeam: boolean;
}

export async function signUp(db: Db, input: SignUpInput): Promise<SignedIn> {
  const email = normalizeEmail(input.email);
  const [taken] = await db.select({ id: users.id }).from(users).where(eq(users.email, email));
  if (taken) throw new AuthError("An account with this email already exists. Log in instead.");
  const invite = input.inviteCode ? await findInvite(db, input.inviteCode) : null;
  if (input.inviteCode && !invite) throw new AuthError("This invite link is invalid or has expired.");
  if (invite) await checkJoinDomain(db, invite.teamId, email);

  // Invited people (to a team, or to a project) skip the onboarding questions.
  const invited = !!invite || (await invitedByEmail(db, email));
  const [user] = await db
    .insert(users)
    .values({ id: id("usr"), email, name: input.name.trim(), passwordHash: await hashPassword(input.password), avatarKey: startingAvatar(), onboardedAt: invited ? new Date() : null })
    .returning();
  let teamId: string;
  if (invite) {
    teamId = invite.teamId;
    await db.insert(teamMembers).values({ teamId, userId: user!.id, role: invite.role, seat: seatFor(invite.role, invite.seat), rights: invite.role === "member" ? invite.rights : null });
    await db.update(invites).set({ acceptedAt: new Date(), acceptedBy: user!.id, updatedAt: new Date() }).where(eq(invites.id, invite.id));
  } else {
    teamId = id("team");
    await db.insert(teams).values({ id: teamId, name: input.teamName?.trim() || `${input.name.trim() || email}'s team`, trialEndsAt: trialEnd() });
    await db.insert(teamMembers).values({ teamId, userId: user!.id, role: "owner" });
  }
  const s = await startSession(db, user!.id, teamId, input.userAgent);
  return { ...s, user: publicUser(user!), teamId, newTeam: !invite };
}

export async function logIn(db: Db, emailRaw: string, password: string, userAgent = ""): Promise<SignedIn> {
  const email = normalizeEmail(emailRaw);
  const [user] = await db.select().from(users).where(eq(users.email, email));
  if (!user) {
    dummyHash ??= hashPassword("not-a-real-password");
    await verifyPassword(password, await dummyHash);
    throw new AuthError("Wrong email or password.");
  }
  if (!user.passwordHash) {
    // Google-only account: say so rather than "wrong password".
    if (user.googleId) throw new AuthError("This account signs in with Google. Use Continue with Google.");
    if (user.appleId) throw new AuthError("This account signs in with Apple. Use Sign in with Apple.");
    throw new AuthError("Wrong email or password.");
  }
  if (!(await verifyPassword(password, user.passwordHash))) throw new AuthError("Wrong email or password.");
  const [first] = await teamsOf(db, user.id);
  if (!first) throw new AuthError("This account is not in any team. Ask a teammate for an invite.");
  const s = await startSession(db, user.id, first.id, userAgent);
  return { ...s, user: publicUser(user), teamId: first.id, newTeam: false };
}

// ---------------------------------------------------------- Google sign-in

/** What Google vouches for, from a verified ID token. */
export interface GoogleProfile {
  /** Google's stable account id (`sub`). */
  sub: string;
  /** Verified by Google (`email_verified`). */
  email: string;
  name: string;
}

export interface GoogleAccount {
  user: PublicUser;
  teamId: string;
  newTeam: boolean;
  /** An existing password account was linked to Google for the first time. */
  linked: boolean;
  /** A brand-new account (a sign-up, not a sign-in). */
  created: boolean;
}

/**
 * Find or create the account for a Google sign-in.
 * - Known Google id: that account.
 * - Same email as an existing account: link it. We don't verify emails at
 *   sign-up yet, so someone could have registered this address before its
 *   owner; to shut them out, linking removes the old password and signs out
 *   every existing session (the owner keeps signing in with Google).
 * - Otherwise a new account, with a new team or the invite's team.
 * An invite code also adds an existing account to that team.
 */
export async function googleAccount(db: Db, profile: GoogleProfile, inviteCode?: string): Promise<GoogleAccount> {
  return providerAccount(db, "google", profile, inviteCode);
}

export interface AppleProfile {
  sub: string;
  /** Verified by Apple. Only some sign-ins carry it; may be a private relay address. */
  email?: string;
  /** Apple sends the name to the app only on the first sign-in. */
  name: string;
}

/**
 * Find or create the account for a Sign in with Apple, by the same rules as
 * Google. Apple may hide the email behind a private relay address (it then
 * matches no existing account, so a new one is made) and gives it only on
 * some sign-ins; a known Apple id needs no email.
 */
export async function appleAccount(db: Db, profile: AppleProfile, inviteCode?: string): Promise<GoogleAccount> {
  return providerAccount(db, "apple", profile, inviteCode);
}

async function providerAccount(db: Db, provider: "google" | "apple", profile: { sub: string; email?: string; name: string }, inviteCode?: string): Promise<GoogleAccount> {
  const idColumn = provider === "google" ? users.googleId : users.appleId;
  const idField = provider === "google" ? { googleId: profile.sub } : { appleId: profile.sub };
  const invite = inviteCode ? await findInvite(db, inviteCode) : null;
  if (inviteCode && !invite) throw new AuthError("This invite link is invalid or has expired.");

  let [user] = await db.select().from(users).where(eq(idColumn, profile.sub));
  let linked = false;
  const email = profile.email ? normalizeEmail(profile.email) : "";
  if (!user && !email) throw new AuthError("Apple didn't share an email address. Sign in again and choose to share or hide your email.");
  if (!user) {
    const [byEmail] = await db.select().from(users).where(eq(users.email, email));
    if (byEmail) {
      [user] = await db
        .update(users)
        .set({ ...idField, passwordHash: "", name: byEmail.name || profile.name, emailVerifiedAt: byEmail.emailVerifiedAt ?? new Date(), updatedAt: new Date() })
        .where(eq(users.id, byEmail.id))
        .returning();
      await db.delete(sessions).where(eq(sessions.userId, byEmail.id));
      await db.delete(oauthGrants).where(eq(oauthGrants.userId, byEmail.id));
      linked = true;
    }
  }

  if (invite) await checkJoinDomain(db, invite.teamId, user?.email ?? email);

  let newTeam = false;
  const created = !user;
  if (!user) {
    [user] = await db
      .insert(users)
      .values({ id: id("usr"), email, name: profile.name.trim() || email.split("@")[0]!, passwordHash: "", ...idField, avatarKey: startingAvatar(), emailVerifiedAt: new Date(), onboardedAt: invite || (await invitedByEmail(db, email)) ? new Date() : null })
      .returning();
    if (!invite) {
      const teamId = id("team");
      await db.insert(teams).values({ id: teamId, name: `${user!.name}'s team`, trialEndsAt: trialEnd() });
      await db.insert(teamMembers).values({ teamId, userId: user!.id, role: "owner" });
      newTeam = true;
    }
  }
  if (invite) {
    await db.insert(teamMembers).values({ teamId: invite.teamId, userId: user!.id, role: invite.role, seat: seatFor(invite.role, invite.seat), rights: invite.role === "member" ? invite.rights : null }).onConflictDoNothing();
    await db.update(invites).set({ acceptedAt: new Date(), acceptedBy: user!.id, updatedAt: new Date() }).where(eq(invites.id, invite.id));
    await db.update(users).set({ onboardedAt: new Date() }).where(and(eq(users.id, user!.id), isNull(users.onboardedAt)));
  }
  const teamId = invite?.teamId ?? (await teamsOf(db, user!.id))[0]?.id;
  if (!teamId) throw new AuthError("This account is not in any team. Ask a teammate for an invite.");
  return { user: publicUser(user!), teamId, newTeam, linked, created };
}

/** Start a session for an account found by `googleAccount`. */
export async function openSession(db: Db, account: GoogleAccount, userAgent = ""): Promise<SignedIn> {
  const s = await startSession(db, account.user.id, account.teamId, userAgent);
  return { ...s, user: account.user, teamId: account.teamId, newTeam: account.newTeam };
}

const LOGIN_CODE_MINUTES = 5;
const challengeOf = (verifier: string) => createHash("sha256").update(verifier).digest("base64url");

/** A one-time code the mobile app swaps for a session (see `loginCodes`). */
export async function createLoginCode(db: Db, account: GoogleAccount, challenge: string): Promise<string> {
  const code = token();
  await db.insert(loginCodes).values({
    id: sha256(code),
    userId: account.user.id,
    teamId: account.teamId,
    challenge,
    newTeam: account.newTeam,
    expiresAt: new Date(Date.now() + LOGIN_CODE_MINUTES * 60 * 1000),
  });
  return code;
}

export async function redeemLoginCode(db: Db, code: string, verifier: string, userAgent = ""): Promise<SignedIn> {
  const [row] = await db.delete(loginCodes).where(eq(loginCodes.id, sha256(code))).returning();
  if (!row || row.expiresAt < new Date() || row.challenge !== challengeOf(verifier))
    throw new AuthError("This sign-in has expired. Try again.");
  const [user] = await db.select().from(users).where(eq(users.id, row.userId));
  if (!user) throw new AuthError("This sign-in has expired. Try again.");
  const s = await startSession(db, user.id, row.teamId, userAgent);
  return { ...s, user: publicUser(user), teamId: row.teamId, newTeam: row.newTeam };
}

// ------------------------------------------------- email links (reset / verify)

export const RESET_MINUTES = 60;
export const VERIFY_DAYS = 7;

/** A one-time link token for this user, replacing any earlier one of the same kind. */
async function issueEmailToken(db: Db, user: UserRow, kind: EmailTokenKind, ttlMs: number): Promise<string> {
  await db.delete(emailTokens).where(and(eq(emailTokens.userId, user.id), eq(emailTokens.kind, kind)));
  const t = token();
  await db.insert(emailTokens).values({ id: sha256(t), userId: user.id, kind, email: user.email, expiresAt: new Date(Date.now() + ttlMs) });
  return t;
}

/** Use up a link token. Returns its user, or throws when it is unknown, used, expired or for an old address. */
async function redeemEmailToken(db: Db, t: string, kind: EmailTokenKind): Promise<UserRow> {
  const expired = kind === "reset" ? "This reset link is invalid or has expired. Ask for a new one." : "This verification link is invalid or has expired.";
  if (!t) throw new AuthError(expired);
  const [row] = await db.delete(emailTokens).where(and(eq(emailTokens.id, sha256(t)), eq(emailTokens.kind, kind))).returning();
  if (!row || row.expiresAt < new Date()) throw new AuthError(expired);
  const [user] = await db.select().from(users).where(eq(users.id, row.userId));
  if (!user || user.email !== row.email) throw new AuthError(expired);
  return user;
}

/**
 * Start a password reset. Returns who to email and the link token, or null
 * when no account has this email (the caller must answer the same either way).
 * Google-only accounts can set a password this way too.
 */
export async function requestPasswordReset(db: Db, emailRaw: string): Promise<{ user: PublicUser; token: string } | null> {
  const [user] = await db.select().from(users).where(eq(users.email, normalizeEmail(emailRaw)));
  if (!user) return null;
  return { user: publicUser(user), token: await issueEmailToken(db, user, "reset", RESET_MINUTES * 60 * 1000) };
}

/** Who a reset link is for, so the page can greet them (does not use the link up). */
export async function peekPasswordReset(db: Db, t: string): Promise<{ email: string; name: string } | null> {
  const [row] = await db
    .select({ email: users.email, name: users.name, tokenEmail: emailTokens.email })
    .from(emailTokens)
    .innerJoin(users, eq(users.id, emailTokens.userId))
    .where(and(eq(emailTokens.id, sha256(t)), eq(emailTokens.kind, "reset"), gt(emailTokens.expiresAt, new Date())));
  if (!row || row.email !== row.tokenEmail) return null;
  return { email: row.email, name: row.name };
}

/**
 * Finish a password reset: set the new password, sign out every session,
 * and start a new one. The link proves the inbox, so the email counts as verified.
 */
export async function resetPassword(db: Db, t: string, password: string, userAgent = ""): Promise<SignedIn> {
  const user = await redeemEmailToken(db, t, "reset");
  const [updated] = await db
    .update(users)
    .set({ passwordHash: await hashPassword(password), emailVerifiedAt: user.emailVerifiedAt ?? new Date(), updatedAt: new Date() })
    .where(eq(users.id, user.id))
    .returning();
  await db.delete(sessions).where(eq(sessions.userId, user.id));
  // Whoever had the old password may have connected an agent with it.
  await db.delete(oauthGrants).where(eq(oauthGrants.userId, user.id));
  await db.delete(emailTokens).where(eq(emailTokens.userId, user.id));
  const [first] = await teamsOf(db, user.id);
  if (!first) throw new AuthError("This account is not in any team. Ask a teammate for an invite.");
  const s = await startSession(db, user.id, first.id, userAgent);
  return { ...s, user: publicUser(updated!), teamId: first.id, newTeam: false };
}

/** A verification link token for a user, or null when they are already verified. */
export async function requestEmailVerification(db: Db, userId: string): Promise<{ user: PublicUser; token: string } | null> {
  const [user] = await db.select().from(users).where(eq(users.id, userId));
  if (!user || user.emailVerifiedAt) return null;
  return { user: publicUser(user), token: await issueEmailToken(db, user, "verify", VERIFY_DAYS * DAY) };
}

export async function verifyEmail(db: Db, t: string): Promise<PublicUser> {
  const user = await redeemEmailToken(db, t, "verify");
  const [updated] = await db
    .update(users)
    .set({ emailVerifiedAt: user.emailVerifiedAt ?? new Date(), updatedAt: new Date() })
    .where(eq(users.id, user.id))
    .returning();
  return publicUser(updated!);
}

// --------------------------------------------------------------- security

export interface SessionSummary {
  /** A short public id (the start of the stored hash; the token can't be worked out from it). */
  id: string;
  userAgent: string;
  ip: string;
  location: string;
  lastSeenAt: Date;
  createdAt: Date;
  current: boolean;
}

const SESSION_ID_LEN = 16;

/** Note where a session was used from, at most every five minutes (or when the address changes). */
export async function touchSession(db: Db, sessionToken: string, where: { ip: string; location: string }) {
  const sid = sha256(sessionToken);
  await db
    .update(sessions)
    .set({ ip: where.ip.slice(0, 64), location: where.location.slice(0, 120), lastSeenAt: new Date() })
    .where(and(eq(sessions.id, sid), or(lt(sessions.lastSeenAt, new Date(Date.now() - 5 * 60 * 1000)), ne(sessions.ip, where.ip.slice(0, 64)))));
}

/** A person's signed-in sessions, newest first. */
export async function listSessions(db: Db, userId: string, currentToken: string): Promise<SessionSummary[]> {
  const mine = sha256(currentToken);
  const rows = await db.select().from(sessions).where(and(eq(sessions.userId, userId), gt(sessions.expiresAt, new Date()))).orderBy(desc(sessions.lastSeenAt));
  return rows.map((r) => ({ id: r.id.slice(0, SESSION_ID_LEN), userAgent: r.userAgent, ip: r.ip, location: r.location, lastSeenAt: r.lastSeenAt, createdAt: r.createdAt, current: r.id === mine }));
}

/** Sign out one of a person's sessions (by its short id), or every other one with "others". */
export async function endSessions(db: Db, userId: string, currentToken: string, which: string): Promise<number> {
  const mine = sha256(currentToken);
  const rows = await db.select({ id: sessions.id }).from(sessions).where(eq(sessions.userId, userId));
  const ids = rows.map((r) => r.id).filter((id) => id !== mine && (which === "others" || id.slice(0, SESSION_ID_LEN) === which));
  if (ids.length) await db.delete(sessions).where(and(eq(sessions.userId, userId), inArray(sessions.id, ids)));
  return ids.length;
}

/**
 * Change (or, for a Google or Apple account, set) the password. Every other
 * session is signed out.
 */
export async function changePassword(db: Db, userId: string, currentToken: string, current: string | undefined, next: string): Promise<void> {
  const [user] = await db.select().from(users).where(eq(users.id, userId));
  if (!user) throw new AuthError("No such account");
  if (user.passwordHash && !(current && (await verifyPassword(current, user.passwordHash)))) throw new AuthError("Your current password isn't right.");
  await db.update(users).set({ passwordHash: await hashPassword(next), updatedAt: new Date() }).where(eq(users.id, userId));
  await endSessions(db, userId, currentToken, "others");
}

// --------------------------------------------------------------- profile

/** Change the name shown to teammates. */
export async function updateProfile(db: Db, userId: string, patch: { name: string }): Promise<PublicUser> {
  const [u] = await db.update(users).set({ name: patch.name.trim().slice(0, 100), updatedAt: new Date() }).where(eq(users.id, userId)).returning();
  if (!u) throw new AuthError("No such account");
  return publicUser(u);
}

/**
 * Move the account to another email address. Accounts with a password must
 * give it. The new address starts unverified (a link is emailed), and any
 * links sent to the old address stop working.
 */
export async function changeEmail(db: Db, userId: string, emailRaw: string, password?: string): Promise<{ user: PublicUser; previous: string }> {
  const email = normalizeEmail(emailRaw);
  const [user] = await db.select().from(users).where(eq(users.id, userId));
  if (!user) throw new AuthError("No such account");
  if (email === user.email) return { user: publicUser(user), previous: user.email };
  if (user.passwordHash && !(password && (await verifyPassword(password, user.passwordHash)))) throw new AuthError("That password isn't right.");
  const [taken] = await db.select({ id: users.id }).from(users).where(eq(users.email, email));
  if (taken) throw new ForbiddenError("Another account already uses that email.");
  const [u] = await db.update(users).set({ email, emailVerifiedAt: null, updatedAt: new Date() }).where(eq(users.id, userId)).returning();
  await db.delete(emailTokens).where(eq(emailTokens.userId, userId));
  return { user: publicUser(u!), previous: user.email };
}

/** Set (or clear, with null) the profile picture. Returns the previous file's key so the caller can delete it. */
export async function setAvatar(db: Db, userId: string, key: string | null): Promise<{ user: PublicUser; previous: string | null }> {
  const [before] = await db.select({ key: users.avatarKey }).from(users).where(eq(users.id, userId));
  const [u] = await db.update(users).set({ avatarKey: key, updatedAt: new Date() }).where(eq(users.id, userId)).returning();
  if (!u) throw new AuthError("No such account");
  return { user: publicUser(u), previous: before?.key ?? null };
}

/** A user's picture key, when `viewerId` may see it: themselves, or someone in a team with them. */
export async function avatarKeyFor(db: Db, viewerId: string, userId: string): Promise<string | null> {
  const [u] = await db.select({ key: users.avatarKey }).from(users).where(eq(users.id, userId));
  if (!u?.key) return null;
  if (viewerId === userId) return u.key;
  const mine = new Set((await teamsOf(db, viewerId)).map((t) => t.id));
  const theirs = await teamsOf(db, userId);
  return theirs.some((t) => mine.has(t.id)) ? u.key : null;
}

// ------------------------------------------------------------------ team

export async function listMembers(db: Db, teamId: string) {
  return db
    .select({
      id: users.id,
      email: users.email,
      name: users.name,
      avatarKey: users.avatarKey,
      role: teamMembers.role,
      seat: teamMembers.seat,
      storedRights: teamMembers.rights,
      seatRequestedAt: teamMembers.seatRequestedAt,
      joinedAt: teamMembers.createdAt,
      // Last use of any of their sessions (signing out everywhere forgets it).
      lastActiveAt: sql<string | null>`(select max(${sessions.lastSeenAt}) from ${sessions} where ${sessions.userId} = ${users.id})`,
    })
    .from(teamMembers)
    .innerJoin(users, eq(users.id, teamMembers.userId))
    .where(eq(teamMembers.teamId, teamId))
    .orderBy(asc(users.name), asc(users.email))
    .then((rows) =>
      rows.map(({ avatarKey, lastActiveAt, storedRights, ...m }) => {
        const rights = rightsOf(m.role, seatFor(m.role, m.seat), storedRights);
        return { ...m, rights, seatType: seatTypeOf(rights), lastActiveAt: lastActiveAt ? new Date(lastActiveAt).toISOString() : null, avatar: avatarVersion(avatarKey) };
      }),
    );
}

export async function renameTeam(db: Db, teamId: string, name: string) {
  const [row] = await db.update(teams).set({ name, updatedAt: new Date() }).where(eq(teams.id, teamId)).returning();
  return row!;
}

/** A team's logo key in media storage, or null. */
export async function teamLogoKey(db: Db, teamId: string): Promise<string | null> {
  const [row] = await db.select({ logoKey: teams.logoKey }).from(teams).where(eq(teams.id, teamId));
  return row?.logoKey ?? null;
}
/** Set or clear the team's logo; returns the key it replaced, to delete from storage. */
export async function setTeamLogo(db: Db, teamId: string, key: string | null): Promise<string | null> {
  const previous = await teamLogoKey(db, teamId);
  await db.update(teams).set({ logoKey: key, updatedAt: new Date() }).where(eq(teams.id, teamId));
  return previous;
}

/** A team's preferences (cable ID pattern…); {} for a team that set none. */
export async function getTeamSettings(db: Db, teamId: string): Promise<TeamSettings> {
  const [row] = await db.select({ settings: teams.settings }).from(teams).where(eq(teams.id, teamId));
  return row?.settings ?? {};
}

/** Change some of a team's preferences. A field set to null goes back to the default. */
export async function updateTeamSettings(db: Db, teamId: string, patch: { [K in keyof TeamSettings]?: TeamSettings[K] | null }): Promise<TeamSettings> {
  const next: Record<string, unknown> = { ...(await getTeamSettings(db, teamId)) };
  for (const [k, v] of Object.entries(patch)) {
    if (v === null || v === undefined || v === "") delete next[k];
    else next[k] = v;
  }
  const [row] = await db.update(teams).set({ settings: next as TeamSettings, updatedAt: new Date() }).where(eq(teams.id, teamId)).returning();
  return row?.settings ?? {};
}

async function owners(db: Db, teamId: string) {
  return db.select().from(teamMembers).where(and(eq(teamMembers.teamId, teamId), eq(teamMembers.role, "owner")));
}

export async function setMemberRole(db: Db, teamId: string, userId: string, role: TeamRole) {
  const os = await owners(db, teamId);
  if (role !== "owner" && os.length === 1 && os[0]!.userId === userId) throw new ForbiddenError("A team needs at least one owner.");
  // Owners and admins always have an editor seat.
  const [row] = await db
    .update(teamMembers)
    .set({ role, ...(role !== "member" ? { seat: "editor" as const, rights: null, seatRequestedAt: null } : {}), updatedAt: new Date() })
    .where(and(eq(teamMembers.teamId, teamId), eq(teamMembers.userId, userId)))
    .returning();
  if (!row) throw new ForbiddenError("Not a member of this team");
  return row;
}

/** One member's seat in a team, or null when they aren't in it. */
export async function memberSeat(db: Db, teamId: string, userId: string): Promise<{ role: TeamRole; seat: TeamSeat; seatRequestedAt: Date | null } | null> {
  const [m] = await db
    .select({ role: teamMembers.role, seat: teamMembers.seat, seatRequestedAt: teamMembers.seatRequestedAt })
    .from(teamMembers)
    .where(and(eq(teamMembers.teamId, teamId), eq(teamMembers.userId, userId)));
  return m ? { ...m, seat: seatFor(m.role, m.seat) } : null;
}

/** Gives a member an editor or a viewer seat (and closes any seat request). Owners and admins keep an editor seat. */
export async function setMemberSeat(db: Db, teamId: string, userId: string, seat: TeamSeat) {
  const m = await memberSeat(db, teamId, userId);
  if (!m) throw new ForbiddenError("Not a member of this team");
  if (seat === "viewer" && m.role !== "member") throw new ForbiddenError("Owners and admins always have an editor seat. Make them a member first.");
  const [row] = await db
    .update(teamMembers)
    .set({ seat, rights: null, seatRequestedAt: null, updatedAt: new Date() })
    .where(and(eq(teamMembers.teamId, teamId), eq(teamMembers.userId, userId)))
    .returning();
  return row!;
}

/**
 * Rights as stored: null for the two seat types that are plain seats (Design =
 * editor, Viewer = viewer), so older apps and the seat column agree.
 */
export function storedRights(rights: SeatRights): SeatRights | null {
  const t = seatTypeOf(rights);
  return t === "design" || t === "viewer" ? null : rights;
}
/** The seat that goes with these rights: any right to edit takes a (paid) editor seat. */
export const seatForRights = (rights: SeatRights): TeamSeat => (isPaidRights(rights) ? "editor" : "viewer");

/** Give a member a seat type (or custom rights). The seat follows: editor when they may edit anything. */
export async function setMemberRights(db: Db, teamId: string, userId: string, rights: SeatRights) {
  const m = await memberSeat(db, teamId, userId);
  if (!m) throw new ForbiddenError("Not a member of this team");
  if (m.role !== "member") throw new ForbiddenError("Owners and admins can always edit everything. Make them a member first.");
  const seat = seatForRights(rights);
  const [row] = await db
    .update(teamMembers)
    .set({ seat, rights: storedRights(rights), ...(seat === "editor" ? { seatRequestedAt: null } : {}), updatedAt: new Date() })
    .where(and(eq(teamMembers.teamId, teamId), eq(teamMembers.userId, userId)))
    .returning();
  return row!;
}

/** A viewer asks the team's admins for an editor seat (asked = false withdraws or declines it). */
export async function setSeatRequest(db: Db, teamId: string, userId: string, asked: boolean) {
  await db
    .update(teamMembers)
    .set({ seatRequestedAt: asked ? new Date() : null, updatedAt: new Date() })
    .where(and(eq(teamMembers.teamId, teamId), eq(teamMembers.userId, userId), eq(teamMembers.seat, "viewer")));
}

export async function removeMember(db: Db, teamId: string, userId: string) {
  const os = await owners(db, teamId);
  if (os.length === 1 && os[0]!.userId === userId) throw new ForbiddenError("A team needs at least one owner.");
  await db.delete(teamMembers).where(and(eq(teamMembers.teamId, teamId), eq(teamMembers.userId, userId)));
  await db.delete(sessions).where(and(eq(sessions.teamId, teamId), eq(sessions.userId, userId)));
  await db.delete(oauthGrants).where(and(eq(oauthGrants.teamId, teamId), eq(oauthGrants.userId, userId)));
}

export async function createInvite(db: Db, teamId: string, createdBy: string, opts: { role?: TeamRole; seat?: TeamSeat; rights?: SeatRights; email?: string } = {}) {
  const member = (opts.role ?? "member") === "member";
  const code = token();
  const [row] = await db
    .insert(invites)
    .values({
      id: id("inv"),
      teamId,
      codeHash: sha256(code),
      role: opts.role ?? "member",
      seat: member && opts.rights ? seatForRights(opts.rights) : seatFor(opts.role ?? "member", opts.seat ?? "editor"),
      rights: member && opts.rights ? storedRights(opts.rights) : null,
      email: opts.email ? normalizeEmail(opts.email) : "",
      createdBy,
      expiresAt: new Date(Date.now() + INVITE_DAYS * DAY),
    })
    .returning();
  const { codeHash: _h, ...invite } = row!;
  return { invite, code };
}

export async function listInvites(db: Db, teamId: string) {
  const rows = await db
    .select()
    .from(invites)
    .where(and(eq(invites.teamId, teamId), isNull(invites.acceptedAt), gt(invites.expiresAt, new Date())))
    .orderBy(asc(invites.createdAt));
  return rows.map(({ codeHash: _h, ...r }) => r);
}

export async function revokeInvite(db: Db, teamId: string, inviteId: string) {
  await db.delete(invites).where(and(eq(invites.teamId, teamId), eq(invites.id, inviteId)));
}

/**
 * Someone invited this email address: a teammate's pending team invite
 * addressed to it, or a project shared with it. Such people skip onboarding
 * even when they sign up without the invite link (e.g. from a "shared a
 * project with you" email, which has no team invite code).
 */
async function invitedByEmail(db: Db, email: string): Promise<boolean> {
  const [shared] = await db.select({ p: projectMembers.projectId }).from(projectMembers).where(eq(projectMembers.email, email)).limit(1);
  if (shared) return true;
  const [team] = await db
    .select({ id: invites.id })
    .from(invites)
    .where(and(eq(invites.email, email), isNull(invites.acceptedAt), gt(invites.expiresAt, new Date())))
    .limit(1);
  return !!team;
}

/**
 * A team can limit who joins to emails at its own domains (Team > Security).
 * Throws when this email may not join the team the invite is for.
 */
export async function checkJoinDomain(db: Db, teamId: string, email: string) {
  const [t] = await db.select({ name: teams.name, settings: teams.settings }).from(teams).where(eq(teams.id, teamId));
  const domains = t?.settings.allowedDomains;
  if (!domainAllowed(domains, email))
    throw new ForbiddenError(`${t!.name} only lets people with ${domains!.map((d) => `@${d}`).join(" or ")} email addresses join. Ask its admin to invite an address there.`);
}

async function findInvite(db: Db, code: string) {
  const [row] = await db
    .select()
    .from(invites)
    .where(and(eq(invites.codeHash, sha256(code)), isNull(invites.acceptedAt), gt(invites.expiresAt, new Date())));
  return row ?? null;
}

/** What an invite link is for, so the sign-up page can say "Join <team>". */
export async function describeInvite(db: Db, code: string) {
  const inv = await findInvite(db, code);
  if (!inv) return null;
  const [team] = await db.select().from(teams).where(eq(teams.id, inv.teamId));
  return { teamName: team?.name ?? "", email: inv.email, role: inv.role, seat: seatFor(inv.role, inv.seat) };
}

/** A signed-in user accepts an invite to another team; the session moves to it. */
export async function acceptInvite(db: Db, sessionToken: string, userId: string, code: string): Promise<string> {
  const inv = await findInvite(db, code);
  if (!inv) throw new AuthError("This invite link is invalid or has expired.");
  const [me] = await db.select({ email: users.email }).from(users).where(eq(users.id, userId));
  const already = await db.select({ u: teamMembers.userId }).from(teamMembers).where(and(eq(teamMembers.teamId, inv.teamId), eq(teamMembers.userId, userId)));
  if (!already.length) await checkJoinDomain(db, inv.teamId, me?.email ?? "");
  await db.insert(teamMembers).values({ teamId: inv.teamId, userId, role: inv.role, seat: seatFor(inv.role, inv.seat), rights: inv.role === "member" ? inv.rights : null }).onConflictDoNothing();
  await db.update(invites).set({ acceptedAt: new Date(), acceptedBy: userId, updatedAt: new Date() }).where(eq(invites.id, inv.id));
  // Joining a teammate's team counts as onboarded (no questions for invited people).
  await db.update(users).set({ onboardedAt: new Date() }).where(and(eq(users.id, userId), isNull(users.onboardedAt)));
  await switchTeam(db, sessionToken, userId, inv.teamId);
  return inv.teamId;
}

// ---------------------------------------------------------------- access

/** The team that owns a project, room or option (null when it doesn't exist or has no team). */
export async function teamOfProject(db: Db, projectId: string): Promise<string | null> {
  const [r] = await db.select({ t: projects.teamId }).from(projects).where(eq(projects.id, projectId));
  return r?.t ?? null;
}
export async function teamOfRoom(db: Db, roomId: string): Promise<string | null> {
  const [r] = await db
    .select({ t: projects.teamId })
    .from(rooms)
    .innerJoin(projects, eq(projects.id, rooms.projectId))
    .where(eq(rooms.id, roomId));
  return r?.t ?? null;
}
export async function teamOfOption(db: Db, optionId: string): Promise<string | null> {
  const [r] = await db
    .select({ t: projects.teamId })
    .from(roomOptions)
    .innerJoin(rooms, eq(rooms.id, roomOptions.roomId))
    .innerJoin(projects, eq(projects.id, rooms.projectId))
    .where(eq(roomOptions.id, optionId));
  return r?.t ?? null;
}
