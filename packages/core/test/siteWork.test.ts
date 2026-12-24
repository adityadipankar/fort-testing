import { describe, expect, it } from "vitest";
import {
  BASE_TIER,
  Product,
  RoomDesign,
  SAMPLE_PRODUCTS,
  bomByProduct,
  bomTable,
  changeSiteNeeds,
  designLookup,
  generateBom,
  keepSiteWork,
  missingFields,
  needsPick,
  partiesText,
  partySchedule,
  picksForTier,
  productLookup,
  quoteLines,
  sampleDesign,
  setAlternative,
  setTypeNeeds,
  sheetBom,
  sheetFromBom,
  siteSchedule,
  templateDesign,
  tierDesign,
  tierGroups,
  updateObject,
  updateRack,
  usualSiteNeeds,
  usualTypeNeeds,
  type Pricing,
} from "../src";

const lookup = productLookup(SAMPLE_PRODUCTS);
const usd = (amount: number) => ({ amount, currency: "USD" });
const display = Product.parse({ id: "tv", name: '65" display', brand: "Acme", model: "D65", category: "display", itemType: "type_display_65", unitPrice: usd(100_000), unitCost: usd(60_000), labourHours: 2 });
const obj = (id: string, extra: object = {}) => ({ id, ref: `FP-${id}`, name: `Display ${id}`, objectType: "flat_panel_display", placement: { kind: "area", areaId: "w" }, mount: "wall", productId: "tv", ...extra });
const design = (...objects: object[]) =>
  RoomDesign.parse({ ...sampleDesign(), areas: [{ id: "w", name: "Front wall", kind: "wall" }], racks: [], connections: [], objects, products: { tv: display } });
const pricing = { currency: "USD", base: "USD", rates: {}, taxes: [], labourRates: [{ id: "r", name: "Install", rate: 10_000 }] } as unknown as Pricing;
const bomOf = (d: RoomDesign) => generateBom(d, lookup, pricing);

describe("who supplies and installs", () => {
  it("keeps what the client supplies on the BOM with no price or cost, and charges the labor if we install it", () => {
    const bom = bomOf(design(obj("1"), obj("2", { suppliedBy: "client" })));
    const [ours, theirs] = [bom.lines.find((l) => !l.labour && !l.suppliedBy)!, bom.lines.find((l) => l.suppliedBy)!];
    expect([ours.quantity, ours.total.amount]).toEqual([1, 100_000]);
    expect([theirs.quantity, theirs.unitPrice.amount, theirs.total.amount, theirs.unitCost]).toEqual([1, 0, 0, undefined]);
    expect(bom.labourHours).toBe(4);
    expect(bom.subtotal!.amount).toBe(100_000 + 4 * 10_000);
    expect(bom.gaps).toEqual([]);
    expect(bom.uncosted).toBe(1); // the labor rate has no cost; the client's display isn't counted
  });

  it("charges no labor for what someone else installs, with the equipment still priced", () => {
    const bom = bomOf(design(obj("1"), obj("2", { installedBy: "electrical" })));
    expect(bom.labourHours).toBe(2);
    expect(bom.subtotal!.amount).toBe(200_000 + 2 * 10_000);
  });

  it("stays on its own line when products are added up, and in exports", () => {
    const bom = bomOf(design(obj("1"), obj("2"), obj("3", { suppliedBy: "client" })));
    const lines = bomByProduct(bom.lines).find((g) => g.category === "display")!.lines;
    expect(lines.map((l) => [l.quantity, l.total.amount])).toEqual(expect.arrayContaining([[2, 200_000], [1, 0]]));
    expect(new Set(lines.map((l) => l.key)).size).toBe(2);
    const { header, rows } = bomTable(bom, "area", { notes: true });
    const col = header.indexOf("Supplied by");
    expect(rows.map((r) => r[col])).toEqual(expect.arrayContaining(["AV integrator", "Client"]));
    for (const r of rows) expect(r).toHaveLength(header.length);
    expect(bomTable(bomOf(design(obj("1")))).header).not.toContain("Supplied by");
  });

  it("doesn't ask for a price on a separate BOM made from it, until one is typed", () => {
    let n = 0;
    const doc = sheetFromBom(bomOf(design(obj("1", { suppliedBy: "client" }))), (p) => `${p}${++n}`);
    const item = doc.sections[0]!.items[0]!;
    expect(missingFields(item)).toEqual([]);
    expect(item.notes).toContain("Supplied by client");
    expect(sheetBom(doc, pricing).gaps).toEqual([]);
    const priced = sheetBom({ sections: [{ ...doc.sections[0]!, items: [{ ...item, unitPrice: usd(5000) }] }] }).lines[0]!;
    expect([priced.suppliedBy, priced.total.amount]).toEqual([undefined, 5000]);
  });

  it("is the same in every budget tier", () => {
    const better = Product.parse({ ...display, id: "tv2", model: "D65 Pro", unitPrice: usd(150_000) });
    const d = setAlternative(design(obj("1"), obj("2", { suppliedBy: "client" })), "tv", "premium", better);
    expect(tierGroups(d)[0]!.objects.map((o) => o.id)).toEqual(["1"]);
    const premium = tierDesign(d, picksForTier(d, "premium")).design;
    expect(premium.objects.map((o) => o.productId)).toEqual(["tv2", "tv"]);
    expect(needsPick(d, "premium")).toEqual([]);
    expect(tierGroups(updateObject(d, "1", { suppliedBy: "it" }))).toEqual([]);
  });

  it("shows on the phone's list as nobody's missing price, and can't be priced there", () => {
    const line = quoteLines(design(obj("1", { suppliedBy: "client" })), BASE_TIER, pricing).lines.find((l) => l.suppliedBy)!;
    expect([line.unpriced, line.canEdit, line.suppliedBy]).toEqual([false, false, "client"]);
  });

  it("reads as a sentence", () => {
    expect(partiesText({})).toBe("");
    expect(partiesText({ suppliedBy: "client" })).toBe("Supplied by client");
    expect(partiesText({ suppliedBy: "client", installedBy: "client" })).toBe("Supplied and installed by client");
    expect(partiesText({ suppliedBy: "general", installedBy: "it" })).toBe("Supplied by general contractor, installed by IT or telecom team");
    expect(partiesText({ installedBy: "electrical" })).toBe("Installed by electrical contractor");
  });

  it("is left out of room templates, which are for other clients", () => {
    expect(templateDesign(design(obj("1", { suppliedBy: "client", installedBy: "it", siteNeeds: { outlets: 2 } }))).objects[0]).toMatchObject({ siteNeeds: { outlets: 2 } });
    expect(templateDesign(design(obj("1", { suppliedBy: "client" }))).objects[0]!.suppliedBy).toBeUndefined();
  });

  it("is put back when an older app drops it, and lists every device and rack", () => {
    const base = sampleDesign();
    const saved = updateRack(updateObject(base, base.objects[0]!.id, { suppliedBy: "client", siteNeeds: { data: 0 } }), base.racks[0]!.id, { suppliedBy: "it" });
    const back = keepSiteWork(saved, base);
    expect(back.objects[0]).toMatchObject({ suppliedBy: "client", siteNeeds: { data: 0 } });
    expect(back.racks[0]!.suppliedBy).toBe("it");
    const rows = partySchedule(saved, lookup);
    expect(rows).toHaveLength(base.objects.length + base.racks.length);
    expect(rows.find((r) => r.ref === base.racks[0]!.ref)).toMatchObject({ suppliedBy: "IT or telecom team", installedBy: "AV integrator" });
  });
});

