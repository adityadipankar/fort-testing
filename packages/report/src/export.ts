import { SHEET_SIZES, isClosedShape, latestRevision, revisionRows, shapeBounds, shapeVertices, type Point, type ProductLookup, type Revision, type RoomDesign, type SheetSize } from "@signal/core";
import { fontWeight, palette, print } from "@signal/tokens";
import { Dxf, type DrawingPen } from "./dxf";
import { flowSvg, type FlowBundling } from "./flow";
import { FONT_FACE, formatDate } from "./report";
import { esc, sketchSvg } from "./svg";

/*
 * Drawing exports: the flowmap and the site sketch as stand-alone SVG (and so
 * PNG, rasterised in the browser), a one-sheet PDF drawing, and DXF for CAD.
 * Same ink-on-paper look as the proposal and the survey report.
 */

const P = palette.print;
export const SVG_MIME = "image/svg+xml";

/**
 * Make a drawing SVG stand on its own as a file: paper behind it, the report
 * font embedded (an SVG opened as an image can't load fonts from anywhere
 * else) and a fixed pixel size, so it opens the same everywhere.
 */
export interface StandaloneOptions {
  title?: string;
  /** Leave the paper out, for a transparent PNG. Default: paper behind the drawing. */
  transparent?: boolean;
  /** Extra white space around the drawing, in drawing pixels. */
  margin?: number;
}

export function standaloneSvg(svg: string, opts: StandaloneOptions = {}): string {
  const box = /viewBox="([-\d.]+) ([-\d.]+) ([\d.]+) ([\d.]+)"/.exec(svg);
  const [x0, y0, w0, h0] = box ? box.slice(1).map(Number) : [0, 0, Number(/width="([\d.]+)"/.exec(svg)?.[1] ?? 600), Number(/height="([\d.]+)"/.exec(svg)?.[1] ?? 400)];
  const m = Math.max(0, opts.margin ?? 0);
  const [x, y, w, h] = [x0! - m, y0! - m, w0! + 2 * m, h0! + 2 * m];
  const open = /^<svg[^>]*>/.exec(svg)![0];
  const root = `<svg xmlns="http://www.w3.org/2000/svg" width="${Math.round(w!)}" height="${Math.round(h!)}" viewBox="${x} ${y} ${w} ${h}">`;
  return (
    `<?xml version="1.0" encoding="UTF-8"?>\n` +
    root +
    (opts.title ? `<title>${esc(opts.title)}</title>` : "") +
    `<style>${FONT_FACE}</style>` +
    (opts.transparent ? "" : `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${P.paper}"/>`) +
    svg.slice(open.length)
  );
}

/** Where the sketch has anything drawn, in plan millimetres. */
function sketchExtent(design: RoomDesign): { minX: number; minY: number; maxX: number; maxY: number } | null {
  const pts: Point[] = [
    ...design.sketch.shapes.flatMap((s) => {
      const b = shapeBounds(s);
      return [{ x: b.minX, y: b.minY }, { x: b.maxX, y: b.maxY }];
    }),
    ...design.objects.flatMap((o) => (o.placement.kind !== "rack" && o.placement.position ? [o.placement.position] : [])),
  ];
  if (!pts.length) return null;
  return {
    minX: Math.min(...pts.map((p) => p.x)),
    minY: Math.min(...pts.map((p) => p.y)),
    maxX: Math.max(...pts.map((p) => p.x)),
    maxY: Math.max(...pts.map((p) => p.y)),
  };
}

/** True when the sketch has nothing to draw yet. */
export const sketchIsBlank = (design: RoomDesign) => sketchExtent(design) === null;

/** The site sketch as a drawing: sized to the room's shape, areas named, every object's reference shown. */
export function sketchDrawingSvg(design: RoomDesign, opts: StandaloneOptions & { width?: number } = {}): string {
  const e = sketchExtent(design);
  const width = opts.width ?? 1200;
  const aspect = e ? Math.min(3, Math.max(0.6, (e.maxX - e.minX + 1) / (e.maxY - e.minY + 1))) : 1.6;
  return standaloneSvg(sketchSvg(design, { width, height: Math.round(width / aspect), tone: "print", labels: true }), opts);
}

/** The flowmap as a drawing, wrapped to roughly a landscape sheet's proportions. */
export function flowDrawingSvg(design: RoomDesign, lookup: ProductLookup, opts: StandaloneOptions & FlowBundling = {}): string {
  return standaloneSvg(flowSvg(design, lookup, { aspect: 1.6, bundle: opts.bundle }), opts);
}

