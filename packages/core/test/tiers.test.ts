import { describe, expect, it } from "vitest";
import {
  assignProduct,
  copySelection,
  pasteClip,
  blankAlternative,
  chooseWith,
  detachProduct,
  freezeCosts,
  generateBom,
  keepStandard,
  keepTiers,
  matchPorts,
  needsPick,
  picksForTier,
  Product,
  productLookup,
  resolvePricing,
  RoomDesign,
  setAlternative,
  setAlternativeExtras,
  shownTiers,
  TeamTiers,
  tierBlockers,
  tierDesign,
  tierGroups,
  tierResults,
  withoutCosts,
  withoutTiers,
  type ProductInput,
} from "../src";

const none = productLookup([]);
const usd = (n: number) => ({ amount: n * 100, currency: "USD" });
const product = (id: string, price: number, more: Partial<ProductInput> = {}): Product =>
  Product.parse({ id, name: id, brand: "Acme", model: id, category: "display", unitPrice: usd(price), ports: [{ name: "HDMI 1", signal: "hdmi", direction: "in" }], ...more });

/** A codec feeding two matching displays, with the codec in a rack. */
function room(): RoomDesign {
  const tv = product("tv", 1000, { labourHours: 2, unitCost: usd(700) });
  const codec = product("codec", 3000, { category: "switcher", rackUnits: 1, ports: [{ name: "Out 1", signal: "hdmi", direction: "out" }, { name: "Out 2", signal: "hdmi", direction: "out" }] });
  const cable = product("cable", 20, { category: "cable", ports: [], cableSignal: "hdmi" });
  const display = (n: number) => ({ id: `d${n}`, ref: `FP-0${n}`, name: "Display", objectType: "flat_panel_display", placement: { kind: "area", areaId: "a" }, productId: "tv", ports: [{ id: `d${n}in`, name: "HDMI 1", signal: "hdmi", direction: "in" }] });
  return RoomDesign.parse({
    areas: [{ id: "a", name: "Wall", kind: "wall" }],
    racks: [{ id: "r", ref: "RK-01", name: "Rack", sizeU: 1 }],
    objects: [
      display(1),
      display(2),
      { id: "c", ref: "CD-01", name: "Codec", objectType: "codec", placement: { kind: "rack", rackId: "r", startU: 1 }, productId: "codec", ports: [{ id: "o1", name: "Out 1", signal: "hdmi", direction: "out" }, { id: "o2", name: "Out 2", signal: "hdmi", direction: "out" }] },
    ],
    connections: [1, 2].map((n) => ({ id: `cn${n}`, from: { objectId: "c", portId: `o${n}` }, to: { objectId: `d${n}`, portId: `d${n}in` }, cable: { productId: "cable" } })),
    products: { tv, codec, cable },
  });
}
const subtotal = (d: RoomDesign, tier: string) => tierResults(d, none).find((r) => r.tier.id === tier)?.bom.subtotal?.amount;

