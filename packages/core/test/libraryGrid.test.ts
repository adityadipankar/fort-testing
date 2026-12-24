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
  needsPick,
  applyKindFills,
  itemTiers,
  itemTypeOf,
  kindChoice,
  kindFills,
  mergeLibraryItems,
  setItemTiers,
  withTierIds,
  libraryGroups,
  linePicks,
  orderTier,
  pickForLine,
  pickGroups,
  tierOrder,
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
    expect(libraryGroup(item("d", { name: '50" display' }))).toMatchObject({ label: 'Display, 50"', known: true });
    expect(libraryGroup(item("e", { name: "Thing", category: "accessory" }))).toMatchObject({ key: "accessory", known: false });
  });

  it("counts what still needs doing", () => {
    const items = [item("a", { tierIds: ["standard"] }), item("b"), item("c", { name: "Thing", category: "accessory", unitPrice: { amount: 0, currency: "USD" } }), item("old", { discontinued: true })];
    const r = libraryReadiness(items, T);
    expect(r.missing).toHaveLength(1);
    expect(r.missing[0]!.missing.map((t) => t.id)).toEqual(["essential", "premium"]);
    expect(r.untyped.map((p) => p.id)).toEqual(["c"]);
    expect(r.unpriced.map((p) => p.id)).toEqual(["c"]);
    // The first choice in Standard for each kind: nobody filed the accessory, so it counts as Standard too.
    expect(r.picked).toBe(2);
    // Every item picked: nothing left to choose from.
    expect(libraryReadiness([item("a", { tierIds: ["standard"] }), item("b", { tierIds: ["premium"] })], T).missing).toEqual([]);
  });

  it("suggests picks by price only where nobody chose", () => {
    const at = (id: string, amount: number, over = {}) => item(id, { unitPrice: { amount, currency: "USD" }, ...over });
    const picks = suggestTierPicks(libraryGroups([at("mid", 2000), at("low", 1000), at("top", 9000), at("near", 2100)], T), T);
    expect([picks.get("low"), picks.get("top"), picks.size]).toEqual(["essential", "premium", 3]);
    expect(suggestTierPicks(libraryGroups([at("a", 1), at("b", 2)], T), T).size).toBe(0);
    expect(suggestTierPicks(libraryGroups([at("a", 1, { tierIds: ["premium"] }), at("b", 2), at("c", 3)], T), T).size).toBe(0);
  });
});