// ---------------------------------------------------------------------------
// One-sheet PDF drawing (printed through the browser's "Save as PDF")
// ---------------------------------------------------------------------------

export interface DrawingSheetInput {
  /** The drawing, as from flowSvg or sketchSvg (not the stand-alone file), or a table for a schedule. */
  svg: string;
  /** What fills the sheet is text from the top down (a schedule), not a drawing in the middle. */
  text?: boolean;
  /** "Flowmap" or "Site sketch". */
  kind: string;
  project?: string;
  room?: string;
  /** The drawing's own name, e.g. the flowmap's. */
  name: string;
  /** Sheet number in the title block, e.g. "SF-01". */
  sheet?: string;
  /** Version or status, e.g. "v2 · Approved". */
  revision?: string;
  date?: string;
  locale?: string;
  /** What it was sent out for, e.g. "For construction": a title block cell of its own. */
  status?: string;
  /** Paper; A3 landscape by default (a drawing sheet). */
  paper?: SheetSize;
  /** The drawing's revision table (design.revisions), oldest first: the newest rows print above the title block, and the last one is the Revision. */
  revisions?: Revision[];
  /** The scale it is drawn to, for a drawing that has one: "1:25". */
  scale?: string;
  /** A small floor plan (an svg), first in the title block: where in the room the drawing is. */
  plan?: string;
  /** What a click on that small plan leads to: the id of the floor plan's own sheet. */
  planTo?: string;
  /** What the drawing shows, listed above the title block. */
  legend?: SheetLegend;
  /** The drawing goes right up to the frame and what stands above the title block. */
  full?: boolean;
  /** Put over the whole sheet: its notes. */
  over?: string;
}

export interface SheetLegend {
  head: string[];
  rows: string[][];
  /** Column widths in percent, when the usual ones don't suit. */
  widths?: number[];
  /** How to read the drawing, in a line under the list. */
  note?: string;
  /** Rows to leave space for, when more may come: the drawing then stays where it is as they do. */
  most?: number;
}

/** Rows of a legend before it takes a second column. */
export const LEGEND_ROWS = 8;
const legendCols = (l: SheetLegend) => {
  const rows = Math.max(l.rows.length, l.most ?? 0);
  // Two columns, and a third only for a legend that leaves space for a whole room of devices.
  const cols = rows <= LEGEND_ROWS ? 1 : l.most !== undefined && rows > 3 * LEGEND_ROWS ? 3 : 2;
  return { cols, per: Math.ceil(rows / cols) };
};
/** Height a legend takes above the title block, in mm: its rows with a header, and its note. */
function legendHeight(l: SheetLegend | undefined): number {
  if (!l) return 0;
  return (legendCols(l).per + 1 + (l.note ? 1 : 0)) * REV_ROW_MM;
}

/** Clear space around a drawing, inside the frame. */
const FIG_GAP_MM = 5;

/** The space a sheet has for its drawing, in mm. */
export function sheetDrawingArea(input: Pick<DrawingSheetInput, "paper" | "revisions" | "legend" | "full">): { width: number; height: number } {
  const { widthMm: w, heightMm: h } = SHEET_SIZES[input.paper ?? "A3"];
  const gap = input.full ? 0 : FIG_GAP_MM;
  return { width: w - 14 - 2 * gap, height: h - 14 - 19 - 2 * gap - stripHeight(input) };
}

/** What stands above the title block: the revision table on the right, the legend on the left. */
function stripHeight(input: Pick<DrawingSheetInput, "revisions" | "legend">): number {
  const revs = revisionRows(input.revisions, SHEET_REVISION_ROWS);
  return Math.max(revs.length ? (revs.length + 1) * REV_ROW_MM : 0, legendHeight(input.legend));
}

/** Revision rows a sheet has room for. */
export const SHEET_REVISION_ROWS = 5;
/** Height of one revision table row, and of its header, in mm. */
const REV_ROW_MM = 5;

/** A single landscape drawing sheet with a title block along the bottom, as printable HTML. */
export function drawingSheetHtml(input: DrawingSheetInput): string {
  return drawingSheetsHtml([input], [input.room, input.name].filter(Boolean).join(" "));
}

