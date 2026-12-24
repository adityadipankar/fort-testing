import type { Product } from "@signal/core";

/** The facts about a product that are the same on every job, kept in the team library. */
export type ProductFacts = Pick<Product, "name" | "brand" | "model" | "sku" | "rackUnits" | "powerW" | "poeDrawW" | "poeBudgetW" | "weightKg" | "source">;

/** Save corrected facts to a library item and to this flowmap's copies of it. `productId` is the copy being looked at. False when it failed. */
export type EditInLibrary = (item: Product, facts: ProductFacts, productId: string) => Promise<boolean>;

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/**
 * The team library's item for a product in a flowmap. A device made separate
 * has a copy under its own id, so the same brand, model and part number count too.
 */
export function libraryItemOf(product: Product, library: readonly Product[]): Product | undefined {
  return (
    library.find((x) => x.id === product.id) ??
    (product.brand.trim() && product.model.trim()
      ? library.find((x) => x.category === product.category && same(x.brand, product.brand) && same(x.model, product.model) && same(x.sku, product.sku))
      : undefined)
  );
}

export function factsOf(p: Product): ProductFacts {
  return { name: p.name, brand: p.brand, model: p.model, sku: p.sku, rackUnits: p.rackUnits, powerW: p.powerW, poeDrawW: p.poeDrawW, poeBudgetW: p.poeBudgetW, weightKg: p.weightKg, source: p.source };
}
