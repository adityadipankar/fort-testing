import { describe, expect, it } from "vitest";
import {
  importedSections,
  BomItem,
  SAMPLE_PRODUCTS,
  applyRelink,
  embedProducts,
  generateBom,
  linkDiff,
  parseClipboardTable,
  parseMoneyText,
  parseQuantityText,
  pastedRows,
  productLookup,
  relinkDiff,
  sampleDesign,
  setItemCell,
  sheetBom,
  sheetFromBom,
  tableToClipboard,
  type BomSheetDoc,
} from "../src";

let n = 0;
const newId = (p: string) => `${p}_${++n}`;
const lookup = productLookup(SAMPLE_PRODUCTS);
const design = () => embedProducts(sampleDesign(), lookup);

describe("pasting from a spreadsheet", () => {
  it("reads tab-separated rows with quoted cells", () => {
    expect(parseClipboardTable('a\tb\n"two\nlines"\t"say ""hi"""\n')).toEqual([
      ["a", "b"],
      ["two\nlines", 'say "hi"'],
    ]);
    expect(parseClipboardTable('65" display\t2')).toEqual([['65" display', "2"]]);
    const t = [["x\ty", "z"]];
    expect(parseClipboardTable(tableToClipboard(t))).toEqual(t);
  });

  it("reads money and quantities written different ways", () => {
    expect(parseMoneyText("$1,234.50")).toBe(123450);
    expect(parseMoneyText("1.234,50 €")).toBe(123450);
    expect(parseMoneyText("12,500")).toBe(1250000);
    expect(parseMoneyText("12,5")).toBe(1250);
    expect(parseMoneyText("₹ 1,20,000")).toBe(12000000);
    expect(parseMoneyText("n/a")).toBeNull();
    expect(parseQuantityText("3 pcs")).toBe(3);
    expect(parseQuantityText("12,5 m")).toBe(12.5);
  });

  it("matches columns by a header row, else fills across from the cursor", () => {
    const withHeader = pastedRows(
      [
        ["Qty", "Description", "Manufacturer", "Unit Price"],
        ["2", "Ceiling mic", "Shure", "$4,000.00"],
      ],
      5,
    );
    expect(withHeader).toEqual([{ quantity: "2", name: "Ceiling mic", brand: "Shure", unitPrice: "$4,000.00" }]);
    expect(pastedRows([["Shure", "MXA920"]], 1)).toEqual([{ brand: "Shure", model: "MXA920" }]);
  });

  it("sets cells from text, leaving unreadable numbers alone", () => {
    const it0 = BomItem.parse({ id: "i", quantity: 2 });
    expect(setItemCell(it0, "quantity", "abc").quantity).toBe(2);
    expect(setItemCell(it0, "quantity", "25 m")).toMatchObject({ quantity: 25, priceUnit: "meter" });
    expect(setItemCell(it0, "unitPrice", "99.5").unitPrice.amount).toBe(9950);
  });
});

describe("independent BOM sheets", () => {
  it("total their sections and skip empty rows", () => {
    const doc: BomSheetDoc = {
      sections: [
        {
          id: "s1",
          name: "Display",
          items: [BomItem.parse({ id: "a", name: "TV", quantity: 2, unitPrice: { amount: 1000, currency: "USD" } }), BomItem.parse({ id: "b" })],
        },
        { id: "s2", name: "", items: [BomItem.parse({ id: "c", name: "Shipping", unitPrice: { amount: 500, currency: "USD" } })] },
      ],
    };
    const bom = sheetBom(doc);
    expect(bom.lines.map((l) => [l.location, l.name, l.total.amount])).toEqual([
      ["Display", "TV", 2000],
      ["Items", "Shipping", 500],
    ]);
    expect(bom.grandTotal?.amount).toBe(2500);
  });
});

