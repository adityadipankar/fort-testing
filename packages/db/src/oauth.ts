import { createHash, randomBytes, randomUUID } from "node:crypto";
import { and, desc, eq, gt, isNotNull, isNull, lt, ne, notExists } from "drizzle-orm";
import type { Db } from "./client";
import { NotFoundError } from "./repo";
import type { Viewer } from "./sharing";
import { oauthClients, oauthGrants, oauthTokens, teamMembers, teams, users } from "./schema";

/**
 * "Sign in with Rigg": what the OAuth endpoints (apps/api/src/oauth.ts) store.
 * A grant is one person letting one app into one team as them, to read or
 * (scope "write") also to add flowmaps. It has a
 * one-time code, then short-lived access tokens and single-use refresh tokens.
 */

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
export const OAUTH_CODE_MS = 5 * MINUTE;
export const OAUTH_ACCESS_MS = 60 * MINUTE;
/** An app that hasn't been used for this long has to be connected again. */
export const OAUTH_REFRESH_MS = 90 * DAY;
/** An app that never got our answer may send the same refresh token again within this time. */
export const OAUTH_REFRESH_GRACE_MS = 2 * MINUTE;
/** Registered apps nobody is connected to are forgotten after this long. */
const CLIENT_IDLE_MS = 180 * DAY;

const PREFIX = { code: "riggac_", access: "riggat_", refresh: "riggrt_" } as const;
type TokenKind = keyof typeof PREFIX;
type Tx = Pick<Db, "insert" | "update" | "delete" | "select">;

const id = (prefix: string) => `${prefix}_${randomUUID().replace(/-/g, "").slice(0, 20)}`;
const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");

/** A code or refresh token that doesn't work (any more): OAuth's `invalid_grant`. */
export class OAuthGrantError extends Error {}

export type OAuthClient = typeof oauthClients.$inferSelect;

export async function registerOAuthClient(db: Db, c: { name: string; redirectUris: string[]; issuer: string }): Promise<OAuthClient> {
  const [row] = await db.insert(oauthClients).values({ id: id("app"), ...c }).returning();
  return row!;
}

export async function getOAuthClient(db: Db, clientId: string): Promise<OAuthClient | null> {
  const [row] = await db.select().from(oauthClients).where(eq(oauthClients.id, clientId));
  return row ?? null;
}

async function mint(db: Tx, grantId: string, kind: TokenKind, ms: number): Promise<string> {
  const token = `${PREFIX[kind]}${randomBytes(32).toString("base64url")}`;
  await db.insert(oauthTokens).values({ hash: sha256(token), grantId, kind, expiresAt: new Date(Date.now() + ms) });
  return token;
}

/** The person said yes: the code the app exchanges for tokens. The caller checks they are in the team. */
export async function createOAuthGrant(
  db: Db,
  g: { clientId: string; userId: string; teamId: string; appName: string; scope: string; redirectUri: string; codeChallenge: string },
): Promise<string> {
  return db.transaction(async (tx) => {
    const [row] = await tx.insert(oauthGrants).values({ id: id("grant"), ...g }).returning({ id: oauthGrants.id });
    await tx.update(oauthClients).set({ lastUsedAt: new Date() }).where(eq(oauthClients.id, g.clientId));
    return mint(tx, row!.id, "code", OAUTH_CODE_MS);
  });
}

export interface OAuthTokens {
  accessToken: string;
  refreshToken: string;
  /** Seconds the access token works for. */
  expiresIn: number;
  scope: string;
}

const issue = async (tx: Tx, grant: { id: string; scope: string }): Promise<OAuthTokens> => ({
  accessToken: await mint(tx, grant.id, "access", OAUTH_ACCESS_MS),
  refreshToken: await mint(tx, grant.id, "refresh", OAUTH_REFRESH_MS),
  expiresIn: OAUTH_ACCESS_MS / 1000,
  scope: grant.scope,
});

