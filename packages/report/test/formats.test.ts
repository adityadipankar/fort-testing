import { describe, expect, it } from "vitest";
import { SAMPLE_PRODUCTS, productLookup, sampleDesign } from "@signal/core";
import { Vsdx, designXml, drawingHtml, flowDrawingSvg, flowVsdx, sketchVsdx, standaloneSvg } from "../src";

const lookup = productLookup(SAMPLE_PRODUCTS);

/** The stored (uncompressed) zip's entries, by name. */
function unzip(bytes: Uint8Array): Map<string, string> {
  const out = new Map<string, string>();
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const dec = new TextDecoder();
  let i = 0;
  while (dv.getUint32(i, true) === 0x04034b50) {
    const size = dv.getUint32(i + 18, true);
    const nameLen = dv.getUint16(i + 26, true);
    const extra = dv.getUint16(i + 28, true);
    const name = dec.decode(bytes.subarray(i + 30, i + 30 + nameLen));
    const start = i + 30 + nameLen + extra;
    out.set(name, dec.decode(bytes.subarray(start, start + size)));
    i = start + size;
  }
  return out;
}

describe("Visio writer", () => {
  it("writes the parts Visio needs, with layers and shapes", () => {
    const v = new Vsdx({ units: "none", title: "Test & co" }).layer("DEVICES", 7).layer("AREAS", 8, { dashed: true });
    v.rect("DEVICES", 0, 0, 100, 50).text("DEVICES", 10, 20, "Display <1>", 6).circle("AREAS", 50, 50, 10).arc("AREAS", 0, 0, 20, 0, 90);
    const files = unzip(v.toBytes());
    for (const part of ["[Content_Types].xml", "_rels/.rels", "visio/document.xml", "visio/_rels/document.xml.rels", "visio/pages/pages.xml", "visio/pages/_rels/pages.xml.rels", "visio/pages/page1.xml", "visio/windows.xml"])
      expect(files.has(part), part).toBe(true);
    const page = files.get("visio/pages/page1.xml")!;
    expect(page.match(/<Shape /g)).toHaveLength(4);
    expect(page).toContain("<Text>Display &lt;1&gt;</Text>");
    expect(page).toContain('T="Ellipse"');
    expect(page).toContain('T="EllipticalArcTo"');
    const pages = files.get("visio/pages/pages.xml")!;
    expect(pages).toContain('V="DEVICES"');
    expect(pages).toContain('V="AREAS"');
    expect(pages).toContain('Name="Test &amp; co"');
  });

  it("draws a millimetre sketch at a scale that fits A3", () => {
    const pages = unzip(sketchVsdx(sampleDesign())).get("visio/pages/pages.xml")!;
    const scale = Number(/N="DrawingScale" V="([\d.]+)"/.exec(pages)![1]);
    const w = Number(/N="PageWidth" V="([\d.]+)"/.exec(pages)![1]);
    expect(scale).toBeGreaterThan(1);
    expect(w / scale).toBeLessThanOrEqual(420 / 25.4);
  });

  it("exports the flowmap with every device and cable label", () => {
    const d = sampleDesign();
    const page = unzip(flowVsdx(d, lookup, { title: "Board room" })).get("visio/pages/page1.xml")!;
    for (const o of d.objects) expect(page).toContain(`>${o.ref}`);
  });
});

describe("HTML page", () => {
  it("is one self-contained file with the drawing and the tables", () => {
    const html = drawingHtml({
      svg: flowDrawingSvg(sampleDesign(), lookup),
      kind: "Flowmap",
      name: "Option <A>",
      tables: [{ title: "Bill of materials", header: ["Item", "Qty"], rows: [["Display", 2]] }],
    });
    expect(html.startsWith("<!doctype html>")).toBe(true);
    expect(html).not.toContain("<?xml");
    expect(html).toContain("<svg");
    expect(html).toContain("Option &lt;A&gt;");
    expect(html).toContain('<td class="n">2</td>');
    expect(html).not.toMatch(/<script[^>]+src=|<link[^>]+href=/);
  });
});

describe("XML data", () => {
  it("lists objects, ports, cables and products", () => {
    const d = sampleDesign();
    const xml = designXml(d, lookup, { kind: "flowmap", name: "Option A", room: { name: "Board & room" }, date: "2026-12-20T00:00:00Z" });
    expect(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>')).toBe(true);
    expect(xml).toContain('room="Board &amp; room"');
    expect(xml.match(/<object /g)).toHaveLength(d.objects.length);
    expect(xml.match(/<cable /g)).toHaveLength(d.connections.length);
    expect(xml).toContain("<from ");
    expect(xml).toContain("<product ");
    // Balanced: every element that opens, closes.
    for (const tag of ["rigg-design", "areas", "objects", "racks", "cables", "products", "sketch"]) expect(xml).toContain(`</${tag}>`);
  });
});

describe("stand-alone SVG options", () => {
  it("leaves the paper out when transparent and adds a margin", () => {
    const svg = '<svg viewBox="0 0 100 50"><g/></svg>';
    expect(standaloneSvg(svg)).toContain("<rect");
    expect(standaloneSvg(svg, { transparent: true })).not.toContain("<rect");
    expect(standaloneSvg(svg, { margin: 10 })).toContain('viewBox="-10 -10 120 70"');
  });
});
