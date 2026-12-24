import { describe, expect, it } from "vitest";
import {
  diffPricedSnapshots,
  formatMoneyDelta,
  pricedSnapshot,
  productLookup,
  proposalExpired,
  richPlainText,
  SAMPLE_PRODUCTS,
  sampleDesign,
  sumBomTotals,
  applyDiscount,
  generateBom,
  resolvePricing,
  splitSchedule,
  defaultBillingSchedule,
  type PricedLine,
  type PricedSnapshot,
} from "../src";

const usd = (amount: number) => ({ amount, currency: "USD" });
const line = (key: string, quantity: number, unit: number, currency = "USD"): PricedLine => ({
  key,
  productId: key.split("@")[0]!,
  brand: "Brand",
  model: key.toUpperCase(),
  name: `Item ${key}`,
  location: "Wall",
  quantity,
  unitPrice: { amount: unit, currency },
  total: { amount: unit * quantity, currency },
});
const snap = (lines: PricedLine[], taxPercent = 0): PricedSnapshot => {
  const sub = lines.reduce((n, l) => n + l.total.amount, 0);
  const tax = Math.round((sub * taxPercent) / 100);
  return {
    groups: [{ optionId: "opt_a", name: "Option A", room: "Boardroom", lines }],
    subtotal: usd(sub),
    taxes: taxPercent ? [{ name: "Tax", percent: taxPercent, amount: usd(tax) }] : [],
    total: usd(sub + tax),
  };
};

describe("change orders", () => {
  const accepted = snap([line("tv@Wall", 1, 100_000), line("cam@Wall", 2, 50_000), line("mic@Wall", 4, 10_000)], 10);

  it("finds nothing when nothing changed", () => {
    const d = diffPricedSnapshots(accepted, structuredClone(accepted));
    expect(d.lines).toEqual([]);
    expect(d.changed).toBe(false);
    expect(d.delta).toEqual(usd(0));
  });

  it("lists added, removed, quantity and price changes with their amounts", () => {
    const now = snap([line("tv@Wall", 1, 120_000), line("cam@Wall", 3, 50_000), line("dsp@Rack", 1, 80_000)], 10);
    const d = diffPricedSnapshots(accepted, now);
    const by = Object.fromEntries(d.lines.map((l) => [l.model, l]));
    expect(by["TV@WALL"]).toMatchObject({ change: "changed", delta: usd(20_000), before: { quantity: 1 }, after: { quantity: 1 } });
    expect(by["CAM@WALL"]).toMatchObject({ change: "changed", delta: usd(50_000), before: { quantity: 2 }, after: { quantity: 3 } });
    expect(by["DSP@RACK"]).toMatchObject({ change: "added", before: null, delta: usd(80_000) });
    expect(by["MIC@WALL"]).toMatchObject({ change: "removed", after: null, delta: usd(-40_000) });
    // Removed lines come after the rest.
    expect(d.lines.at(-1)!.change).toBe("removed");
    expect(d.changed).toBe(true);
  });

  it("adds up the totals with tax", () => {
    const now = snap([line("tv@Wall", 1, 100_000), line("cam@Wall", 2, 50_000), line("mic@Wall", 4, 10_000), line("dsp@Rack", 1, 50_000)], 10);
    const d = diffPricedSnapshots(accepted, now);
    expect(d.before.total).toEqual(usd(264_000));
    expect(d.after.total).toEqual(usd(319_000));
    expect(d.subtotalDelta).toEqual(usd(50_000));
    expect(d.delta).toEqual(usd(55_000));
  });

  it("notices a tax change with the same lines", () => {
    const d = diffPricedSnapshots(accepted, snap(accepted.groups[0]!.lines, 20));
    expect(d.lines).toEqual([]);
    expect(d.changed).toBe(true);
    expect(d.delta).toEqual(usd(24_000));
  });

  it("gives no amount across currencies", () => {
    const now = { ...snap([line("tv@Wall", 1, 100_000, "EUR")]), subtotal: { amount: 100_000, currency: "EUR" }, total: { amount: 100_000, currency: "EUR" } };
    const d = diffPricedSnapshots(accepted, now);
    expect(d.lines.find((l) => l.model === "TV@WALL")).toMatchObject({ change: "changed", delta: null });
    expect(d.delta).toBeNull();
    expect(d.changed).toBe(true);
  });

  it("prices a snapshot as the BOM does, one group per flowmap", () => {
    const s = pricedSnapshot([{ optionId: "o1", name: "Option A", room: "Room", design: sampleDesign() }], productLookup(SAMPLE_PRODUCTS));
    expect(s.groups[0]!.lines.length).toBeGreaterThan(0);
    expect(s.total!.amount).toBe(s.groups[0]!.lines.reduce((n, l) => n + l.total.amount, 0));
  });

  it("formats differences with a sign", () => {
    expect(formatMoneyDelta(usd(120_000))).toBe("+$1,200.00");
    expect(formatMoneyDelta(usd(-8_000))).toBe("-$80.00");
    expect(formatMoneyDelta(usd(0))).toBe("$0.00");
  });
});

