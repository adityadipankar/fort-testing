import { and, asc, eq, inArray } from "drizzle-orm";
import { Product, mergeLibraryItems, withTierIds, withoutTierIds } from "@signal/core";
import type { Db } from "./client";
import { libraryItems } from "./schema";
import { NotFoundError } from "./repo";
import { noteLibraryEdits } from "./libraryUpdates";
import { syncContributions, withdrawItems } from "./sharedCatalog";

/**
 * A team's private library: devices, racks and cables the team entered once
 * and reuses in later designs. Other teams never see it; if the team opted in,
 * product facts (never prices) also go to the Rigg catalog, so every write
 * here ends with syncContributions or withdrawItems (sharedCatalog.ts). An
 * edit is also noted for the flowmaps that use the item (libraryUpdates.ts).
 */
export async function listLibrary(db: Db, teamId: string): Promise<Product[]> {
  const rows = await db
    .select({ data: libraryItems.data })
    .from(libraryItems)
    .where(eq(libraryItems.teamId, teamId))
    .orderBy(asc(libraryItems.category), asc(libraryItems.createdAt));
  return rows.map((r) => withTierIds(r.data));
}

/** Add an item to the team's library, or replace the team's item with the same id. */
export async function saveLibraryItem(db: Db, teamId: string, item: Product, userId?: string): Promise<Product> {
  return db.transaction((tx) => saveItem(tx, teamId, item, userId));
}

async function saveItem(db: Db, teamId: string, item: Product, userId?: string): Promise<Product> {
  let data = Product.parse(item);
  const [existing] = await db.select({ teamId: libraryItems.teamId, data: libraryItems.data }).from(libraryItems).where(eq(libraryItems.id, data.id));
  if (existing && existing.teamId !== teamId) throw new NotFoundError(`Catalog item ${data.id} not found`);
  // Tier picks are set in the library's own grid (saveLibraryItems): a flowmap's copy, or an older app, doesn't know the current ones. An older app leaves out the standard quantity and the size too, and so does a copy made before they were set.
  const held = existing && withTierIds(existing.data);
  data = { ...stampHandPrice(held, withoutTierIds(data)), tierIds: held?.tierIds, tierRanks: held?.tierRanks, defaultQuantity: data.defaultQuantity ?? held?.defaultQuantity, widthMm: data.widthMm ?? held?.widthMm, depthMm: data.depthMm ?? held?.depthMm, heightMm: data.heightMm ?? held?.heightMm, holesWidthMm: data.holesWidthMm ?? held?.holesWidthMm, holesHeightMm: data.holesHeightMm ?? held?.holesHeightMm };
  if (existing) {
    await db
      .update(libraryItems)
      .set({ data, category: data.category, updatedAt: new Date() })
      .where(and(eq(libraryItems.id, data.id), eq(libraryItems.teamId, teamId)));
  } else {
    await db.insert(libraryItems).values({ id: data.id, teamId, category: data.category, data, createdBy: userId ?? null });
  }
  if (existing) await noteLibraryEdits(db, teamId, [{ before: existing.data, after: data }]);
  await syncContributions(db, teamId, [data.id]);
  return data;
}

export async function deleteLibraryItem(db: Db, teamId: string, id: string): Promise<void> {
  await db.transaction(async (tx) => {
    await withdrawItems(tx, teamId, [id]);
    const deleted = await tx
      .delete(libraryItems)
      .where(and(eq(libraryItems.id, id), eq(libraryItems.teamId, teamId)))
      .returning({ id: libraryItems.id });
    if (!deleted.length) throw new NotFoundError(`Catalog item ${id} not found`);
  });
}

const samePrice = (a: Product["unitPrice"], b: Product["unitPrice"]) => a.amount === b.amount && a.currency === b.currency;

/**
 * A price typed in by hand is dated too, so the library can tell how old it
 * is: when the price changes and the caller didn't send a new date (an
 * import does), it's stamped now, "Edited by hand".
 */
export function stampHandPrice(before: Product | undefined, after: Product, now = new Date()): Product {
  const priced = after.unitPrice.amount > 0;
  const changed = before ? !samePrice(before.unitPrice, after.unitPrice) : priced;
  const dateSent = after.priceUpdatedAt && after.priceUpdatedAt !== before?.priceUpdatedAt;
  if (!changed || !priced || dateSent) return after;
  return { ...after, priceUpdatedAt: now.toISOString(), priceSource: "Edited by hand" };
}

/** An app from when an item had one tier doesn't send the several it has now: they stay, unless it chose another tier. */
function keepTierIds(before: Product | undefined, after: Product): Product {
  if (after.tierIds) return withTierIds(after);
  if (after.budgetTier && !before?.tierIds?.includes(after.budgetTier)) return withTierIds(after);
  return { ...withoutTierIds(after), tierIds: before?.tierIds, tierRanks: before?.tierRanks };
}

/** Most items one save from the library's grid may hold; the app sends more in parts. */
export const LIBRARY_SAVE_LIMIT = 500;

/** Most items one price-list import may save. */
export const IMPORT_LIMIT = 5000;