/** One sheet: its page, with the title block, the revision table and the legend. `part` marks which part of a package it belongs to, and `id` is what a link to it goes by. */
export function sheetPage(input: DrawingSheetInput, part?: string, id?: string): string {
  const when = formatDate(input.date ?? new Date().toISOString(), input.locale ?? "en-US");
  const cells: [string, string][] = [
    ["Project", input.project || "—"],
    ["Room", input.room || "—"],
    ["Drawing", [input.kind, input.name].filter(Boolean).join(" · ")],
    ...(input.status ? [["Status", input.status] as [string, string]] : []),
    ["Revision", latestRevision(input.revisions)?.rev || input.revision || "—"],
    ["Date", when.date],
    ...(input.scale ? [["Scale", input.scale] as [string, string]] : []),
    ["Sheet", input.sheet || "—"],
  ];
  const revs = revisionRows(input.revisions, SHEET_REVISION_ROWS);
  // The drawing gives up the height of what stands above the title block.
  return `<div class="page"${id ? ` id="${esc(id)}"` : ""}${part ? ` data-block="${esc(part)}"` : ""}><div class="frame"><div class="fig${input.text ? " text" : ""}${input.full ? " full" : ""}" style="bottom:${19 + (input.full ? 0 : FIG_GAP_MM) + stripHeight(input)}mm">${input.svg}</div>${input.legend ? legendHtml(input.legend, revs.length > 0) : ""}${
    revs.length ? revisionTableHtml(revs, input.locale ?? "en-US") : ""
  }<div class="tb${input.scale ? " scaled" : ""}${input.status ? " issued" : ""}${input.plan ? " planned" : ""}">${input.plan ? (input.planTo ? `<a class="plan" href="#${esc(input.planTo)}" data-to="${esc(input.planTo)}" aria-label="Floor plan">${input.plan}</a>` : `<div class="plan">${input.plan}</div>`) : ""}${cells.map(([k, v]) => `<div>${esc(k)}<span>${esc(v)}</span></div>`).join("")}</div></div>${input.over ?? ""}</div>`;
}

function legendHtml(l: SheetLegend, narrow: boolean): string {
  if (!l.rows.length) return "";
  const { per } = legendCols(l);
  const tables = Array.from({ length: Math.ceil(l.rows.length / per) }, (_, c) => {
    const rows = l.rows.slice(c * per, (c + 1) * per);
    return `<table>${l.widths ? `<colgroup>${l.widths.map((w) => `<col style="width:${w}%">`).join("")}</colgroup>` : ""}<tr>${l.head.map((h) => `<th>${esc(h)}</th>`).join("")}</tr>${rows.map((r) => `<tr>${r.map((v) => `<td>${esc(v)}</td>`).join("")}</tr>`).join("")}</table>`;
  }).join("");
  return `<div class="legend${narrow ? " narrow" : ""}${l.widths ? " set" : ""}"><div class="cols">${tables}</div>${l.note ? `<p>${esc(l.note)}</p>` : ""}</div>`;
}

/** Drawing sheets as one printable document, a page each. They share a paper size: the first one's. */
export function drawingSheetsHtml(sheets: DrawingSheetInput[], title: string): string {
  return sheetsDocument(sheetsHead(sheets[0]?.paper), sheets.map((s) => sheetPage(s)), title);
}

export const sheetsDocument = (head: string, pages: string[], title: string) =>
  `<!doctype html><html><head><meta charset="utf-8"><title>${esc(title)}</title>${head}</head><body>${pages.join("")}</body></html>`;

