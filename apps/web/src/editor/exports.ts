import { ADVANCED_EXPORT_FORMATS, bomTable, type LengthUnit, type WallElevation, sheetBom, type BomSheetDoc, cableSchedule, cableScheduleTable, generateBom, latestRevision, productLookup, type Pricing, type ProductLookup, type RoomDesign, drawnDesign } from "@signal/core";
import type { ItemKind } from "@signal/client";
import {
  designXml,
  drawingHtml,
  drawingSheetHtml,
  elevationsDxf,
  elevationSheetsHtml,
  flowDrawingSvg,
  flowDxf,
  flowSheetSvg,
  flowVsdx,
  sketchDrawingSvg,
  sketchDxf,
  sketchSheetSvg,
  sketchVsdx,
} from "@signal/report";
import { api, isPlanLimit } from "../api";
import { getMapView } from "./mapView";
import { downloadCsv, downloadDxf, downloadHtml, downloadImage, downloadSvg, downloadVsdx, downloadXlsx, downloadXml, fileName, printHtml } from "../ui/download";

/*
 * File exports from the flowmap and sketch editors. Every export is reported
 * for the team's activity log (who exported what, in which format).
 */

export type DrawingFormat = "png" | "jpeg" | "svg" | "pdf" | "dxf" | "vsdx" | "html" | "xml";

/** What the Export menu offers for a drawing, in its order, with the file kind each one is. */
export const DRAWING_FORMATS: { format: DrawingFormat; label: string; hint: string }[] = [
  { format: "png", label: "PNG image", hint: "Picture for slides, chat and email" },
  { format: "jpeg", label: "JPEG image", hint: "Smaller picture, no transparency" },
  { format: "svg", label: "SVG", hint: "Sharp at any size; opens in browsers and Illustrator" },
  { format: "pdf", label: "PDF sheet", hint: "Drawing sheet with a title block, to print or send" },
  { format: "vsdx", label: "Visio (VSDX)", hint: "Editable shapes on layers in Microsoft Visio, draw.io or Lucidchart" },
  { format: "dxf", label: "AutoCAD (DXF)", hint: "Layers for AutoCAD, BricsCAD, Revit and other CAD" },
  { format: "html", label: "HTML page", hint: "One file anyone can open in a browser, with zoom" },
  { format: "xml", label: "XML data", hint: "Objects, ports, cables and products for other tools" },
];

/** The "Advanced…" export settings. Every one is optional; the menu items use the defaults. */
export interface DrawingOptions {
  /** Raster size multiplier (PNG, JPEG). Default 3. */
  scale?: number;
  /** No paper behind a PNG. */
  transparent?: boolean;
  /** White space around the drawing, in drawing pixels (PNG, JPEG, SVG, HTML). */
  margin?: number;
  /** PDF sheet size. Default A3. */
  paper?: "A3" | "A4";
  /** HTML page: the BOM and cable schedule under a flowmap. Default on. */
  tables?: boolean;
}

export interface DrawingContext {
  project?: string;
  room?: { name: string; code?: string };
  /** The file's own name: the flowmap's name, or the sketch's. */
  name: string;
  /** Title block: version / status, e.g. "v3 · Approved". */
  revision?: string;
  /** Title block sheet number, e.g. "SF-02". */
  sheet?: string;
}

/** With a revision table, its newest row names the revision ("Rev B") instead of the status. */
function withRevision<C extends DrawingContext>(ctx: C, design: RoomDesign): C {
  const rev = latestRevision(design.revisions);
  return rev ? { ...ctx, revision: `Rev ${rev.rev}` } : ctx;
}

const base = (c: DrawingContext) => [c.room?.code || c.room?.name, c.name];
const title = (c: DrawingContext) => [c.project, c.room?.name, c.name].filter(Boolean).join(" · ");
const EXT: Record<DrawingFormat, string> = { png: "png", jpeg: "jpg", svg: "svg", pdf: "pdf", dxf: "dxf", vsdx: "vsdx", html: "html", xml: "xml" };

