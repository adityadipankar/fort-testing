import { describe, expect, it } from "vitest";
import { BASE_CATALOG, BASE_KEYS, BASE_SPECS, LIBRARY_BRANDS, catalogFacts, productFromCatalog, searchBaseCatalog } from "../src";

describe("the base catalog", () => {
  it("covers every product of the starter library once", () => {
    const covered = new Set(BASE_SPECS.map((s) => `${s.brand} ${s.of}`));
    expect(LIBRARY_BRANDS.flatMap((b) => b.entries.map((e) => `${b.brand} ${e.model}`)).filter((k) => !covered.has(k))).toEqual([]);
    expect(new Set(BASE_CATALOG.map((p) => p.id)).size).toBe(BASE_CATALOG.length);
    expect(new Set(BASE_KEYS).size).toBe(BASE_CATALOG.length);
  });

  it("gives each product its source and the day it was read, and no price", () => {
    for (const p of BASE_CATALOG) {
      expect(p.facts.source?.url, p.id).toMatch(/^https:/);
      expect(p.facts.source!.checked, p.id).toMatch(/^2026-/);
      const item = productFromCatalog(p.facts, "x", p.name);
      expect(item.unitPrice.amount, p.id).toBe(0);
      expect(item.priceBasis, p.id).toBeUndefined();
      const names = item.ports.map((x) => x.name);
      expect(new Set(names).size, p.id).toBe(names.length);
    }
  });

  it("says why a size, weight or power figure is missing", () => {
    for (const p of BASE_CATALOG) {
      const f = p.facts;
      if (!f.weightKg || !f.widthMm || !(f.powerW || f.poeDrawW || f.category === "rack" || f.ports?.every((x) => x.signal === "speaker"))) expect(p.note, p.id).toBeTruthy();
    }
  });

  it("finds products by brand, model and what they are", () => {
    expect(searchBaseCatalog(["shure", "mxa920"]).map((p) => p.facts.model)).toEqual(["MXA920-R", "MXA920-S"]);
    expect(searchBaseCatalog(["projector"], "projector").length).toBeGreaterThan(4);
    expect(searchBaseCatalog(["nothing-like-this"])).toEqual([]);
  });

  it("doesn't widen what a team shares", () => {
    const item = productFromCatalog(BASE_CATALOG.find((p) => p.facts.widthMm)!.facts, "x");
    expect(item.widthMm).toBeGreaterThan(0);
    expect(catalogFacts(item)).not.toHaveProperty("widthMm");
  });
});
