import { CATEGORY_LABEL } from "./bom";
import { guessItemType, guessScreenInches, itemTypeOf } from "./itemTypeGuess";
import type { DeviceObject, Product, RoomDesign } from "./model";
import type { ProductLookup } from "./ops";
import { priceAge, libraryKey } from "./priceList";
import { PRICE_STALE_DAYS, convertMoney, type Pricing, type TeamTier } from "./pricing";
import { alternativeTiers, matchPorts, setAlternative, teamTiers } from "./tiers";

/**
 * Budget tiers in the team library.
 *
 * Items of the same kind form a group: the same built-in item type (which
 * already carries a display's size), or, without one, the same category and
 * about the same screen size. Groups are worked out from the items each time,
 * never stored. In each group any number of items can be filed under a tier
 * (`Product.budgetTier`), in the team's own order (`Product.tierRank`), and a
 * flowmap takes its alternatives from the first that fits (`tierFill`).
 */

export interface LibraryGroupName {
  key: string;
  label: string;
  /** False when only the category is known, so the items may not be alike at all. */
  known: boolean;
}

/** Screens without a built-in type count as alike when their sizes round to the same step, in inches. */
const SIZE_STEP: Partial<Record<Product["category"], number>> = { display: 5, screen: 10 };

// Reading a kind from a name takes a few dozen patterns, and a library can hold thousands of items that rarely change.
const known = new WeakMap<Product, LibraryGroupName>();

/** The group an item belongs to. */
export function libraryGroup(p: Product): LibraryGroupName {
  let g = known.get(p);
  if (!g) known.set(p, (g = findGroup(p)));
  return g;
}

function findGroup(p: Product): LibraryGroupName {
  const type = itemTypeOf(guessItemType(p));
  if (type) return { key: type.id, label: type.name, known: true };
  const size = guessScreenInches(p);
  const step = SIZE_STEP[p.category];
  if (size && step) {
    const about = Math.max(step, Math.round(size / step) * step);
    return { key: `${p.category}|${about}`, label: `${CATEGORY_LABEL[p.category]}, about ${about}"`, known: true };
  }
  return { key: p.category, label: `${CATEGORY_LABEL[p.category]}, type not set`, known: false };
}

export interface LibraryGroup extends LibraryGroupName {
  items: Product[];
  /** The items in each tier, first choice first, by tier id. */
  order: Record<string, Product[]>;
  /** The team's first choice in each tier, by tier id. */
  picks: Record<string, Product>;
  /** Tiers with no item: only while the group has two or more current items, one of them in no tier yet. */
  missing: TeamTier[];
}

/** The library grouped by kind: known kinds first, in the order of their label. */
export function libraryGroups(items: readonly Product[], tiers: readonly TeamTier[], pricing?: Pricing): LibraryGroup[] {
  const groups = new Map<string, LibraryGroup>();
  for (const p of items) {
    const name = libraryGroup(p);
    let g = groups.get(name.key);
    if (!g) groups.set(name.key, (g = { ...name, items: [], order: {}, picks: {}, missing: [] }));
    g.items.push(p);
    if (p.budgetTier && tiers.some((t) => t.id === p.budgetTier)) (g.order[p.budgetTier] ??= []).push(p);
  }
  for (const g of groups.values()) {
    for (const [tier, list] of Object.entries(g.order)) {
      g.order[tier] = tierOrder(list, tier, pricing);
      g.picks[tier] = rankedPicks(list, tier, pricing)[0] ?? g.order[tier]![0]!;
    }
    const current = g.items.filter((p) => !p.discontinued);
    if (g.known && current.length > 1 && current.some((p) => !p.budgetTier || !g.picks[p.budgetTier])) g.missing = tiers.filter((t) => !g.picks[t.id]);
  }
  return [...groups.values()].sort((a, b) => Number(b.known) - Number(a.known) || a.label.localeCompare(b.label, undefined, { numeric: true }));
}

const byNumber = (a: number, b: number) => (a === b ? 0 : a < b ? -1 : 1);

/** Every item filed under a tier: the team's own order first (Aditya, 2026-12-23), then cheapest first, unpriced last. */
export function tierOrder(items: readonly Product[], tier: string, pricing?: Pricing): Product[] {
  const price = (p: Product) => (p.unitPrice.amount ? (pricing ? (convertMoney(p.unitPrice, pricing)?.amount ?? Infinity) : p.unitPrice.amount) : Infinity);
  return items
    .filter((p) => p.budgetTier === tier)
    .sort((a, b) => byNumber(a.tierRank ?? Infinity, b.tierRank ?? Infinity) || byNumber(price(a), price(b)));
}

/** The items autofill tries for a kind of device in a tier, in order. Discontinued and unpriced items are left out. */
export function rankedPicks(items: readonly Product[], tier: string, pricing?: Pricing): Product[] {
  return tierOrder(items, tier, pricing).filter((p) => !p.discontinued && p.unitPrice.amount > 0);
}

/** The library with the items of one kind and tier in this order. Only the items named are touched. */
export function orderTier(items: readonly Product[], ids: readonly string[]): { items: Product[]; changed: string[] } {
  const at = new Map(ids.map((id, i) => [id, i]));
  const changed: string[] = [];
  const next = items.map((p) => {
    const i = at.get(p.id);
    if (i === undefined || p.tierRank === i) return p;
    changed.push(p.id);
    return { ...p, tierRank: i };
  });
  return { items: next, changed };
}

