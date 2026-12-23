import { CATEGORY_LABEL } from "./bom";
import { guessItemType, guessScreenInches, itemTypeOf } from "./itemTypeGuess";
import type { Product, RoomDesign } from "./model";
import type { ProductLookup } from "./ops";
import { priceAge, libraryKey } from "./priceList";
import { PRICE_STALE_DAYS, convertMoney, type Pricing, type TeamTier } from "./pricing";
import { alternativeTiers, setAlternative, teamTiers } from "./tiers";

/**
 * Budget tiers in the team library.
 *
 * Items of the same kind form a group: the same built-in item type (which
 * already carries a display's size), or, without one, the same category and
 * about the same screen size. Groups are worked out from the items each time,
 * never stored. In each group one item can be the team's pick for a tier
 * (`Product.budgetTier`), and a flowmap takes its alternatives from those
 * picks (`tierFill`).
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
  /** The team's pick in each tier, by tier id. */
  picks: Record<string, Product>;
  /** Tiers that still need a pick: only while the group has two or more current items, one of them not picked yet. */
  missing: TeamTier[];
}

/** The library grouped by kind: known kinds first, in the order of their label. */
export function libraryGroups(items: readonly Product[], tiers: readonly TeamTier[]): LibraryGroup[] {
  const groups = new Map<string, LibraryGroup>();
  for (const p of items) {
    const name = libraryGroup(p);
    let g = groups.get(name.key);
    if (!g) groups.set(name.key, (g = { ...name, items: [], picks: {}, missing: [] }));
    g.items.push(p);
    if (p.budgetTier && tiers.some((t) => t.id === p.budgetTier)) g.picks[p.budgetTier] ??= p;
  }
  for (const g of groups.values()) {
    const current = g.items.filter((p) => !p.discontinued);
    const picked = new Set(Object.values(g.picks).map((p) => p.id));
    if (g.known && current.length > 1 && current.some((p) => !picked.has(p.id))) g.missing = tiers.filter((t) => !g.picks[t.id]);
  }
  return [...groups.values()].sort((a, b) => Number(b.known) - Number(a.known) || a.label.localeCompare(b.label, undefined, { numeric: true }));
}

const byNumber = (a: number, b: number) => (a === b ? 0 : a < b ? -1 : 1);

/**
 * The items a kind of device can take in a tier, in the order autofill tries
 * them (Aditya, 2026-12-23): the team's own order first, then cheapest first
 * for items it hasn't put in order. Discontinued and unpriced items are left out.
 */
export function rankedPicks(items: readonly Product[], tier: string, pricing?: Pricing): Product[] {
  const price = (p: Product) => (pricing ? (convertMoney(p.unitPrice, pricing)?.amount ?? Infinity) : p.unitPrice.amount);
  return items
    .filter((p) => p.budgetTier === tier && !p.discontinued && p.unitPrice.amount > 0)
    .sort((a, b) => byNumber(a.tierRank ?? Infinity, b.tierRank ?? Infinity) || byNumber(price(a), price(b)));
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

const sameItem = (a: Product, b: Product) => a.id === b.id || (!!a.model && libraryKey(a.brand, a.model) === libraryKey(b.brand, b.model));

/**
 * The alternatives a flowmap is missing that the library has a pick for. The
 * drawing itself is never changed, and an alternative already chosen is left
 * alone. Where only the category is known, a pick is used just for a device
 * that is one of that group's picks itself.
 */
export function tierFill(design: RoomDesign, library: readonly Product[], lookup: ProductLookup, pricing?: Pick<Pricing, "tiers">): TierFill[] {
  const others = alternativeTiers(pricing);
  if (!others.length || !library.some((p) => p.budgetTier)) return [];
  const groups = new Map(libraryGroups(library, teamTiers(pricing)).map((g) => [g.key, g]));
  const out: TierFill[] = [];
  for (const productId of new Set(design.objects.flatMap((o) => (o.productId ? [o.productId] : [])))) {
    const product = design.products[productId] ?? lookup(productId);
    const g = product && groups.get(libraryGroup(product).key);
    if (!product || !g) continue;
    if (!g.known && !Object.values(g.picks).some((p) => sameItem(p, product))) continue;
    for (const tier of others) {
      const pick = g.picks[tier.id];
      if (!pick || pick.discontinued || sameItem(pick, product) || design.tiers?.[productId]?.alternatives[tier.id]) continue;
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