describe("library cells", () => {
  const set = (field: (typeof LIBRARY_FIELDS)[number], text: string, p = item("a")) => editLibrary([p], [{ id: p.id, field, text }], T);

  it("reads types, sizes, tiers and money", () => {
    expect(set("type", '75" display').items[0]).toMatchObject({ category: "display", itemType: "type_display_75" });
    expect(set("type", "Cameras").items[0]).toMatchObject({ category: "camera", itemType: undefined });
    expect(set("size", '86"').items[0]!.screenInches).toBe(86);
    expect(set("tier", "premium").items[0]!.tierIds).toEqual(["premium"]);
    expect(set("price", "$1,299.50").items[0]!.unitPrice).toEqual({ amount: 129950, currency: "USD" });
    expect(set("hours", "1.5 h").items[0]!.labourHours).toBe(1.5);
  });

  it("keeps standard values: a margin sets the price from the cost, and a quantity starts at 1", () => {
    const p = item("a", { unitCost: { amount: 7500, currency: "USD" } });
    const priced = set("margin", "25%", p).items[0]!;
    expect(priced.unitPrice).toEqual({ amount: 10000, currency: "USD" });
    expect(libraryCellText(priced, "margin", T)).toBe("25");
    expect(set("margin", "25").error).toBeTruthy();
    expect(libraryCellText(p, "quantity", T)).toBe("1");
    expect(set("quantity", "4", p).items[0]!.defaultQuantity).toBe(4);
    expect(set("quantity", "", { ...p, defaultQuantity: 4 }).items[0]!.defaultQuantity).toBe(1);
    expect(set("quantity", "2.5", p).error).toBeTruthy();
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

  it("lets many items of a kind share a tier, new ones after those in order", () => {
    const items = [item("a", { tierIds: ["premium"], tierRanks: { ["premium"]: 0 } }), item("b", { tierIds: ["essential"], tierRanks: { ["essential"]: 3 } }), item("other", { name: '75" display', tierIds: ["premium"], tierRanks: { ["premium"]: 0 } })];
    const r = editLibrary(items, [{ id: "b", field: "tier", text: "Premium" }], T);
    expect(r.items.map((p) => [p.tierIds, p.tierRanks])).toEqual([[["premium"], { premium: 0 }], [["premium"], undefined], [["premium"], { premium: 0 }]]);
    expect(r.changed).toEqual(["b"]);
    // Moved into another kind: it keeps its tier, and goes last there.
    const moved = editLibrary(items, [{ id: "other", field: "type", text: '65" display' }], T);
    expect(tierOrder(moved.items, "premium").map((p) => p.id)).toEqual(["a", "other"]);
    // An edit that has nothing to do with tiers leaves the order alone.
    expect(editLibrary(items, [{ id: "a", field: "price", text: "5" }], T).items[0]!.tierRanks).toEqual({ premium: 0 });
  });

  it("puts a tier in order", () => {
    const items = [item("a", { tierIds: ["premium"] }), item("b", { tierIds: ["premium"], unitPrice: { amount: 5, currency: "USD" } }), item("c", { tierIds: ["premium"], unitPrice: { amount: 0, currency: "USD" } })];
    expect(tierOrder(items, "premium").map((p) => p.id)).toEqual(["b", "a", "c"]);
    const r = orderTier(items, "premium", ["c", "a", "b"], T);
    expect(tierOrder(r.items, "premium").map((p) => p.id)).toEqual(["c", "a", "b"]);
    expect(orderTier(r.items, "premium", ["c", "a", "b"], T).changed).toEqual([]);
    // The first choice is the first one that can be quoted.
    expect(libraryGroups(r.items, T)[0]!.picks.premium!.id).toBe("a");
  });

  it("matches pasted columns by name, or fills across from the cursor", () => {
    expect(libraryPastedRows([["Manufacturer", "Part No.", "List price", "Tier"], ["LG", "65UL", "900", "Essential"]], 5, LIBRARY_FIELDS)).toEqual([
      { brand: "LG", model: "65UL", price: "900", tier: "Essential" },
    ]);
    expect(libraryPastedRows([["LG", "65UL"]], 1, LIBRARY_FIELDS)).toEqual([{ brand: "LG", model: "65UL" }]);
  });
});

describe("filling a flowmap's tiers from the library", () => {
  const library = [item("ess", { tierIds: ["essential"] }), item("std", { tierIds: ["standard"] }), item("pre", { tierIds: ["premium"] }), item("gone", { name: '75" display', tierIds: ["premium"], discontinued: true })];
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
    expect(filled.products.pre).not.toHaveProperty("tierIds");
    expect(tierFill(filled, library, () => undefined)).toEqual([]);
  });

  it("keeps the item already on the drawing where it is the pick, and skips discontinued ones", () => {
    const d = design(item("pre"));
    const filled = applyTierFill(d, tierFill(d, library, () => undefined));
    expect(filled.tiers!.pre!.alternatives).toEqual({ essential: { productId: "ess" }, premium: { productId: "pre" } });
    expect(needsPick(filled, "premium")).toEqual([]);
    expect(tierFill(design(item("big", { name: '75" display' })), library, () => undefined)).toEqual([]);
  });

  it("needs the device to be a pick itself when only the category is known", () => {
    const loose = [item("x", { name: "Bracket", category: "accessory", tierIds: ["standard"] }), item("y", { name: "Fancy bracket", category: "accessory", tierIds: ["premium"] })];
    expect(tierFill(design(item("z", { name: "Cup", category: "accessory" })), loose, () => undefined)).toEqual([]);
    expect(tierFill(design(loose[0]!), loose, () => undefined).map((f) => f.product.id)).toEqual(["y"]);
  });
});