describe("budget tiers", () => {
  it("prices every tier from one flowmap and leaves the drawing alone", () => {
    const before = room();
    const d = setAlternative(setAlternative(before, "tv", "essential", product("tv-lite", 600)), "tv", "premium", product("tv-max", 1800));
    expect(subtotal(d, "standard")).toBe(5040_00);
    expect(subtotal(d, "essential")).toBe(4240_00);
    expect(subtotal(d, "premium")).toBe(6640_00);
    expect(d.objects).toEqual(before.objects);
    expect(generateBom(d, none).subtotal).toEqual(generateBom(before, none).subtotal);
  });

  it("has only the base tier when nothing has an alternative", () => {
    expect(tierResults(room(), none).map((r) => r.tier.id)).toEqual(["standard"]);
  });

  it("changes every device that shares the product, and separates one that is made separate", () => {
    const d = setAlternative(room(), "tv", "premium", product("tv-max", 1800));
    expect(tierGroups(d)).toMatchObject([{ id: "tv", productIds: ["tv"], tiers: ["premium"], objects: [{ id: "d1" }, { id: "d2" }] }]);
    const split = detachProduct(d, "d2", "tv2");
    expect(tierGroups(split).map((g) => g.objects.map((o) => o.id))).toEqual([["d1"], ["d2"]]);
    expect(tierDesign(split, { tv: "premium" }).design.objects.map((o) => o.productId)).toEqual(["tv-max", "tv2", "codec"]);
  });

  it("carries labor and cost into the tier's margin", () => {
    const pricing = resolvePricing({ labourRates: [{ id: "i", name: "Install", rate: 100_00, cost: 50_00, default: true }] });
    const d = setAlternative(room(), "tv", "essential", product("tv-lite", 600, { labourHours: 1, unitCost: usd(500) }));
    const [essential, standard] = tierResults(d, none, pricing);
    expect(standard!.bom.labourHours).toBe(4);
    expect(essential!.bom.labourHours).toBe(2);
    expect(standard!.bom.cost!.amount - essential!.bom.cost!.amount).toBe(2 * (700_00 - 500_00) + 2 * 50_00);
  });

  it("adds the lines that come with an alternative once per device", () => {
    let d = setAlternative(room(), "tv", "premium", product("tv-max", 1800));
    d = setAlternativeExtras(d, "tv", "premium", [{ id: "m", name: "Heavy mount", brand: "", model: "", quantity: 1, priceUnit: "each", unitPrice: usd(150), category: "mount", notes: "" }]);
    expect(subtotal(d, "premium")).toBe(6640_00 + 300_00);
    expect(subtotal(d, "standard")).toBe(5040_00);
  });

  it("keeps cables on when port names differ, and reports a cable with nowhere to go", () => {
    const renamed = setAlternative(room(), "codec", "premium", product("codec-max", 5000, { rackUnits: 1, ports: [1, 2, 3].map((n) => ({ name: `HDMI OUT ${n}`, signal: "hdmi" as const, direction: "out" as const })) }));
    const ok = tierDesign(renamed, { codec: "premium" });
    expect(ok.problems).toEqual([]);
    expect(ok.design.objects[2]!.ports.map((p) => p.id)).toEqual(["o1", "o2", "tp1"]);

    const small = setAlternative(room(), "codec", "essential", product("codec-lite", 900, { rackUnits: 1, ports: [{ name: "Out 1", signal: "hdmi", direction: "out" }] }));
    const bad = tierBlockers(small, "essential");
    expect(bad.problems.map((p) => p.message)).toEqual(["CD-01 uses Out 2, and Acme codec-lite has no port for that cable"]);
    // The cable is still counted.
    expect(subtotal(small, "essential")).toBe(2940_00);
  });

  it("never puts a cable on a port that faces the other way", () => {
    const { lost } = matchPorts([{ id: "x", name: "HDMI", signal: "hdmi", direction: "in" }], [{ name: "HDMI", signal: "hdmi", direction: "out" }], new Set(["x"]));
    expect(lost.map((p) => p.id)).toEqual(["x"]);
  });

  it("flags checks a tier fails that the drawing passes", () => {
    const d = setAlternative(room(), "codec", "premium", product("codec-max", 5000, { category: "switcher", rackUnits: 2, ports: room().products.codec!.ports }));
    const premium = tierResults(d, none).find((r) => r.tier.id === "premium")!;
    expect(premium.issues.map((i) => i.code)).toContain("rack_overflow");
    expect(tierResults(d, none).find((r) => r.tier.id === "standard")!.issues).toEqual([]);
  });

  it("lists alternatives nobody has priced", () => {
    const d = setAlternative(room(), "tv", "essential", blankAlternative(room().products.tv!, "new"));
    expect(tierBlockers(d, "essential").unpriced).toEqual(["tv"]);
    expect(d.products.new!.ports).toEqual(room().products.tv!.ports);
  });

  it("chooses products together, and undoes a set left with one", () => {
    let d = setAlternative(setAlternative(room(), "tv", "premium", product("tv-max", 1800)), "codec", "premium", product("codec-max", 5000));
    d = chooseWith(d, "codec", "tv");
    expect(tierGroups(d)).toHaveLength(1);
    expect(tierGroups(d)[0]!.productIds.sort()).toEqual(["codec", "tv"]);
    expect(tierGroups(chooseWith(d, "codec", undefined))).toHaveLength(2);
    const gone = setAlternative(d, "codec", "premium", undefined);
    expect(gone.tiers).toEqual({ tv: { alternatives: { premium: { productId: "tv-max" } } } });
  });

  it("uses the team's own tiers, and ignores one the team removed", () => {
    const pricing = resolvePricing({ tiers: [{ id: "standard", name: "Core" }, { id: "t4", name: "Flagship" }] });
    const d = setAlternative(setAlternative(room(), "tv", "premium", product("tv-max", 1800)), "tv", "t4", product("tv-8k", 4000));
    expect(tierResults(d, none, pricing).map((r) => r.tier.name)).toEqual(["Core", "Flagship"]);
    expect(picksForTier(d, "t4", pricing)).toEqual({ tv: "t4" });
    const ok = (names: string[]) => TeamTiers.safeParse(names.map((n, i) => ({ id: i ? `t${i}` : "standard", name: n }))).success;
    expect(ok([..."ABCDEFGHIJ"])).toBe(true);
    expect(ok([..."ABCDEFGHIJK"])).toBe(false);
    expect(ok(["A", "a"])).toBe(false);
    expect(TeamTiers.safeParse([{ id: "premium", name: "Premium" }]).success).toBe(false);
  });

  it("survives a save from an app that doesn't know tiers", () => {
    const d = setAlternative(room(), "tv", "premium", product("tv-max", 1800));
    const { tiers: _t, ...old } = d;
    const { "tv-max": _p, ...products } = old.products;
    expect(keepTiers(d, { ...old, products })).toEqual(d);
    // Removing the last one on purpose is kept.
    expect(keepTiers(d, setAlternative(d, "tv", "premium", undefined)).tiers).toEqual({});
  });

  it("hides alternatives and costs from clients", () => {
    let d = setAlternative(room(), "tv", "premium", product("tv-max", 1800, { unitCost: usd(900) }));
    expect(JSON.stringify(withoutTiers(d))).not.toContain("tv-max");
    d = setAlternativeExtras(d, "tv", "premium", [{ id: "m", name: "Mount", brand: "", model: "", quantity: 1, priceUnit: "each", unitPrice: usd(150), unitCost: usd(77), category: "mount", notes: "" }]);
    expect(JSON.stringify(withoutCosts(d))).not.toContain("unitCost");
    // A plan without costs can't add one to an alternative's lines either.
    expect(freezeCosts(room(), d).tiers!.tv!.alternatives.premium!.extras![0]!.unitCost).toBeUndefined();
  });

  it("keeps the other tiers when what's on the drawing changes", () => {
    const one = { ...room(), objects: room().objects.filter((o) => o.id !== "d2"), connections: [] };
    const d = setAlternative(setAlternative(one, "tv", "essential", product("tv-lite", 600)), "tv", "premium", product("tv-max", 1800));
    let n = 0;
    const id = () => `n${n++}`;
    // A different display: both alternatives move to it.
    expect(assignProduct(d, "d1", product("tv-2", 1100), id).design.tiers).toEqual({ "tv-2": d.tiers!.tv });
    // The premium one goes on the drawing: Premium stays the same as it.
    expect(assignProduct(d, "d1", product("tv-max", 1800), id).design.tiers!["tv-max"]!.alternatives).toEqual({ essential: { productId: "tv-lite" }, premium: { productId: "tv-max" } });
    // Another kind of device doesn't inherit them.
    expect(assignProduct(d, "d1", product("cam", 500, { category: "camera" }), id).design.tiers).toEqual(d.tiers);
    // Nor does one of several devices sharing the product.
    const both = setAlternative(room(), "tv", "premium", product("tv-max", 1800));
    expect(assignProduct(both, "d1", product("tv-2", 1100), id).design.tiers).toEqual(both.tiers);
  });

  it("pastes into another flowmap with its tiers", () => {
    const d = setAlternative(room(), "tv", "premium", product("tv-max", 1800));
    const clip = copySelection(d, { kind: "object", id: "d1" })!;
    let n = 0;
    const r = pasteClip(RoomDesign.parse({}), clip, { newId: (p) => `${p}${n++}`, lookup: none, offset: 0, areaId: null });
    if ("error" in r) throw new Error(r.error);
    expect(subtotal(r.design, "premium")).toBe(1800_00);
  });

  it("needs a pick where nobody decided, once the flowmap uses the tier", () => {
    expect(needsPick(room(), "premium")).toEqual([]);
    const d = setAlternative(room(), "tv", "premium", product("tv-max", 1800));
    expect(needsPick(d, "premium").map((n) => n.productId)).toEqual(["codec"]);
    expect(tierBlockers(d, "premium").needs).toHaveLength(1);
    expect([needsPick(d, "essential"), needsPick(d, "standard")]).toEqual([[], []]);
    const same = keepStandard(d, "premium", "codec");
    expect(needsPick(same, "premium")).toEqual([]);
    // It is priced as drawn, and isn't something to choose.
    expect(subtotal(same, "premium")).toBe(subtotal(d, "premium"));
    expect(tierGroups(same).map((g) => g.id)).toEqual(["tv"]);
    // A copy of the device stays the same too.
    expect(detachProduct(same, "c", "own").tiers!.own!.alternatives).toEqual({ premium: { productId: "own" } });
  });

  it("shows five tiers at most on a proposal, always with the drawing's own", () => {
    const ids = ["a", "b", "c", "d", "e", "standard", "f"];
    expect(shownTiers({}, ids)).toEqual(["a", "b", "c", "d", "standard"]);
    expect(shownTiers({ budgetTiers: { show: true, shown: ["f", "a"] } }, ids)).toEqual(["a", "f"]);
  });
});
