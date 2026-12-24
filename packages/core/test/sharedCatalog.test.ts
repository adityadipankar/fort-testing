import { describe, expect, it } from "vitest";
import { CATALOG_FACT_FIELDS, Product, catalogFacts, catalogItemName, catalogKey, fillFromCatalog, mergeCatalogFacts, missingFacts, ownCatalogFacts, productFromCatalog, type CatalogContribution, type CatalogFacts, type ProductCategory } from "../src";

const item = (more: Partial<Product> = {}): Product =>
  Product.parse({
    id: "lib_1",
    sku: "ALSO-889123",
    brand: "Shure",
    model: "MXA920-S",
    name: "Ceiling mic array for Acme boardroom",
    category: "microphone",
    description: "Dealer net 30% off list until March",
    unitPrice: { amount: 412300, currency: "USD" },
    unitCost: { amount: 290000, currency: "USD" },
    labourHours: 3,
    labourRateId: "lab_1",
    priceBasis: "quote",
    priceUpdatedAt: "2026-12-01T00:00:00Z",
    priceSource: "ALSO December",
    ports: [{ name: "PoE", signal: "poe", direction: "in" }],
    poeDrawW: 10.12,
    weightKg: 5.4,
    ...more,
  });
const share = (teamId: string, facts: Partial<CatalogFacts>, at = teamId): CatalogContribution => ({ teamId, at, facts: { brand: "Shure", model: "MXA920", category: "microphone", ...facts } });

describe("what a team's item shares", () => {
  it("is facts only: no price, cost, labor, part number, name or note", () => {
    const f = catalogFacts(item())!;
    expect(f).toEqual({
      brand: "Shure",
      model: "MXA920-S",
      category: "microphone",
      itemType: "type_ceiling_mic_array",
      ports: [{ name: "PoE", signal: "poe", direction: "in" }],
      poeDrawW: 10.1,
      weightKg: 5.4,
    });
    const text = JSON.stringify(f);
    for (const secret of ["4123", "2900", "ALSO", "Acme", "Dealer", "lab_1", "quote", "USD"]) expect(text).not.toContain(secret);
  });

  it("only has fields on the allow-list, so a new product field stays private", () => {
    const f = catalogFacts({ ...item(), tier: "premium", supplier: "ALSO" } as Product)!;
    expect(Object.keys(f).every((k) => k === "brand" || k === "model" || (CATALOG_FACT_FIELDS as readonly string[]).includes(k))).toBe(true);
  });

  it("needs a brand and model that read like one", () => {
    expect(catalogFacts(item({ brand: "" }))).toBeNull();
    expect(catalogFacts(item({ model: "" }))).toBeNull();
    expect(catalogFacts(item({ model: "MXA920 $3,999 net" }))).toBeNull();
    expect(catalogFacts(item({ model: "quote for Dana" }))).toBeNull();
    expect(catalogFacts(item({ brand: "dana@acme.com" }))).toBeNull();
    expect(catalogFacts(item({ model: 'FW-65BZ40L 65"' }))).not.toBeNull();
  });

  it("keeps port names from the device and replaces ones someone wrote", () => {
    const f = catalogFacts(
      item({
        ports: [
          { name: "HDMI IN 1", signal: "hdmi", direction: "in" },
          { name: "To lobby TV", signal: "hdmi", direction: "out" },
          { name: "Reception desk", signal: "hdmi", direction: "out" },
        ],
      }),
    )!;
    expect(f.ports!.map((p) => p.name)).toEqual(["HDMI IN 1", "HDMI OUT 1", "HDMI OUT 2"]);
  });

  it("shares a data sheet link only from the maker's site, without its query", () => {
    const url = (u: string, brand = "Shure") => catalogFacts(item({ brand, source: { url: u, checked: "2026-12-01" } }))!.source?.url;
    expect(url("https://www.shure.com/en-US/products/mxa920?token=abc#x")).toBe("https://www.shure.com/en-US/products/mxa920");
    expect(url("https://drive.google.com/file/d/shure")).toBeUndefined();
    expect(url("https://shure.dealer-portal.example/net-prices")).toBeUndefined();
    expect(url("https://pro.sony/en/x", "Sony")).toBe("https://pro.sony/en/x");
    expect(url("https://www.sony.co.uk/x", "Sony")).toBe("https://www.sony.co.uk/x");
    expect(url("http://www.shure.com/a")).toBeUndefined();
    expect(url("https://acme.com/x", "Acme")).toBeUndefined();
  });
});