/** The fonts and styles sheets of one size share. */
export function sheetsHead(paper: SheetSize = "A3"): string {
  const { widthMm: W, heightMm: H } = SHEET_SIZES[paper];
  const css = `
@page { size: ${W}mm ${H}mm; margin: 0; }
* { box-sizing: border-box; }
html, body { margin: 0; padding: 0; background: ${P.paper}; }
body { font-family: "Report Sans", "Merriweather Sans", -apple-system, "Helvetica Neue", Arial, sans-serif; color: ${P.ink}; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
.page { width: ${W}mm; height: ${H}mm; position: relative; overflow: hidden; background: ${P.paper}; }
.page + .page { break-before: page; }
.frame { position: absolute; left: 7mm; right: 7mm; top: 7mm; bottom: 7mm; }
/* Drawn over what is in it: a border would take space, and on a screen more than on paper, so drawings would come out smaller. */
.frame::after { content: ""; position: absolute; inset: 0; border: ${print.rule}pt solid ${P.ink}; pointer-events: none; }
.fig { position: absolute; left: 5mm; right: 5mm; top: 5mm; display: flex; align-items: center; justify-content: center; }
.revs { position: absolute; right: 0; bottom: 19mm; width: 45%; border-collapse: collapse; border-top: ${print.rule}pt solid ${P.ink}; border-left: ${print.rule}pt solid ${P.ink}; font-size: ${print.type.caption}pt; table-layout: fixed; }
.revs th, .revs td { height: ${REV_ROW_MM}mm; padding: 0 ${print.space[5]}mm; border-bottom: ${print.rule}pt solid ${P.ink}; border-left: ${print.rule}pt solid ${P.ink}; text-align: left; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.revs th:first-child, .revs td:first-child { border-left: none; }
.revs th { color: ${P.grey}; font-weight: ${fontWeight.regular}; text-transform: uppercase; letter-spacing: ${print.tracking.caps}; }
.revs .rev { width: 12%; }
.revs .date { width: 18%; }
.revs .by { width: 22%; }
.legend { background: ${P.white}; position: absolute; left: 0; right: 0; bottom: 19mm; border-top: ${print.rule}pt solid ${P.ink}; font-size: ${print.type.caption}pt; }
.legend.narrow { right: 45%; }
.legend .cols { display: flex; }
.legend table { flex: 1; min-width: 0; border-collapse: collapse; table-layout: fixed; }
.legend table + table { border-left: ${print.rule}pt solid ${P.ink}; }
.legend th, .legend td { height: ${REV_ROW_MM}mm; padding: 0 ${print.space[5]}mm; border-bottom: ${print.rule}pt solid ${P.line}; text-align: left; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.legend th { color: ${P.grey}; font-weight: ${fontWeight.regular}; text-transform: uppercase; letter-spacing: ${print.tracking.caps}; }
.legend:not(.set) th:first-child { width: 18%; }
.legend:not(.set) th:nth-child(2) { width: 38%; }
.legend p { height: ${REV_ROW_MM}mm; line-height: ${REV_ROW_MM}mm; margin: 0; padding: 0 ${print.space[5]}mm; color: ${P.grey}; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.fig svg { width: 100%; height: 100%; }
.fig.full { left: 0; right: 0; top: 0; }
.fig.text { display: block; overflow: hidden; }
.tb { position: absolute; left: 0; right: 0; bottom: 0; height: 19mm; border-top: ${print.rule}pt solid ${P.ink}; display: grid; grid-template-columns: var(--plan,) 1.3fr 1fr 1.6fr .8fr .8fr .6fr; }
/* The small floor plan's cell is as wide as the plan. */
.tb.planned { --plan: max-content; }
.tb.scaled { grid-template-columns: var(--plan,) 1.3fr 1fr 1.6fr .7fr .8fr .9fr .5fr; }
.tb.issued { grid-template-columns: var(--plan,) 1.3fr 1fr 1.6fr .9fr .7fr .8fr .5fr; }
.tb.scaled.issued { grid-template-columns: var(--plan,) 1.3fr 1fr 1.6fr .9fr .7fr .8fr .9fr .5fr; }
.tb div { padding: ${print.space[4]}mm ${print.space[5]}mm; border-left: ${print.rule}pt solid ${P.ink}; font-size: ${print.type.caption}pt; text-transform: uppercase; letter-spacing: ${print.tracking.caps}; overflow: hidden; }
.tb div:first-child { border-left: none; }
.tb .plan { display: flex; align-items: center; padding: 0 ${print.space[1]}mm; }
@media screen { .tb a.plan { cursor: pointer; } .tb a.plan:hover, .tb a.plan:focus-visible { background: ${palette.neutral[100]}; } }
.tb span { display: block; margin-top: ${print.space[3]}mm; font-size: ${print.type.emphasis}pt; text-transform: none; letter-spacing: 0; color: ${P.ink}; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.tb div { color: ${P.grey}; }
`;
  return `<style>${FONT_FACE}${css}</style>`;
}

/** The revision rows as a table (newest first): Rev, Date, Description, By. */
function revisionTableHtml(rows: Revision[], locale: string): string {
  const head = `<tr><th class="rev">Rev</th><th class="date">Date</th><th>Description</th><th class="by">By</th></tr>`;
  const body = rows.map((r) => `<tr><td class="rev">${esc(r.rev)}</td><td>${esc(formatDate(`${r.date}T12:00:00Z`, locale).date)}</td><td>${esc(r.description)}</td><td>${esc(r.by)}</td></tr>`).join("");
  return `<table class="revs">${head}${body}</table>`;
}

