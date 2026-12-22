import { designLookup, productLabel, shapeVertices, type ProductLookup, type RoomDesign } from "@signal/core";
import { fontWeight, palette, print } from "@signal/tokens";
import { drawSketch } from "./export";
import { drawFlow, type FlowBundling } from "./flow";
import { FONT_FACE, formatDate } from "./report";
import { esc } from "./svg";
import { vsdxFrom } from "./vsdx";

/*
 * More drawing formats, next to PNG/SVG/PDF/DXF (export.ts): Visio, a
 * self-contained HTML page, and the design's data as XML.
 */

const P = palette.print;
export const HTML_MIME = "text/html";
export const XML_MIME = "application/xml";

// ---------------------------------------------------------------------------
// Visio
// ---------------------------------------------------------------------------

/** The flowmap as a Visio drawing: the same shapes and layers as the DXF. */
export function flowVsdx(design: RoomDesign, lookup: ProductLookup, opts: { title?: string } & FlowBundling = {}): Uint8Array {
  return vsdxFrom((v) => drawFlow(v, design, lookup, opts), { units: "none", title: opts.title });
}

/** The site sketch as a Visio drawing in real millimetres, at a scale that fits an A3 page. */
export function sketchVsdx(design: RoomDesign, opts: { title?: string } = {}): Uint8Array {
  return vsdxFrom((v) => drawSketch(v, design), { units: "mm", title: opts.title });
}

// ---------------------------------------------------------------------------
// HTML: one file that opens in any browser, offline, with zoom and pan
// ---------------------------------------------------------------------------

export interface DrawingHtmlInput {
  /** The stand-alone drawing SVG (standaloneSvg / flowDrawingSvg / sketchDrawingSvg). */
  svg: string;
  /** "Flowmap" or "Site sketch". */
  kind: string;
  project?: string;
  room?: string;
  name: string;
  revision?: string;
  date?: string;
  locale?: string;
  /** Tables under the drawing (BOM, cable schedule), each with a heading. */
  tables?: { title: string; header: string[]; rows: (string | number | null)[][] }[];
}

/**
 * A drawing as a web page anyone can open without Rigg: the drawing fills the
 * window, scroll or pinch to zoom, drag to pan, double-click to fit; tables
 * (BOM, cables) follow below it. Everything, the font included, is in the one file.
 */