async function tokenRow(db: Db, token: string, kind: TokenKind, clientId: string) {
  const [row] = token.startsWith(PREFIX[kind])
    ? await db
        .select({ t: oauthTokens, g: oauthGrants })
        .from(oauthTokens)
        .innerJoin(oauthGrants, eq(oauthGrants.id, oauthTokens.grantId))
        .where(and(eq(oauthTokens.hash, sha256(token)), eq(oauthTokens.kind, kind), eq(oauthGrants.clientId, clientId)))
    : [];
  return row ?? null;
}

export interface ConnectedGrant {
  id: string;
  teamId: string;
  appName: string;
  user: { id: string; name: string; email: string };
}

/** Swap a code for tokens, once. A code used twice may have been stolen, so that ends the connection. */
export async function exchangeOAuthCode(
  db: Db,
  q: { code: string; clientId: string; redirectUri: string; verifier: string },
): Promise<{ tokens: OAuthTokens; grant: ConnectedGrant }> {
  const row = await tokenRow(db, q.code, "code", q.clientId);
  const bad = "This code is invalid or has expired.";
  if (!row) throw new OAuthGrantError(bad);
  if (row.g.redirectUri !== q.redirectUri) throw new OAuthGrantError("redirect_uri doesn't match the one the code was made for.");
  if (createHash("sha256").update(q.verifier).digest("base64url") !== row.g.codeChallenge) throw new OAuthGrantError("code_verifier doesn't match.");
  if (!row.t.usedAt && row.t.expiresAt.getTime() < Date.now()) throw new OAuthGrantError(bad);
  const [user] = await db.select({ id: users.id, name: users.name, email: users.email }).from(users).where(eq(users.id, row.g.userId));
  const tokens = await db.transaction(async (tx) => {
    const [first] = await tx
      .update(oauthTokens)
      .set({ usedAt: new Date() })
      .where(and(eq(oauthTokens.hash, row.t.hash), isNull(oauthTokens.usedAt)))
      .returning({ hash: oauthTokens.hash });
    if (!first) return null;
    // Connecting the same app again replaces the old connection.
    await tx
      .delete(oauthGrants)
      .where(and(eq(oauthGrants.clientId, q.clientId), eq(oauthGrants.userId, row.g.userId), eq(oauthGrants.teamId, row.g.teamId), isNotNull(oauthGrants.connectedAt), ne(oauthGrants.id, row.g.id)));
    await tx.update(oauthGrants).set({ connectedAt: new Date() }).where(eq(oauthGrants.id, row.g.id));
    return issue(tx, row.g);
  });
  if (!tokens || !user) {
    await db.delete(oauthGrants).where(eq(oauthGrants.id, row.g.id));
    throw new OAuthGrantError(bad);
  }
  return { tokens, grant: { id: row.g.id, teamId: row.g.teamId, appName: row.g.appName, user } };
}

/**
 * Swap a refresh token for new tokens. Each works once, apart from a short
 * grace for an app that lost our answer; later reuse ends the connection.
 */
export async function refreshOAuthTokens(db: Db, q: { refreshToken: string; clientId: string }): Promise<OAuthTokens> {
  const row = await tokenRow(db, q.refreshToken, "refresh", q.clientId);
  const bad = "This refresh token is invalid or has expired. Sign in again.";
  if (!row || row.t.expiresAt.getTime() < Date.now()) throw new OAuthGrantError(bad);
  if (row.t.usedAt && Date.now() - row.t.usedAt.getTime() > OAUTH_REFRESH_GRACE_MS) {
    await db.delete(oauthGrants).where(eq(oauthGrants.id, row.g.id));
    throw new OAuthGrantError(bad);
  }
  return db.transaction(async (tx) => {
    // The first use sets the time, so repeats can't stretch the grace.
    await tx.update(oauthTokens).set({ usedAt: new Date() }).where(and(eq(oauthTokens.hash, row.t.hash), isNull(oauthTokens.usedAt)));
    return issue(tx, row.g);
  });
}

export interface AgentSession {
  grantId: string;
  teamId: string;
  viewer: Viewer & { name: string };
  /** The app's name, checked for the hosted ones ("Claude"). */
  appName: string;
  /** The person let it add flowmaps, not only read. */
  canWrite: boolean;
}

