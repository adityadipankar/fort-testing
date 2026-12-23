import { describe, expect, it } from "vitest";
import { findHeaderRow, guessField, guessMapping, parseCategoryText, planPriceListImport, priceAge, Product, readPriceList, type ProductInput } from "../src";

let n = 0;
const newId = (p: string) => `${p}_${++n}`;
const defaults = { currency: "USD", category: "accessory" as const };
const lib = (items: ProductInput[]) => items.map((i) => Product.parse(i));

describe("price list columns", () => {
  it("recognises common supplier headers", () => {
    expect(guessField("Manufacturer")).toBe("brand");
    expect(guessField("Mfr Part #")).toBe("model");
    expect(guessField("Model No.")).toBe("model");
    expect(guessField("MSRP")).toBe("price");
    expect(guessField("List Price (USD)")).toBe("price");
    expect(guessField("Dealer Cost ex GST")).toBe("cost");
    expect(guessField("Labour hrs")).toBe("labourHours");
    expect(guessField("Install hrs")).toBe("labourHours");
    expect(guessField("Item Code")).toBe("sku");
    expect(guessField("Stock on hand")).toBe(null);
  });

  it("finds the header under a title block and maps each field once", () => {
    const rows = [["Acme AV Distribution"], ["Price list, December 2026"], [], ["Brand", "Model", "Description", "MSRP", "Dealer", "Price"]];
    const h = findHeaderRow(rows);
    expect(h).toBe(3);
    expect(guessMapping(rows[h]!)).toEqual({ brand: 0, model: 1, description: 2, price: 3, cost: 4 });
  });

  it("reads categories from supplier words", () => {
    expect(parseCategoryText("Network Switch")).toBe("network");
    expect(parseCategoryText("Touch panel")).toBe("control");
    expect(parseCategoryText("Ceiling speakers")).toBe("speaker");
    expect(parseCategoryText("HDMI Cable")).toBe("cable");
    expect(parseCategoryText("wireless_ap")).toBe("wireless_ap");
    expect(parseCategoryText("Widgets")).toBe(null);
  });
});

describe("readPriceList", () => {
  const rows = [
    ["Brand", "Model", "Name", "MSRP", "Cost", "Currency", "Hours"],
    ["Shure", "MXA920", "Ceiling array", "$6,990.00", "4.500,00", "EUR", "2,5"],
    ["", "", "Header for a section", "", "", "", ""],
    ["Biamp", "TesiraFORTE", "DSP", "abc", "", "", ""],
    [],
    ["QSC", "AD-C6T", "Ceiling speaker", "", "", "", ""],
  ];
  const mapping = guessMapping(rows[0]!);
  it("parses money, currency and hours and explains skipped rows", () => {
    const { entries, skipped } = readPriceList(rows, 0, mapping, defaults);
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({ row: 2, brand: "Shure", model: "MXA920", price: 699000, cost: 450000, currency: "EUR", labourHours: 2.5 });
    expect(skipped).toEqual([
      { row: 3, reason: "No model or SKU" },
      { row: 4, reason: 'Price "abc" isn\'t a number' },
      { row: 6, reason: "No price" },
    ]);
  });
});

