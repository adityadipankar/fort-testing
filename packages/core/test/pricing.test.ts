import { describe, expect, it } from "vitest";
import {
  SAMPLE_PRODUCTS,
  bomTable,
  bomToCsv,
  convertMoney,
  exchangeRate,
  generateBom,
  productLookup,
  clientPricing,
  resolvePricing,
  sampleDesign,
  type RoomDesign,
} from "../src";

const lookup = productLookup(SAMPLE_PRODUCTS);
const team = {
  currency: "INR",
  exchangeRates: { USD: 83.5, EUR: 90 },
  taxRates: [
    { id: "cgst", name: "CGST", percent: 9, default: true },
    { id: "sgst", name: "SGST", percent: 9, default: true },
    { id: "igst", name: "IGST", percent: 18 },
  ],
};

/** The sample design with one product's price in euros. */
function withEuroProduct(): RoomDesign {
  const d = sampleDesign();
  const id = d.objects.find((o) => o.productId)!.productId!;
  const p = lookup(id)!;
  return { ...d, products: { ...d.products, [id]: { ...p, unitPrice: { amount: 100000, currency: "EUR" } } } };
}

describe("resolvePricing", () => {
  it("follows the team: its currency and default taxes", () => {
    const p = resolvePricing(team, {});
    expect(p.currency).toBe("INR");
    expect(p.taxes.map((t) => t.id)).toEqual(["cgst", "sgst"]);
  });
  it("takes the project's own currency and taxes", () => {
    const p = resolvePricing(team, { currency: "USD", taxIds: ["igst"] });
    expect(p).toMatchObject({ currency: "USD", base: "INR" });
    expect(p.taxes.map((t) => t.id)).toEqual(["igst"]);
    expect(resolvePricing(team, { taxIds: [] }).taxes).toEqual([]);
  });
  it("defaults to USD and no tax for a team that set nothing", () => {
    expect(resolvePricing(undefined)).toEqual({ currency: "USD", base: "USD", rates: { USD: 1 }, taxes: [] });
  });
  it("carries the team's age for old prices, but not to clients", () => {
    const p = resolvePricing({ priceStaleDays: 90 });
    expect(p.priceStaleDays).toBe(90);
    expect(clientPricing(p).priceStaleDays).toBeUndefined();
  });
});

describe("exchange", () => {
  const p = resolvePricing(team, { currency: "USD" });
  it("converts through the team's currency", () => {
    expect(exchangeRate(p, "USD", "INR")).toBe(83.5);
    expect(exchangeRate(p, "EUR", "USD")).toBeCloseTo(90 / 83.5);
    expect(convertMoney({ amount: 10000, currency: "EUR" }, p)).toEqual({ amount: Math.round(10000 * (90 / 83.5)), currency: "USD" });
  });
  it("returns null without a rate", () => {
    expect(exchangeRate(p, "GBP", "USD")).toBeNull();
    expect(convertMoney({ amount: 100, currency: "GBP" }, p)).toBeNull();
  });
});

describe("generateBom with pricing", () => {
  it("without pricing, the subtotal is the total and there are no taxes", () => {
    const bom = generateBom(sampleDesign(), lookup);
    expect(bom.taxes).toEqual([]);
    expect(bom.subtotal).toEqual(bom.grandTotal);
    expect(bom.missingRates).toEqual([]);
  });

  it("converts every line into the project's currency and adds the taxes", () => {
    const plain = generateBom(withEuroProduct(), lookup);
    expect(plain.grandTotal).toBeNull(); // USD and EUR mixed

    const bom = generateBom(withEuroProduct(), lookup, resolvePricing(team, {}));
    expect(bom.currencies).toEqual(["INR"]);
    const euro = bom.lines.find((l) => l.sourceUnitPrice?.currency === "EUR")!;
    expect(euro.unitPrice).toEqual({ amount: 100000 * 90, currency: "INR" });
    const sub = bom.lines.reduce((s, l) => s + l.total.amount, 0);
    expect(bom.subtotal).toEqual({ amount: sub, currency: "INR" });
    expect(bom.taxes.map((t) => t.amount.amount)).toEqual([Math.round(sub * 0.09), Math.round(sub * 0.09)]);
    expect(bom.grandTotal!.amount).toBe(sub + 2 * Math.round(sub * 0.09));
  });

  it("leaves lines without a rate in their own currency and names the currency", () => {
    const bom = generateBom(withEuroProduct(), lookup, resolvePricing({ currency: "USD" }, {}));
    expect(bom.missingRates).toEqual(["EUR"]);
    expect(bom.grandTotal).toBeNull();
    expect(bom.taxes).toEqual([]);
  });

  it("adds subtotal and tax rows to CSV and Excel", () => {
    const bom = generateBom(sampleDesign(), lookup, resolvePricing(team, { currency: "USD" }));
    const csv = bomToCsv(bom);
    expect(csv).toContain("Subtotal,");
    expect(csv).toContain("CGST 9%,");
    expect(csv.trim().split("\n").at(-1)).toMatch(/^Grand total,.*USD/);
    const rows = bomTable(bom).rows.map((r) => r[0]);
    expect(rows.slice(-4)).toEqual(["Subtotal", "CGST 9%", "SGST 9%", "Grand total"]);
  });
});
