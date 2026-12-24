import { Product } from "@signal/core";
import { describe, expect, it } from "vitest";
import { libraryItemOf } from "../src/editor/libraryItem";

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
