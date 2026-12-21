import { randomUUID } from "node:crypto";
import { and, eq, inArray } from "drizzle-orm";
import type { Db } from "./client";
import { accountingConnections, accountingSyncs, invoices, type AccountingProvider, type AccountingSettings } from "./schema";

/**
 * A team's QuickBooks Online / Xero connections, and where each invoice
 * landed there. Tokens arrive here already encrypted (the API holds the key).
 */

export type AccountingConnectionRow = typeof accountingConnections.$inferSelect;
export type AccountingSyncRow = typeof accountingSyncs.$inferSelect;
export type { AccountingProvider, AccountingSettings };

export async function getAccountingConnection(db: Db, teamId: string, provider: AccountingProvider): Promise<AccountingConnectionRow | null> {
  const [row] = await db
    .select()
    .from(accountingConnections)
    .where(and(eq(accountingConnections.teamId, teamId), eq(accountingConnections.provider, provider)));
  return row ?? null;
}

export async function listAccountingConnections(db: Db, teamId: string): Promise<AccountingConnectionRow[]> {
  return db.select().from(accountingConnections).where(eq(accountingConnections.teamId, teamId));
}

export interface SaveConnectionInput {
  teamId: string;
  provider: AccountingProvider;
  tenantId: string;
  tenantName: string;
  meta: AccountingConnectionRow["meta"];
  accessToken: string;
  refreshToken: string;
  accessExpiresAt: Date;
  by: { id: string; name: string };
}

/** Connect (or reconnect) a team to a company. Keeps the team's settings when it's the same company. */
export async function saveAccountingConnection(db: Db, input: SaveConnectionInput): Promise<AccountingConnectionRow> {
  const before = await getAccountingConnection(db, input.teamId, input.provider);
  const values = {
    tenantId: input.tenantId,
    tenantName: input.tenantName,
    meta: input.meta,
    accessToken: input.accessToken,
    refreshToken: input.refreshToken,
    accessExpiresAt: input.accessExpiresAt,
    brokenAt: null,
    connectedBy: input.by.id,
    connectedByName: input.by.name,
    updatedAt: new Date(),
  };
  if (before) {
    const [row] = await db
      .update(accountingConnections)
      .set({ ...values, settings: before.tenantId === input.tenantId ? before.settings : {} })
      .where(eq(accountingConnections.id, before.id))
      .returning();
    return row!;
  }
  const [row] = await db
    .insert(accountingConnections)
    .values({ id: `acc_${randomUUID().replace(/-/g, "").slice(0, 20)}`, teamId: input.teamId, provider: input.provider, ...values })
    .returning();
  return row!;
}

export async function updateAccountingTokens(db: Db, id: string, t: { accessToken: string; refreshToken: string; accessExpiresAt: Date }): Promise<void> {
  await db.update(accountingConnections).set({ ...t, updatedAt: new Date() }).where(eq(accountingConnections.id, id));
}

export async function markAccountingBroken(db: Db, id: string): Promise<void> {
  await db.update(accountingConnections).set({ brokenAt: new Date(), updatedAt: new Date() }).where(eq(accountingConnections.id, id));
}

export async function updateAccountingSettings(db: Db, id: string, settings: AccountingSettings): Promise<AccountingConnectionRow> {
  const [row] = await db.update(accountingConnections).set({ settings, updatedAt: new Date() }).where(eq(accountingConnections.id, id)).returning();
  return row!;
}

export async function deleteAccountingConnection(db: Db, id: string): Promise<void> {
  await db.delete(accountingConnections).where(eq(accountingConnections.id, id));
}

/** Sync records for these invoices (all providers). */
export async function accountingSyncsOf(db: Db, invoiceIds: string[]): Promise<AccountingSyncRow[]> {
  if (!invoiceIds.length) return [];
  return db.select().from(accountingSyncs).where(inArray(accountingSyncs.invoiceId, invoiceIds));
}

export async function getAccountingSync(db: Db, invoiceId: string, provider: AccountingProvider): Promise<AccountingSyncRow | null> {
  const [row] = await db
    .select()
    .from(accountingSyncs)
    .where(and(eq(accountingSyncs.invoiceId, invoiceId), eq(accountingSyncs.provider, provider)));
  return row ?? null;
}

export type SaveSyncInput = Omit<AccountingSyncRow, "createdAt" | "updatedAt">;

export async function saveAccountingSync(db: Db, input: SaveSyncInput): Promise<AccountingSyncRow> {
  const [row] = await db
    .insert(accountingSyncs)
    .values(input)
    .onConflictDoUpdate({ target: [accountingSyncs.invoiceId, accountingSyncs.provider], set: { ...input, updatedAt: new Date() } })
    .returning();
  return row!;
}

/** The team's sent (and voided) invoice ids, for "push all". */
export async function teamSentInvoiceIds(db: Db, teamId: string): Promise<string[]> {
  const rows = await db
    .select({ id: invoices.id })
    .from(invoices)
    .where(and(eq(invoices.teamId, teamId), inArray(invoices.state, ["sent", "void"])));
  return rows.map((r) => r.id);
}
