import { generateBom, type Bom } from "./bom";
import type { Money, RoomDesign } from "./model";
import type { ProductLookup } from "./ops";
import { taxAmount, type Pricing } from "./pricing";
import type { ProposalDiscount } from "./proposal";

/**
 * Change orders: what a proposal's priced lines were when the client accepted
 * it (a snapshot kept with the acceptance), and what changed since, line by
 * line and in total. Prices come from the same BOMs as the Investment page.
 */

/** An amount that can be negative (a saving), in minor units. */
export interface MoneyDelta {
  amount: number;
  currency: string;
}

export interface PricedLine {
  /** The BOM line's key: product and location. */
  key: string;
  productId: string;
  brand: string;
  model: string;
  name: string;
  location: string;
  quantity: number;
  unitPrice: Money;
  total: Money;
}

/** One flowmap's priced lines. */
export interface PricedGroup {
  optionId: string;
  /** The flowmap's name. */
  name: string;
  /** Its room's name. */
  room: string;
  lines: PricedLine[];
}

/** Money taken off a proposal before tax. */
export interface AppliedDiscount {
  /** The lines' total before it. */
  before: Money;
  /** What it takes off. */
  amount: Money;
  /** When it was given as a percentage. */
  percent?: number;
}

export interface PricedTotals {
  /** Before tax and after any discount, so it's what gets billed; null when the lines mix currencies. */
  subtotal: Money | null;
  /** The discount already taken off `subtotal`. */
  discount?: AppliedDiscount;
  taxes: { name: string; percent: number; amount: Money }[];
  total: Money | null;
}

export interface PricedSnapshot extends PricedTotals {
  groups: PricedGroup[];
}

/** What a discount takes off an amount: never more than all of it, and nothing when it's set in another currency. */
export function applyDiscount(before: Money, discount: ProposalDiscount | undefined): AppliedDiscount | undefined {
  if (!discount?.value || (discount.kind === "amount" && discount.currency !== before.currency)) return undefined;
  const off = discount.kind === "percent" ? Math.round((before.amount * discount.value) / 100) : Math.round(discount.value);
  const amount = Math.min(off, before.amount);
  return amount > 0 ? { before, amount: { currency: before.currency, amount }, ...(discount.kind === "percent" ? { percent: discount.value } : {}) } : undefined;
}

/** Every BOM's subtotal, taxes and total added up, less the proposal's discount; null when any is unpriced or they mix currencies. */
export function sumBomTotals(boms: Bom[], discount?: ProposalDiscount): (PricedTotals & { subtotal: Money; total: Money }) | null {
  const priced = boms.filter((b) => b.lines.length);
  if (!priced.length || priced.some((b) => !b.subtotal || !b.grandTotal)) return null;
  const currency = priced[0]!.subtotal!.currency;
  if (priced.some((b) => b.subtotal!.currency !== currency)) return null;
  const taxes = new Map<string, { name: string; percent: number; amount: Money }>();
  for (const b of priced)
    for (const t of b.taxes) {
      const cur = taxes.get(t.id);
      taxes.set(t.id, { name: t.name, percent: t.percent, amount: { currency, amount: (cur?.amount.amount ?? 0) + t.amount.amount } });
    }
  const add = (f: (b: Bom) => Money) => ({ currency, amount: priced.reduce((n, b) => n + f(b).amount, 0) });
  const before = add((b) => b.subtotal!);
  const off = applyDiscount(before, discount);
  if (!off) return { subtotal: before, taxes: [...taxes.values()], total: add((b) => b.grandTotal!) };
  // Tax is charged on what's left.
  const subtotal = { currency, amount: before.amount - off.amount.amount };
  const after = [...taxes.values()].map((t) => ({ ...t, amount: { currency, amount: taxAmount(subtotal.amount, t.percent) } }));
  return { subtotal, discount: off, taxes: after, total: { currency, amount: subtotal.amount + after.reduce((n, t) => n + t.amount.amount, 0) } };
}

/** The priced lines of the given BOMs, one group per flowmap, with their totals. */
export function snapshotOfBoms(groups: { optionId: string; name: string; room: string; bom: Bom }[], discount?: ProposalDiscount): PricedSnapshot {
  const sum = sumBomTotals(groups.map((g) => g.bom), discount);
  return {
    groups: groups.map((g) => ({
      optionId: g.optionId,
      name: g.name,
      room: g.room,
      lines: g.bom.lines.map((l) => ({
        key: l.key,
        productId: l.productId,
        brand: l.brand,
        model: l.model,
        name: l.name,
        location: l.location,
        quantity: l.quantity,
        unitPrice: l.unitPrice,
        total: l.total,
      })),
    })),
    subtotal: sum?.subtotal ?? null,
    ...(sum?.discount ? { discount: sum.discount } : {}),
    taxes: sum?.taxes ?? [],
    total: sum?.total ?? null,
  };
}