/** Who an access token works as, and in which team. Null when it doesn't work, or they left the team. */
export async function agentOfToken(db: Db, token: string): Promise<AgentSession | null> {
  if (!token.startsWith(PREFIX.access) || token.length > 200) return null;
  const [row] = await db
    .select({ g: oauthGrants, name: users.name, email: users.email, verified: users.emailVerifiedAt })
    .from(oauthTokens)
    .innerJoin(oauthGrants, eq(oauthGrants.id, oauthTokens.grantId))
    .innerJoin(users, eq(users.id, oauthGrants.userId))
    .innerJoin(teamMembers, and(eq(teamMembers.userId, oauthGrants.userId), eq(teamMembers.teamId, oauthGrants.teamId)))
    .where(and(eq(oauthTokens.hash, sha256(token)), eq(oauthTokens.kind, "access"), gt(oauthTokens.expiresAt, new Date())));
  if (!row) return null;
  if (!row.g.lastUsedAt || Date.now() - row.g.lastUsedAt.getTime() > MINUTE)
    await db.update(oauthGrants).set({ lastUsedAt: new Date() }).where(eq(oauthGrants.id, row.g.id));
  return { grantId: row.g.id, teamId: row.g.teamId, viewer: { id: row.g.userId, name: row.name, email: row.email, emailVerified: !!row.verified }, appName: row.g.appName, canWrite: row.g.scope.split(" ").includes("write") };
}

/** The app gives up a token (RFC 7009): that ends the connection. */
export async function revokeOAuthToken(db: Db, token: string, clientId: string): Promise<void> {
  const row = (await tokenRow(db, token, "refresh", clientId)) ?? (await tokenRow(db, token, "access", clientId));
  if (row) await db.delete(oauthGrants).where(eq(oauthGrants.id, row.g.id));
}

export interface ConnectedAgent {
  id: string;
  name: string;
  team: { id: string; name: string };
  connectedAt: string;
  lastUsedAt: string | null;
}

/** The apps a person has connected, in any of their teams, newest first. */
export async function listConnectedAgents(db: Db, userId: string): Promise<ConnectedAgent[]> {
  const rows = await db
    .select({ g: oauthGrants, teamName: teams.name })
    .from(oauthGrants)
    .innerJoin(teams, eq(teams.id, oauthGrants.teamId))
    .where(and(eq(oauthGrants.userId, userId), isNotNull(oauthGrants.connectedAt)))
    .orderBy(desc(oauthGrants.connectedAt));
  return rows.map(({ g, teamName }) => ({
    id: g.id,
    name: g.appName,
    team: { id: g.teamId, name: teamName },
    connectedAt: g.connectedAt!.toISOString(),
    lastUsedAt: g.lastUsedAt?.toISOString() ?? null,
  }));
}

export async function disconnectAgent(db: Db, userId: string, grantId: string): Promise<{ id: string; name: string; teamId: string }> {
  const [g] = await db
    .delete(oauthGrants)
    .where(and(eq(oauthGrants.id, grantId), eq(oauthGrants.userId, userId)))
    .returning();
  if (!g) throw new NotFoundError("That agent isn't connected any more.");
  return { id: g.id, name: g.appName, teamId: g.teamId };
}

/** Daily clean-up: expired tokens, connections with none left, and apps nobody uses. */
export async function pruneOAuth(db: Db, now = new Date()): Promise<void> {
  await db.delete(oauthTokens).where(lt(oauthTokens.expiresAt, now));
  await db.delete(oauthGrants).where(notExists(db.select().from(oauthTokens).where(eq(oauthTokens.grantId, oauthGrants.id))));
  await db
    .delete(oauthClients)
    .where(and(lt(oauthClients.lastUsedAt, new Date(now.getTime() - CLIENT_IDLE_MS)), notExists(db.select().from(oauthGrants).where(eq(oauthGrants.clientId, oauthClients.id)))));
}
