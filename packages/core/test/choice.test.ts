import { describe, expect, it } from "vitest";
import { choiceChanges, choiceTotals, completePicks, optionDifference, pickTier, pickedTier, sameOffer, type ChoiceOffer } from "../src";

const item = (id: string, deltas: Record<string, number>) => ({ id, title: id, options: Object.entries({ standard: 0, ...deltas }).map(([tier, delta]) => ({ tier, delta, products: [{ product: `${id} ${tier}`, quantity: 2 }] })) });
const room = (id: string, subtotal: number, items: ReturnType<typeof item>[]) => ({ id, name: id, flowmap: "Option A", subtotal, items, fixed: [] });
const offer: ChoiceOffer = {
  currency: "USD",
  tiers: [
    { id: "essential", name: "Essential" },
    { id: "standard", name: "Standard" },
    { id: "premium", name: "Premium" },
  ],
  rooms: [room("board", 100_05, [item("display", { essential: -20_00, premium: 50_00 }), item("camera", { premium: 30_00 })]), room("huddle", 50_05, [item("screen", { essential: -10_00 })])],
  taxes: [{ id: "t", name: "Tax", percent: 10 }],
};

describe("choosing between budget tiers", () => {
  it("sets a tier everywhere or in one room, keeping the drawing's where there isn't one", () => {
    const all = pickTier(offer, {}, "essential");
    expect(all).toEqual({ display: "essential", camera: "standard", screen: "essential" });
    expect(pickedTier(offer, all)).toBe("essential");
    const mix = pickTier(offer, all, "premium", "board");
    expect(mix).toEqual({ display: "premium", camera: "premium", screen: "essential" });
    expect(pickedTier(offer, mix)).toBeUndefined();
    expect(pickedTier(offer, mix, "board")).toBe("premium");
  });

  it("refuses a pick that isn't on offer", () => {
    expect(completePicks(offer, { display: "premium" })).toEqual({ display: "premium", camera: "standard", screen: "standard" });
    expect(completePicks(offer, { camera: "essential" })).toBeNull();
    expect(completePicks(offer, { gone: "standard" })).toBeNull();
  });

  it("totals a mix as the proposal does: tax rounded per BOM, or on what's left after a discount", () => {
    expect(choiceTotals(offer, {})).toMatchObject({ subtotal: { amount: 150_10 }, taxes: [{ amount: { amount: 10_01 + 5_01 } }], total: { amount: 165_12 } });
    const off = choiceTotals({ ...offer, discount: { kind: "percent", value: 10 } }, { display: "premium" });
    expect(off).toMatchObject({ discount: { before: { amount: 200_10 }, amount: { amount: 20_01 } }, subtotal: { amount: 180_09 }, total: { amount: 198_10 } });
    const display = offer.rooms[0]!.items[0]!;
    expect(optionDifference(offer, display, display.options.find((o) => o.tier === "premium")!)).toBe(55_00);
  });

  it("says what changed, and spots new prices whatever order the keys come in", () => {
    expect(choiceChanges(offer, { camera: "premium" })).toEqual([{ itemId: "camera", room: "board", title: "camera", tier: "Premium", from: "camera standard × 2", to: "camera premium × 2" }]);
    const { currency, ...rest } = structuredClone(offer);
    expect(sameOffer(offer, { ...rest, currency })).toBe(true);
    rest.rooms[0]!.items[0]!.options[1]!.delta = 1;
    expect(sameOffer(offer, { ...rest, currency })).toBe(false);
  });
});
