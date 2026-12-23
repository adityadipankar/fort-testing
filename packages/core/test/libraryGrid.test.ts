import { describe, expect, it } from "vitest";
import {
  DEFAULT_TIERS,
  Product,
  applyTierFill,
  editLibrary,
  libraryCellText,
  libraryGroup,
  libraryPastedRows,
  libraryReadiness,
  libraryGroups,
  LIBRARY_FIELDS,
  suggestTierPicks,
  tierFill,
  RoomDesign,
  type ProductInput,
} from "../src";

const item = (id: string, over: Partial<ProductInput> = {}): Product =>
  Product.parse({ id, brand: "Acme", model: id, name: '65" commercial display', category: "display", unitPrice: { amount: 100000, currency: "USD" }, ...over });
const T = DEFAULT_TIERS;

describe("library groups", () => {
  it("puts the same kind and size together, and splits by size", () => {
    expect(libraryGroup(item("a")).key).toBe(libraryGroup(item("b", { name: "Slim screen", screenInches: 64.5 })).key);
    expect(libraryGroup(item("a")).key).not.toBe(libraryGroup(item("c", { name: '75" display' })).key);
    // 50" has no built-in type: it goes by its size.
    expect(libraryGroup(item("d", { name: '50" display' }))).toMatchObject({ key: "display|50", known: true });
    expect(libraryGroup(item("e", { name: "Thing", category: "accessory" }))).toMatchObject({ key: "accessory", known: false });
  });

  it("counts what still needs doing", () => {
    const items = [item("a", { budgetTier: "standard" }), item("b"), item("c", { name: "Thing", category: "accessory", unitPrice: { amount: 0, currency: "USD" } }), item("old", { discontinued: true })];
    const r = libraryReadiness(items, T);
    expect(r.missing).toHaveLength(1);
    expect(r.missing[0]!.missing.map((t) => t.id)).toEqual(["essential", "premium"]);
    expect(r.untyped.map((p) => p.id)).toEqual(["c"]);
    expect(r.unpriced.map((p) => p.id)).toEqual(["c"]);
    expect(r.picked).toBe(1);
    // Every item picked: nothing left to choose from.
    expect(libraryReadiness([item("a", { budgetTier: "standard" }), item("b", { budgetTier: "premium" })], T).missing).toEqual([]);
  });

  it("suggests picks by price only where nobody chose", () => {
    const at = (id: string, amount: number, over = {}) => item(id, { unitPrice: { amount, currency: "USD" }, ...over });
    const picks = suggestTierPicks(libraryGroups([at("mid", 2000), at("low", 1000), at("top", 9000), at("near", 2100)], T), T);
    expect([picks.get("low"), picks.get("top"), picks.size]).toEqual(["essential", "premium", 3]);
    expect(suggestTierPicks(libraryGroups([at("a", 1), at("b", 2)], T), T).size).toBe(0);
    expect(suggestTierPicks(libraryGroups([at("a", 1, { budgetTier: "premium" }), at("b", 2), at("c", 3)], T), T).size).toBe(0);
  });
});

