import { describe, expect, it } from "vitest";
import {
  BomItem,
  SAMPLE_PRODUCTS,
  applyRelink,
  embedProducts,
  generateBom,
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
