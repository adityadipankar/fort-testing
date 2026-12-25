import { createHash, randomUUID } from "node:crypto";
import { and, asc, count, eq, inArray, like, notExists, notInArray, sql } from "drizzle-orm";
import {
  BASE_KEYS,
  CATALOG_TERMS_VERSION,
  baseCatalogProduct,
  catalogFacts,
  catalogKey,
  catalogSearchText,
  fillFromCatalog,
  mergeCatalogFacts,
  missingFacts,
  ownCatalogFacts,
  productFromCatalog,
  searchBaseCatalog,
  type CatalogFacts,
  type CatalogProduct,
  type Product,
  type ProductCategory,
} from "@signal/core";
import type { Db } from "./client";
import { NotFoundError } from "./repo";
import { noteLibraryEdits } from "./libraryUpdates";
import { catalogContributions, catalogProducts, catalogTakes, libraryItems, teams, type CatalogSharing } from "./schema";

/**
 * Storage for the Rigg catalog (what is shared and why: core sharedCatalog.ts).
 *
 * A team's contributions follow its library: every change to a library item
 * goes through `syncContributions` in the same transaction, so what other
 * teams see never lags behind an edit, a removal or a withdrawn consent. The
 * catalog itself (`catalog_products`) is only ever worked out from the
 * contributions, so taking one away takes away everything that came from it.
 */

const CHUNK = 500;
const chunks = <T>(list: readonly T[]) => Array.from({ length: Math.ceil(list.length / CHUNK) }, (_, i) => list.slice(i * CHUNK, (i + 1) * CHUNK));

/** One catalog change at a time: two teams saving the same product at once would each miss the other's facts. Held until the transaction ends. */
const lockCatalog = (tx: Db) => tx.execute(sql`select pg_advisory_xact_lock(hashtext('rigg-catalog'))`);

const productId = (key: string) => `cat_${createHash("sha256").update(key).digest("hex").slice(0, 24)}`;

/** Work the listed products out again from what teams share now. */
async function rebuild(tx: Db, keys: Iterable<string>): Promise<void> {
  for (const part of chunks([...new Set(keys)])) {
    const rows = await tx.select().from(catalogContributions).where(inArray(catalogContributions.key, part));
    const byKey = new Map<string, typeof rows>();
    for (const r of rows) byKey.set(r.key, [...(byKey.get(r.key) ?? []), r]);
    const listed: (typeof catalogProducts.$inferInsert)[] = [];
    const gone: string[] = [];
    for (const key of part) {
      const merged = mergeCatalogFacts((byKey.get(key) ?? []).map((r) => ({ teamId: r.teamId, facts: r.facts, at: r.createdAt.toISOString() })));
      if (!merged) {
        gone.push(key);
        continue;
      }
      const { facts, status, unconfirmed, differs } = merged;
      listed.push({ id: productId(key), key, brand: facts.brand, model: facts.model, category: facts.category!, facts, status, unconfirmed, differs, search: catalogSearchText(facts) });
    }
    if (gone.length) await tx.delete(catalogProducts).where(inArray(catalogProducts.key, gone));
    if (listed.length)
      await tx
        .insert(catalogProducts)
        .values(listed)
        .onConflictDoUpdate({
          target: catalogProducts.id,
          set: {
            brand: sql`excluded.brand`,
            model: sql`excluded.model`,
            category: sql`excluded.category`,
            facts: sql`excluded.facts`,
            status: sql`excluded.status`,
            unconfirmed: sql`excluded.unconfirmed`,
            differs: sql`excluded.differs`,
            search: sql`excluded.search`,
            updatedAt: new Date(),
          },
        });
  }
}

export async function catalogSharing(db: Db, teamId: string): Promise<CatalogSharing | null> {
  const [row] = await db.select({ sharing: teams.catalogSharing }).from(teams).where(eq(teams.id, teamId));
  return row?.sharing ?? null;
}

/**
 * Bring what the team shares in line with these library items as they are now
 * (call it after changing them, in the same transaction). Items that are
 * private, or can't be told apart as a product, share nothing.
 */
