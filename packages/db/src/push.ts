import { createHash } from "node:crypto";
import { and, eq, inArray } from "drizzle-orm";
import type { Db } from "./client";
import { pushDevices } from "./schema";

export interface PushDevice {
  token: string;
  userId: string;
  platform: "ios" | "android";
  sandbox: boolean;
}

const sessionKey = (sessionToken: string) => createHash("sha256").update(sessionToken).digest("hex");

/**
 * A phone allowed notifications: keep its token for this person and session.
 * The same phone signing in as someone else moves the token to them.
 */
export async function savePushDevice(db: Db, input: { token: string; userId: string; sessionToken: string; platform: "ios" | "android"; sandbox?: boolean }) {
  const row = { token: input.token, userId: input.userId, sessionId: sessionKey(input.sessionToken), platform: input.platform, sandbox: !!input.sandbox };
  await db
    .insert(pushDevices)
    .values(row)
    .onConflictDoUpdate({ target: pushDevices.token, set: { userId: row.userId, sessionId: row.sessionId, platform: row.platform, sandbox: row.sandbox, updatedAt: new Date() } });
}

/** The phone turned notifications off or is signing out. Only its own person can remove it. */
export async function removePushDevice(db: Db, userId: string, token: string) {
  await db.delete(pushDevices).where(and(eq(pushDevices.token, token), eq(pushDevices.userId, userId)));
}

/** Tokens Apple or Google said are no longer valid (app removed, notifications reset). */
export async function dropPushTokens(db: Db, tokens: string[]) {
  if (tokens.length) await db.delete(pushDevices).where(inArray(pushDevices.token, tokens));
}

/** Every phone of these people. */
export async function pushDevicesOf(db: Db, userIds: string[]): Promise<PushDevice[]> {
  if (!userIds.length) return [];
  return db.select({ token: pushDevices.token, userId: pushDevices.userId, platform: pushDevices.platform, sandbox: pushDevices.sandbox }).from(pushDevices).where(inArray(pushDevices.userId, [...new Set(userIds)]));
}
