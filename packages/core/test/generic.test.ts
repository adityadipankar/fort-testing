import { describe, expect, it } from "vitest";
import { GENERIC_PRODUCTS, OBJECT_TYPES, builtInCatalog, cablesFor, productsFor, signalsCompatible } from "../src";

describe("generic catalog", () => {
  const catalog = builtInCatalog();

  it("has unique ids and SKUs across the built-in catalog", () => {
    expect(new Set(catalog.map((p) => p.id)).size).toBe(catalog.length);
    expect(new Set(catalog.map((p) => p.sku)).size).toBe(catalog.length);
  });

  it("gives every product unique port names", () => {
    for (const p of GENERIC_PRODUCTS) {
      const names = p.ports.map((x) => x.name);
      expect(new Set(names).size, p.sku).toBe(names.length);
    }
  });

  it("offers a generic product for every survey object type that has categories", () => {
    for (const t of OBJECT_TYPES.filter((t) => t.categories.length)) {
      const { matches } = productsFor(GENERIC_PRODUCTS, t.key);
      expect(matches.length, t.key).toBeGreaterThan(0);
    }
  });

  it("has a cable for every signal a generic port uses", () => {
    const used = new Set(GENERIC_PRODUCTS.flatMap((p) => p.ports.map((x) => x.signal)));
    for (const s of used) {
      const fit = cablesFor(GENERIC_PRODUCTS, s).filter((c) => c.cableSignal && signalsCompatible(c.cableSignal, s));
      expect(fit.length, s).toBeGreaterThan(0);
    }
  });

  it("prices racks by capacity and cables by meter or each", () => {
    for (const p of GENERIC_PRODUCTS.filter((p) => p.category === "rack")) expect(p.capacityU).toBeGreaterThan(0);
    const bulk = GENERIC_PRODUCTS.filter((p) => p.category === "cable" && p.priceUnit === "meter");
    expect(bulk.length).toBeGreaterThan(10);
  });
});
