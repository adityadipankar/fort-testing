import { CATEGORY_LABEL } from "./bom";
import type { TeamDeviceTypes } from "./deviceSpecs";
import { deviceKind, kindMatches, type DeviceKind } from "./deviceTypes";
import { guessItemType, itemTypeOf } from "./itemTypeGuess";
import type { DeviceObject, Product, RoomDesign } from "./model";
import type { ProductLookup } from "./ops";
import { priceAge, libraryKey } from "./priceList";
import { BASE_TIER, PRICE_STALE_DAYS, convertMoney, type Pricing, type TeamTier } from "./pricing";
import { alternativeTiers, matchPorts, setAlternative, teamTiers } from "./tiers";

/**
 * Budget tiers in the team library.
 *
 * Items of the same kind form a group: the same device type with the same
 * specs set on the flowmap, such as a display's size (deviceTypes.ts). Groups
 * are worked out from the items each time,
 * never stored. An item is filed under one or more tiers (`Product.tierIds`;
 * Standard when nobody has said), any number of items can share a tier, in the
 * team's own order there (`Product.tierRanks`), and a flowmap takes its
 * alternatives from the first that fits (`tierFill`).
 */

/** An item saved when it could have one tier, in today's form. */
export function withTierIds(p: Product): Product {
  if (p.budgetTier === undefined && p.tierRank === undefined) return p;
  const { budgetTier, tierRank, ...rest } = p;
  if (rest.tierIds || !budgetTier) return rest;
  return { ...rest, tierIds: [budgetTier], ...(tierRank === undefined ? {} : { tierRanks: { [budgetTier]: tierRank } }) };
}

/** A catalog item as a design keeps it: where the catalog files it says nothing about its place there. */
export function withoutTierIds(p: Product): Product {
  const { tierIds: _ids, tierRanks: _ranks, budgetTier: _tier, tierRank: _rank, ...product } = p;
  return product;
}

/** The team's tiers an item is in, lowest first. One nobody filed, or only under tiers the team has since removed, is in Standard. */
export function itemTiers(p: Product, tiers: readonly TeamTier[]): TeamTier[] {
  const ids = withTierIds(p).tierIds ?? [];
  const mine = tiers.filter((t) => ids.includes(t.id));
  return mine.length ? mine : tiers.filter((t) => t.id === BASE_TIER);
}

/** Whether someone chose the tiers it is in. */
const filed = (p: Product, tiers: readonly TeamTier[]): boolean => {
  const ids = withTierIds(p).tierIds ?? [];
  return tiers.some((t) => ids.includes(t.id));
};

/** An item filed under these tiers. It goes last in a tier it joins, and tiers the team has removed are remembered. */
export function setItemTiers(p: Product, ids: readonly string[], tiers: readonly TeamTier[]): Product {
  const item = withTierIds(p);
  const removed = (item.tierIds ?? []).filter((id) => !tiers.some((t) => t.id === id));
  const known = tiers.filter((t) => ids.includes(t.id)).map((t) => t.id);
  const tierIds = [...(known.length ? known : [BASE_TIER]), ...removed];
  const ranks = Object.entries(item.tierRanks ?? {}).filter(([id]) => tierIds.includes(id));
  return { ...item, tierIds, tierRanks: ranks.length ? Object.fromEntries(ranks) : undefined };
}

export interface LibraryGroupName {
  key: string;
  label: string;
  /** False when only the category is known, so the items may not be alike at all. */
  known: boolean;
  /** Its device type and the specs that have to match, for devices. */
  kind?: DeviceKind;
}

/** The group an item belongs to, under the team's device types. */
export function libraryGroup(p: Product, team?: TeamDeviceTypes): LibraryGroupName {
  const kind = deviceKind(p, team);
  if (kind) return { key: kind.key, label: kind.label, known: true, kind };
  // Cables have no specs to set: each built-in type is a kind.
  const type = itemTypeOf(guessItemType(p));
  if (type) return { key: type.id, label: type.name, known: true };
  return { key: p.category, label: `${CATEGORY_LABEL[p.category]}, type not set`, known: false };
}