describe("planPriceListImport", () => {
  const library = lib([
    { id: "pd_a", brand: "Shure", model: "MXA-920", name: "Our ceiling mic", category: "microphone", unitPrice: { amount: 650000, currency: "USD" } },
    { id: "pd_b", brand: "QSC", model: "AD-C6T", name: "Speaker", category: "speaker", unitPrice: { amount: 30000, currency: "USD" }, sku: "Q1" },
    { id: "pd_c", brand: "Crestron", model: "TSW-1070", name: "Panel", category: "control", unitPrice: { amount: 100000, currency: "USD" } },
    { id: "pd_d", brand: "Extron", model: "TSW-1070", name: "Not the same", category: "control", unitPrice: { amount: 100, currency: "USD" } },
  ]);
  const at = "2026-12-21T00:00:00.000Z";
  const plan = (rows: string[][], addNew = true) => {
    const { entries, skipped } = readPriceList(rows, 0, guessMapping(rows[0]!), defaults);
    const p = planPriceListImport(library, entries, { source: "Acme AV", at, addNew, newId, defaults });
    return { ...p, readSkipped: skipped };
  };

  it("matches brand + model ignoring case and punctuation, and lists the changes", () => {
    const p = plan([
      ["Brand", "Model", "Price", "Cost"],
      ["shure", "mxa920", "6990", "4500"],
      ["QSC", "AD-C6T", "300", ""],
    ]);
    expect(p.counts).toMatchObject({ new: 0, changed: 1, same: 1 });
    const mxa = p.items[0]!;
    expect(mxa.kind).toBe("changed");
    expect(mxa.item.id).toBe("pd_a");
    expect(mxa.item.name).toBe("Our ceiling mic"); // the team's own name stays
    expect(mxa.item.unitPrice).toEqual({ amount: 699000, currency: "USD" });
    // Cost counts once Product has unitCost (the cost/margin work); before that it isn't saved, so it isn't listed.
    expect(mxa.changes.map((c) => c.field)).toEqual("unitCost" in Product.shape ? ["price", "cost"] : ["price"]);
    expect(mxa.priceDelta).toBeCloseTo(0.0754, 3);
    expect(mxa.item.priceUpdatedAt).toBe(at);
    expect(mxa.item.priceSource).toBe("Acme AV");
    // Unchanged items still get a fresh price date: the supplier confirmed it.
    expect(p.items[1]!.kind).toBe("same");
    expect(p.items[1]!.item.priceUpdatedAt).toBe(at);
  });

  it("adds unknown rows as new items, or leaves them out when asked", () => {
    const rows = [
      ["Brand", "Model", "Name", "Price", "Category"],
      ["Sony", "VPL-PHZ61", "", "5000", "Laser projector"],
    ];
    const p = plan(rows);
    expect(p.items[0]).toMatchObject({ kind: "new" });
    expect(p.items[0]!.item).toMatchObject({ brand: "Sony", model: "VPL-PHZ61", name: "Sony VPL-PHZ61", category: "projector", unitPrice: { amount: 500000, currency: "USD" } });
    expect(p.items[0]!.item.id).toMatch(/^pd_/);
    expect(plan(rows, false).items).toHaveLength(0);
  });

  it("prices a new item from its cost and the team's markup when the list has no sell price", () => {
    const rows = [
      ["Brand", "Model", "Cost"],
      ["Sony", "SRG-A40", "2000"],
    ];
    const { entries } = readPriceList(rows, 0, guessMapping(rows[0]!), defaults);
    const p = planPriceListImport(library, entries, { source: "X", at, newId, defaults, markupPercent: 25 });
    expect(p.items[0]!.item.unitPrice).toEqual({ amount: 250000, currency: "USD" });
    const none = planPriceListImport(library, entries, { source: "X", at, newId, defaults });
    expect(none.items[0]!.item.unitPrice.amount).toBe(0);
  });

  it("matches by SKU, model alone when unique, and refuses an ambiguous model", () => {
    const p = plan([
      ["Model", "SKU", "Price"],
      ["", "q1", "310"],
      ["MXA920", "", "7000"],
      ["TSW-1070", "", "1200"],
    ]);
    expect(p.items.map((i) => i.item.id)).toEqual(["pd_b", "pd_a"]);
    expect(p.skipped[0]!.reason).toMatch(/under 2 brands/);
  });

  it("skips the same item listed twice", () => {
    const p = plan([
      ["Brand", "Model", "Price"],
      ["QSC", "AD-C6T", "300"],
      ["QSC", "AD C6T", "320"],
    ]);
    expect(p.skipped).toEqual([{ row: 3, reason: "Same item as row 2" }]);
  });

  it("files a new item by its name when no column says what it is", () => {
    const p = plan([
      ["Brand", "Model", "Description", "Price"],
      ["JBL", "Control 26CT", "6.5in ceiling speaker 70V", "165"],
      ["Acme", "X1", "Widget", "10"],
    ]);
    expect(p.items.map((i) => i.item.category)).toEqual(["speaker", "accessory"]);
  });
});

describe("priceAge", () => {
  it("is null without a date and stale after six months", () => {
    const now = new Date("2026-12-21T00:00:00Z");
    expect(priceAge({}, now)).toBe(null);
    expect(priceAge({ priceUpdatedAt: "2026-12-01T00:00:00Z" }, now)).toEqual({ days: 20, stale: false });
    expect(priceAge({ priceUpdatedAt: "2026-03-01T00:00:00Z" }, now)?.stale).toBe(true);
  });
  it("uses the team's own age when it has one", () => {
    const now = new Date("2026-12-21T00:00:00Z");
    const p = { priceUpdatedAt: "2026-11-21T00:00:00Z" };
    expect(priceAge(p, now, 30)).toEqual({ days: 30, stale: false });
    expect(priceAge(p, now, 29)).toEqual({ days: 30, stale: true });
  });
});