/**
 * Save a supplier price-list import in one go: new items are added, matched
 * ones replaced. All or nothing; ids that belong to another team fail it.
 */
export async function importLibraryItems(db: Db, teamId: string, items: Product[], userId?: string): Promise<{ added: number; updated: number }> {
  if (items.length > IMPORT_LIMIT) throw new Error(`At most ${IMPORT_LIMIT} items per import`);
  const parsed = items.map((i) => Product.parse(i));
  const ids = parsed.map((p) => p.id);
  if (new Set(ids).size !== ids.length) throw new Error("The same item is in the import twice");
  return db.transaction(async (tx) => {
    const existing = ids.length
      ? await tx.select({ id: libraryItems.id, teamId: libraryItems.teamId, data: libraryItems.data }).from(libraryItems).where(inArray(libraryItems.id, ids))
      : [];
    const owner = new Map(existing.map((r) => [r.id, r.teamId]));
    let added = 0;
    let updated = 0;
    for (const data of parsed) {
      const team = owner.get(data.id);
      if (team && team !== teamId) throw new NotFoundError(`Catalog item ${data.id} not found`);
      if (team) {
        await tx
          .update(libraryItems)
          .set({ data, category: data.category, updatedAt: new Date() })
          .where(and(eq(libraryItems.id, data.id), eq(libraryItems.teamId, teamId)));
        updated++;
      } else {
        await tx.insert(libraryItems).values({ id: data.id, teamId, category: data.category, data, createdBy: userId ?? null });
        added++;
      }
    }
    const after = new Map(parsed.map((p) => [p.id, p]));
    await noteLibraryEdits(tx, teamId, existing.map((r) => ({ before: r.data, after: after.get(r.id)! })));
    await syncContributions(tx, teamId, ids);
    return { added, updated };
  });
}

/**
 * Edits made in the library's grid, saved together: items added or replaced
 * and items removed, all or nothing. Prices typed there are dated like any
 * price typed by hand. Returns the saved items.
 */
export async function saveLibraryItems(db: Db, teamId: string, edits: { items: Product[]; remove?: string[] }, userId?: string): Promise<Product[]> {
  const remove = [...new Set(edits.remove ?? [])];
  const parsed = edits.items.map((i) => Product.parse(i));
  if (parsed.some((p) => remove.includes(p.id))) throw new Error("An item can't be saved and removed at once");
  return db.transaction(async (tx) => {
    const before = parsed.length
      ? await tx
          .select({ id: libraryItems.id, data: libraryItems.data })
          .from(libraryItems)
          .where(and(eq(libraryItems.teamId, teamId), inArray(libraryItems.id, parsed.map((p) => p.id))))
      : [];
    const byId = new Map(before.map((r) => [r.id, withTierIds(r.data)]));
    const items = parsed.map((p) => stampHandPrice(byId.get(p.id), keepTierIds(byId.get(p.id), p)));
    if (items.length) await importLibraryItems(tx, teamId, items, userId);
    if (remove.length) {
      await withdrawItems(tx, teamId, remove);
      // One a teammate already removed is simply gone.
      await tx.delete(libraryItems).where(and(eq(libraryItems.teamId, teamId), inArray(libraryItems.id, remove)));
    }
    return items;
  });
}

/**
 * Merge duplicates in the team's library into one item (core
 * mergeLibraryItems): `keepId` stays and takes what it lacks from the others,
 * which are removed. Flowmaps keep their own copies, so nothing else changes.
 * Every id must be the team's.
 */
export async function mergeLibrary(db: Db, teamId: string, keepId: string, otherIds: string[]): Promise<Product> {
  const ids = [...new Set(otherIds)].filter((id) => id !== keepId);
  if (!ids.length) throw new Error("Pick at least two items to merge");
  return db.transaction(async (tx) => {
    const rows = await tx
      .select({ id: libraryItems.id, data: libraryItems.data, keepPrivate: libraryItems.keepPrivate })
      .from(libraryItems)
      .where(and(eq(libraryItems.teamId, teamId), inArray(libraryItems.id, [keepId, ...ids])));
    const byId = new Map(rows.map((r) => [r.id, r.data]));
    const keep = byId.get(keepId);
    const others = ids.map((id) => byId.get(id));
    if (!keep || others.some((o) => !o)) throw new NotFoundError("Catalog item not found");
    const data = Product.parse(mergeLibraryItems(keep, others as Product[]));
    // One of them was kept out of the Rigg catalog: so is the item that now holds its details.
    const keepPrivate = rows.some((r) => r.keepPrivate);
    await withdrawItems(tx, teamId, [keepId, ...ids]);
    await tx.update(libraryItems).set({ data, category: data.category, keepPrivate, updatedAt: new Date() }).where(and(eq(libraryItems.id, keepId), eq(libraryItems.teamId, teamId)));
    await tx.delete(libraryItems).where(and(eq(libraryItems.teamId, teamId), inArray(libraryItems.id, ids)));
    await noteLibraryEdits(tx, teamId, [{ before: keep, after: data }]);
    await syncContributions(tx, teamId, [keepId]);
    return data;
  });
}
