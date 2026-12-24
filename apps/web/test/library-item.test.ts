import { Product } from "@signal/core";
import { describe, expect, it } from "vitest";
import { hasStandardValues, standardValues, usesText } from "../src/editor/libraryItem";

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

describe("what saving a catalog item says first", () => {
  it("counts the flowmaps it reaches and those it leaves alone", () => {
    expect(usesText({ flowmaps: 1, projects: 1, approved: 0, noAccess: 0 })).toBe(
      "This item is used in 1 flowmap. Saving changes it in the catalog and in that flowmap. A price, cost, install time or quantity someone set for a job stays.",
    );
    const many = usesText({ flowmaps: 5, projects: 2, approved: 1, noAccess: 2 });
    expect(many).toContain("5 flowmaps across 2 projects");
    expect(many).toContain("Not changed: 1 flowmap already approved and 2 flowmaps you can't edit.");
  });
});
