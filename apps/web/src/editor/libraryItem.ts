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

/** What the library says a product costs, sells for and takes to install: the flowmap's starting values. */
export function standardValues(item: Product): Partial<Omit<Product, "id">> {
  return {
    unitPrice: item.unitPrice,
    priceUnit: item.priceUnit,
    unitCost: item.unitCost,
    labourHours: item.labourHours,
    labourRateId: item.labourRateId,
    defaultQuantity: item.defaultQuantity,
    priceUpdatedAt: item.priceUpdatedAt,
    priceSource: item.priceSource,
  };
}

/** Whether a flowmap's copy, and the quantity on its device where given, are still the library's standard values. */
export function hasStandardValues(product: Product, item: Product, quantity?: number): boolean {
  return (
    product.unitPrice.amount === item.unitPrice.amount &&
    product.unitPrice.currency === item.unitPrice.currency &&
    product.priceUnit === item.priceUnit &&
    (product.unitCost?.amount ?? 0) === (item.unitCost?.amount ?? 0) &&
    (product.labourHours ?? 0) === (item.labourHours ?? 0) &&
    (product.labourRateId ?? "") === (item.labourRateId ?? "") &&
    (quantity === undefined || quantity === (item.defaultQuantity ?? 1))
  );
}

export function factsOf(p: Product): ProductFacts {
  return { name: p.name, brand: p.brand, model: p.model, sku: p.sku, rackUnits: p.rackUnits, powerW: p.powerW, poeDrawW: p.poeDrawW, poeBudgetW: p.poeBudgetW, weightKg: p.weightKg, source: p.source };
}
