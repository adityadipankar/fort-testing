import { describe, expect, it } from "vitest";
import {
  CABLE_TYPES,
  ITEM_TYPES,
  RoomDesign,
  assignProduct,
  copySelection,
  detachProduct,
  embedProducts,
  generateBom,
  keepProducts,
  pasteClip,
  productLookup,
  productUseCount,
  rekeyProduct,
  updateProduct,
  validateDesign,
  type Product,
} from "../src";

const none = productLookup([]);
const speaker = (id = "pd_spk", price = 18000): Product => ({
  id,
  sku: "",
  brand: "Acme",
  model: "CS-6",
  name: "Ceiling speaker",
  category: "speaker",
  unitPrice: { amount: price, currency: "USD" },
  priceUnit: "each",
  ports: [{ name: "Speaker IN", signal: "speaker", direction: "in" }],
});
const room = () =>
  RoomDesign.parse({
    areas: [{ id: "a1", name: "Ceiling", kind: "ceiling" }],
    objects: ["o1", "o2"].map((id, i) => ({ id, ref: `SP-0${i + 1}`, name: "Speaker", objectType: "ceiling_speaker", placement: { kind: "area", areaId: "a1" } })),
  });

describe("products kept in the design (no catalog)", () => {
  it("assigns a product into design.products and prices the BOM from it", () => {
    let d = room();
    for (const id of ["o1", "o2"]) d = assignProduct(d, id, speaker(), () => `pt_${id}`).design;
    expect(Object.keys(d.products)).toEqual(["pd_spk"]);
    const bom = generateBom(d, none);
    expect(bom.lines).toHaveLength(1);
    expect(bom.lines[0]).toMatchObject({ brand: "Acme", model: "CS-6", quantity: 2, total: { amount: 36000 } });
    expect(bom.gaps).toEqual([]);
    expect(validateDesign(d, none).filter((i) => i.code === "unknown_product")).toEqual([]);
  });

  it("starts a device with the product's standard quantity, and keeps one somebody set", () => {
    const four = { ...speaker(), defaultQuantity: 4 };
    let d = assignProduct(room(), "o1", four, () => "pt_1").design;
    expect(d.objects[0]!.bomQuantity).toBe(4);
    d = assignProduct(d, "o1", speaker("pd_other"), () => "pt_2").design;
    expect(d.objects[0]!.bomQuantity).toBe(1);
    d = { ...d, objects: d.objects.map((o) => ({ ...o, bomQuantity: 6 })) };
    expect(assignProduct(d, "o1", four, () => "pt_3").design.objects[0]!.bomQuantity).toBe(6);
  });

  it("edits apply to every item sharing a product; one can be made separate", () => {
    let d = room();
    for (const id of ["o1", "o2"]) d = assignProduct(d, id, speaker(), () => `pt_${id}`).design;
    expect(productUseCount(d, "pd_spk")).toBe(2);
    d = updateProduct(d, "pd_spk", { model: "CS-8" });
    expect(generateBom(d, none).lines[0]!.model).toBe("CS-8");
    d = detachProduct(d, "o2", "pd_copy");
    d = updateProduct(d, "pd_copy", { brand: "Other" });
    expect(generateBom(d, none).lines.map((l) => `${l.brand} ${l.quantity}`).sort()).toEqual(["Acme 1", "Other 1"]);
  });

  it("flags products nobody priced yet, once each", () => {
    let d = room();
    for (const id of ["o1", "o2"]) d = assignProduct(d, id, speaker("pd_free", 0), () => `pt_${id}`).design;
    expect(generateBom(d, none).gaps).toEqual([expect.objectContaining({ kind: "product_without_price", label: "Acme CS-6" })]);
  });

  it("keeps older designs working through the retired catalog, and copies a product in when it is edited", () => {
    const legacy = productLookup([speaker("prd_old")]);
    let d = room();
    d = { ...d, objects: d.objects.map((o) => ({ ...o, productId: "prd_old" })) };
    expect(generateBom(d, legacy).lines[0]!.quantity).toBe(2);
    expect(generateBom(d, none).gaps.map((g) => g.kind)).toEqual(["unknown_product", "unknown_product"]);
    const edited = updateProduct(d, "prd_old", { unitPrice: { amount: 100, currency: "USD" } }, legacy);
    expect(generateBom(edited, none).lines[0]!.total.amount).toBe(200);
    expect(embedProducts(d, legacy).products.prd_old!.model).toBe("CS-6");
  });

  it("carries products a client left out of a save", () => {
    let stored = room();
    stored = assignProduct(stored, "o1", speaker(), () => "pt1").design;
    const incoming = RoomDesign.parse({ ...stored, products: undefined });
    expect(incoming.products).toEqual({});
    expect(keepProducts(stored, incoming).products.pd_spk!.brand).toBe("Acme");
  });

  it("copies products with a clip, so it pastes into another flowmap intact", () => {
    const from = assignProduct(room(), "o1", speaker(), () => "pt1").design;
    const clip = copySelection(from, { kind: "object", id: "o1" })!;
    const into = RoomDesign.parse({ areas: [{ id: "a1", name: "Ceiling", kind: "ceiling" }] });
    let n = 0;
    const r = pasteClip(into, clip, { newId: (p) => `${p}_${++n}`, lookup: none, offset: 20 });
    if ("error" in r) throw new Error(r.error);
    expect(generateBom(r.design, none).lines[0]).toMatchObject({ brand: "Acme", quantity: 1 });
  });
});

