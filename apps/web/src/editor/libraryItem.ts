import type { Product } from "@signal/core";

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

const flowmaps = (n: number) => `${n} flowmap${n === 1 ? "" : "s"}`;

/** What saving a catalog item does, said before it's done. */
export function usesText(u: { flowmaps: number; projects: number; approved: number; noAccess: number }): string {
  const stays = [u.approved && `${flowmaps(u.approved)} already approved`, u.noAccess && `${flowmaps(u.noAccess)} you can't edit`].filter(Boolean).join(" and ");
  return [
    `This item is used in ${flowmaps(u.flowmaps)}${u.projects > 1 ? ` across ${u.projects} projects` : ""}. Saving changes it in the catalog and in ${u.flowmaps === 1 ? "that flowmap" : "all of them"}.`,
    "A price, cost, install time or quantity someone set for a job stays.",
    stays && `Not changed: ${stays}.`,
  ]
    .filter(Boolean)
    .join(" ");
}
