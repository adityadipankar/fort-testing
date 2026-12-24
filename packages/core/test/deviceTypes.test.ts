import { describe, expect, it } from "vitest";
import {
  DEFAULT_TIERS,
  DEVICE_TYPES,
  ITEM_TYPES,
  Product,
  RoomDesign,
  TeamDeviceTypes,
  addSpec,
  budgetOpen,
  changeSpec,
  clientPricing,
  deviceKind,
  deviceType,
  drawnDesign,
  drawnLookup,
  fillTiersOf,
  flowmapSpecs,
  itemTypeOf,
  kindChoice,
  kindProduct,
  libraryGroup,
  libraryGroups,
  linePicks,
  lockBudget,
  parseSpecValue,
  pickGroups,
  resolvePricing,
  setAlternative,
  setDeviceSpec,
  specValue,
  tierFill,
  typeSpecs,
  withSpec,
  type ProductInput,
} from "../src";

const T = DEFAULT_TIERS;
let n = 0;
const id = (p: string) => `${p}_${++n}`;
const item = (id: string, over: Partial<ProductInput> = {}): Product => Product.parse({ id, brand: "Acme", model: id, name: id, category: "display", unitPrice: { amount: 100000, currency: "USD" }, ports: [{ name: "HDMI 1", signal: "hdmi", direction: "in" }], ...over });
const tv = (id: string, inches: number, tier: string, over: Partial<ProductInput> = {}) => item(id, { name: `${inches}in commercial display`, screenInches: inches, tierIds: [tier], ...over });
const library = [tv("e43", 43, "essential"), tv("s43", 43, "standard"), tv("p43", 43, "premium"), tv("e55", 55, "essential"), tv("s55", 55, "standard"), tv("p55", 55, "premium")];
const none = () => undefined;
const design = (product: Product, count = 1) => {
  const objects = Array.from({ length: count }, (_, i) => ({ id: `o${i + 1}`, name: "Display", ref: `DISP-0${i + 1}`, objectType: "display", placement: { kind: "room" as const }, productId: product.id, ports: [{ id: `o${i + 1}p`, name: "HDMI 1", signal: "hdmi" as const, direction: "in" as const }] }));
  return RoomDesign.parse({ objects, products: { [product.id]: product } });
};
const size = deviceType("display")!.specs.find((s) => s.id === "size")!;