export function drawingHtml(input: DrawingHtmlInput): string {
  const when = formatDate(input.date ?? new Date().toISOString(), input.locale ?? "en-US");
  const title = [input.room, input.name].filter(Boolean).join(" · ");
  const meta = [input.project, input.room, `${input.kind} · ${input.name}`, input.revision, when.date].filter(Boolean) as string[];
  const svg = input.svg.replace(/^<\?xml[^>]*>\s*/, "");
  const css = `
* { box-sizing: border-box; }
html, body { margin: 0; background: ${P.paper}; color: ${P.ink}; font-family: "Report Sans", -apple-system, "Helvetica Neue", Arial, sans-serif; }
header { display: flex; flex-wrap: wrap; align-items: baseline; gap: ${print.space[3]}mm ${print.space[8]}mm; padding: ${print.space[6]}mm ${print.space[8]}mm; border-bottom: ${print.rule}pt solid ${P.hatch}; }
h1 { margin: 0; font-size: ${print.type.lead}pt; line-height: ${print.line.title}; }
.meta { font-size: ${print.type.caption}pt; color: ${P.grey}; text-transform: uppercase; letter-spacing: ${print.tracking.caps}; }
.tools { margin-left: auto; display: flex; gap: ${print.space[3]}mm; }
button { font: inherit; font-size: ${print.type.caption}pt; color: ${P.ink}; background: ${P.white}; border: ${print.rule}pt solid ${P.hatch}; border-radius: ${print.space[2]}mm; padding: ${print.space[2]}mm ${print.space[5]}mm; cursor: pointer; }
button:hover { border-color: ${P.grey}; }
.view { position: relative; height: 78vh; overflow: hidden; cursor: grab; background: ${P.paper}; touch-action: none; }
.view.drag { cursor: grabbing; }
.view svg { position: absolute; left: 0; top: 0; transform-origin: 0 0; max-width: none; }
section { padding: ${print.space[8]}mm; border-top: ${print.rule}pt solid ${P.hatch}; }
h2 { margin: 0 0 ${print.space[5]}mm; font-size: ${print.type.emphasis}pt; text-transform: uppercase; letter-spacing: ${print.tracking.caps}; }
.scroll { overflow-x: auto; }
table { border-collapse: collapse; font-size: ${print.type.body}pt; line-height: ${print.line.normal}; min-width: 100%; }
th { text-align: left; font-weight: ${fontWeight.semibold}; color: ${P.grey}; font-size: ${print.type.caption}pt; text-transform: uppercase; letter-spacing: ${print.tracking.caps}; }
th, td { padding: ${print.space[3]}mm ${print.space[5]}mm; border-bottom: ${print.rule}pt solid ${P.panel}; white-space: nowrap; }
td.n { text-align: right; font-variant-numeric: tabular-nums; }
footer { padding: ${print.space[6]}mm ${print.space[8]}mm; font-size: ${print.type.caption}pt; color: ${P.grey}; }
@media print { .tools { display: none; } .view { height: auto; overflow: visible; } .view svg { position: static; transform: none !important; width: 100%; height: auto; } }
`;
  // Zoom about the pointer, drag to pan, double-click or "Fit" to see it all.
  const js = `
(function () {
  var view = document.getElementById("view"), svg = view.querySelector("svg");
  var w = parseFloat(svg.getAttribute("width")) || svg.getBoundingClientRect().width, h = parseFloat(svg.getAttribute("height")) || svg.getBoundingClientRect().height;
  var k = 1, x = 0, y = 0;
  function apply() { svg.style.transform = "translate(" + x + "px," + y + "px) scale(" + k + ")"; }
  function fit() { var r = view.getBoundingClientRect(); k = Math.min(r.width / w, r.height / h) * 0.96; x = (r.width - w * k) / 2; y = (r.height - h * k) / 2; apply(); }
  function zoom(f, cx, cy) { var r = view.getBoundingClientRect(); cx = cx == null ? r.width / 2 : cx; cy = cy == null ? r.height / 2 : cy; var nk = Math.max(0.05, Math.min(40, k * f)); x = cx - (cx - x) * nk / k; y = cy - (cy - y) * nk / k; k = nk; apply(); }
  view.addEventListener("wheel", function (e) { e.preventDefault(); var r = view.getBoundingClientRect(); zoom(Math.exp(-e.deltaY * 0.0015), e.clientX - r.left, e.clientY - r.top); }, { passive: false });
  var drag = null;
  view.addEventListener("pointerdown", function (e) { drag = { px: e.clientX, py: e.clientY, x: x, y: y }; view.classList.add("drag"); view.setPointerCapture(e.pointerId); });
  view.addEventListener("pointermove", function (e) { if (!drag) return; x = drag.x + e.clientX - drag.px; y = drag.y + e.clientY - drag.py; apply(); });
  view.addEventListener("pointerup", function () { drag = null; view.classList.remove("drag"); });
  view.addEventListener("dblclick", fit);
  document.getElementById("zin").onclick = function () { zoom(1.25); };
  document.getElementById("zout").onclick = function () { zoom(0.8); };
  document.getElementById("fit").onclick = fit;
  window.addEventListener("resize", fit);
  fit();
})();
`;
  const cellHtml = (v: string | number | null) => (typeof v === "number" ? `<td class="n">${esc(String(v))}</td>` : `<td>${esc(v ?? "")}</td>`);
  const tables = (input.tables ?? [])
    .filter((t) => t.rows.length)
    .map(
      (t) =>
        `<section><h2>${esc(t.title)}</h2><div class="scroll"><table><thead><tr>${t.header.map((h) => `<th>${esc(h)}</th>`).join("")}</tr></thead><tbody>${t.rows
          .map((r) => `<tr>${r.map(cellHtml).join("")}</tr>`)
          .join("")}</tbody></table></div></section>`,
    )
    .join("");
  return (
    `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="generator" content="Rigg">` +
    `<title>${esc(title || input.kind)}</title><style>${FONT_FACE}${css}</style></head><body>` +
    `<header><h1>${esc(input.name)}</h1><span class="meta">${meta.map(esc).join(" · ")}</span><span class="tools"><button id="zout" type="button" aria-label="Zoom out">−</button><button id="zin" type="button" aria-label="Zoom in">+</button><button id="fit" type="button">Fit</button></span></header>` +
    `<div class="view" id="view">${svg}</div>${tables}<footer>Made with Rigg · rigg.design</footer><script>${js}</script></body></html>`
  );
}

