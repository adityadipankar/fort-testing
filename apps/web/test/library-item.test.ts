import { Product } from "@signal/core";
import { describe, expect, it } from "vitest";
import { hasStandardValues, standardValues } from "../src/editor/libraryItem";

const nec = Product.parse({ id: "lib_1", sku: "NEC-P501", brand: "NEC", model: "P501", name: "Display", category: "display" });

describe("standard values", () => {
  const item = { ...nec, unitCost: { amount: 185000, currency: "USD" }, labourHours: 2, defaultQuantity: 2 };
  it("notices a copy that differs from the library, and puts the library's values back", () => {
    expect(hasStandardValues(nec, item)).toBe(false);
    const back = { ...nec, ...standardValues(item) };
    expect(hasStandardValues(back, item, 2)).toBe(true);
    expect(hasStandardValues(back, item, 1)).toBe(false);
  });
});