describe("proposal validity and terms", () => {
  it("expires after the last day", () => {
    expect(proposalExpired(undefined)).toBe(false);
    expect(proposalExpired("2026-12-21", new Date("2026-12-21T23:00:00Z"))).toBe(false);
    expect(proposalExpired("2026-12-21", new Date("2026-12-22T00:00:01Z"))).toBe(true);
  });
  it("reads rich text as plain text", () => {
    const doc = {
      type: "doc",
      content: [
        { type: "paragraph", content: [{ type: "text", text: "Payment " }, { type: "text", text: "50%", marks: [{ type: "bold" }] }, { type: "text", text: " upfront." }] },
        { type: "bulletList", content: [{ type: "listItem", content: [{ type: "paragraph", content: [{ type: "text", text: "Net 30" }] }] }] },
      ],
    };
    expect(richPlainText(doc)).toBe("Payment 50% upfront.\n• Net 30");
  });
});

describe("a discount on the proposal", () => {
  const pricing = resolvePricing({ taxRates: [{ id: "t", name: "VAT", percent: 20, default: true }] });
  const design = sampleDesign();
  const lookup = productLookup(SAMPLE_PRODUCTS);
  const group = { optionId: "a", name: "A", room: "R", design };
  const bom = generateBom(design, lookup, pricing);

  it("comes off before tax, and never more than there is", () => {
    const full = sumBomTotals([bom])!;
    const off = sumBomTotals([bom], { kind: "percent", value: 10 })!;
    const tenth = Math.round(full.subtotal.amount / 10);
    expect(off.discount).toEqual({ before: full.subtotal, amount: usd(tenth), percent: 10 });
    expect(off.subtotal.amount).toBe(full.subtotal.amount - tenth);
    expect(off.taxes[0]!.amount.amount).toBe(Math.round(off.subtotal.amount * 0.2));
    expect(off.total.amount).toBe(off.subtotal.amount + off.taxes[0]!.amount.amount);
    expect(sumBomTotals([bom], { kind: "amount", value: 9e12, currency: "USD" })!.total.amount).toBe(0);
    // Typed in another currency, it isn't guessed at.
    expect(applyDiscount(full.subtotal, { kind: "amount", value: 100, currency: "EUR" })).toBeUndefined();
    expect(sumBomTotals([bom], { kind: "percent", value: 0 })).toEqual(full);
  });

  it("carries into change orders and what's invoiced", () => {
    const before = pricedSnapshot([group], lookup, pricing);
    const after = { ...before, ...sumBomTotals([bom], { kind: "amount", value: 50_000, currency: "USD" })! };
    const d = diffPricedSnapshots(before, after);
    expect(d.lines).toEqual([]);
    expect(d.changed).toBe(true);
    expect(d.subtotalDelta).toEqual(usd(-50_000));
    expect(d.delta).toEqual(usd(-60_000));
    expect(d.after.discount?.amount).toEqual(usd(50_000));
    const { splits } = splitSchedule(defaultBillingSchedule(), { subtotal: after.subtotal.amount, taxes: after.taxes.map((t) => ({ ...t, amount: t.amount.amount })) });
    expect(splits.reduce((n, s) => n + s.total, 0)).toBe(after.total.amount);
  });
});
