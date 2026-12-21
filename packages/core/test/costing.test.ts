import { describe, expect, it } from "vitest";
import {
  BOM_COST_FIELDS,
  BomItem,
  clientBom,
  clientPricing,
  generateBom,
  itemCellText,
  keepCosting,
  lineMargin,
  marginPercent,
  pastedRows,
  priceForMargin,
  priceWithMarkup,
  productLookup,
  resolvePricing,
  RoomDesign,
  sampleDesign,
  setItemCell,
  sheetBom,
  sheetFromBom,
  withoutCosts,
  SAMPLE_PRODUCTS,
  type Product,
} from "../src";

const lookup = productLookup(SAMPLE_PRODUCTS);
const team = {
  currency: "USD",
  markupPercent: 35,
  minMarginPercent: 20,
  labourRates: [
    { id: "inst", name: "Installation", rate: 9500, cost: 5500, default: true },
    { id: "prog", name: "Programming", rate: 15000 },
  ],
};
const pricing = resolvePricing(team);

/** The sample design with costs and install hours on the products its objects use. */
function costed(): { design: RoomDesign; ids: string[] } {
  const d = sampleDesign();
  const ids = [...new Set(d.objects.map((o) => o.productId).filter((x): x is string => !!x))];
  const products: Record<string, Product> = { ...d.products };
  ids.forEach((id, i) => {
    const p = lookup(id) ?? d.products[id]!;
    products[id] = { ...p, unitPrice: { amount: 10000, currency: "USD" }, unitCost: { amount: 6000, currency: "USD" }, labourHours: 1.5, ...(i === 0 ? { labourRateId: "prog" } : {}) };
  });
  return { design: { ...d, products }, ids };
}

describe("margin maths", () => {
  it("works margin out as a share of the price", () => {
    expect(marginPercent(10000, 6000)).toBe(40);
    expect(marginPercent(0, 100)).toBeNull();
    expect(priceForMargin(6000, 40)).toBe(10000);
    expect(priceWithMarkup(10000, 35)).toBe(13500);
  });
});

describe("BOM cost, margin and labour", () => {
  const { design, ids } = costed();
  const bom = generateBom(design, lookup, pricing);
  const counted = bom.lines.filter((l) => !l.labour && ids.includes(l.productId));

  it("carries cost and install hours on each line", () => {
    const l = counted[0]!;
    expect(l.unitCost).toEqual({ amount: 6000, currency: "USD" });
    expect(l.totalCost!.amount).toBe(6000 * l.quantity);
    expect(l.labourHours).toBeCloseTo(1.5 * l.quantity);
    expect(lineMargin(l)).toBe(40);
  });

  it("adds install hours up into a labour line per rate", () => {
    const labour = bom.lines.filter((l) => l.labour);
    expect(labour.map((l) => l.name).sort()).toEqual(["Installation", "Programming"]);
    const inst = labour.find((l) => l.name === "Installation")!;
    expect(inst).toMatchObject({ location: "Labour", priceUnit: "hour", unitPrice: { amount: 9500, currency: "USD" }, unitCost: { amount: 5500, currency: "USD" } });
    const hours = labour.reduce((n, l) => n + l.quantity, 0);
    expect(hours).toBeCloseTo(bom.labourHours);
    // Labour is sold: it's in the subtotal.
    expect(bom.subtotal!.amount).toBe(bom.lines.reduce((n, l) => n + l.total.amount, 0));
  });

  it("totals cost and margin, counting lines without a cost as nothing", () => {
    expect(bom.cost!.amount).toBe(bom.lines.reduce((n, l) => n + (l.totalCost?.amount ?? 0), 0));
    expect(bom.margin!.amount).toBe(bom.subtotal!.amount - bom.cost!.amount);
    expect(bom.uncosted).toBe(bom.lines.filter((l) => l.total.amount && !l.totalCost).length);
  });

  it("lists hours with no labour rate as a gap", () => {
    const none = generateBom(design, lookup, resolvePricing({ currency: "USD" }));
    const labour = none.lines.filter((l) => l.labour);
    expect(labour).toHaveLength(1);
    expect(labour[0]!.unitPrice.amount).toBe(0);
    expect(none.gaps.some((g) => g.kind === "labour_without_rate")).toBe(true);
  });

  it("leaves BOMs without install hours as they were", () => {
    const plain = generateBom(sampleDesign(), lookup, pricing);
    expect(plain.lines.some((l) => l.labour)).toBe(false);
    expect(plain.labourHours).toBe(0);
  });

  it("shows clients no cost or margin", () => {
    const c = clientBom(bom);
    expect(c.lines.some((l) => l.unitCost || l.totalCost)).toBe(false);
    expect([c.cost, c.margin, c.marginPercent]).toEqual([null, null, null]);
    expect(c.grandTotal).toEqual(bom.grandTotal);
    const cp = clientPricing(pricing);
    expect(cp.labourRates!.every((r) => r.cost === undefined)).toBe(true);
    expect(cp.markupPercent).toBeUndefined();
    expect(cp.minMarginPercent).toBeUndefined();
    const d = withoutCosts(design);
    expect(Object.values(d.products).some((p) => p.unitCost)).toBe(false);
    expect(Object.values(d.products).some((p) => p.labourHours)).toBe(true);
  });

  it("drops cost it can't compare with the price (no exchange rate)", () => {
    const d = { ...design, products: { ...design.products, [ids[0]!]: { ...design.products[ids[0]!]!, unitCost: { amount: 100, currency: "GBP" } } } };
    const l = generateBom(d, lookup, pricing).lines.find((x) => x.productId === ids[0])!;
    expect(l.unitCost).toBeUndefined();
  });
});