/** The sketch drawing for a sheet: in proportion to the sheet's drawing area. */
export function sketchSheetSvg(design: RoomDesign, paper: SheetSize = "A3"): string {
  const { widthMm: w, heightMm: h } = SHEET_SIZES[paper];
  const width = 1400;
  return sketchSvg(design, { width, height: Math.round((width * (h - 14 - 29)) / (w - 24)), tone: "print", labels: true });
}

/** The flowmap drawing for a sheet: wrapped to the sheet's drawing area. */
export function flowSheetSvg(design: RoomDesign, lookup: ProductLookup, paper: SheetSize = "A3", bundling: FlowBundling = {}, legend?: SheetLegend): string {
  const { width, height } = sheetDrawingArea({ paper, legend });
  return flowSvg(design, lookup, { aspect: width / height, bundle: bundling.bundle, numbers: bundling.numbers, connector: bundling.connector });
}

// ---------------------------------------------------------------------------
// Sketch as DXF, to scale in millimetres
// ---------------------------------------------------------------------------

/**
 * The site sketch as a DXF in real millimetres, so it drops into a CAD floor
 * plan at 1:1: outlines, doors and windows, areas named, objects as symbols
 * with their references, and notes, each on its own layer.
 */
export function sketchDxf(design: RoomDesign): string {
  return drawSketch(new Dxf({ units: "mm" }), design).toString();
}

/** Draw the site sketch with a pen (DXF or Visio), in real millimetres. */
export function drawSketch<P extends DrawingPen>(d: P, design: RoomDesign): P {
  d.layer("SKETCH", 7)
    .layer("AREA-NAMES", 8)
    .layer("DOORS", 4)
    .layer("WINDOWS", 4)
    .layer("OBJECTS", 1)
    .layer("OBJECT-REFS", 1)
    .layer("NOTES", 6);
  for (const s of design.sketch.shapes) {
    if (s.kind === "circle") {
      const [c, e] = s.points as [Point, Point];
      d.circle("SKETCH", c.x, c.y, Math.hypot(e.x - c.x, e.y - c.y));
    } else d.polyline("SKETCH", shapeVertices(s), { closed: isClosedShape(s) });
  }
  for (const a of design.areas) {
    const s = a.shapeId ? design.sketch.shapes.find((x) => x.id === a.shapeId) : undefined;
    if (!s) continue;
    const b = shapeBounds(s);
    d.text("AREA-NAMES", (b.minX + b.maxX) / 2, b.minY + 400, a.name.toUpperCase(), 200, { align: "center" });
  }
  for (const f of design.sketch.fixtures) {
    const w = f.widthMm ?? (f.kind === "door" ? 900 : 1200);
    const rot = (f.rotationDeg * Math.PI) / 180;
    const at = (dx: number, dy: number) => ({
      x: f.position.x + dx * Math.cos(rot) - dy * Math.sin(rot),
      y: f.position.y + dx * Math.sin(rot) + dy * Math.cos(rot),
    });
    if (f.kind === "door") {
      // Hinged at the fixture's position: the leaf drawn open, and its swing (as the app draws it).
      const open = at(0, w);
      d.line("DOORS", f.position.x, f.position.y, open.x, open.y);
      d.arc("DOORS", f.position.x, f.position.y, w, f.rotationDeg, f.rotationDeg + 90);
    } else {
      d.polyline("WINDOWS", [at(-w / 2, -50), at(w / 2, -50), at(w / 2, 50), at(-w / 2, 50)], { closed: true });
      const a = at(-w / 2, 0);
      const b = at(w / 2, 0);
      d.line("WINDOWS", a.x, a.y, b.x, b.y);
    }
  }
  for (const o of design.objects) {
    if (o.placement.kind === "rack" || !o.placement.position) continue;
    const p = o.placement.position;
    if (o.mount === "floor") d.rect("OBJECTS", p.x - 150, p.y - 150, 300, 300);
    else d.circle("OBJECTS", p.x, p.y, 150);
    d.text("OBJECT-REFS", p.x, p.y + 420, o.ref, 120, { align: "center" });
    d.text("OBJECT-REFS", p.x, p.y + 600, o.name, 90, { align: "center" });
  }
  for (const n of design.sketch.annotations) d.text("NOTES", n.position.x, n.position.y, n.text, 150);
  return d;
}
