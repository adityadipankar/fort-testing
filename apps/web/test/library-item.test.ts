import { Product } from "@signal/core";
import { describe, expect, it } from "vitest";
import { editedFacts, hasStandardValues, libraryItemOf, standardValues } from "../src/editor/libraryItem";

const nec = Product.parse({ id: "lib_1", sku: "NEC-P501", brand: "NEC", model: "P501", name: "Display", category: "display" });

describe("libraryItemOf", () => {
  it("finds a flowmap's copy by id, whatever its own details say", () => {
    expect(libraryItemOf({ ...nec, model: "P502" }, [nec])).toBe(nec);
  });
  it("still finds a copy made separate, under its own id", () => {
    expect(libraryItemOf({ ...nec, id: "pd_9", unitPrice: { amount: 100, currency: "USD" } }, [nec])).toBe(nec);
  });
  it("leaves a product typed in by hand editable", () => {
    expect(libraryItemOf({ ...nec, id: "pd_9", sku: "OTHER" }, [nec])).toBeUndefined();
    const blank = { ...nec, brand: "", model: "", sku: "" };
    expect(libraryItemOf({ ...blank, id: "pd_9" }, [blank])).toBeUndefined();
  });
});

describe("standard values", () => {
  const item = { ...nec, unitCost: { amount: 185000, currency: "USD" }, labourHours: 2, defaultQuantity: 2 };
  it("notices a copy that differs from the library, and puts the library's values back", () => {
    expect(hasStandardValues(nec, item)).toBe(false);
    const back = { ...nec, ...standardValues(item) };
    expect(hasStandardValues(back, item, 2)).toBe(true);
    expect(hasStandardValues(back, item, 1)).toBe(false);
  });
});

describe("after editing the catalog", () => {
  it("brings changed facts to this flowmap's copies, and leaves prices and other items alone", () => {
    const after = { ...nec, model: "P502", unitPrice: { amount: 1, currency: "USD" } };
    const copy = { ...nec, id: "pd_copy" };
    const [edit, ...rest] = editedFacts([nec], [after], new Set([nec.id]), [copy]);
    expect(rest).toEqual([]);
    expect(edit).toMatchObject({ id: "pd_copy", facts: { model: "P502" } });
    expect(edit!.facts).not.toHaveProperty("unitPrice");
    expect(editedFacts([nec], [after], new Set(), [copy])).toEqual([]);
    expect(editedFacts([nec], [{ ...nec, unitPrice: after.unitPrice }], new Set([nec.id]), [copy])).toEqual([]);
  });
});
