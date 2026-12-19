import { describe, expect, it } from "vitest";
import { inflateRawSync } from "node:zlib";
import { SAMPLE_PRODUCTS, assignCableIds, cableSchedule, productLookup, sampleDesign } from "@signal/core";
import { labelSheetCount, labelSheetHtml, toCsv, toXlsx, zipStore } from "../src";

/** Read a stored zip back into its files (enough to check what toXlsx wrote). */
function unzip(buf: Uint8Array): Record<string, string> {
  const v = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  const out: Record<string, string> = {};
  let p = 0;
  while (v.getUint32(p, true) === 0x04034b50) {
    const method = v.getUint16(p + 8, true);
    const size = v.getUint32(p + 18, true);
    const nameLen = v.getUint16(p + 26, true);
    const extra = v.getUint16(p + 28, true);
    const name = new TextDecoder().decode(buf.subarray(p + 30, p + 30 + nameLen));
    const data = buf.subarray(p + 30 + nameLen + extra, p + 30 + nameLen + extra + size);
    out[name] = new TextDecoder().decode(method === 8 ? inflateRawSync(data) : data);
    p += 30 + nameLen + extra + size;
  }
  return out;
}

describe("CSV", () => {
  it("quotes commas, quotes and newlines, and defuses formulas", () => {
    const csv = toCsv({ header: ["A", "B"], rows: [["x, y", 'say "hi"'], ["=SUM(A1)", -3], [null, "two\nlines"]] }, { bom: false });
    expect(csv).toBe('A,B\r\n"x, y","say ""hi"""\r\n\'=SUM(A1),-3\r\n,"two\nlines"\r\n');
  });
  it("starts with a byte order mark for Excel", () => {
    expect(toCsv({ header: ["A"], rows: [] }).charCodeAt(0)).toBe(0xfeff);
  });
});

describe("XLSX", () => {
  it("writes a workbook with one sheet per table, numbers as numbers", () => {
    const files = unzip(toXlsx([{ name: "Cables", header: ["ID", "Length"], rows: [["C-001", 4.5], ["<&>", null]] }, { name: "Cables", header: ["x"], rows: [] }]));
    expect(Object.keys(files)).toEqual(
      expect.arrayContaining(["[Content_Types].xml", "_rels/.rels", "xl/workbook.xml", "xl/styles.xml", "xl/worksheets/sheet1.xml", "xl/worksheets/sheet2.xml"]),
    );
    expect(files["xl/workbook.xml"]).toContain('name="Cables"');
    expect(files["xl/workbook.xml"]).toContain('name="Cables 2"');
    const s1 = files["xl/worksheets/sheet1.xml"]!;
    expect(s1).toContain('<c r="B2"><v>4.5</v></c>');
    expect(s1).toContain("&lt;&amp;&gt;");
    expect(s1).toContain('<autoFilter ref="A1:B3"/>');
  });

  it("zips with correct CRCs", () => {
    const z = zipStore([{ name: "a.txt", data: new TextEncoder().encode("hello") }]);
    const v = new DataView(z.buffer);
    expect(v.getUint32(14, true)).toBe(0x3610a686); // crc32("hello")
  });
});

describe("label sheets", () => {
  const rows = cableSchedule(assignCableIds(sampleDesign()), productLookup(SAMPLE_PRODUCTS));

  it("prints one label per end, near end first", () => {
    const html = labelSheetHtml({ cables: rows.slice(0, 1), stock: "l7159" });
    const labels = html.match(/class="label"/g) ?? [];
    expect(labels).toHaveLength(2);
    const r = rows[0]!;
    expect(html).toContain(r.id);
    expect(html.indexOf(r.from.ref)).toBeLessThan(html.indexOf(r.to.ref));
    expect(html).toContain("@page { size: 210mm 297mm");
  });

  it("counts sheets, skipping used labels", () => {
    expect(labelSheetCount({ cables: rows.slice(0, 3), stock: "l7159" })).toEqual({ labels: 6, perPage: 24, pages: 1 });
    expect(labelSheetCount({ cables: rows.slice(0, 3), stock: "l7159", skip: 20 }).pages).toBe(2);
    expect(labelSheetCount({ cables: rows.slice(0, 3), stock: "5160", perCable: 1 }).labels).toBe(3);
    const html = labelSheetHtml({ cables: rows.slice(0, 3), stock: "l7159", skip: 20 });
    expect(html.match(/<section class="page">/g)).toHaveLength(2);
  });
});
