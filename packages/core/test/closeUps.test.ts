import { describe, expect, it } from "vitest";
import { chooseCloseUp, closeUpItems, closeUps, designLookup, keepSizes, libraryDiff, RoomDesign, SAMPLE_PRODUCTS, setCeilingHeight, withCatalogSizes, type Product } from "../src";

const { widthMm: _w, depthMm: _d, heightMm: _h, screenInches: _s, rackUnits: _u, weightKg: _k, itemType: _t, ...plain } = SAMPLE_PRODUCTS[0]!;
const tv: Product = { ...plain, id: "tv", category: "display", name: "Display", brand: "LG", model: "75UL3J", widthMm: 1678, heightMm: 965, depthMm: 60, weightKg: 31.8, holesWidthMm: 600, holesHeightMm: 400 };
const object = (id: string, ref: string, objectType: string, x: object = {}) => ({ id, ref, name: ref, objectType, mount: "wall", placement: { kind: "room" }, ...x });
const room = (objects: object[], racks: object[] = []) => RoomDesign.parse({ products: { tv }, objects, racks });
const of = (d: RoomDesign, choice?: Record<string, boolean>) => closeUps(d, designLookup(d), undefined, choice);

describe("close-ups", () => {
  const design = room(
    [
      object("a", "FP-01", "flat_panel_display", { productId: "tv", heightAffMm: 1500 }),
      object("b", "FP-02", "flat_panel_display", { productId: "tv", heightAffMm: 1500 }),
      object("c", "FP-03", "flat_panel_display", { productId: "tv", heightAffMm: 1800 }),
      object("cam", "CA-01", "ptz_camera"),
    ],
    [{ id: "rk", ref: "RK-01", name: "Rack", sizeU: 24 }],
  );

  it("draws displays and racks by themselves, and the same item at the same height once", () => {
    expect(of(design).map((c) => c.items.map((i) => i.ref))).toEqual([["FP-01", "FP-02"], ["FP-03"], ["RK-01"]]);
  });

  it("says what mounting it takes", () => {
    expect(of(design)[0]).toMatchObject({ product: "LG 75UL3J", size: { widthMm: 1678, heightMm: 965, depthMm: 60 }, weightKg: 31.8, holes: { widthMm: 600, heightMm: 400 }, mount: "wall", centerMm: 1500 });
    expect(of(design)[0]!.usual).toBeUndefined();
  });

  it("keeps apart what nobody has set", () => {
    const [c] = of(room([object("a", "FP-01", "flat_panel_display")]));
    expect(c).toMatchObject({ known: { widthMm: false, depthMm: false, heightMm: false }, usual: true });
    expect(c).not.toHaveProperty("weightKg");
    expect(c).not.toHaveProperty("holes");
  });

  it("switches any item on, and one of its own off", () => {
    const item = (id: string) => closeUpItems(design, designLookup(design)).find((i) => i.id === id)!;
    const on = chooseCloseUp(undefined, item("cam"), true);
    const both = chooseCloseUp(on, item("rk"), false);
    expect(both).toEqual({ cam: true, rk: false });
    expect(of(design, both).flatMap((c) => c.items.map((i) => i.id))).toEqual(["cam", "a", "b", "c"]);
    // Back as it was, nothing is kept.
    expect(chooseCloseUp(chooseCloseUp(both, item("cam"), false), item("rk"), true)).toBeUndefined();
  });

  it("stands a rack on the floor, and hangs a ceiling item from the ceiling", () => {
    const d = setCeilingHeight(room([object("s", "SP-01", "ceiling_speaker", { mount: "ceiling" })], [{ id: "rk", ref: "RK-01", name: "Rack", sizeU: 24 }]), 2700);
    const [rack, speaker] = of(d, { s: true });
    expect(rack).toMatchObject({ mount: "floor", known: { heightMm: true } });
    expect(speaker).toMatchObject({ mount: "ceiling", ceilingMm: 2700, usual: true });
    expect(speaker!.centerMm! + speaker!.size.heightMm / 2).toBe(2700);
  });

  it("has none for what is in a rack", () => {
    const d = room([object("p", "PR-01", "dsp", { placement: { kind: "rack", rackId: "rk", startU: 1 } })], [{ id: "rk", ref: "RK-01", name: "Rack", sizeU: 24 }]);
    expect(closeUpItems(d, designLookup(d)).map((i) => i.id)).toEqual(["rk"]);
  });
});

describe("mounting holes in the catalog", () => {
  const { holesWidthMm: _a, holesHeightMm: _b, weightKg: _c, ...bare } = tv;
  it("reach the drawings of designs that already use the product, with its weight", () => {
    const d = RoomDesign.parse({ products: { x: { ...bare, id: "x" } }, objects: [], racks: [] });
    expect(withCatalogSizes(d, [tv]).products.x).toMatchObject({ holesWidthMm: 600, holesHeightMm: 400, weightKg: 31.8 });
  });
  it("aren't lost to an app from before them, and show as a change", () => {
    const saved = RoomDesign.parse({ products: { tv }, objects: [], racks: [] });
    expect(keepSizes(saved, { ...saved, products: { tv: bare } }).products.tv).toMatchObject({ holesWidthMm: 600, holesHeightMm: 400 });
    expect(libraryDiff({ ...tv, holesWidthMm: undefined, holesHeightMm: undefined }, tv)).toEqual(["holes"]);
  });
});