export async function syncContributions(tx: Db, teamId: string, itemIds: readonly string[]): Promise<void> {
  if (!itemIds.length || !(await catalogSharing(tx, teamId))) return;
  await lockCatalog(tx);
  // Read again under the lock: an admin may have just turned sharing off.
  if (!(await catalogSharing(tx, teamId))) return;
  const touched = new Set<string>();
  for (const part of chunks([...new Set(itemIds)])) {
    const items = await tx
      .select({ id: libraryItems.id, data: libraryItems.data })
      .from(libraryItems)
      .where(and(eq(libraryItems.teamId, teamId), eq(libraryItems.keepPrivate, false), inArray(libraryItems.id, part)));
    const facts = items.flatMap((i) => {
      const f = catalogFacts(i.data);
      return f ? [{ itemId: i.id, key: catalogKey(f.brand, f.model), facts: f }] : [];
    });
    const taken = facts.length
      ? new Map(
          (await tx.select().from(catalogTakes).where(and(eq(catalogTakes.teamId, teamId), inArray(catalogTakes.key, facts.map((f) => f.key))))).map((t) => [t.key, t.facts]),
        )
      : new Map<string, CatalogFacts>();
    const next = facts.flatMap((f) => {
      const own = ownCatalogFacts(f.facts, taken.get(f.key));
      return own ? [{ ...f, teamId, facts: own }] : [];
    });
    const before = await tx.select().from(catalogContributions).where(and(eq(catalogContributions.teamId, teamId), inArray(catalogContributions.itemId, part)));
    const kept = new Set(next.map((n) => n.itemId));
    const dropped = before.filter((b) => !kept.has(b.itemId));
    if (dropped.length) await tx.delete(catalogContributions).where(inArray(catalogContributions.itemId, dropped.map((d) => d.itemId)));
    if (next.length)
      await tx
        .insert(catalogContributions)
        .values(next)
        .onConflictDoUpdate({ target: catalogContributions.itemId, set: { key: sql`excluded.key`, facts: sql`excluded.facts`, updatedAt: new Date() } });
    for (const c of [...before, ...next]) touched.add(c.key);
  }
  await rebuild(tx, touched);
}

/** Before library items are deleted: take back what they shared. */
export async function withdrawItems(tx: Db, teamId: string, itemIds: readonly string[]): Promise<void> {
  if (!itemIds.length) return;
  await lockCatalog(tx);
  const gone = await tx
    .delete(catalogContributions)
    .where(and(eq(catalogContributions.teamId, teamId), inArray(catalogContributions.itemId, [...itemIds])))
    .returning({ key: catalogContributions.key });
  await rebuild(tx, gone.map((g) => g.key));
}

/** Take back everything a team shared. Also run before a team is deleted. */
export async function withdrawTeam(tx: Db, teamId: string): Promise<number> {
  await lockCatalog(tx);
  const gone = await tx.delete(catalogContributions).where(eq(catalogContributions.teamId, teamId)).returning({ key: catalogContributions.key });
  await rebuild(tx, gone.map((g) => g.key));
  return gone.length;
}

/**
 * Turn sharing on (the team's whole library is shared at once, then follows
 * every change) or off (everything it shared is taken back at once).
 */
export async function setCatalogSharing(db: Db, teamId: string, on: boolean, userId: string): Promise<{ changed: boolean; items: number }> {
  return db.transaction(async (tx) => {
    await lockCatalog(tx);
    if (!!(await catalogSharing(tx, teamId)) === on) return { changed: false, items: 0 };
    if (!on) {
      await tx.update(teams).set({ catalogSharing: null }).where(eq(teams.id, teamId));
      return { changed: true, items: await withdrawTeam(tx, teamId) };
    }
    await tx.update(teams).set({ catalogSharing: { since: new Date().toISOString(), by: userId, terms: CATALOG_TERMS_VERSION } }).where(eq(teams.id, teamId));
    const ids = await tx.select({ id: libraryItems.id }).from(libraryItems).where(eq(libraryItems.teamId, teamId));
    await syncContributions(tx, teamId, ids.map((i) => i.id));
    const [shared] = await tx.select({ n: count() }).from(catalogContributions).where(eq(catalogContributions.teamId, teamId));
    return { changed: true, items: shared?.n ?? 0 };
  });
}

/** Keep one library item out of the catalog, or let it be shared again. */
export async function setItemPrivate(db: Db, teamId: string, itemId: string, keepPrivate: boolean): Promise<Product> {
  return db.transaction(async (tx) => {
    const [row] = await tx
      .update(libraryItems)
      .set({ keepPrivate })
      .where(and(eq(libraryItems.id, itemId), eq(libraryItems.teamId, teamId)))
      .returning({ data: libraryItems.data });
    if (!row) throw new NotFoundError(`Catalog item ${itemId} not found`);
    if (keepPrivate) await withdrawItems(tx, teamId, [itemId]);
    else await syncContributions(tx, teamId, [itemId]);
    return row.data;
  });
}

/** For the team's admins: whether it shares, and what. */
export async function catalogSharingInfo(db: Db, teamId: string) {
  const items = await db
    .select({ id: libraryItems.id, data: libraryItems.data, keepPrivate: libraryItems.keepPrivate })
    .from(libraryItems)
    .where(eq(libraryItems.teamId, teamId))
    .orderBy(asc(libraryItems.createdAt));
  const open = items.filter((i) => !i.keepPrivate).flatMap((i) => catalogFacts(i.data) ?? []);
  return {
    sharing: await catalogSharing(db, teamId),
    items: items.length,
    /** Items with a brand and model that can be told apart, and aren't kept private. */
    shareable: open.length,
    privateIds: items.filter((i) => i.keepPrivate).map((i) => i.id),
    /** Exactly what would be shared for one of the team's own items: the one with the most to show. */
    example: open.sort((a, b) => Object.keys(b).length - Object.keys(a).length)[0] ?? null,
  };
}