describe("picking another product on a BOM line", () => {
  const port = (name: string, id?: string) => ({ ...(id ? { id } : {}), name, signal: "hdmi", direction: "in" }) as never;
  const base = item("mine", { ports: [port("HDMI 1"), port("HDMI 2")] });
  const library = [
    item("s1", { tierIds: ["standard"], tierRanks: { ["standard"]: 1 }, ports: [port("IN A"), port("IN B")] }),
    item("s2", { tierIds: ["standard"], tierRanks: { ["standard"]: 0 }, ports: [port("IN A")] }),
    item("p1", { tierIds: ["premium"], tierRanks: { ["premium"]: 1 } }),
    item("p2", { tierIds: ["premium"], tierRanks: { ["premium"]: 0 } }),
    item("old", { tierIds: ["premium"], discontinued: true }),
  ];
  const dev = (id: string, x: object) => ({ id, objectType: "display", ref: id, name: id, placement: { kind: "room", x: 0, y: 0 }, ...x });
  const cable = (id: string, from: string, to: string) => ({ id, from: { objectId: "src", portId: from }, to: { objectId: "o1", portId: to }, cable: {} });
  const d = RoomDesign.parse({
    id: "d", name: "d", products: { mine: base },
    objects: [
      dev("o1", { productId: "mine", ports: [port("HDMI 1", "x1"), port("HDMI 2", "x2")] }),
      dev("o2", { productId: "mine", ports: [port("HDMI 1", "y1"), port("HDMI 2", "y2")] }),
      dev("src", { ports: [{ ...(port("OUT 1", "s1") as object), direction: "out" }, { ...(port("OUT 2", "s2") as object), direction: "out" }] }),
    ],
    connections: [cable("c1", "s1", "x1"), cable("c2", "s2", "x2")],
  } as never);
  const groups = pickGroups(library);
  const none = () => undefined;
  const ids = (tier: string, from = d) => linePicks(from, tier, ["o1"], groups, none).map((x) => [x.product?.id, x.current]);

  it("lists the tier's items in the team's order, with what it is now", () => {
    expect(ids("premium")).toEqual([["p2", false], ["p1", false], [undefined, false]]);
    expect(ids("standard")).toEqual([["mine", true], ["s2", false], ["s1", false]]);
    // Nothing of this kind in Essential: the drawing's own can still be chosen on purpose.
    expect(ids("essential")).toEqual([[undefined, false]]);
    expect(linePicks(d, "standard", ["o1"], groups, none).map((x) => x.missingPorts)).toEqual([[], ["HDMI 2"], []]);
  });

  it("sets another tier without touching the drawing, and goes back", () => {
    const r = pickForLine(d, "premium", ["o1"], library[2]);
    expect(r.devices.map((o) => o.id)).toEqual(["o1", "o2"]);
    expect(r.design.objects).toEqual(d.objects);
    expect(r.design.products.p1).not.toHaveProperty("tierRanks");
    expect(ids("premium", r.design)).toEqual([["p2", false], ["p1", true], [undefined, false]]);
    expect(pickForLine(r.design, "premium", ["o1"], undefined).design.tiers).toEqual({ mine: { alternatives: { premium: { productId: "mine" } } } });
  });

  it("changes the drawing in its own tier: cables stay on, other tiers follow", () => {
    const tiered = pickForLine(d, "premium", ["o1"], library[2]).design;
    const next = pickForLine(tiered, "standard", ["o1"], library[0]).design;
    expect(next.objects.map((o) => o.productId)).toEqual(["s1", "s1", undefined]);
    expect(next.objects[0]!.ports.map((p) => [p.id, p.name])).toEqual([["x1", "IN A"], ["x2", "IN B"]]);
    expect(next.connections).toEqual(d.connections);
    expect(next.tiers).toEqual({ s1: { alternatives: { premium: { productId: "p1" } } } });
    // Drawn as what a tier had: that tier is the same as the drawing now.
    expect(pickForLine(tiered, "standard", ["o1"], library[2]).design.tiers).toEqual({ p1: { alternatives: { premium: { productId: "p1" } } } });
  });

  it("fills a tier with the first in order that has the ports", () => {
    const fits = [item("x", { tierIds: ["premium"], tierRanks: { ["premium"]: 0 }, ports: [port("IN")] }), item("y", { tierIds: ["premium"], tierRanks: { ["premium"]: 1 }, ports: [port("A"), port("B")] })];
    expect(tierFill(d, fits, none).map((f) => f.product.id)).toEqual(["y"]);
    // Nothing has them: the device still needs a pick.
    expect(tierFill(d, [fits[0]!], none)).toEqual([]);
  });
});