describe("site requirements", () => {
  it("follow the device type, then the team, then the device", () => {
    const d = design(obj("1"), obj("2", { bomQuantity: 3, siteNeeds: { data: 2 } }));
    expect(usualSiteNeeds(d, d.objects[0]!, designLookup(d))).toEqual({ outlets: 1, data: 1, plate: "Recessed box", backing: true });
    const team = setTypeNeeds(undefined, "display", { outlets: 2, backing: false });
    const rows = siteSchedule(d, lookup, team);
    expect(rows[0]).toMatchObject({ outlets: 2, data: 1, backing: false, usual: true });
    expect(rows[1]).toMatchObject({ quantity: 3, outlets: 6, data: 6, usual: false });
  });

  it("need no box or backing off a wall, and nothing in a rack", () => {
    const d = design(obj("1", { mount: "table" }));
    expect(usualSiteNeeds(d, d.objects[0]!, designLookup(d))).toEqual({ outlets: 1, data: 1 });
    const rack = sampleDesign();
    const inRack = rack.objects.filter((o) => o.placement.kind === "rack").map((o) => o.ref);
    const rows = siteSchedule(rack, lookup).map((r) => r.ref);
    expect(inRack.length).toBeGreaterThan(0);
    expect(rows.filter((r) => inRack.includes(r))).toEqual([]);
    expect(rows).toContain(rack.racks[0]!.ref);
  });

  it("go by the kind of object when the product doesn't say its type", () => {
    const d = sampleDesign();
    const camera = d.objects.find((o) => o.objectType === "ptz_camera")!;
    expect(usualSiteNeeds(d, camera, lookup)).toEqual({ data: 1, plate: "1-gang box", backing: true });
    expect(usualSiteNeeds(d, { ...camera, productId: undefined }, lookup)).toEqual({ data: 1, plate: "1-gang box", backing: true });
  });

  it("drop a team's change that is back to how Rigg ships it", () => {
    const team = setTypeNeeds({ display: { heightMm: 1500 } }, "display", { outlets: 3, plate: "" });
    expect(usualTypeNeeds("display", team)).toMatchObject({ outlets: 3, plate: "" });
    expect(setTypeNeeds(team, "display", { outlets: 1, plate: undefined })).toEqual({ display: { heightMm: 1500 } });
    expect(setTypeNeeds(undefined, "touch_panel", { backing: false, outlets: 0 })).toEqual({});
    expect(changeSiteNeeds({ outlets: 0 }, { outlets: undefined })).toBeUndefined();
  });
});
