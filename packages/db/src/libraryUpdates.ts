import { and, eq, inArray, sql } from "drizzle-orm";
import { type LibraryAttribute, type LibraryUpdate, Product, isCopyOf, libraryDiff, takeAttributes } from "@signal/core";
import type { Db } from "./client";
import { libraryItems, libraryUpdates } from "./schema";

/**
 * Library edits waiting to be reviewed in the flowmaps that use the item. An
 * edit never changes a flowmap: it leaves a row here for each copy of the item
 * among the team's flowmaps, holding the item as that flowmap last reviewed
 * it. What differs from the item now is what there is to review, so later
 * edits need no new row, and one put back to how it was asks for nothing.
 */

/** Library items were edited: every flowmap of the team that uses one, open, approved or in Recently Deleted, has it to review. */
export async function noteLibraryEdits(db: Db, teamId: string, edits: readonly { before: Product; after: Product }[]): Promise<void> {
  const changed = edits.flatMap((e) => {
    // Older saves may lack fields the schema now fills in.
    const before = Product.safeParse(e.before);
    return before.success && libraryDiff(before.data, e.after).length ? [before.data] : [];
  });
  if (!changed.length) return;
  const ids = JSON.stringify(changed.map((p) => p.id));
  const models = JSON.stringify([...new Set(changed.map((p) => p.model.trim().toLowerCase()).filter(Boolean))]);
  // Only the copies that could match leave the database: whole designs are big.
  const res = await db.execute(sql`
    select o.id as option_id, p.key as product_id, p.value as product
    from room_options o
    join rooms r on r.id = o.room_id
    join projects pr on pr.id = r.project_id
    cross join lateral jsonb_each(case when jsonb_typeof(o.design -> 'products') = 'object' then o.design -> 'products' else '{}'::jsonb end) p
    where pr.team_id = ${teamId}
      and (p.key in (select jsonb_array_elements_text(${ids}::jsonb)) or lower(trim(p.value ->> 'model')) in (select jsonb_array_elements_text(${models}::jsonb)))`);
  const copies = (res as unknown as { rows: { option_id: string; product_id: string; product: Product }[] }).rows;
  if (!copies.length) return;
  const byId = new Map(changed.map((p) => [p.id, p]));
  const byModel = new Map<string, Product[]>();
  for (const p of changed) byModel.set(p.model.trim().toLowerCase(), [...(byModel.get(p.model.trim().toLowerCase()) ?? []), p]);
  // A copy of another library item stays with that one, even when the two are duplicates.
  const others = [...new Set(copies.map((c) => c.product_id).filter((id) => !byId.has(id)))];
  const taken = new Set((others.length ? await db.select({ id: libraryItems.id }).from(libraryItems).where(and(eq(libraryItems.teamId, teamId), inArray(libraryItems.id, others))) : []).map((r) => r.id));
  const rows = copies.flatMap(({ option_id, product_id, product }) => {
    const p = { ...product, id: product_id, brand: product.brand ?? "", model: product.model ?? "", sku: product.sku ?? "" };
    const item = byId.get(product_id) ?? (taken.has(product_id) ? undefined : byModel.get(p.model.trim().toLowerCase())?.find((x) => isCopyOf(p, x)));
    return item ? [{ optionId: option_id, productId: product_id, itemId: item.id, before: item }] : [];
  });
  // One already there holds what was last reviewed, which is what counts.
  for (let i = 0; i < rows.length; i += 500) await db.insert(libraryUpdates).values(rows.slice(i, i + 500)).onConflictDoNothing();
}

/** What a flowmap has to review. */
export async function listLibraryUpdates(db: Db, optionId: string): Promise<LibraryUpdate[]> {
  const rows = await db
    .select({ productId: libraryUpdates.productId, before: libraryUpdates.before, item: libraryItems.data })
    .from(libraryUpdates)
    .innerJoin(libraryItems, eq(libraryItems.id, libraryUpdates.itemId))
    .where(eq(libraryUpdates.optionId, optionId));
  return rows.flatMap((r) => {
    const [before, item] = [Product.safeParse(r.before), Product.safeParse(r.item)];
    return before.success && item.success && libraryDiff(before.data, item.data).length ? [{ productId: r.productId, item: item.data, before: before.data }] : [];
  });
}

/** Changes accepted or ignored in a flowmap. `seen` is the item as the person saw it: an edit made since is still to review. */
export async function reviewLibraryUpdate(db: Db, optionId: string, productId: string, attributes: readonly LibraryAttribute[], seen: Product): Promise<void> {
  await db.transaction(async (tx) => {
    const at = and(eq(libraryUpdates.optionId, optionId), eq(libraryUpdates.productId, productId));
    const [row] = await tx.select({ before: libraryUpdates.before }).from(libraryUpdates).where(at).for("update");
    if (row) await tx.update(libraryUpdates).set({ before: takeAttributes(row.before, seen, attributes) }).where(at);
  });
}

/** A copied flowmap has the same left to review as the one it was copied from. */
export async function copyLibraryUpdates(db: Db, from: string, to: string): Promise<void> {
  const rows = await db.select().from(libraryUpdates).where(eq(libraryUpdates.optionId, from));
  if (rows.length) await db.insert(libraryUpdates).values(rows.map((r) => ({ ...r, optionId: to })));
}