export interface LibraryGroup extends LibraryGroupName {
  items: Product[];
  /** The items in each tier, first choice first, by tier id. */
  order: Record<string, Product[]>;
  /** The team's first choice in each tier, by tier id. */
  picks: Record<string, Product>;
  /** Tiers with no item: only while the group has two or more current items, one of them not filed by anyone yet. */
  missing: TeamTier[];
}

/** The library grouped by kind: known kinds first, in the order of their label. */
export function libraryGroups(items: readonly Product[], tiers: readonly TeamTier[], pricing?: Pricing, deviceTypes = pricing?.deviceTypes): LibraryGroup[] {
  const groups = new Map<string, LibraryGroup>();
  for (const p of items) {
    const name = libraryGroup(p, deviceTypes);
    let g = groups.get(name.key);
    if (!g) groups.set(name.key, (g = { ...name, items: [], order: {}, picks: {}, missing: [] }));
    g.items.push(p);
    for (const t of itemTiers(p, tiers)) (g.order[t.id] ??= []).push(p);
  }
  for (const g of groups.values()) {
    for (const [tier, list] of Object.entries(g.order)) {
      g.order[tier] = inOrder(list, tier, tiers, pricing);
      g.picks[tier] = g.order[tier]!.find(quotable) ?? g.order[tier]![0]!;
    }
    const current = g.items.filter((p) => !p.discontinued);
    if (g.known && current.length > 1 && current.some((p) => !filed(p, tiers))) g.missing = tiers.filter((t) => !g.picks[t.id]);
  }
  return [...groups.values()].sort((a, b) => Number(b.known) - Number(a.known) || a.label.localeCompare(b.label, undefined, { numeric: true }));
}

const byNumber = (a: number, b: number) => (a === b ? 0 : a < b ? -1 : 1);

const quotable = (p: Product) => !p.discontinued && p.unitPrice.amount > 0;

/** Items of one tier in order: the team's own order first (Aditya, 2026-12-23), then the ones someone filed there, then the rest; cheapest first, unpriced last. */
function inOrder(items: readonly Product[], tier: string, tiers: readonly TeamTier[], pricing?: Pricing): Product[] {
  const price = (p: Product) => (p.unitPrice.amount ? (pricing ? (convertMoney(p.unitPrice, pricing)?.amount ?? Infinity) : p.unitPrice.amount) : Infinity);
  const rank = (p: Product) => withTierIds(p).tierRanks?.[tier] ?? Infinity;
  return [...items].sort((a, b) => byNumber(rank(a), rank(b)) || Number(filed(b, tiers)) - Number(filed(a, tiers)) || byNumber(price(a), price(b)));
}

/** Every item in a tier, in order. */
export function tierOrder(items: readonly Product[], tier: string, pricing?: Pricing): Product[] {
  const tiers = teamTiers(pricing);
  return inOrder(items.filter((p) => itemTiers(p, tiers).some((t) => t.id === tier)), tier, tiers, pricing);
}

/** The items autofill tries for a kind of device in a tier, in order. Discontinued and unpriced items are left out. */
export function rankedPicks(items: readonly Product[], tier: string, pricing?: Pricing): Product[] {
  return tierOrder(items, tier, pricing).filter(quotable);
}

