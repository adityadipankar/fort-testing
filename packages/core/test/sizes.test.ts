import { describe, expect, it } from "vitest";
import { deviceSize, editLibrary, guessField, keepSizes, planPriceListImport, Product, rackSize, readPriceList, RoomDesign, setTypeSize, usualTypeSize, withCatalogSizes, type ProductInput } from "../src";

const product = (p: Partial<ProductInput>) => Product.parse({ id: "p1", name: "Thing", category: "accessory", ...p });

describe("device sizes", () => {
  it("takes the product's own size first, then its type's usual one", () => {
    const bar = product({ itemType: "type_video_bar", category: "camera" });
    expect(deviceSize(bar, "ptz_camera")).toMatchObject({ widthMm: 909, depthMm: 130, heightMm: 165, typical: true });
    expect(deviceSize({ ...bar, widthMm: 700, depthMm: 90 }, "ptz_camera")).toMatchObject({ widthMm: 700, depthMm: 90, heightMm: 165, typical: false });
    expect(deviceSize({ ...bar, widthMm: 700 }, "ptz_camera").typical).toBe(true);
  });

  it("works a display's out from its screen, and a rack's height from its units", () => {
    const tv = product({ category: "display", screenInches: 75 });
    expect(deviceSize(tv, "flat_panel_display")).toMatchObject({ widthMm: 1660, heightMm: 934, depthMm: 76, typical: false });
    expect(rackSize({ sizeU: 42 })).toMatchObject({ widthMm: 559, depthMm: 711, heightMm: 1967, typical: true });
  });

  it("knows apart what is typical from above and from the front", () => {
    const mic = product({ category: "microphone", widthMm: 300, depthMm: 300 });
    expect(deviceSize(mic, "wall_object")).toMatchObject({ typical: false, typicalFront: true });
    expect(deviceSize({ ...mic, depthMm: undefined, heightMm: 50 }, "wall_object")).toMatchObject({ typical: true });
    expect(deviceSize({ ...mic, depthMm: undefined, heightMm: 50 }, "wall_object").typicalFront).toBeUndefined();
    expect(deviceSize(product({ category: "display", screenInches: 75 }), "flat_panel_display").typicalFront).toBeUndefined();
  });

  it("has a size for a survey object without a product, and for anything else", () => {
    expect(deviceSize(undefined, "floor_box")).toMatchObject({ widthMm: 267, typical: true });
    expect(deviceSize(undefined, "wall_object").widthMm).toBeGreaterThan(0);
    expect(deviceSize(product({ itemType: "type_ceiling_speaker_6", category: "speaker" }), "ceiling_speaker").round).toBe(true);
  });

  it("goes by the object when its product doesn't say what type it is", () => {
    expect(deviceSize(product({ category: "camera" }), "ptz_camera")).toMatchObject({ widthMm: 142, depthMm: 170, typical: true });
    expect(deviceSize(product({ category: "floor_box" }), "floor_core").widthMm).toBe(267);
    expect(deviceSize(product({ category: "speaker" }), "ceiling_speaker").round).toBe(true);
  });

  it("lets a team change a type's usual size, one part at a time, and put it back", () => {
    const team = setTypeSize(undefined, "ptz_camera", "widthMm", 200);
    expect(usualTypeSize("ptz_camera", team)).toMatchObject({ widthMm: 200, depthMm: 170 });
    expect(setTypeSize(team, "ptz_camera", "widthMm", undefined)).toEqual({});
    expect(setTypeSize(team, "ptz_camera", "widthMm", 142)).toEqual({});
  });
});

describe("sizes in the catalog", () => {
  it("types them in the reader's unit", () => {
    const at = (text: string, unit: "ft-in" | "mm") => editLibrary([product({})], [{ id: "p1", field: "width", text }], [], undefined, unit);
    expect(at("35.8", "ft-in").items[0]!.widthMm).toBe(909.32);
    expect(at("909", "mm").items[0]!.widthMm).toBe(909);
    expect(at("90 cm", "ft-in").items[0]!.widthMm).toBe(900);
    expect(at("wide", "mm")).toMatchObject({ changed: [], error: '"wide" isn\'t a length' });
  });

  it("reads them from a price list, filling blanks only", () => {
    expect([guessField("Width (in)"), guessField("Product Height"), guessField("Bandwidth"), guessField("Shipping width")]).toEqual(["width", "height", null, null]);
    const rows = [["Brand", "Model", "Width (in)", "Depth mm", "Height"], ["Poly", "X70", "35.8", "130", "165"]];
    const defaults = { currency: "USD", category: "camera" as const, unit: "mm" as const };
    const { entries } = readPriceList(rows, 0, { brand: 0, model: 1, width: 2, depth: 3, height: 4 }, defaults);
    expect(entries[0]).toMatchObject({ widthMm: 909.32, depthMm: 130, heightMm: 165 });
    const mine = product({ brand: "Poly", model: "X70", depthMm: 100 });
    const { items } = planPriceListImport([mine], entries, { source: "sizes", at: "2026-12-24T00:00:00Z", newId: () => "n", defaults });
    expect(items[0]!.changes.map((c) => c.field)).toEqual(["widthMm", "heightMm"]);
    expect(items[0]!.item).toMatchObject({ widthMm: 909.32, depthMm: 100 });
    // Sizes alone don't make its price any newer.
    expect(items[0]!.item.priceUpdatedAt).toBeUndefined();
  });

  it("gives drawings the catalog's sizes, and keeps them through an older app's save", () => {
    const copy = product({ brand: "Poly", model: "X70" });
    const design = RoomDesign.parse({ products: { p1: copy }, objects: [{ id: "o", ref: "CA-01", name: "Bar", objectType: "ptz_camera", placement: { kind: "room" }, productId: "p1", bomQuantity: 2, moreUnits: [{ alongWallMm: 5 }] }] });
    const sized = withCatalogSizes(design, [{ ...copy, id: "lib", widthMm: 909 }]);
    expect(sized.products.p1!.widthMm).toBe(909);
    const { moreUnits: _m, ...o } = sized.objects[0]!;
    const back = keepSizes(sized, { ...sized, products: { p1: copy }, objects: [o] });
    expect(back.products.p1!.widthMm).toBe(909);
    expect(back.objects[0]!.moreUnits).toEqual([{ alongWallMm: 5 }]);
  });
});
