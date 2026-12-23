import { applyDiscount, type PricedTotals } from "./changeOrder";
import type { Money } from "./model";
import { BASE_TIER, taxAmount, type TeamTier } from "./pricing";
import type { ProposalDiscount } from "./proposal";

/**
 * Letting a client mix a proposal's budget tiers. The offer is what the client
 * sees, copied when the link is made so its prices hold still while they
 * decide. It has price differences and totals, never unit prices or costs.
 */
export interface ChoiceOffer {
  currency: string;
  /** The tiers something differs in, lowest first, with the one on the drawing. */
  tiers: TeamTier[];
  /** The tier the team recommends. */
  recommended?: string;
  rooms: ChoiceRoom[];
  discount?: ProposalDiscount;
  taxes: { id: string; name: string; percent: number }[];
}

/** One priced part of the proposal: a flowmap, or a BOM sheet, which has nothing to choose. */
export interface ChoiceRoom {
  /** The flowmap's or sheet's id. */
  id: string;
  name: string;
  /** The flowmap's name, shown when a room has more than one. */
  flowmap: string;
  /** Before discount and tax, as drawn, in minor units. */
  subtotal: number;
  items: ChoiceItem[];
  /** Products that are the same whatever is chosen. */
  fixed: { product: string; quantity: number }[];
}

/** Something to choose: a product, or several that are chosen together. */
export interface ChoiceItem {
  id: string;
  title: string;
  /** One for each tier it differs in, and the one on the drawing. */
  options: ChoiceOption[];
}
export interface ChoiceOption {
  tier: string;
  products: { product: string; quantity: number }[];
  /** Against the drawing, before discount and tax, in minor units. */
  delta: number;
}

/** The tier chosen for each item, by its id. Missing = the one on the drawing. */
export type ChoicePicks = Record<string, string>;

const itemsOf = (offer: ChoiceOffer) => offer.rooms.flatMap((r) => r.items);
const optionOf = (item: ChoiceItem, tier: string | undefined) => item.options.find((o) => o.tier === tier) ?? item.options.find((o) => o.tier === BASE_TIER)!;

export const pickedOption = (item: ChoiceItem, picks: ChoicePicks): ChoiceOption => optionOf(item, picks[item.id]);

/** Every item's pick, spelled out. Null when a pick isn't on offer. */
export function completePicks(offer: ChoiceOffer, picks: ChoicePicks): ChoicePicks | null {
  const items = new Map(itemsOf(offer).map((i) => [i.id, i]));
  for (const [id, tier] of Object.entries(picks)) if (!items.get(id)?.options.some((o) => o.tier === tier)) return null;
  return Object.fromEntries([...items.values()].map((i) => [i.id, pickedOption(i, picks).tier]));
}

/** Set every item, or one room's, to a tier. Items without that tier go to the one on the drawing. */
export function pickTier(offer: ChoiceOffer, picks: ChoicePicks, tier: string, roomId?: string): ChoicePicks {
  const items = offer.rooms.filter((r) => !roomId || r.id === roomId).flatMap((r) => r.items);
  return { ...picks, ...Object.fromEntries(items.map((i) => [i.id, optionOf(i, tier).tier])) };
}

/** The tier the whole offer, or one room, is in; undefined when it's a mix. */
export function pickedTier(offer: ChoiceOffer, picks: ChoicePicks, roomId?: string): string | undefined {
  const items = offer.rooms.filter((r) => !roomId || r.id === roomId).flatMap((r) => r.items);
  return offer.tiers.find((t) => items.every((i) => pickedOption(i, picks).tier === optionOf(i, t.id).tier))?.id;
}

/** The totals of a mix, added up as the proposal does. */
export function choiceTotals(offer: ChoiceOffer, picks: ChoicePicks): PricedTotals & { subtotal: Money; total: Money } {
  const money = (amount: number): Money => ({ currency: offer.currency, amount });
  const rooms = offer.rooms.map((r) => r.subtotal + r.items.reduce((n, i) => n + pickedOption(i, picks).delta, 0));
  const before = rooms.reduce((n, r) => n + r, 0);
  const discount = applyDiscount(money(before), offer.discount);
  const subtotal = before - (discount?.amount.amount ?? 0);
  // Without a discount each BOM rounds its own tax, as it's printed.
  const taxes = offer.taxes.map((t) => ({ name: t.name, percent: t.percent, amount: money((discount ? [subtotal] : rooms).reduce((n, r) => n + taxAmount(r, t.percent), 0)) }));
  return { subtotal: money(subtotal), ...(discount ? { discount } : {}), taxes, total: money(subtotal + taxes.reduce((n, t) => n + t.amount.amount, 0)) };
}

/** What a mix changes from the drawing, in words, kept with the client's answer. */
export interface ChoiceChange {
  itemId: string;
  room: string;
  title: string;
  tier: string;
  from: string;
  to: string;
}
const productsText = (o: ChoiceOption) => o.products.map((p) => `${p.product}${p.quantity > 1 ? ` × ${p.quantity}` : ""}`).join(", ");
export function choiceChanges(offer: ChoiceOffer, picks: ChoicePicks): ChoiceChange[] {
  return offer.rooms.flatMap((r) =>
    r.items.flatMap((i) => {
      const to = pickedOption(i, picks);
      if (to.tier === BASE_TIER) return [];
      return [{ itemId: i.id, room: r.name, title: i.title, tier: offer.tiers.find((t) => t.id === to.tier)?.name ?? to.tier, from: productsText(optionOf(i, BASE_TIER)), to: productsText(to) }];
    }),
  );
}

/** Whether two offers are the same to a client: products, tiers, prices, discount and taxes. */
export const sameOffer = (a: ChoiceOffer, b: ChoiceOffer): boolean => canonical(a) === canonical(b);
/** JSON with its keys in order: the database doesn't keep the order they were saved in. */
const canonical = (v: unknown): string =>
  JSON.stringify(v, (_, x: unknown) => (x && typeof x === "object" && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1))) : x));

/** What one option on its own does to the drawing's total, discount and tax included, in minor units. */
export const optionDifference = (offer: ChoiceOffer, item: ChoiceItem, option: ChoiceOption): number =>
  choiceTotals(offer, { [item.id]: option.tier }).total.amount - choiceTotals(offer, {}).total.amount;