/** Whether a drawing export is for paid plans: a CAD, Visio, HTML or XML file, or any format with Advanced… settings. */
export const needsPaidPlan = (format: DrawingFormat, opts?: DrawingOptions) => !!opts || ADVANCED_EXPORT_FORMATS.has(format);

/**
 * Asks the server whether the project's team may make a paid-plan export, and
 * logs it. False when the plan doesn't allow it (the upgrade note is already
 * up). Any other failure, such as being offline, doesn't hold the file back.
 */
async function planAllows(kind: ItemKind, id: string, format: DrawingFormat, what: string): Promise<boolean> {
  try {
    await api.startAdvancedExport(kind, id, format, what);
  } catch (e) {
    if (isPlanLimit(e)) return false;
    console.error(e);
  }
  return true;
}

/** Download a flowmap drawing. Passing `opts` makes it an Advanced… export. */
export async function exportFlowmap(
  format: DrawingFormat,
  design: RoomDesign,
  lookup: ProductLookup,
  ctx: DrawingContext & { optionId: string; pricing?: Pricing },
  opts?: DrawingOptions,
) {
  const paid = needsPaidPlan(format, opts);
  if (paid && !(await planAllows("option", ctx.optionId, format, "flowmap"))) return;
  ctx = withRevision(ctx, design);
  const name = fileName([...base(ctx), "Flowmap"], EXT[format]);
  // Trunks or separate cables, as the map shows them (View › Bundle cables).
  const { bundle } = getMapView();
  // The drawing shows what the flowmap shows: kinds of device until a budget is approved. Tables keep the products.
  const drawn = drawnDesign(design, lookup, ctx.pricing);
  const svg = () => flowDrawingSvg(drawn, lookup, { title: title(ctx), bundle, transparent: format === "png" && opts?.transparent, margin: opts?.margin });
  if (format === "png" || format === "jpeg") await downloadImage(name, svg(), format, opts?.scale);
  else if (format === "svg") downloadSvg(name, svg());
  else if (format === "dxf") downloadDxf(name, flowDxf(drawn, lookup, { title: title(ctx), bundle }));
  else if (format === "vsdx") downloadVsdx(name, flowVsdx(drawn, lookup, { title: title(ctx), bundle }));
  else if (format === "xml") downloadXml(name, designXml(design, lookup, { kind: "flowmap", project: ctx.project, room: ctx.room, name: ctx.name, revision: ctx.revision }));
  else if (format === "html") {
    const tables =
      opts?.tables === false
        ? []
        : [
            { title: "Bill of materials", ...bomTable(generateBom(design, lookup, ctx.pricing), "area") },
            { title: "Cables", ...cableScheduleTable(cableSchedule(design, lookup, undefined, ctx.pricing?.deviceTypes)) },
          ];
    downloadHtml(name, drawingHtml({ svg: svg(), kind: "Flowmap", project: ctx.project, room: ctx.room?.name, name: ctx.name, revision: ctx.revision, tables }));
  } else {
    const paper = opts?.paper ?? "A3";
    printHtml(
      drawingSheetHtml({ svg: flowSheetSvg(drawn, lookup, paper, { bundle }), paper, kind: "Flowmap", project: ctx.project, room: ctx.room?.name, name: ctx.name, revision: ctx.revision, sheet: ctx.sheet, revisions: design.revisions }),
      name.replace(/\.pdf$/, ""),
    );
  }
  if (!paid) logged("option", ctx.optionId, format, "flowmap");
}

/** Download the wall elevations: a PDF with a sheet for each wall, or all of them in one DXF at full size. */
export async function exportElevations(format: "pdf" | "dxf", walls: WallElevation[], design: RoomDesign, ctx: DrawingContext & { optionId: string; unit: LengthUnit }) {
  const paid = needsPaidPlan(format);
  if (paid && !(await planAllows("option", ctx.optionId, format, "elevations"))) return;
  ctx = withRevision(ctx, design);
  const name = fileName([...base(ctx), "Elevations"], EXT[format]);
  if (format === "dxf") downloadDxf(name, elevationsDxf(walls, ctx.unit));
  else printHtml(elevationSheetsHtml({ walls, unit: ctx.unit, name: ctx.name, project: ctx.project, room: ctx.room?.name, revision: ctx.revision, revisions: design.revisions }), name.replace(/\.pdf$/, ""));
  if (!paid) logged("option", ctx.optionId, format, "elevations");
}