describe("device types", () => {
  it("covers every built-in type once, each with a brand left to the tier", () => {
    const covered = DEVICE_TYPES.flatMap((t) => Object.keys(t.covers));
    expect([...covered].sort()).toEqual(ITEM_TYPES.map((t) => t.id).sort());
    for (const t of DEVICE_TYPES) {
      expect(t.specs.find((s) => s.id === "brand")).toMatchObject({ on: "tier" });
      expect(new Set(t.specs.map((s) => s.id)).size, t.id).toBe(t.specs.length);
      // What a built-in type says is one of its type's specs, and a choice it offers.
      for (const [type, preset] of Object.entries(t.covers))
        for (const [spec, v] of Object.entries(preset)) {
          const s = t.specs.find((x) => x.id === spec);
          expect(s, `${type} ${spec}`).toBeTruthy();
          if (s!.kind === "choice") expect(s!.options, `${type} ${spec}`).toContain(v);
        }
    }
  });

  it("keeps every built-in type a kind of its own, under its own name", () => {
    const labels = new Map(ITEM_TYPES.map((t) => [t.id, deviceKind(t)!]));
    for (const t of ITEM_TYPES) if (t.id !== "type_matrix_switcher_8x8") expect(labels.get(t.id)!.label).toBe(t.name);
    // The two 8x8 HDMI matrix switchers only differ in resolution, which is left to the tier.
    expect(new Set([...labels.values()].map((k) => k.key)).size).toBe(ITEM_TYPES.length - 1);
  });

  it("reads specs from a product's own values, its built-in type, then its name", () => {
    const display = deviceType("display")!;
    expect(specValue(itemTypeOf("type_display_43")!, display, size)).toBe(43);
    expect(specValue(item("a", { name: '65" display', screenInches: 64.5 }), display, size)).toBe(64.5);
    expect(specValue(item("a", { name: '50" display' }), display, size)).toBe(50);
    const matrix = item("m", { category: "switcher", itemType: "type_matrix_4x4" });
    const outputs = deviceType("matrix_switcher")!.specs.find((s) => s.id === "outputs")!;
    expect(specValue(matrix, deviceType("matrix_switcher")!, outputs)).toBe(4);
    expect(specValue(withSpec(matrix, outputs, 2), deviceType("matrix_switcher")!, outputs)).toBe(2);
    expect(withSpec(withSpec(matrix, outputs, 2), outputs, undefined).specs).toBeUndefined();
    expect(parseSpecValue(size, "43,5")).toBe(43.5);
    expect(parseSpecValue(size, "big")).toBeNull();
    expect(parseSpecValue(size, " ")).toBeUndefined();
  });

  it("follows the team's switches: a size left to the tier no longer splits displays", () => {
    const team = changeSpec(undefined, "display", "size", { on: "tier" });
    expect(TeamDeviceTypes.parse(team)).toEqual({ display: { specs: { size: { on: "tier" } } } });
    expect(libraryGroups(library, T)).toHaveLength(2);
    const [all, ...rest] = libraryGroups(library, T, undefined, team);
    expect(rest).toEqual([]);
    expect(all).toMatchObject({ label: "Display", known: true });
    // Back to how Rigg ships it: nothing is kept.
    expect(changeSpec(team, "display", "size", { on: "flowmap" })).toEqual({});
  });

  it("splits by a spec the team adds, and drops one it hides", () => {
    const team = addSpec(undefined, "display", { id: "sp1", name: "Mounting", kind: "choice", options: ["Wall", "Ceiling"], on: "flowmap" });
    const [wall, ceiling] = ["Wall", "Ceiling"].map((v, i) => withSpec(library[i]!, { id: "sp1" }, v));
    expect(libraryGroup(wall!, team).key).not.toBe(libraryGroup(ceiling!, team).key);
    expect(libraryGroup(wall!, team).label).toBe('43" 4K commercial display, Wall');
    expect(libraryGroup(wall!).key).toBe(libraryGroup(ceiling!).key);
    const hidden = changeSpec(team, "display", "touch", { hidden: true });
    expect(typeSpecs(deviceType("display")!, hidden).map((s) => s.id)).not.toContain("touch");
    expect(typeSpecs(deviceType("display")!, hidden, true).map((s) => s.id)).toContain("touch");
    // Removing the team's own spec takes it away.
    expect(changeSpec(team, "display", "sp1", { hidden: true })).toEqual({});
  });

  it("stands in for a kind with the built-in type, or one made up for it", () => {
    expect(kindProduct(tv("x", 43, "standard")).id).toBe("type_display_43");
    const odd = kindProduct(withSpec(tv("x", 43, "standard"), size, 50));
    expect(odd).toMatchObject({ name: 'Display, 50"', brand: "", model: "", screenInches: 50, unitPrice: { amount: 0 } });
    expect(deviceKind(odd)!.key).toBe(deviceKind(tv("y", 50, "standard"))!.key);
    expect(odd.id).toBe(kindProduct(tv("z", 50, "premium")).id);
  });

  it("matches a spec nobody has set on the device with any value", () => {
    const ust = [5000, 4000].map((v) => item(`ust${v}`, { category: "projector", itemType: "type_projector_ust", specs: { brightness: v }, tierIds: ["standard"], unitPrice: { amount: v, currency: "USD" } }));
    expect(kindChoice(itemTypeOf("type_projector_ust")!, ust)?.id).toBe("ust4000");
    expect(kindChoice(withSpec(itemTypeOf("type_projector_ust")!, { id: "brightness" }, 5000), ust)?.id).toBe("ust5000");
    expect(kindChoice(withSpec(itemTypeOf("type_projector_ust")!, { id: "brightness" }, 6000), ust)).toBeUndefined();
  });
});

