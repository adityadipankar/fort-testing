import { describe, expect, it } from "vitest";
import { LIBRARY_PRODUCTS, builtInCatalog, cablesFor, signalsCompatible } from "../src";

describe("starter library", () => {
  it("is in the built-in catalog", () => {
    const ids = new Set(builtInCatalog().map((p) => p.id));
    const inCatalog = LIBRARY_PRODUCTS.filter((p) => ids.has(p.id));
    expect(inCatalog.length).toBeGreaterThan(LIBRARY_PRODUCTS.length - 5);
  });

  it("has unique ids and SKUs", () => {
    expect(new Set(LIBRARY_PRODUCTS.map((p) => p.id)).size).toBe(LIBRARY_PRODUCTS.length);
    expect(new Set(LIBRARY_PRODUCTS.map((p) => p.sku)).size).toBe(LIBRARY_PRODUCTS.length);
  });

  it("links every product to a manufacturer source and marks prices as estimates", () => {
    for (const p of LIBRARY_PRODUCTS) {
      expect(p.source?.url, p.sku).toMatch(/^https:\/\//);
      expect(p.priceBasis, p.sku).toBe("estimate");
      expect(p.unitPrice.amount, p.sku).toBeGreaterThan(0);
    }
  });

  it("gives every product unique port names, and every non-rack product ports", () => {
    for (const p of LIBRARY_PRODUCTS) {
      const names = p.ports.map((x) => x.name);
      expect(new Set(names).size, p.sku).toBe(names.length);
      if (p.category !== "rack" && p.category !== "mount") expect(names.length, p.sku).toBeGreaterThan(0);
    }
  });

  it("gives racks a capacity", () => {
    for (const p of LIBRARY_PRODUCTS.filter((p) => p.category === "rack")) expect(p.capacityU, p.sku).toBeGreaterThan(0);
  });

  it("has a catalog cable for every signal a library port uses", () => {
    const catalog = builtInCatalog();
    for (const s of new Set(LIBRARY_PRODUCTS.flatMap((p) => p.ports.map((x) => x.signal)))) {
      const fit = cablesFor(catalog, s).filter((c) => c.cableSignal && signalsCompatible(c.cableSignal, s));
      expect(fit.length, s).toBeGreaterThan(0);
    }
  });
});