describe("rekeyProduct", () => {
  it("moves a product and everything using it to a new id", () => {
    let d = room();
    for (const id of ["o1", "o2"]) d = assignProduct(d, id, speaker("type_ceiling_speaker_6"), () => `pt_${id}`).design;
    const next = rekeyProduct(d, "type_ceiling_speaker_6", "lib_1");
    expect(Object.keys(next.products)).toEqual(["lib_1"]);
    expect(next.products.lib_1).toMatchObject({ id: "lib_1", brand: "Acme" });
    expect(next.objects.map((o) => o.productId)).toEqual(["lib_1", "lib_1"]);
    expect(generateBom(next, none).lines[0]!.quantity).toBe(2);
    expect(productUseCount(next, "type_ceiling_speaker_6")).toBe(0);
    // The design handed in is left as it was, and an unknown id changes nothing.
    expect(Object.keys(d.products)).toEqual(["type_ceiling_speaker_6"]);
    expect(rekeyProduct(d, "nope", "lib_2")).toBe(d);
  });

  it("keeps budget tiers pointing at the product, as the drawn one and as an alternative", () => {
    const d = {
      ...assignProduct(room(), "o1", speaker("type_a"), () => "pt").design,
      tiers: { type_a: { alternatives: { premium: { productId: "type_b" } } }, pd_x: { alternatives: { essential: { productId: "type_a" } } } },
    };
    d.products = { ...d.products, type_b: speaker("type_b"), pd_x: speaker("pd_x") };
    expect(rekeyProduct(d, "type_a", "lib_1").tiers).toEqual({
      lib_1: { alternatives: { premium: { productId: "type_b" } } },
      pd_x: { alternatives: { essential: { productId: "lib_1" } } },
    });
    expect(rekeyProduct(d, "type_b", "lib_2").tiers!.type_a!.alternatives.premium!.productId).toBe("lib_2");
  });
});

describe("item types", () => {
  it("cover a whole AV install, brand-free and unpriced, with unique ids", () => {
    expect(ITEM_TYPES.length).toBeGreaterThan(120);
    const ids = [...ITEM_TYPES, ...CABLE_TYPES].map((t) => t.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const t of [...ITEM_TYPES, ...CABLE_TYPES]) {
      expect(t.brand).toBe("");
      expect(t.unitPrice.amount).toBe(0);
      expect(new Set(t.ports.map((p) => p.name)).size).toBe(t.ports.length);
    }
    const cats = new Set(ITEM_TYPES.map((t) => t.category));
    for (const c of ["display", "projector", "camera", "microphone", "speaker", "dsp", "switcher", "extender", "network", "control", "rack", "mount"]) expect(cats.has(c as never)).toBe(true);
  });
});
