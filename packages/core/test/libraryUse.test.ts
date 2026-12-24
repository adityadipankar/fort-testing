import { describe, expect, it } from "vitest";
import { type LibraryUpdate, Product, RoomDesign, acceptLibraryChanges, libraryChanges, libraryDiff, libraryItemOf, takeAttributes } from "../src";

const usd = (amount: number) => ({ amount, currency: "USD" });
const item = Product.parse({ id: "lib_1", name: "Speaker", brand: "Acme", model: "CS-6", category: "speaker", unitPrice: usd(100), unitCost: usd(70), labourHours: 1 });
const design = (copy: Partial<Product> = {}, bomQuantity = 1) =>
  RoomDesign.parse({
    areas: [{ id: "a1", name: "Ceiling", kind: "ceiling" }],
    objects: [{ id: "o1", ref: "SP-01", name: "Speaker", objectType: "ceiling_speaker", placement: { kind: "area", areaId: "a1" }, productId: copy.id ?? item.id, bomQuantity }],
    products: { [copy.id ?? item.id]: { ...item, ...copy } },
  });
const edited: Product = { ...item, model: "CS-8", unitPrice: usd(120), unitCost: usd(80), labourHours: 2, defaultQuantity: 4 };

const update = (productId = "lib_1", before = item): LibraryUpdate => ({ productId, item: edited, before });
const listed = (d: RoomDesign, u = update()) => libraryChanges(d, [u])[0]?.changes.map((c) => [c.attribute, c.from, c.to]) ?? [];

describe("a library edit to review in a flowmap", () => {
  it("lists each attribute that changed, with this flowmap's value and the new one", () => {
    expect(listed(design())).toEqual([
      ["model", "CS-6", "CS-8"],
      ["price", "$1.00", "$1.20"],
      ["cost", "$0.70", "$0.80"],
      ["hours", "1 h", "2 h"],
      ["quantity", "1", "4"],
    ]);
  });
  it("shows a value set for the job, and leaves out what is already the same or set by hand on the device", () => {
    expect(listed(design({ unitPrice: usd(95), labourHours: 2 }, 6))).toEqual([
      ["model", "CS-6", "CS-8"],
      ["price", "$0.95", "$1.20"],
      ["cost", "$0.70", "$0.80"],
    ]);
  });
  it("says nothing about a tier, a differing value that didn't change, or a product no longer here", () => {
    expect(libraryDiff(item, { ...item, budgetTier: "t1", tierRank: 2, labourHours: 1 })).toEqual([]);
    expect(listed(design({ weightKg: 3 })).map((c) => c[0])).not.toContain("weight");
    expect(libraryChanges(design(), [update("pd_9")])).toEqual([]);
  });
  it("accepts only what was picked, on a copy under its own id too", () => {
    const d = acceptLibraryChanges(design({ id: "pd_9" }), update("pd_9"), ["price", "quantity"]);
    expect(d.products.pd_9).toMatchObject({ id: "pd_9", model: "CS-6", unitPrice: usd(120), unitCost: usd(70) });
    expect(d.objects[0]!.bomQuantity).toBe(4);
  });
  it("doesn't ask again about what was answered", () => {
    const before = takeAttributes(item, edited, ["model", "price", "cost"]);
    expect(listed(design(), update("lib_1", before)).map((c) => c[0])).toEqual(["hours", "quantity"]);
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