// ---------------------------------------------------------------------------
// XML: the design's data, for other tools (ERP, estimating, scripts)
// ---------------------------------------------------------------------------

export interface DesignXmlInput {
  kind: "flowmap" | "sketch";
  project?: string;
  room?: { name: string; code?: string };
  name: string;
  revision?: string;
  date?: string;
}

const XA = (attrs: Record<string, string | number | boolean | undefined | null>) =>
  Object.entries(attrs)
    .filter(([, v]) => v !== undefined && v !== null && v !== "")
    .map(([k, v]) => ` ${k}="${xmlEsc(String(typeof v === "number" ? Math.round(v * 1000) / 1000 : v))}"`)
    .join("");
const xmlEsc = (s: string) =>
  s
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

/**
 * The design as XML: areas, objects with their products and ports, racks,
 * cables end to end, the products used, and the sketch geometry (mm). Ids tie
 * it together; refs (FP-01, C-012) are what people read. Element and attribute
 * names are stable, so scripts can rely on them.
 */
export function designXml(design: RoomDesign, fallback: ProductLookup, input: DesignXmlInput): string {
  const lookup = designLookup(design, fallback);
  const byId = new Map(design.objects.map((o) => [o.id, o]));
  const out: string[] = [];
  const el = (depth: number, name: string, attrs: Record<string, string | number | boolean | undefined | null>, body?: string) =>
    out.push(`${"  ".repeat(depth)}<${name}${XA(attrs)}${body === undefined ? "/>" : `>${body}</${name}>`}`);
  const open = (depth: number, name: string, attrs: Record<string, string | number | boolean | undefined | null> = {}) => out.push(`${"  ".repeat(depth)}<${name}${XA(attrs)}>`);
  const close = (depth: number, name: string) => out.push(`${"  ".repeat(depth)}</${name}>`);

  out.push(`<?xml version="1.0" encoding="UTF-8"?>`);
  open(0, "rigg-design", { xmlns: "https://rigg.design/schema/design/1", format: 1, kind: input.kind, exported: input.date ?? new Date().toISOString() });
  el(1, "file", { project: input.project, room: input.room?.name, "room-code": input.room?.code, name: input.name, revision: input.revision });

  open(1, "areas");
  for (const a of design.areas) el(2, "area", { id: a.id, name: a.name, kind: a.kind, shape: a.shapeId }, a.notes ? xmlEsc(a.notes) : undefined);
  close(1, "areas");

  open(1, "objects");
  for (const o of design.objects) {
    const p = o.productId ? lookup(o.productId) : undefined;
    const pl = o.placement;
    const pos = pl.kind !== "rack" ? pl.position : undefined;
    open(2, "object", {
      id: o.id,
      ref: o.ref,
      name: o.name,
      type: o.objectType,
      mount: o.mount,
      "height-aff-mm": o.heightAffMm,
      area: pl.kind === "area" ? pl.areaId : undefined,
      rack: pl.kind === "rack" ? pl.rackId : undefined,
      "start-u": pl.kind === "rack" ? pl.startU : undefined,
      bay: pl.kind === "rack" ? pl.bay : undefined,
      "x-mm": pos?.x,
      "y-mm": pos?.y,
      "rotation-deg": o.rotationDeg,
      product: o.productId,
      brand: p?.brand,
      model: p?.model,
      quantity: o.bomQuantity,
    });
    for (const port of o.ports) el(3, "port", { id: port.id, name: port.name, signal: port.signal, direction: port.direction });
    if (o.notes) el(3, "notes", {}, xmlEsc(o.notes));
    close(2, "object");
  }
  close(1, "objects");

  open(1, "racks");
  for (const r of design.racks) {
    const p = r.productId ? lookup(r.productId) : undefined;
    el(2, "rack", { id: r.id, ref: r.ref, name: r.name, "size-u": r.sizeU, location: r.location, product: r.productId, brand: p?.brand, model: p?.model });
  }
  close(1, "racks");

  open(1, "cables");
  for (const c of design.connections) {
    const p = c.cable.productId ? lookup(c.cable.productId) : undefined;
    const end = (side: "from" | "to") => {
      const o = byId.get(c[side].objectId);
      const port = o?.ports.find((x) => x.id === c[side].portId);
      return { object: c[side].objectId, ref: o?.ref, port: c[side].portId, "port-name": port?.name, signal: port?.signal };
    };
    open(2, "cable", {
      id: c.id,
      tag: c.cable.tag,
      label: c.cable.label,
      "length-m": c.cable.lengthM,
      product: c.cable.productId,
      brand: p?.brand,
      model: p?.model,
      description: p ? productLabel(p) : undefined,
    });
    el(3, "from", end("from"));
    el(3, "to", end("to"));
    if (c.note) el(3, "note", {}, xmlEsc(c.note));
    close(2, "cable");
  }
  close(1, "cables");

  open(1, "products");
  const used = new Set([...design.objects.map((o) => o.productId), ...design.racks.map((r) => r.productId), ...design.connections.map((c) => c.cable.productId)].filter((x): x is string => !!x));
  for (const id of used) {
    const p = lookup(id);
    if (!p) continue;
    open(2, "product", {
      id,
      sku: p.sku,
      brand: p.brand,
      model: p.model,
      name: p.name,
      category: p.category,
      "unit-price": p.unitPrice.amount / 100,
      currency: p.unitPrice.currency,
      "price-unit": p.priceUnit,
      "rack-units": p.rackUnits,
      "power-w": p.powerW,
      "poe-draw-w": p.poeDrawW,
      "poe-budget-w": p.poeBudgetW,
      "weight-kg": p.weightKg,
    });
    for (const port of p.ports) el(3, "port", { name: port.name, signal: port.signal, direction: port.direction });
    if (p.description) el(3, "description", {}, xmlEsc(p.description));
    close(2, "product");
  }
  close(1, "products");

  open(1, "sketch", { units: "mm" });
  for (const s of design.sketch.shapes) el(2, "shape", { id: s.id, kind: s.kind, points: shapeVertices(s).map((p) => `${Math.round(p.x)},${Math.round(p.y)}`).join(" ") });
  for (const f of design.sketch.fixtures) el(2, "fixture", { id: f.id, kind: f.kind, "x-mm": f.position.x, "y-mm": f.position.y, "width-mm": f.widthMm, "rotation-deg": f.rotationDeg });
  for (const n of design.sketch.annotations) el(2, "note", { id: n.id, kind: n.kind, "x-mm": n.position.x, "y-mm": n.position.y }, xmlEsc(n.text));
  close(1, "sketch");

  close(0, "rigg-design");
  return out.join("\n") + "\n";
}