describe("keepCosting", () => {
  it("keeps costs an older app dropped, but not ones cleared to zero", () => {
    const { design, ids } = costed();
    const id = ids[0]!;
    // An old app parses with a schema that doesn't know the fields.
    const stripped: RoomDesign = { ...design, products: Object.fromEntries(Object.entries(design.products).map(([k, { unitCost: _a, labourHours: _b, labourRateId: _c, ...p }]) => [k, p as Product])) };
    const kept = keepCosting(design, stripped);
    expect(kept.products[id]!.unitCost).toEqual(design.products[id]!.unitCost);
    expect(kept.products[id]!.labourRateId).toBe("prog");
    const cleared = { ...design, products: { ...design.products, [id]: { ...design.products[id]!, unitCost: { amount: 0, currency: "USD" }, labourHours: 0 } } };
    expect(keepCosting(design, cleared).products[id]!.unitCost!.amount).toBe(0);
    expect(keepCosting(design, cleared).products[id]!.labourHours).toBe(0);
  });
  it("parses designs without the new fields", () => {
    expect(() => RoomDesign.parse(sampleDesign())).not.toThrow();
  });
});

describe("BOM sheets with costs", () => {
  const item = BomItem.parse({ id: "bi_1", name: "Display", unitPrice: { amount: 0, currency: "USD" } });

  it("types cost, margin and hours into cells", () => {
    let it = setItemCell(item, "unitCost", "600");
    expect(it.unitCost).toEqual({ amount: 60000, currency: "USD" });
    it = setItemCell(it, "margin", "40%");
    expect(it.unitPrice.amount).toBe(100000);
    expect(itemCellText(it, "margin")).toBe("40%");
    it = setItemCell(it, "labourHours", "1,5 h");
    expect(it.labourHours).toBe(1.5);
    expect(setItemCell(it, "unitCost", "").unitCost!.amount).toBe(0);
    // No cost, no margin to work from.
    expect(setItemCell(item, "margin", "30")).toEqual(item);
  });

  it("matches cost and hours columns by header", () => {
    const rows = pastedRows([["Item", "Cost", "Price", "Hours"], ["Mic", "100", "150", "0.5"]], 0, BOM_COST_FIELDS);
    expect(rows[0]).toEqual({ name: "Mic", unitCost: "100", unitPrice: "150", labourHours: "0.5" });
    // A grid without cost columns reads a lone cost column as the price, as before.
    expect(pastedRows([["Item", "Cost"], ["Mic", "100"]], 0)[0]).toEqual({ name: "Mic", unitPrice: "100" });
  });

  it("adds a sheet's hours up into labour lines, and unlinking doesn't copy them twice", () => {
    const { design } = costed();
    const bom = generateBom(design, lookup, pricing);
    const doc = sheetFromBom(bom, (p) => `${p}_${Math.random().toString(36).slice(2)}`);
    const rows = doc.sections.flatMap((s) => s.items);
    expect(rows.some((r) => r.name === "Installation")).toBe(false);
    expect(rows.some((r) => r.labourHours === 1.5 && r.unitCost?.amount === 6000)).toBe(true);
    const sheet = sheetBom(doc, pricing);
    expect(sheet.labourHours).toBeCloseTo(bom.labourHours);
    // Rows keep the labour rate of the product they came from.
    expect(sheet.lines.filter((l) => l.labour).map((l) => l.name).sort()).toEqual(["Installation", "Programming"]);
  });
});
