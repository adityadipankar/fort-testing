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