describe("items in several tiers", () => {
  const ids = (p: Product) => itemTiers(p, T).map((t) => t.id);
  const set = (p: Product, text: string) => editLibrary([p], [{ id: p.id, field: "tier", text }], T);

  it("counts an item nobody filed as Standard, after the ones someone did", () => {
    const cheap = item("new", { unitPrice: { amount: 1, currency: "USD" } });
    expect(ids(cheap)).toEqual(["standard"]);
    expect(ids(item("x", { tierIds: ["gone"] }))).toEqual(["standard"]);
    expect(tierOrder([cheap, item("std", { tierIds: ["standard"] })], "standard").map((p) => p.id)).toEqual(["std", "new"]);
  });

  it("reads and writes several in a cell, and never leaves none", () => {
    const both = set(item("a"), "premium; Essential").items[0]!;
    expect(ids(both)).toEqual(["essential", "premium"]);
    expect(libraryCellText(both, "tier", T)).toBe("Essential, Premium");
    expect(ids(set(both, "").items[0]!)).toEqual(["standard"]);
    expect(set(both, "Essential, Gold").error).toContain("Gold");
  });

  it("orders each tier on its own", () => {
    const items = ["a", "b"].map((id) => item(id, { tierIds: ["essential", "standard"] }));
    const r = orderTier(orderTier(items, "essential", ["b", "a"], T).items, "standard", ["a", "b"], T).items;
    expect([tierOrder(r, "essential"), tierOrder(r, "standard")].map((l) => l.map((p) => p.id))).toEqual([["b", "a"], ["a", "b"]]);
    // Leaving a tier gives up the place in it alone, and a tier the team removed is remembered.
    const a = setItemTiers({ ...r[0]!, tierIds: [...r[0]!.tierIds!, "gone"] }, ["standard"], T);
    expect([a.tierIds, a.tierRanks]).toEqual([["standard", "gone"], { standard: 0 }]);
  });

  it("reads items from when they had one tier", () => {
    const old = withTierIds(item("a", { budgetTier: "premium", tierRank: 2 }));
    expect(old).toMatchObject({ tierIds: ["premium"], tierRanks: { premium: 2 } });
    expect(old).not.toHaveProperty("budgetTier");
    expect(mergeLibraryItems(item("k", { tierIds: ["essential"] }), [old])).toMatchObject({ tierIds: ["essential"], tierRanks: undefined });
    expect(mergeLibraryItems(item("k"), [old])).toMatchObject({ tierIds: ["premium"], tierRanks: { premium: 2 } });
  });
});

describe("placing a kind of device", () => {
  const type = itemTypeOf("type_display_65")!;
  const lookup = (id: string) => (id === type.id ? type : undefined);
  const placed = RoomDesign.parse({
    id: "d", name: "d", products: { [type.id]: type },
    objects: ["o1", "o2"].map((id) => ({ id, objectType: "display", ref: id, name: id, productId: type.id, placement: { kind: "room", x: 0, y: 0 } })),
  } as never);
  const library = [item("std", { tierIds: ["standard", "premium"] }), item("ess", { tierIds: ["essential"] }), item("old", { tierIds: ["standard"], tierRanks: { standard: 0 }, discontinued: true })];

  it("takes the first choice in Standard and fills the other tiers", () => {
    expect(kindChoice(type, library)!.id).toBe("std");
    const fills = kindFills(placed, library, lookup);
    expect(fills.map((f) => [f.typeId, f.product.id, f.objects.length])).toEqual([[type.id, "std", 2]]);
    const d = applyKindFills(placed, fills, library, lookup);
    expect(d.objects.map((o) => o.productId)).toEqual(["std", "std"]);
    expect(d.tiers).toEqual({ std: { alternatives: { essential: { productId: "ess" }, premium: { productId: "std" } } } });
    expect(d.products.std).not.toHaveProperty("tierIds");
  });

  it("leaves a kind the catalog has nothing for, or that someone filled in, alone", () => {
    expect(kindFills(placed, [item("ess", { tierIds: ["essential"] })], lookup)).toEqual([]);
    expect(kindFills({ ...placed, products: { [type.id]: { ...type, brand: "LG" } } }, library, lookup)).toEqual([]);
  });
});