describe("library cells", () => {
  const set = (field: (typeof LIBRARY_FIELDS)[number], text: string, p = item("a")) => editLibrary([p], [{ id: p.id, field, text }], T);

  it("reads types, sizes, tiers and money", () => {
    expect(set("type", '75" display').items[0]).toMatchObject({ category: "display", itemType: "type_display_75" });
    expect(set("type", "Cameras").items[0]).toMatchObject({ category: "camera", itemType: undefined });
    expect(set("size", '86"').items[0]!.screenInches).toBe(86);
    expect(set("tier", "premium").items[0]!.budgetTier).toBe("premium");
    expect(set("price", "$1,299.50").items[0]!.unitPrice).toEqual({ amount: 129950, currency: "USD" });
    expect(set("hours", "1.5 h").items[0]!.labourHours).toBe(1.5);
  });

  it("leaves a cell alone and says why when the text can't be used", () => {
    for (const [f, text] of [["price", "call us"], ["type", "flux capacitor"], ["tier", "Gold"], ["size", "big"]] as const) {
      const r = set(f, text);
      expect(r.changed).toEqual([]);
      expect(r.error).toBeTruthy();
    }
  });

  it("changes nothing when the text is what the cell shows", () => {
    const p = item("a");
    for (const f of LIBRARY_FIELDS) expect(set(f, libraryCellText(p, f, T), p).changed, f).toEqual([]);
  });

  it("files a new row by its name", () => {
    const row = item("n", { name: "x", brand: "", model: "", category: "accessory" });
    const named = (text: string) => set("name", text, { ...row, name: "" }).items[0]!.category;
    expect([named("Video bar"), named('Tilt mount for 65" displays'), named("HDMI cable"), named("Rack shelf"), named("Wireless mic")]).toEqual(["camera", "mount", "cable", "accessory", "microphone"]);
    expect(set("name", "Video bar", row).items[0]!.category).toBe("accessory");
  });

  it("keeps a name", () => {
    expect(set("name", "").items[0]!.name).toBe("Acme a");
    // One that goes by its brand and model follows them; a name someone typed stays.
    expect(set("model", "b2", item("a", { name: "Acme a" })).items[0]!.name).toBe("Acme b2");
    expect(set("model", "b2").items[0]!.name).toBe('65" commercial display');
  });

  it("gives a tier to one item of a kind at a time", () => {
    const items = [item("a", { budgetTier: "premium" }), item("b"), item("other", { name: '75" display', budgetTier: "premium" })];
    const r = editLibrary(items, [{ id: "b", field: "tier", text: "Premium" }], T);
    expect(r.items.map((p) => p.budgetTier)).toEqual([undefined, "premium", "premium"]);
    expect(r.changed).toEqual(["a", "b"]);
    expect(r.replaced.map((p) => p.id)).toEqual(["a"]);
    // Moved into a kind where the tier is taken: the one already there keeps it.
    const moved = editLibrary(items, [{ id: "other", field: "type", text: '65" display' }], T);
    expect(moved.items.map((p) => p.budgetTier)).toEqual(["premium", undefined, undefined]);
  });

  it("matches pasted columns by name, or fills across from the cursor", () => {
    expect(libraryPastedRows([["Manufacturer", "Part No.", "List price", "Tier"], ["LG", "65UL", "900", "Essential"]], 5, LIBRARY_FIELDS)).toEqual([
      { brand: "LG", model: "65UL", price: "900", tier: "Essential" },
    ]);
    expect(libraryPastedRows([["LG", "65UL"]], 1, LIBRARY_FIELDS)).toEqual([{ brand: "LG", model: "65UL" }]);
  });
});

describe("filling a flowmap's tiers from the library", () => {
  const library = [item("ess", { budgetTier: "essential" }), item("std", { budgetTier: "standard" }), item("pre", { budgetTier: "premium" }), item("gone", { name: '75" display', budgetTier: "premium", discontinued: true })];
  const design = (product: Product) =>
    RoomDesign.parse({
      id: "d", name: "d", objects: [{ id: "o1", objectType: "display", ref: "DSP-1", name: "Display", productId: product.id, placement: { kind: "room", x: 0, y: 0 } }], products: { [product.id]: product },
    } as never);

  it("offers the picks for the same kind of device, once", () => {
    const d = design(item("mine"));
    const fills = tierFill(d, library, () => undefined);
    expect(fills.map((f) => [f.tier.id, f.product.id])).toEqual([["essential", "ess"], ["premium", "pre"]]);
    const filled = applyTierFill(d, fills);
    expect(filled.tiers!.mine!.alternatives).toEqual({ essential: { productId: "ess" }, premium: { productId: "pre" } });
    expect(filled.products.pre!.budgetTier).toBeUndefined();
    expect(tierFill(filled, library, () => undefined)).toEqual([]);
  });

  it("skips the item already on the drawing and discontinued picks", () => {
    expect(tierFill(design(item("pre")), library, () => undefined).map((f) => f.tier.id)).toEqual(["essential"]);
    expect(tierFill(design(item("big", { name: '75" display' })), library, () => undefined)).toEqual([]);
  });

  it("needs the device to be a pick itself when only the category is known", () => {
    const loose = [item("x", { name: "Bracket", category: "accessory", budgetTier: "standard" }), item("y", { name: "Fancy bracket", category: "accessory", budgetTier: "premium" })];
    expect(tierFill(design(item("z", { name: "Cup", category: "accessory" })), loose, () => undefined)).toEqual([]);
    expect(tierFill(design(loose[0]!), loose, () => undefined).map((f) => f.product.id)).toEqual(["y"]);
  });
});