describe("linked BOMs", () => {
  it("add a flowmap's extra lines after the map's own", () => {
    const d = { ...design(), bomExtras: [BomItem.parse({ id: "x1", name: "Freight", unitPrice: { amount: 25000, currency: "USD" } })] };
    const bom = generateBom(d, lookup);
    const last = bom.lines[bom.lines.length - 1]!;
    expect(last).toMatchObject({ itemId: "x1", location: "Other items", total: { amount: 25000 } });
    expect(bom.grandTotal!.amount).toBe(generateBom(design(), lookup).grandTotal!.amount + 25000);
  });

  it("unlink to a sheet with the same total", () => {
    const bom = generateBom(design(), lookup);
    const doc = sheetFromBom(bom, newId);
    expect(sheetBom(doc).grandTotal).toEqual(bom.grandTotal);
    expect(relinkDiff(doc, bom)).toEqual([]);
  });

  it("re-link: compare, push changes to the map, flag what's left", () => {
    const d = design();
    const bom = generateBom(d, lookup);
    const doc = sheetFromBom(bom, newId);
    const devLine = bom.lines.find((l) => d.objects.some((o) => l.sourceIds.includes(o.id)) && l.priceUnit === "each")!;
    const sec = doc.sections.find((s) => s.items.some((i) => i.from === devLine.key))!;
    sec.items = sec.items.map((i) => (i.from === devLine.key ? { ...i, quantity: i.quantity + 2, model: "NEW-1" } : i));
    sec.items.push(BomItem.parse({ id: "typed", name: "Labour", unitPrice: { amount: 100000, currency: "USD" } }));
    sec.items.push(BomItem.parse({ id: "newdev", name: "Wireless presenter", brand: "Acme", quantity: 2, category: "switcher", unitPrice: { amount: 5000, currency: "USD" } }));
    const rows = relinkDiff(doc, bom);
    expect(rows.map((r) => r.kind).sort()).toEqual(["added", "added", "changed"]);

    const next = applyRelink(d, bom, rows, { newdev: "map" }, newId, "2026-12-21");
    const after = generateBom(next, lookup);
    const moved = after.lines.find((l) => l.model === "NEW-1" && l.location === devLine.location)!;
    expect(moved.quantity).toBe(devLine.quantity + 2);
    expect(next.bomExtras?.map((e) => e.id)).toEqual(["typed"]);
    expect(next.objects.filter((o) => o.placement.kind === "room" && next.products[o.productId!]?.brand === "Acme")).toHaveLength(2);
    // New devices still need placing and wiring: flagged with what's left to do.
    expect(next.bomFlags?.map((f) => f.todo)).toEqual([expect.stringMatching(/place and wire/), expect.stringMatching(/place and wire/)]);
  });

  it("re-link: a device counting several units takes a new count, not copies", () => {
    const d = design();
    const one = d.objects.find((o) => o.productId && d.objects.filter((x) => x.productId === o.productId).length === 1)!;
    d.objects = d.objects.map((o) => (o.id === one.id ? { ...o, bomQuantity: 4 } : o));
    const bom = generateBom(d, lookup);
    const line = bom.lines.find((l) => l.sourceIds.includes(one.id))!;
    const doc = sheetFromBom(bom, newId);
    for (const s of doc.sections) s.items = s.items.map((i) => (i.from === line.key ? { ...i, quantity: 6 } : i));
    const next = applyRelink(d, bom, relinkDiff(doc, bom), {}, newId, "2026-12-21");
    expect(next.objects.filter((o) => o.productId === one.productId)).toHaveLength(1);
    expect(next.objects.find((o) => o.id === one.id)!.bomQuantity).toBe(6);
    expect(next.bomFlags ?? []).toEqual([]);
  });
});

