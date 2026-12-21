import { describe, expect, it } from "vitest";
import { Product, libraryDuplicates, mergeLibraryItems, type ProductInput } from "../src";

const item = (p: Partial<ProductInput> & { id: string }) => Product.parse({ name: "Item", category: "display", ...p });

describe("library duplicates", () => {
  it("groups the same brand and model (ignoring case and punctuation) or the same SKU", () => {
    const a = item({ id: "a", brand: "Samsung", model: "QM65C" });
    const b = item({ id: "b", brand: "samsung", model: "QM-65C" });
    const c = item({ id: "c", brand: "LG", model: "65UR", sku: "LG-65" });
    const d = item({ id: "d", brand: "", model: "", sku: "lg65", name: "LG screen" });
    const e = item({ id: "e", brand: "Sony", model: "X1" });
    const f = item({ id: "f", brand: "Samsung", model: "QM65C", category: "speaker" });
    expect(libraryDuplicates([a, b, c, d, e, f]).map((g) => g.map((p) => p.id))).toEqual([
      ["a", "b"],
      ["c", "d"],
    ]);
  });

  it("chains matches into one group", () => {
    const a = item({ id: "a", brand: "Shure", model: "MXA920", sku: "S1" });
    const b = item({ id: "b", brand: "Shure", model: "MXA 920" });
    const c = item({ id: "c", model: "", sku: "s1" });
    expect(libraryDuplicates([a, b, c]).map((g) => g.length)).toEqual([3]);
  });
});

describe("merging library items", () => {
  it("keeps the kept item's own values, fills its blanks and takes the newest dated price", () => {
    const keep = item({ id: "k", brand: "Shure", model: "MXA920", name: "Ceiling mic", unitPrice: { amount: 500000, currency: "USD" }, priceUpdatedAt: "2026-01-01T00:00:00Z", priceSource: "Edited by hand" });
    const other = item({
      id: "o",
      brand: "SHURE",
      model: "MXA 920",
      name: "Mic",
      sku: "MXA920W-S",
      powerW: 12,
      ports: [{ name: "Dante", direction: "bidirectional", signal: "dante" }],
      unitPrice: { amount: 520000, currency: "USD" },
      priceUpdatedAt: "2026-11-01T00:00:00Z",
      priceSource: "Midwich",
      discontinued: true,
    });
    const m = mergeLibraryItems(keep, [other]);
    expect(m).toMatchObject({ id: "k", brand: "Shure", name: "Ceiling mic", sku: "MXA920W-S", powerW: 12, priceSource: "Midwich", unitPrice: { amount: 520000 } });
    expect(m.ports).toHaveLength(1);
    expect(m.discontinued).toBeUndefined();
  });

  it("keeps its own price when nothing is dated", () => {
    const keep = item({ id: "k", unitPrice: { amount: 100, currency: "USD" } });
    const other = item({ id: "o", unitPrice: { amount: 200, currency: "USD" } });
    expect(mergeLibraryItems(keep, [other]).unitPrice.amount).toBe(100);
    expect(mergeLibraryItems(item({ id: "z" }), [other]).unitPrice.amount).toBe(200);
  });
});