/** What still needs doing before the library can fill tiers by itself. */
export interface LibraryReadiness {
  groups: LibraryGroup[];
  /** Groups with a tier nobody picked an item for. */
  missing: LibraryGroup[];
  /** Items whose kind is only known by category. */
  untyped: Product[];
  unpriced: Product[];
  stale: Product[];
  /** Items picked for a tier. */
  picked: number;
}

export function libraryReadiness(items: readonly Product[], tiers: readonly TeamTier[], now = new Date(), staleDays = PRICE_STALE_DAYS): LibraryReadiness {
  const groups = libraryGroups(items, tiers);
  const current = items.filter((p) => !p.discontinued);
  return {
    groups,
    missing: groups.filter((g) => g.missing.length),
    untyped: groups.filter((g) => !g.known).flatMap((g) => g.items.filter((p) => !p.discontinued)),
    unpriced: current.filter((p) => !p.unitPrice.amount),
    stale: items.filter((p) => priceAge(p, now, staleDays)?.stale),
    picked: groups.reduce((n, g) => n + Object.keys(g.picks).length, 0),
  };
}

/**
 * A first pass at the picks, from the team's own prices: in groups nobody has
 * touched, the cheapest item goes to the lowest tier, the dearest to the
 * highest, and the ones between are spread evenly. Groups with fewer priced
 * items than tiers, or in mixed currencies, are left for a person. Returns
 * tier ids by item id.
 */
export function suggestTierPicks(groups: readonly LibraryGroup[], tiers: readonly TeamTier[]): Map<string, string> {
  const out = new Map<string, string>();
  if (tiers.length < 2) return out;
  for (const g of groups) {
    if (!g.known || Object.keys(g.picks).length) continue;
    const priced = g.items.filter((p) => !p.discontinued && p.unitPrice.amount > 0).sort((a, b) => a.unitPrice.amount - b.unitPrice.amount);
    if (priced.length < tiers.length || new Set(priced.map((p) => `${p.unitPrice.currency}|${p.priceUnit}`)).size > 1) continue;
    tiers.forEach((t, i) => out.set(priced[Math.round((i * (priced.length - 1)) / (tiers.length - 1))]!.id, t.id));
  }
  return out;
}

/** An alternative the library can fill in on a flowmap. */
export interface TierFill {
  /** The product on the drawing. */
  productId: string;
  tier: TeamTier;
  product: Product;
}

export const sameItem = (a: Product, b: Product) => a.id === b.id || (!!a.model && libraryKey(a.brand, a.model) === libraryKey(b.brand, b.model));

/** Names of the ports in use on these devices that a product has nothing for. */
export function portsMissing(design: RoomDesign, objects: readonly DeviceObject[], product: Product): string[] {
  const used = new Set(design.connections.flatMap((c) => [`${c.from.objectId}|${c.from.portId}`, `${c.to.objectId}|${c.to.portId}`]));
  const lost = objects.flatMap((o) => matchPorts(o.ports, product.ports, new Set(o.ports.filter((x) => used.has(`${o.id}|${x.id}`)).map((x) => x.id))).lost.map((x) => x.name));
  return [...new Set(lost)];
}

/** The items of the library a product can be compared with: its group, when its kind is known or it is filed under a tier itself. */
export function comparable(product: Product, groups: ReadonlyMap<string, LibraryGroup>): LibraryGroup | undefined {
  const g = groups.get(libraryGroup(product).key);
  if (!g || g.known) return g;
  return Object.values(g.order).some((list) => list.some((p) => sameItem(p, product))) ? g : undefined;
}

/**
 * The alternatives a flowmap is missing that the library has a pick for: the
 * first in the team's order with a port for every cable, else the first. The
 * drawing itself is never changed, and an alternative already chosen is left
 * alone. Where only the category is known, a pick is used just for a device
 * that is one of that group's picks itself.
 */
export function tierFill(design: RoomDesign, library: readonly Product[], lookup: ProductLookup, pricing?: Pricing): TierFill[] {
  const others = alternativeTiers(pricing);
  if (!others.length || !library.some((p) => p.budgetTier)) return [];
  const groups = new Map(libraryGroups(library, teamTiers(pricing), pricing).map((g) => [g.key, g]));
  const out: TierFill[] = [];
  for (const productId of new Set(design.objects.flatMap((o) => (o.productId ? [o.productId] : [])))) {
    const product = design.products[productId] ?? lookup(productId);
    const g = product && comparable(product, groups);
    if (!product || !g) continue;
    const using = design.objects.filter((o) => o.productId === productId);
    for (const tier of others) {
      if (design.tiers?.[productId]?.alternatives[tier.id] || !g.order[tier.id]) continue;
      const usable = rankedPicks(g.order[tier.id]!, tier.id, pricing);
      const pick = usable.find((p) => !portsMissing(design, using, p).length) ?? usable[0] ?? g.picks[tier.id];
      if (!pick || pick.discontinued || sameItem(pick, product)) continue;
      out.push({ productId, tier, product: pick });
    }
  }
  return out;
}

/** The design with those alternatives filled in. */
export function applyTierFill(design: RoomDesign, fills: readonly TierFill[]): RoomDesign {
  return fills.reduce((d, f) => {
    // Which tier the library files it under says nothing about its place in this design.
    const { budgetTier: _tier, tierRank: _rank, ...product } = f.product;
    return setAlternative(d, f.productId, f.tier.id, product);
  }, design);
}