/** Download a site sketch drawing. DXF and Visio are to scale, in millimetres. Passing `opts` makes it an Advanced… export. */
export async function exportSketch(format: DrawingFormat, design: RoomDesign, ctx: DrawingContext & { roomId: string }, opts?: DrawingOptions) {
  const paid = needsPaidPlan(format, opts);
  if (paid && !(await planAllows("survey", ctx.roomId, format, "sketch"))) return;
  ctx = withRevision(ctx, design);
  const name = fileName([...base(ctx), "Sketch"], EXT[format]);
  const svg = () => sketchDrawingSvg(design, { title: title(ctx), transparent: format === "png" && opts?.transparent, margin: opts?.margin });
  if (format === "png" || format === "jpeg") await downloadImage(name, svg(), format, opts?.scale);
  else if (format === "svg") downloadSvg(name, svg());
  else if (format === "dxf") downloadDxf(name, sketchDxf(design));
  else if (format === "vsdx") downloadVsdx(name, sketchVsdx(design, { title: title(ctx) }));
  else if (format === "xml") downloadXml(name, designXml(design, productLookup([]), { kind: "sketch", project: ctx.project, room: ctx.room, name: ctx.name, revision: ctx.revision }));
  else if (format === "html") downloadHtml(name, drawingHtml({ svg: svg(), kind: "Site sketch", project: ctx.project, room: ctx.room?.name, name: ctx.name, revision: ctx.revision }));
  else {
    const paper = opts?.paper ?? "A3";
    printHtml(
      drawingSheetHtml({ svg: sketchSheetSvg(design, paper), paper, kind: "Site sketch", project: ctx.project, room: ctx.room?.name, name: ctx.name, revision: ctx.revision, sheet: ctx.sheet, revisions: design.revisions }),
      name.replace(/\.pdf$/, ""),
    );
  }
  if (!paid) logged("survey", ctx.roomId, format, "sketch");
}

/**
 * Download a flowmap's BOM. CSV follows the grouping on screen; the Excel
 * workbook has both, one sheet each.
 */
export function exportBom(format: "csv" | "xlsx", design: RoomDesign, lookup: ProductLookup, ctx: DrawingContext & { optionId: string; grouping: "area" | "product"; pricing?: Pricing; tier?: string }) {
  const bom = generateBom(design, lookup, ctx.pricing);
  const name = fileName([...base(ctx), ...(ctx.tier ? [ctx.tier] : []), "BOM"], format);
  if (format === "csv") downloadCsv(name, { name: "BOM", ...bomTable(bom, ctx.grouping, { notes: true }) });
  else
    downloadXlsx(
      name,
      (ctx.grouping === "area" ? (["area", "product"] as const) : (["product", "area"] as const)).map((g) => ({
        name: g === "area" ? "By area" : "By product",
        ...bomTable(bom, g, { notes: true }),
      })),
    );
  logged("option", ctx.optionId, format, "bom");
}

/** An independent BOM sheet as CSV or Excel, by section (as it's laid out). */
export function exportBomSheet(format: "csv" | "xlsx", doc: BomSheetDoc, ctx: { project?: string; name: string; pricing?: Pricing }) {
  const table = bomTable(sheetBom(doc, ctx.pricing), "area", { notes: true });
  table.header[3] = "Section";
  const name = fileName([ctx.project, ctx.name].filter((x): x is string => !!x), format);
  if (format === "csv") downloadCsv(name, { name: "BOM", ...table });
  else downloadXlsx(name, [{ name: "BOM", ...table }]);
}

/** Tell the activity log (fails quietly: the file is already saved). */
export function logged(kind: ItemKind, id: string, format: string, what: string) {
  void api.exported(kind, id, format, what);
}
