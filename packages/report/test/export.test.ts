import { describe, expect, it } from "vitest";
import { SAMPLE_PRODUCTS, bomTable, generateBom, productLookup, sampleDesign, surveyOnly } from "@signal/core";
import { Dxf, drawingSheetHtml, dxfText, flowDrawingSvg, flowDxf, flowSheetSvg, sketchDrawingSvg, sketchDxf, standaloneSvg } from "../src";

const lookup = productLookup(SAMPLE_PRODUCTS);

/** DXF as [code, value] pairs. */
const pairs = (dxf: string) => {
  const lines = dxf.split("\r\n");
  const out: [string, string][] = [];
  for (let i = 0; i + 1 < lines.length; i += 2) out.push([lines[i]!.trim(), lines[i + 1]!]);
  return out;
};
const entities = (dxf: string, type: string) => pairs(dxf).filter(([c, v]) => c === "0" && v === type).length;

describe("DXF writer", () => {
  it("writes a complete R12 file with its layers", () => {
    const d = new Dxf({ units: "mm" }).layer("WALLS", 7).layer("NOTES", 2, { dashed: true });
    d.line("WALLS", 0, 0, 100, 0).text("NOTES", 10, 20, "Hello", 5);
    const out = d.toString();
    const p = pairs(out);
    expect(p[0]).toEqual(["0", "SECTION"]);
    expect(p).toContainEqual(["1", "AC1009"]);
    expect(p).toContainEqual(["70", "4"]); // $INSUNITS mm
    expect(p.at(-1)).toEqual(["0", "EOF"]);
    expect(p).toContainEqual(["2", "WALLS"]);
    expect(p).toContainEqual(["2", "NOTES"]);
    expect(p).toContainEqual(["6", "DASHED"]);
    // y grows downwards in the app, upwards in CAD.
    const text = p.findIndex(([c, v]) => c === "0" && v === "TEXT");
    expect(p.slice(text, text + 6)).toContainEqual(["20", "-20"]);
  });

  it("escapes text CAD can't read and cleans layer names", () => {
    expect(dxfText("Café 2×3\nm²")).toBe("Caf\\U+00E9 2\\U+00D73 m\\U+00B2");
    const out = new Dxf().line("cables / hdmi", 0, 0, 1, 1).toString();
    expect(out).toContain("CABLES_HDMI");
  });

  it("closes polylines and ends them with SEQEND", () => {
    const out = new Dxf().rect("A", 0, 0, 10, 10).toString();
    expect(entities(out, "POLYLINE")).toBe(1);
    expect(entities(out, "VERTEX")).toBe(4);
    expect(entities(out, "SEQEND")).toBe(1);
  });
});

describe("flowmap exports", () => {
  it("DXF has every device, port and cable on its own layer", () => {
    const design = sampleDesign();
    const out = flowDxf(design, lookup, { title: "Board Room · Option A" });
    const ports = design.objects.filter((o) => o.placement.kind !== "rack").reduce((n, o) => n + o.ports.length, 0);
    expect(entities(out, "CIRCLE")).toBe(ports);
    expect(out).toContain("CABLES");
    expect(out).toContain("RACKS");
    // One polyline per routed cable, plus a frame per area, card, rack and rack device.
    const cables = pairs(out).filter(([c, v], i, all) => c === "0" && v === "POLYLINE" && /^CABLES/.test(all[i + 1]![1])).length;
    expect(cables).toBe(design.connections.length);
    for (const o of design.objects) expect(out).toContain(o.ref);
  });

  it("SVG stands on its own: paper behind it and the report font inside", () => {
    const svg = flowDrawingSvg(sampleDesign(), lookup, { title: "Board Room" });
    expect(svg.startsWith("<?xml")).toBe(true);
    expect(svg).toContain("@font-face");
    expect(svg).toContain("<title>Board Room</title>");
    expect(svg.match(/<svg /g)).toHaveLength(1);
    expect(svg).toMatch(/width="\d+" height="\d+"/);
  });

  it("sheet PDF has the drawing and a title block", () => {
    const html = drawingSheetHtml({ svg: flowSheetSvg(sampleDesign(), lookup), kind: "Flowmap", project: "HQ", room: "Board Room", name: "Option A", sheet: "SF-01", revision: "Approved" });
    expect(html).toContain("size: 420mm 297mm");
    expect(html).toContain("SF-01");
    expect(html).toContain("Flowmap · Option A");
    expect(html).toContain("<svg");
  });

  it("sheet PDF prints the revision table, newest first, and names the newest revision", () => {
    const revisions = [
      { id: "r1", rev: "A", date: "2026-12-01", description: "Issued for review", by: "Asha" },
      { id: "r2", rev: "B", date: "2026-12-20", description: "Client <changes>", by: "Asha" },
    ];
    const html = drawingSheetHtml({ svg: flowSheetSvg(sampleDesign(), lookup), kind: "Flowmap", name: "Option A", revision: "Approved", revisions });
    expect(html).toContain('<table class="revs">');
    expect(html.indexOf("Client &lt;changes&gt;")).toBeLessThan(html.indexOf("Issued for review"));
    expect(html).toContain("Revision<span>B</span>");
    expect(html).not.toContain("Approved");
    // No table, no space taken from the drawing.
    expect(drawingSheetHtml({ svg: "<svg/>", kind: "Flowmap", name: "x" })).not.toContain('class="revs"');
  });
});

describe("sketch exports", () => {
  it("DXF is in millimetres, with areas named and objects referenced", () => {
    const design = surveyOnly(sampleDesign());
    const out = sketchDxf(design);
    expect(pairs(out)).toContainEqual(["70", "4"]);
    for (const a of design.areas.filter((a) => a.shapeId)) expect(out).toContain(a.name.toUpperCase());
    for (const o of design.objects.filter((o) => o.placement.kind !== "rack" && o.placement.position)) expect(out).toContain(o.ref);
  });

  it("SVG names the areas and shows full references", () => {
    const design = surveyOnly(sampleDesign());
    const svg = sketchDrawingSvg(design);
    expect(svg).toContain("sv-area");
    const placed = design.objects.find((o) => o.placement.kind !== "rack" && o.placement.position)!;
    expect(svg).toContain(`>${placed.ref}<`);
  });

  it("wraps a blank sketch without failing", () => {
    const svg = standaloneSvg(`<svg xmlns="http://www.w3.org/2000/svg" width="480" height="220"></svg>`);
    expect(svg).toContain('viewBox="0 0 480 220"');
  });
});

describe("BOM table", () => {
  it("has numbers for amounts and a grand total, by area and by product", () => {
    const bom = generateBom(sampleDesign(), lookup);
    const byArea = bomTable(bom, "area");
    expect(byArea.header).toContain("Location");
    expect(byArea.rows.length).toBe(bom.lines.length + (bom.grandTotal ? 1 : 0));
    expect(typeof byArea.rows[0]![7]).toBe("number");
    const byProduct = bomTable(bom, "product");
    expect(byProduct.header).toContain("Category");
    expect(byProduct.rows.length).toBeLessThanOrEqual(byArea.rows.length);
    if (bom.grandTotal) expect(byProduct.rows.at(-1)![7]).toBe(bom.grandTotal.amount / 100);
  });
});