describe("linking a BOM typed from scratch", () => {
  const bom = () => generateBom(design(), lookup);
  const sheet = (...items: Partial<BomItem>[]): BomSheetDoc => ({ sections: [{ id: "s", name: "Mine", items: items.map((x, i) => BomItem.parse({ id: `r${i}`, unitPrice: { amount: 0, currency: "USD" }, ...x })) }] });
  const single = () => bom().lines.find((l) => l.model && !l.labour && l.priceUnit === "each" && bom().lines.filter((x) => x.model === l.model).length === 1)!;

  it("says nothing about rows the map already has, or lines only the map has", () => {
    const l = single();
    expect(linkDiff(sheet({ name: "my words", brand: l.brand.toUpperCase(), model: l.model, quantity: l.quantity, notes: "Client supplies" }), bom())).toMatchObject({ rows: [], notes: [{ line: { key: l.key }, text: "Client supplies" }] });
  });
  it("keeps rows the map doesn't have, and shows a different quantity", () => {
    const l = single();
    const { rows } = linkDiff(sheet({ name: "Freight", unitPrice: { amount: 500, currency: "USD" } }, { brand: l.brand, model: l.model, quantity: l.quantity + 2 }), bom());
    expect(rows.map((r) => [r.kind, r.id])).toEqual([["added", "r0"], ["changed", "r1"]]);
    const next = applyRelink(design(), bom(), rows, {}, newId);
    expect(next.bomExtras?.map((e) => e.name)).toEqual(["Freight"]);
    expect(generateBom(next, lookup).lines.filter((x) => x.model === l.model).reduce((s, x) => s + x.quantity, 0)).toBe(l.quantity + 2);
  });
  it("adds up a product the map has in several places, and flags rather than guesses", () => {
    const b = bom();
    const l = single();
    const twice = { ...b, lines: [...b.lines, { ...l, key: "elsewhere", location: "Elsewhere" }] };
    const row = (quantity: number) => linkDiff(sheet({ brand: l.brand, model: l.model, quantity }), twice).rows;
    expect(row(l.quantity * 2)).toEqual([]);
    const off = row(l.quantity * 2 + 3);
    expect(off).toMatchObject([{ kind: "changed" }]);
    expect(off[0]!.item).toBeUndefined();
    const next = applyRelink(design(), twice, off, {}, newId);
    expect(next.objects).toHaveLength(design().objects.length);
    expect(next.bomFlags).toHaveLength(1);
  });
});

describe("importing a spreadsheet", () => {
  let n = 0;
  const id = (x: string) => `${x}_imp${++n}`;

  it("finds the header under a title, groups by section and leaves totals out", () => {
    const got = importedSections(
      [
        ["Boardroom quote"],
        [],
        ["Item", "Brand", "Model", "Section", "Qty", "Unit", "Unit price", "Total", "Currency", "References", "Notes"],
        ["Display", "Sony", "FW-75", "Displays", "2", "ea", "4390.5", "8781", "EUR", "DS-01", "Wall"],
        ["Cat6A", "Belden", "10GX", "Cabling", "36", "m", "1.25", "45", "EUR", "", ""],
        ["Subtotal", "", "", "", "", "", "", "8826", "EUR", "", ""],
        ["City levy", "", "", "", "", "", "", "10", "EUR", "", ""],
        ["Grand total", "", "", "", "", "", "", "8836", "EUR", "", ""],
      ],
      id,
      "USD",
    )!;
    expect(got.map((s) => [s.name, s.items.length])).toEqual([["Displays", 1], ["Cabling", 1]]);
    expect(got[0]!.items[0]).toMatchObject({ name: "Display", brand: "Sony", quantity: 2, unitPrice: { amount: 439050, currency: "EUR" }, notes: "DS-01 · Wall" });
    expect(got[1]!.items[0]).toMatchObject({ quantity: 36, priceUnit: "meter" });
  });

  it("reads heading rows as sections, and a lump sum as a price", () => {
    const got = importedSections([["Description", "Qty", "Rate", "Amount"], ["AUDIO"], ["Speaker", "4", "$95.00", "$380.00"], ["SERVICES"], ["Freight", "", "", "$650.00"], ["Total", "", "", "$1,030.00"]], id)!;
    expect(got.map((s) => s.name)).toEqual(["AUDIO", "SERVICES"]);
    expect(got[1]!.items[0]).toMatchObject({ name: "Freight", quantity: 1, unitPrice: { amount: 65000, currency: "USD" } });
  });

  it("says when there are no column names", () => {
    expect(importedSections([["Display", "2"], ["Speaker", "4"]], id)).toBeNull();
  });
});
