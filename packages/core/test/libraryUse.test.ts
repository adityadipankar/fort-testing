import { describe, expect, it } from "vitest";
import { Product, RoomDesign, applyLibraryEdit, libraryItemOf } from "../src";

const usd = (amount: number) => ({ amount, currency: "USD" });
const item = Product.parse({ id: "lib_1", name: "Speaker", brand: "Acme", model: "CS-6", category: "speaker", unitPrice: usd(100), unitCost: usd(70), labourHours: 1 });
const design = (copy: Partial<Product> = {}, bomQuantity = 1) =>
  RoomDesign.parse({
    areas: [{ id: "a1", name: "Ceiling", kind: "ceiling" }],
    objects: [{ id: "o1", ref: "SP-01", name: "Speaker", objectType: "ceiling_speaker", placement: { kind: "area", areaId: "a1" }, productId: copy.id ?? item.id, bomQuantity }],
    products: { [copy.id ?? item.id]: { ...item, ...copy } },
  });
const edited: Product = { ...item, model: "CS-8", unitPrice: usd(120), unitCost: usd(80), labourHours: 2, defaultQuantity: 4 };

describe("a library edit carried to a flowmap", () => {
  it("changes facts and standard values on the item's copies", () => {
    const d = applyLibraryEdit(design(), item, edited);
    expect(d.products.lib_1).toMatchObject({ model: "CS-8", unitPrice: usd(120), unitCost: usd(80), labourHours: 2 });
    expect(d.objects[0]!.bomQuantity).toBe(4);
  });
  it("keeps what was set for the job, and fills in what was blank", () => {
    const d = applyLibraryEdit(design({ unitPrice: usd(95), unitCost: undefined, labourHours: 3 }, 6), item, edited);
    expect(d.products.lib_1).toMatchObject({ model: "CS-8", unitPrice: usd(95), unitCost: usd(80), labourHours: 3 });
    expect(d.objects[0]!.bomQuantity).toBe(6);
  });
  it("finds a copy under its own id by brand and model, and keeps that id", () => {
    expect(applyLibraryEdit(design({ id: "pd_9" }), item, edited).products.pd_9).toMatchObject({ id: "pd_9", model: "CS-8" });
  });
  it("leaves other products, and a design with nothing to change, as they are", () => {
    const other = design({ id: "pd_9", model: "X1" });
    expect(applyLibraryEdit(other, item, edited)).toBe(other);
    const d = design();
    expect(applyLibraryEdit(d, item, { ...item })).toBe(d);
  });
});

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
