import { and, asc, eq, inArray, isNull, sql } from "drizzle-orm";
import { Product, RoomDesign, applyLibraryEdit, isCopyOf, mergeLibraryItems } from "@signal/core";
import type { Db } from "./client";
import { libraryItems, projects, roomOptions, rooms } from "./schema";
import { NotFoundError, saveDesign, type RoomOptionRow } from "./repo";
import { syncContributions, withdrawItems } from "./sharedCatalog";

/**
 * A team's private library: devices, racks and cables the team entered once
 * and reuses in later designs. Other teams never see it; if the team opted in,
 * product facts (never prices) also go to the Rigg catalog, so every write
 * here ends with syncContributions or withdrawItems (sharedCatalog.ts).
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
  return db.transaction((tx) => saveItem(tx, teamId, item, userId));
}

async function saveItem(db: Db, teamId: string, item: Product, userId?: string, keepTier = true): Promise<Product> {
  let data = Product.parse(item);
  const [existing] = await db.select({ teamId: libraryItems.teamId, data: libraryItems.data }).from(libraryItems).where(eq(libraryItems.id, data.id));
  if (existing && existing.teamId !== teamId) throw new NotFoundError(`Library item ${data.id} not found`);
  // Tier picks are set in the library's own grid (saveLibraryItems): a flowmap's copy, or an older app, doesn't know the current ones. An older app leaves out the standard quantity too.
  data = { ...stampHandPrice(existing?.data, data), ...(keepTier ? { budgetTier: existing?.data.budgetTier, tierRank: existing?.data.tierRank } : {}), defaultQuantity: data.defaultQuantity ?? existing?.data.defaultQuantity };
  if (existing) {
    await db
      .update(libraryItems)
      .set({ data, category: data.category, updatedAt: new Date() })
      .where(and(eq(libraryItems.id, data.id), eq(libraryItems.teamId, teamId)));
  } else {
    await db.insert(libraryItems).values({ id: data.id, teamId, category: data.category, data, createdBy: userId ?? null });
  }
  await syncContributions(db, teamId, [data.id]);
  return data;
}

/** The flowmaps that use a library item, by what an edit to it can do there. */
export interface LibraryUses {
  /** An edit reaches these. */
  open: { optionId: string; projectId: string }[];
  /** Approved flowmaps, which stay as they were approved. */
  approved: number;
  /** In projects the person asking can't edit. */
  noAccess: number;
}

/** Where a library item is used among the team's flowmaps, leaving out Recently Deleted. `editable` are the projects whose flowmaps the person may edit. */
export async function libraryUses(db: Db, teamId: string, id: string, editable: ReadonlySet<string>): Promise<LibraryUses> {
  const [row] = await db.select({ data: libraryItems.data }).from(libraryItems).where(and(eq(libraryItems.id, id), eq(libraryItems.teamId, teamId)));
  if (!row) throw new NotFoundError(`Library item ${id} not found`);
  // Only the products are read: whole designs are big.
  const rows = await db
    .select({ optionId: roomOptions.id, projectId: rooms.projectId, status: roomOptions.status, products: sql<Record<string, Product> | null>`${roomOptions.design} -> 'products'` })
    .from(roomOptions)
    .innerJoin(rooms, eq(rooms.id, roomOptions.roomId))
    .innerJoin(projects, eq(projects.id, rooms.projectId))
    .where(and(eq(projects.teamId, teamId), isNull(roomOptions.deletedAt), isNull(rooms.deletedAt), isNull(projects.deletedAt)));
  const uses: LibraryUses = { open: [], approved: 0, noAccess: 0 };
  for (const r of rows) {
    // Older saves may lack fields the schema now fills in.
    if (!Object.values(r.products ?? {}).some((p) => isCopyOf({ ...p, brand: p.brand ?? "", model: p.model ?? "", sku: p.sku ?? "" }, row.data))) continue;
    if (!editable.has(r.projectId)) uses.noAccess++;
    else if (r.status === "approved") uses.approved++;
    else uses.open.push({ optionId: r.optionId, projectId: r.projectId });
  }
  return uses;
}

/**
 * Save an edited library item and carry the edit to every open flowmap that
 * uses it (core applyLibraryEdit), all or nothing. Returns the item and each
 * flowmap changed, as it was and as it is.
 */
export async function saveLibraryItemEverywhere(
  db: Db,
  teamId: string,
  item: Product,
  editable: ReadonlySet<string>,
  by: { id: string; name: string },
): Promise<{ item: Product; changed: { before: RoomOptionRow; saved: RoomOptionRow }[] }> {
  return db.transaction(async (t) => {
    const tx = t as unknown as Db;
    const [had] = await tx.select({ data: libraryItems.data }).from(libraryItems).where(and(eq(libraryItems.id, item.id), eq(libraryItems.teamId, teamId))).for("update");
    if (!had) throw new NotFoundError(`Library item ${item.id} not found`);
    const { open } = await libraryUses(tx, teamId, item.id, editable);
    const after = await saveItem(tx, teamId, item, by.id, false);
    const changed: { before: RoomOptionRow; saved: RoomOptionRow }[] = [];
    for (const { optionId } of open.sort((a, b) => a.optionId.localeCompare(b.optionId))) {
      // Held until the end, so a save from someone working on it waits and then merges.
      const [before] = await tx.select().from(roomOptions).where(eq(roomOptions.id, optionId)).for("update");
      if (!before || before.status === "approved" || before.deletedAt) continue;
      const was = RoomDesign.parse(before.design);
      const design = applyLibraryEdit(was, had.data, after);
      if (design !== was) changed.push({ before, saved: await saveDesign(tx, optionId, before.version, design, by.name) });
    }
    return { item: after, changed };
  });
}

export async function deleteLibraryItem(db: Db, teamId: string, id: string): Promise<void> {
  await db.transaction(async (tx) => {
    await withdrawItems(tx, teamId, [id]);
    const deleted = await tx
      .delete(libraryItems)
      .where(and(eq(libraryItems.id, id), eq(libraryItems.teamId, teamId)))
      .returning({ id: libraryItems.id });
    if (!deleted.length) throw new NotFoundError(`Library item ${id} not found`);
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
      ? await tx.select({ id: libraryItems.id, teamId: libraryItems.teamId }).from(libraryItems).where(inArray(libraryItems.id, ids))
      : [];
    const owner = new Map(existing.map((r) => [r.id, r.teamId]));
    let added = 0;
    let updated = 0;
    for (const data of parsed) {
      const team = owner.get(data.id);
      if (team && team !== teamId) throw new NotFoundError(`Library item ${data.id} not found`);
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
    const byId = new Map(before.map((r) => [r.id, r.data]));
    const items = parsed.map((p) => stampHandPrice(byId.get(p.id), p));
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
    if (!keep || others.some((o) => !o)) throw new NotFoundError("Library item not found");
    const data = Product.parse(mergeLibraryItems(keep, others as Product[]));
    // One of them was kept out of the Rigg catalog: so is the item that now holds its details.
    const keepPrivate = rows.some((r) => r.keepPrivate);
    await withdrawItems(tx, teamId, [keepId, ...ids]);
    await tx.update(libraryItems).set({ data, category: data.category, keepPrivate, updatedAt: new Date() }).where(and(eq(libraryItems.id, keepId), eq(libraryItems.teamId, teamId)));
    await tx.delete(libraryItems).where(and(eq(libraryItems.teamId, teamId), inArray(libraryItems.id, ids)));
    await syncContributions(tx, teamId, [keepId]);
    return data;
  });
}