/** The library with the items of one kind in this order in a tier. Only the items named are touched, and their other tiers keep their order. */
export function orderTier(items: readonly Product[], tier: string, ids: readonly string[], tiers: readonly TeamTier[]): { items: Product[]; changed: string[] } {
  const at = new Map(ids.map((id, i) => [id, i]));
  const changed: string[] = [];
  const next = items.map((p) => {
    const i = at.get(p.id);
    if (i === undefined || withTierIds(p).tierRanks?.[tier] === i) return p;
    changed.push(p.id);
    const item = setItemTiers(p, itemTiers(p, tiers).map((t) => t.id), tiers);
    return { ...item, tierRanks: { ...item.tierRanks, [tier]: i } };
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

export function libraryReadiness(items: readonly Product[], tiers: readonly TeamTier[], now = new Date(), staleDays = PRICE_STALE_DAYS, deviceTypes?: TeamDeviceTypes): LibraryReadiness {
  const groups = libraryGroups(items, tiers, undefined, deviceTypes);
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
    if (!g.known || g.items.some((p) => filed(p, tiers))) continue;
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
  /** What it becomes there; the drawing's own product when that is the team's choice in this tier too. */
  product: Product;
}

export const sameItem = (a: Product, b: Product) => a.id === b.id || (!!a.model && libraryKey(a.brand, a.model) === libraryKey(b.brand, b.model));

/** Names of the ports in use on these devices that a product has nothing for. */
export function portsMissing(design: RoomDesign, objects: readonly DeviceObject[], product: Product): string[] {
  const used = new Set(design.connections.flatMap((c) => [`${c.from.objectId}|${c.from.portId}`, `${c.to.objectId}|${c.to.portId}`]));
  const lost = objects.flatMap((o) => matchPorts(o.ports, product.ports, new Set(o.ports.filter((x) => used.has(`${o.id}|${x.id}`)).map((x) => x.id))).lost.map((x) => x.name));
  return [...new Set(lost)];
}

/**
 * The items of the library a product can be compared with: those of its device
 * type that match every spec set on the flowmap. One whose type can't be told
 * is compared within its category, when someone filed it under a tier.
 */
export function comparable(product: Product, groups: ReadonlyMap<string, LibraryGroup>, pricing?: Pick<Pricing, "deviceTypes">): LibraryGroup | undefined {
  const mine = libraryGroup(product, pricing?.deviceTypes);
  const { kind } = mine;
  if (!kind) {
    const g = groups.get(mine.key);
    return !g || g.known || g.items.some((p) => (p.tierIds || p.budgetTier) && sameItem(p, product)) ? g : undefined;
  }
  const exact = groups.get(mine.key);
  // A spec nobody has set on the device matches any value, so several groups can do.
  const more = [...groups.values()].filter((g) => g !== exact && g.kind && kindMatches(kind, g.kind));
  const [first, ...rest] = exact ? [exact, ...more] : more;
  if (!first || !rest.length) return first;
  const all: LibraryGroup = { ...first, ...mine, items: [...first.items], order: { ...first.order }, picks: { ...first.picks }, missing: [] };
  for (const g of rest) {
    all.items.push(...g.items);
    for (const [tier, list] of Object.entries(g.order)) all.order[tier] = [...(all.order[tier] ?? []), ...list];
    all.picks = { ...g.picks, ...all.picks };
  }
  return all;
}

/** The first in the team's order that is still made and has a port for every cable; one with a price before any without. */
export function firstThatFits(design: RoomDesign, using: readonly DeviceObject[], ordered: readonly Product[]): Product | undefined {
  const fits = (p: Product) => !portsMissing(design, using, p).length;
  return ordered.filter(quotable).find(fits) ?? ordered.filter((p) => !p.discontinued && !quotable(p)).find(fits);
}

/**
 * The alternatives a flowmap is missing that the library has a pick for: the
 * first in the team's order with a port for every cable. Where nothing fits,
 * the device still needs a pick. The drawing itself is never changed, and a
 * tier already decided is left alone. Where only the category is known, a pick is used just for a device
 * that is one of that group's picks itself.
 */
export function tierFill(design: RoomDesign, library: readonly Product[], lookup: ProductLookup, pricing?: Pricing): TierFill[] {
  const others = alternativeTiers(pricing);
  // Once the client has approved a budget there are no other tiers to fill.
  if (!others.length || !library.length || design.budgetLock) return [];
  const groups = new Map(libraryGroups(library, teamTiers(pricing), pricing).map((g) => [g.key, g]));
  const out: TierFill[] = [];
  for (const productId of new Set(design.objects.flatMap((o) => (o.productId ? [o.productId] : [])))) {
    const product = design.products[productId] ?? lookup(productId);
    const g = product && comparable(product, groups, pricing);
    if (!product || !g) continue;
    const using = design.objects.filter((o) => o.productId === productId);
    for (const tier of others) {
      if (design.tiers?.[productId]?.alternatives[tier.id] || !g.order[tier.id]) continue;
      const pick = firstThatFits(design, using, g.order[tier.id]!);
      if (pick) out.push({ productId, tier, product: sameItem(pick, product) ? { ...product, id: productId } : pick });
    }
  }
  return out;
}

/** The design with those alternatives filled in. */
export function applyTierFill(design: RoomDesign, fills: readonly TierFill[]): RoomDesign {
  return fills.reduce((d, f) => setAlternative(d, f.productId, f.tier.id, withoutTierIds(f.product)), design);
}

