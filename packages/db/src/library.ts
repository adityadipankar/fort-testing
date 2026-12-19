import { and, asc, eq } from "drizzle-orm";
import { Product } from "@signal/core";
import type { Db } from "./client";
import { libraryItems } from "./schema";
import { NotFoundError } from "./repo";

/**
 * A team's private library: devices, racks and cables the team entered once
 * and reuses in later designs. Other teams never see it.
 */
export async function listLibrary(db: Db, teamId: string): Promise<Product[]> {
  const rows = await db
    .select({ data: libraryItems.data })
    .from(libraryItems)
    .where(eq(libraryItems.teamId, teamId))
    .orderBy(asc(libraryItems.category), asc(libraryItems.createdAt));
  return rows.map((r) => r.data);
}

/** Add an item to the team's library, or replace the team's item with the same id. */
export async function saveLibraryItem(db: Db, teamId: string, item: Product, userId?: string): Promise<Product> {
  const data = Product.parse(item);
  const [existing] = await db.select({ teamId: libraryItems.teamId }).from(libraryItems).where(eq(libraryItems.id, data.id));
  if (existing && existing.teamId !== teamId) throw new NotFoundError(`Library item ${data.id} not found`);
  if (existing) {
    await db
      .update(libraryItems)
      .set({ data, category: data.category, updatedAt: new Date() })
      .where(and(eq(libraryItems.id, data.id), eq(libraryItems.teamId, teamId)));
  } else {
    await db.insert(libraryItems).values({ id: data.id, teamId, category: data.category, data, createdBy: userId ?? null });
  }
  return data;
}

export async function deleteLibraryItem(db: Db, teamId: string, id: string): Promise<void> {
  const deleted = await db
    .delete(libraryItems)
    .where(and(eq(libraryItems.id, id), eq(libraryItems.teamId, teamId)))
    .returning({ id: libraryItems.id });
  if (!deleted.length) throw new NotFoundError(`Library item ${id} not found`);
}