describe("the same product from several teams", () => {
  it("is matched by brand and model, under any of the brand's names", () => {
    expect(catalogKey("SHURE INC.", "mxa-920")).toBe(catalogKey("Shure", "MXA920"));
    expect(catalogKey("Biamp Systems", "X")).toBe(catalogKey("Biamp", "x"));
    expect(catalogKey("Shure", "MXA920")).not.toBe(catalogKey("Shure", "MXA910"));
  });

  it("is unconfirmed from one team and confirmed when two agree on everything", () => {
    const one = mergeCatalogFacts([share("a", { powerW: 20 })])!;
    expect(one.status).toBe("unconfirmed");
    expect(one.unconfirmed).toEqual(["category", "powerW"]);
    expect(mergeCatalogFacts([share("a", { powerW: 20 }), share("b", { powerW: 20 })])!.status).toBe("confirmed");
    const part = mergeCatalogFacts([share("a", { powerW: 20 }), share("b", {})])!;
    expect(part).toMatchObject({ status: "unconfirmed", unconfirmed: ["powerW"] });
  });

  it("takes the value most teams give, and says when there is no majority", () => {
    const two = mergeCatalogFacts([share("a", { powerW: 20 }), share("b", { powerW: 25 })])!;
    expect(two).toMatchObject({ status: "differs", differs: ["powerW"] });
    expect(two.facts.powerW).toBe(20);
    const three = mergeCatalogFacts([share("a", { powerW: 20 }), share("b", { powerW: 25 }), share("c", { powerW: 25 })])!;
    expect(three).toMatchObject({ status: "confirmed", facts: { powerW: 25 } });
  });

  it("counts a team once, however many copies it has", () => {
    expect(mergeCatalogFacts([share("a", { powerW: 20 }), share("a", { powerW: 20 }, "a2")])!.status).toBe("unconfirmed");
  });

  it("compares ports by what they are, not what they're called", () => {
    const p = (name: string) => [{ name, signal: "hdmi" as const, direction: "in" as const }];
    expect(mergeCatalogFacts([share("a", { ports: p("HDMI 1") }), share("b", { ports: p("HDMI IN") })])!).toMatchObject({ status: "confirmed", facts: { ports: p("HDMI 1") } });
  });

  it("lists a brand Rigg doesn't know only once two teams have it", () => {
    const own = (t: string) => share(t, { brand: "Acme Joinery", model: "Table 1", category: "accessory" });
    expect(mergeCatalogFacts([own("a")])).toBeNull();
    expect(mergeCatalogFacts([own("a"), own("a")])).toBeNull();
    expect(mergeCatalogFacts([own("a"), own("b")])).not.toBeNull();
  });
});

describe("taking a product from the catalog", () => {
  const facts = catalogFacts(item())!;
  it("starts an item with the facts and no price", () => {
    const p = productFromCatalog(facts, "lib_9");
    expect(p).toMatchObject({ id: "lib_9", brand: "Shure", name: "Ceiling microphone array", unitPrice: { amount: 0 }, sku: "" });
  });
  it("doesn't come back as a second opinion, but corrections do", () => {
    const p = productFromCatalog(facts, "lib_9");
    expect(ownCatalogFacts(catalogFacts(p)!, facts)).toBeNull();
    expect(ownCatalogFacts(catalogFacts({ ...p, unitPrice: { amount: 5, currency: "USD" }, name: "Mic" })!, facts)).toBeNull();
    expect(ownCatalogFacts(catalogFacts({ ...p, weightKg: 6 })!, facts)).toEqual({ brand: "Shure", model: "MXA920-S", weightKg: 6 });
  });
  it("fills blanks without changing what the team entered", () => {
    const bare = item({ ports: [], poeDrawW: undefined, weightKg: 6, itemType: undefined });
    expect(missingFacts(bare, facts)).toEqual(["itemType", "ports", "poeDrawW"]);
    const filled = fillFromCatalog(bare, facts);
    expect(filled).toMatchObject({ weightKg: 6, poeDrawW: 10.1, name: bare.name, unitPrice: bare.unitPrice });
    expect(missingFacts({ ...bare, category: "speaker" }, facts)).toEqual([]);
  });
});

describe("what a catalog product is called", () => {
  const called = (itemType: string, category: ProductCategory) => catalogItemName({ brand: "Shure", model: "X1", category, itemType });

  it("says the kind of thing, never a detail no team gave", () => {
    expect(called("type_ceiling_mic_array", "microphone")).toBe("Ceiling microphone array");
    expect(called("type_display_65", "display")).toBe('65" display');
    expect(called("type_display_32", "display")).toBe('32" display');
    expect(called("type_poe_switch_24", "network")).toBe("24-port PoE switch");
    expect(called("type_hdbaset_tx", "extender")).toBe("HDBaseT transmitter");
    expect(called("type_soundbar", "speaker")).toBe("Soundbar");
    expect(called("type_ups_1500", "accessory")).toBe("UPS");
    expect(called("type_projector_5k", "projector")).toBe("5,000 lm laser projector");
  });
});