export const CATALOG_PAGE = 50;

/**
 * Products in the Rigg catalog whose brand, model or type has every word of
 * `q`: the ones that come with Rigg first, then, with `shared`, the ones only
 * teams have given facts for.
 */
export async function searchCatalog(
  db: Db,
  opts: { q?: string; category?: ProductCategory; offset?: number; limit?: number; shared?: boolean } = {},
): Promise<{ items: CatalogProduct[]; total: number }> {
  const words = (opts.q ?? "").toLowerCase().trim().split(/\s+/).filter(Boolean).slice(0, 8);
  const limit = Math.min(opts.limit ?? CATALOG_PAGE, CATALOG_PAGE);
  const offset = opts.offset ?? 0;
  const base = searchBaseCatalog(words, opts.category);
  // The note is for whoever checks the product next, not for teams.
  const items: CatalogProduct[] = base.slice(offset, offset + limit).map(({ note: _, ...p }) => p);
  if (!opts.shared) return { total: base.length, items };
  const where = and(
    notInArray(catalogProducts.key, [...BASE_KEYS]),
    ...words.map((w) => like(catalogProducts.search, `%${w.replace(/[\\%_]/g, "\\$&")}%`)),
    ...(opts.category ? [eq(catalogProducts.category, opts.category)] : []),
  );
  const [n] = await db.select({ n: count() }).from(catalogProducts).where(where);
  const total = base.length + (n?.n ?? 0);
  if (items.length === limit) return { total, items };
  const rows = await db
    .select()
    .from(catalogProducts)
    .where(where)
    .orderBy(asc(sql`lower(${catalogProducts.brand})`), asc(catalogProducts.model), asc(catalogProducts.id))
    .limit(limit - items.length)
    .offset(Math.max(0, offset - base.length));
  return { total, items: [...items, ...rows.map(({ id, facts, status, unconfirmed, differs, updatedAt }) => ({ id, facts, status, unconfirmed, differs, updatedAt: updatedAt.toISOString() }))] };
}

/**
 * Put a catalog product in the team's library: a new item with the facts and
 * no price or, when the team already has it, its blanks filled in.
 */
export async function takeFromCatalog(db: Db, teamId: string, id: string, userId: string, opts: { shared?: boolean } = {}): Promise<{ item: Product; added: boolean }> {
  return db.transaction(async (tx) => {
    const base = baseCatalogProduct(id);
    const [shared] = base || !opts.shared ? [] : await tx.select().from(catalogProducts).where(eq(catalogProducts.id, id));
    const facts = base?.facts ?? shared?.facts;
    if (!facts) throw new NotFoundError("That product is no longer in the Rigg catalog");
    const key = shared?.key ?? catalogKey(facts.brand, facts.model);
    const library = await tx.select({ id: libraryItems.id, data: libraryItems.data }).from(libraryItems).where(eq(libraryItems.teamId, teamId)).orderBy(asc(libraryItems.createdAt));
    const held = library.find((i) => i.data.model && catalogKey(i.data.brand, i.data.model) === key);
    const took = held ? missingFacts(held.data, facts) : null;
    if (took && !took.length) return { item: held!.data, added: false };
    // Only what they take is marked as taken: facts they already had (or that their item's name tells) stay their own word.
    const said = held && catalogFacts(held.data);
    const taken: CatalogFacts = took
      ? { brand: facts.brand, model: facts.model, ...Object.fromEntries(took.filter((k) => said?.[k] === undefined).map((k) => [k, facts[k]])) }
      : facts;
    await tx
      .insert(catalogTakes)
      .values({ teamId, key, facts: taken })
      .onConflictDoUpdate({ target: [catalogTakes.teamId, catalogTakes.key], set: { facts: sql`${catalogTakes.facts} || excluded.facts`, updatedAt: new Date() } });
    const item = held ? fillFromCatalog(held.data, facts) : productFromCatalog(facts, `lib_${randomUUID().replace(/-/g, "").slice(0, 16)}`, base?.name);
    if (held) {
      await tx.update(libraryItems).set({ data: item, updatedAt: new Date() }).where(eq(libraryItems.id, held.id));
      await noteLibraryEdits(tx, teamId, [{ before: held.data, after: item }]);
    } else await tx.insert(libraryItems).values({ id: item.id, teamId, category: item.category, data: item, createdBy: userId });
    await syncContributions(tx, teamId, [item.id]);
    return { item, added: !held };
  });
}

/** Daily: products nobody shares any more, in case a team was removed outside the app. */
export async function pruneCatalog(db: Db): Promise<number> {
  const gone = await db
    .delete(catalogProducts)
    .where(notExists(db.select({ one: sql`1` }).from(catalogContributions).where(eq(catalogContributions.key, catalogProducts.key))))
    .returning({ id: catalogProducts.id });
  return gone.length;
}
