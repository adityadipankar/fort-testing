import type { Product } from "./model";
import { withTierIds } from "./libraryTiers";
import { libraryKey } from "./priceList";

/**
 * Keeping a team library tidy: items the manufacturer stopped making are
 * flagged `discontinued` (still usable, marked in pickers), and the same
 * product saved twice (typed by hand, then imported from a price list, say)
 * can be merged into one.
 */

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

/**
 * Groups of library items that look like the same product: same brand and
 * model (ignoring case, spaces and punctuation), or the same SKU. Each group
 * has two or more items, in library order; groups come in the order of their
 * first item.
 */
export function libraryDuplicates(items: readonly Product[]): Product[][] {
  const parent = items.map((_, i) => i);
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i]!)));
  const join = (a: number, b: number) => {
    const [x, y] = [find(a), find(b)];
    if (x !== y) parent[Math.max(x, y)] = Math.min(x, y);
  };
  const seen = new Map<string, number>();
  items.forEach((p, i) => {
    const keys: string[] = [];
    if (norm(p.model)) keys.push(`m|${p.category}|${libraryKey(p.brand, p.model)}`);
    if (norm(p.sku)) keys.push(`s|${norm(p.sku)}`);
    for (const k of keys) {
      const j = seen.get(k);
      if (j === undefined) seen.set(k, i);
      else join(i, j);
    }
  });
  const groups = new Map<number, Product[]>();
  items.forEach((p, i) => {
    const root = find(i);
    groups.set(root, [...(groups.get(root) ?? []), p]);
  });
  return [...groups.values()].filter((g) => g.length > 1);
}

const blank = (v: unknown) => v === undefined || v === null || v === "" || (Array.isArray(v) && v.length === 0);
const dated = (p: Product) => (p.unitPrice.amount > 0 && p.priceUpdatedAt ? p.priceUpdatedAt : "");

/**
 * One item made of several: `kept` keeps its id, names and everything it
 * has; what it leaves blank (SKU, description, ports, rack units, power,
 * cost, install hours…) is filled from the others in order. The price is
 * the most recently dated one among them, or `kept`'s when none is dated.
 * Discontinued only when `kept` is.
 */
export function mergeLibraryItems(kept: Product, rest: readonly Product[]): Product {
  const [keep, others] = [withTierIds(kept), rest.map(withTierIds)];
  const merged: Record<string, unknown> = { ...keep };
  for (const o of others) {
    for (const [k, v] of Object.entries(o)) {
      if (k === "id" || k === "discontinued" || k === "unitPrice" || k === "priceUnit" || k === "priceUpdatedAt" || k === "priceSource") continue;
      if (blank(merged[k]) && !blank(v)) merged[k] = v;
    }
  }
  // Its own tiers go with its own places in them.
  if (keep.tierIds) merged.tierRanks = keep.tierRanks;
  const all = [keep, ...others];
  const newest = all.filter((p) => dated(p)).sort((a, b) => dated(b).localeCompare(dated(a)))[0];
  const priced = newest ?? (keep.unitPrice.amount > 0 ? keep : all.find((p) => p.unitPrice.amount > 0));
  if (priced && priced !== keep) {
    merged.unitPrice = priced.unitPrice;
    merged.priceUnit = priced.priceUnit;
    merged.priceUpdatedAt = priced.priceUpdatedAt;
    merged.priceSource = priced.priceSource;
  }
  return merged as Product;
}
