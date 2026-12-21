import { deflateRawSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { parseCsv, readTableFile, readXlsx, sniffDelimiter, toXlsx, zipStore } from "../src";

describe("parseCsv", () => {
  it("reads quoted cells, BOM and CRLF", () => {
    expect(parseCsv('\uFEFFBrand,Model,Name\r\nShure,MXA920,"Array, ""white"""\r\n')).toEqual([
      ["Brand", "Model", "Name"],
      ["Shure", "MXA920", 'Array, "white"'],
    ]);
  });
  it("sniffs semicolons and tabs", () => {
    expect(sniffDelimiter("a;b;c\n1;2,5;3")).toBe(";");
    expect(parseCsv("a\tb\n1\t2")).toEqual([["a", "b"], ["1", "2"]]);
  });
});

describe("readXlsx", () => {
  it("reads back what toXlsx writes (stored zip, inline strings)", async () => {
    const bytes = toXlsx([{ name: "Prices", header: ["Brand", "Model", "Price"], rows: [["Shure", "MXA920", 6990.5], ["QSC", "AD-C6T", 300]] }]);
    const t = await readXlsx(bytes);
    expect(t[0]!.name).toBe("Prices");
    expect(t[0]!.rows).toEqual([
      ["Brand", "Model", "Price"],
      ["Shure", "MXA920", "6990.5"],
      ["QSC", "AD-C6T", "300"],
    ]);
  });

  it("reads deflated workbooks with shared strings, gaps and rich text like Excel saves them", async () => {
    const enc = new TextEncoder();
    const files: [string, string][] = [
      ["xl/workbook.xml", '<workbook xmlns:r="r"><sheets><sheet name="Q4 &amp; more" sheetId="1" r:id="rId1"/></sheets></workbook>'],
      ["xl/_rels/workbook.xml.rels", '<Relationships><Relationship Id="rId1" Type="ws" Target="worksheets/sheet1.xml"/></Relationships>'],
      ["xl/sharedStrings.xml", '<sst><si><t>Brand</t></si><si><r><t>Mo</t></r><r><t>del</t></r></si><si><t>Crestron</t></si></sst>'],
      [
        "xl/worksheets/sheet1.xml",
        '<worksheet><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="C1" t="s"><v>1</v></c></row><row r="3"><c r="A3" t="s"><v>2</v></c><c r="B3" s="1"/><c r="C3" t="str"><v>TSW-1070</v></c><c r="D3"><v>0.30000000000000004</v></c></row></sheetData></worksheet>',
      ],
    ];
    // zipStore writes stored entries; re-pack them deflated, as Excel does.
    const stored = zipStore(files.map(([name, text]) => ({ name, data: enc.encode(text) })));
    expect(stored[8]).toBe(0);
    const deflated = await deflatedZip(files.map(([n, t]) => [n, enc.encode(t)]));
    const [sheet] = await readTableFile("prices.xlsx", deflated);
    expect(sheet!.name).toBe("Q4 & more");
    expect(sheet!.rows).toEqual([["Brand", "", "Model"], [], ["Crestron", "", "TSW-1070", "0.3"]]);
  });

  it("refuses old .xls files with a clear message", async () => {
    await expect(readTableFile("old.xls", new Uint8Array([0xd0, 0xcf, 0x11, 0xe0]))).rejects.toThrow(/xlsx or CSV/);
  });
});

/** A minimal zip with deflated entries (CRC left 0: the reader doesn't check it). */
async function deflatedZip(files: [string, Uint8Array][]): Promise<Uint8Array> {
  const enc = new TextEncoder();
  const parts: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;
  for (const [name, data] of files) {
    const n = enc.encode(name);
    const body = new Uint8Array(deflateRawSync(data));
    const l = new DataView(new ArrayBuffer(30));
    l.setUint32(0, 0x04034b50, true);
    l.setUint16(8, 8, true);
    l.setUint32(18, body.length, true);
    l.setUint32(22, data.length, true);
    l.setUint16(26, n.length, true);
    parts.push(new Uint8Array(l.buffer), n, body);
    const c = new DataView(new ArrayBuffer(46));
    c.setUint32(0, 0x02014b50, true);
    c.setUint16(10, 8, true);
    c.setUint32(20, body.length, true);
    c.setUint32(24, data.length, true);
    c.setUint16(28, n.length, true);
    c.setUint32(42, offset, true);
    central.push(new Uint8Array(c.buffer), n);
    offset += 30 + n.length + body.length;
  }
  const cdSize = central.reduce((s, p) => s + p.length, 0);
  const e = new DataView(new ArrayBuffer(22));
  e.setUint32(0, 0x06054b50, true);
  e.setUint16(8, files.length, true);
  e.setUint16(10, files.length, true);
  e.setUint32(12, cdSize, true);
  e.setUint32(16, offset, true);
  const all = [...parts, ...central, new Uint8Array(e.buffer)];
  const out = new Uint8Array(all.reduce((s, p) => s + p.length, 0));
  let p = 0;
  for (const a of all) out.set(a, p), (p += a.length);
  return out;
}