describe("specs on the flowmap", () => {
  const start = fillTiersOf(design(library[1]!), ["s43"], library, none);

  it("lists what the room decides", () => {
    expect(flowmapSpecs(library[1]!).map((x) => [x.spec.id, x.value])).toEqual([["size", 43], ["touch", "No"]]);
  });

  it("brings in what matches a new size, in every tier", () => {
    const r = setDeviceSpec(start, "o1", size, 55, library, none, id)!;
    expect(r.chosen).toBe(true);
    expect(r.design.objects[0]!.productId).toBe("s55");
    expect(r.design.tiers).toEqual({ s55: { alternatives: { essential: { productId: "e55" }, premium: { productId: "p55" } } } });
    expect(setDeviceSpec(start, "o1", size, 43, library, none, id)).toBeUndefined();
  });

  it("changes one device, not the others that share its product", () => {
    const two = fillTiersOf(design(library[1]!, 2), ["s43"], library, none);
    const r = setDeviceSpec(two, "o2", size, 55, library, none, id)!;
    expect(r.design.objects.map((o) => o.productId)).toEqual(["s43", "s55"]);
    expect(Object.keys(r.design.tiers!).sort()).toEqual(["s43", "s55"]);
  });

  it("asks for the kind itself when the catalog has none", () => {
    const r = setDeviceSpec(start, "o1", size, 98, library, none, id)!;
    expect(r).toMatchObject({ chosen: false, product: { id: "type_display_98" } });
    expect(r.design.tiers).toEqual({});
  });

  it("keeps the cables on, whatever the new device calls its ports", () => {
    const [a] = start.objects;
    const wired = { ...start, objects: [a!, { ...a!, id: "o9", ref: "PC-01", ports: [{ id: "out", name: "Out", signal: "hdmi" as const, direction: "out" as const }] }], connections: [{ id: "c1", from: { objectId: "o9", portId: "out" }, to: { objectId: "o1", portId: "o1p" }, cable: {} }] } as unknown as RoomDesign;
    const r = setDeviceSpec(wired, "o1", size, 98, library, none, id)!;
    expect(r.design.connections).toHaveLength(1);
    expect(r.design.objects[0]!.ports.find((x) => x.id === "o1p")).toMatchObject({ signal: "hdmi", direction: "in" });
  });

  it("keeps a product typed in by hand, and one that only gets a spec filled in", () => {
    const typed = item("mine", { name: "43in display", screenInches: 43 });
    const r = setDeviceSpec(design(typed), "o1", size, 98, library, none, id)!;
    expect(r.design.products.mine).toMatchObject({ model: "mine", screenInches: 98 });
    // With tiers in use it's a room asking for another size, so a product of the old one can't stay.
    const tiered = setAlternative(design(typed), "mine", "premium", library[2]!);
    expect(setDeviceSpec(tiered, "o1", size, 98, library, none, id)).toMatchObject({ chosen: false, product: { id: "type_display_98" } });
    const projector = item("ust", { category: "projector", itemType: "type_projector_ust" });
    const brightness = deviceType("projector")!.specs[0]!;
    const filled = setDeviceSpec(design(projector, 2), "o1", brightness, 4500, [projector], none, id)!;
    expect(filled.design.objects[1]!.productId).toBe("ust");
    expect(filled.design.products[filled.design.objects[0]!.productId!]).toMatchObject({ model: "ust", specs: { brightness: 4500 } });
    expect(filled.design.products.ust!.specs).toBeUndefined();
  });
});

describe("before and after the budget", () => {
  const open = fillTiersOf(design(library[1]!), ["s43"], library, none);

  it("shows kinds of device while the budget is open, and products otherwise", () => {
    const lookup = (id: string) => open.products[id];
    expect(budgetOpen(open)).toBe(true);
    expect(drawnLookup(open, lookup)("s43")).toMatchObject({ name: '43" 4K commercial display', brand: "", model: "", unitPrice: { amount: 100000 } });
    expect(drawnDesign(open, none).products.s43).toMatchObject({ brand: "" });
    expect(open.products.s43!.brand).toBe("Acme");
    // No tiers in use: there is no budget to wait for.
    const plain = design(library[1]!);
    expect(budgetOpen(plain)).toBe(false);
    expect(drawnDesign(plain, none)).toBe(plain);
    // Only under a tier the team no longer has.
    expect(budgetOpen(open, { tiers: [{ id: "standard", name: "Standard" }] })).toBe(false);
  });

  it("settles on the approved tier, for what is added later too", () => {
    const locked = lockBudget({ ...open, objects: open.objects.map((o) => ({ ...o, productId: "p43" })), products: { p43: library[2]! } }, { tier: "premium", name: "Premium", client: "Sam", at: "2026-12-24T00:00:00Z" });
    expect(RoomDesign.parse(locked).budgetLock).toMatchObject({ tier: "premium" });
    expect(budgetOpen(locked)).toBe(false);
    expect(tierFill(locked, library, none)).toEqual([]);
    expect(kindChoice(itemTypeOf("type_display_55")!, library, undefined, locked)?.id).toBe("p55");
    expect(linePicks(locked, "standard", ["o1"], pickGroups(library), none)).toEqual([]);
  });

  it("carries the team's changes in its pricing, and not to clients", () => {
    const deviceTypes = changeSpec(undefined, "display", "size", { on: "tier" });
    const pricing = resolvePricing({ deviceTypes });
    expect(pricing.deviceTypes).toBe(deviceTypes);
    expect(clientPricing(pricing)).not.toHaveProperty("deviceTypes");
    expect(kindChoice(itemTypeOf("type_display_98")!, library, pricing)?.model).toBe("s43");
  });
});