/** The priced lines of the given flowmaps, as the Investment page prices them. */
export function pricedSnapshot(flowmaps: { optionId: string; name: string; room: string; design: RoomDesign }[], lookup: ProductLookup, pricing?: Pricing): PricedSnapshot {
  return snapshotOfBoms(flowmaps.map((f) => ({ ...f, bom: generateBom(f.design, lookup, pricing) })));
}

export type ChangeKind = "added" | "removed" | "changed";

export interface ChangeLine {
  change: ChangeKind;
  /** The flowmap and room it belongs to. */
  flowmap: string;
  room: string;
  brand: string;
  model: string;
  name: string;
  location: string;
  before: { quantity: number; unitPrice: Money; total: Money } | null;
  after: { quantity: number; unitPrice: Money; total: Money } | null;
  /** What it adds to the total before tax (negative: takes off); null when the prices are in different currencies. */
  delta: MoneyDelta | null;
}

export interface ChangeOrderDiff {
  lines: ChangeLine[];
  before: PricedTotals;
  after: PricedTotals;
  /** New total less the accepted total; null when either is unpriced or they're in different currencies. */
  delta: MoneyDelta | null;
  /** Before-tax difference, the same way. */
  subtotalDelta: MoneyDelta | null;
  /** Anything to show: a line changed, or the totals differ (taxes changed). */
  changed: boolean;
}

const minus = (a: Money | null, b: Money | null): MoneyDelta | null =>
  a && b && a.currency === b.currency ? { amount: a.amount - b.amount, currency: a.currency } : null;
const sameMoney = (a: Money, b: Money) => a.amount === b.amount && a.currency === b.currency;

const totals = (s: PricedSnapshot): PricedTotals => ({ subtotal: s.subtotal, ...(s.discount ? { discount: s.discount } : {}), taxes: s.taxes, total: s.total });

/** What changed between the accepted priced lines and the current ones. Lines match by flowmap, product and location. */
export function diffPricedSnapshots(before: PricedSnapshot, after: PricedSnapshot): ChangeOrderDiff {
  type Entry = { g: PricedGroup; l: PricedLine };
  const index = (s: PricedSnapshot) => {
    const m = new Map<string, Entry>();
    for (const g of s.groups) for (const l of g.lines) m.set(`${g.optionId}|${l.key}`, { g, l });
    return m;
  };
  const was = index(before);
  const now = index(after);
  const part = (l: PricedLine) => ({ quantity: l.quantity, unitPrice: l.unitPrice, total: l.total });
  const line = (change: ChangeKind, e: Entry, b: PricedLine | null, a: PricedLine | null): ChangeLine => ({
    change,
    flowmap: e.g.name,
    room: e.g.room,
    brand: e.l.brand,
    model: e.l.model,
    name: e.l.name,
    location: e.l.location,
    before: b && part(b),
    after: a && part(a),
    delta: a && b ? minus(a.total, b.total) : a ? { ...a.total } : b ? { amount: -b.total.amount, currency: b.total.currency } : null,
  });

  const lines: ChangeLine[] = [];
  // In the current order, removed lines after the rest of their flowmap's.
  for (const [k, e] of now) {
    const old = was.get(k);
    if (!old) lines.push(line("added", e, null, e.l));
    else if (old.l.quantity !== e.l.quantity || !sameMoney(old.l.unitPrice, e.l.unitPrice)) lines.push(line("changed", e, old.l, e.l));
  }
  for (const [k, e] of was) if (!now.has(k)) lines.push(line("removed", e, e.l, null));

  const delta = minus(after.total, before.total);
  const subtotalDelta = minus(after.subtotal, before.subtotal);
  const totalsDiffer = !!before.total !== !!after.total || (!!delta && delta.amount !== 0) || (!delta && !!before.total && !!after.total);
  return {
    lines,
    before: totals(before),
    after: totals(after),
    delta,
    subtotalDelta,
    changed: lines.length > 0 || totalsDiffer,
  };
}

/** A difference with its sign, e.g. "+$1,200.00", "−$80.00", "$0.00". */
export function formatMoneyDelta(m: MoneyDelta, locale = "en-US"): string {
  return new Intl.NumberFormat(locale, { style: "currency", currency: m.currency, signDisplay: "exceptZero" }).format(m.amount / 100);
}
