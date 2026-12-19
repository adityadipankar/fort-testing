import { bomTable, generateBom, type Pricing, type ProductLookup, type RoomDesign } from "@signal/core";
import type { ItemKind } from "@signal/client";
import { drawingSheetHtml, flowDrawingSvg, flowDxf, flowSheetSvg, sketchDrawingSvg, sketchDxf, sketchSheetSvg } from "@signal/report";
import { api } from "../api";
import { downloadCsv, downloadDxf, downloadPng, downloadSvg, downloadXlsx, fileName, printHtml } from "../ui/download";

/*
 * File exports from the flowmap and sketch editors. Every export is reported
 * for the team's activity log (who exported what, in which format).
 */

export type DrawingFormat = "png" | "svg" | "pdf" | "dxf";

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

const base = (c: DrawingContext) => [c.room?.code || c.room?.name, c.name];
const title = (c: DrawingContext) => [c.project, c.room?.name, c.name].filter(Boolean).join(" · ");

/** Download a flowmap drawing. */
export async function exportFlowmap(format: DrawingFormat, design: RoomDesign, lookup: ProductLookup, ctx: DrawingContext & { optionId: string }) {
  const name = (ext: string) => fileName([...base(ctx), "Flowmap"], ext);
  if (format === "png") await downloadPng(name("png"), flowDrawingSvg(design, lookup, { title: title(ctx) }));
  else if (format === "svg") downloadSvg(name("svg"), flowDrawingSvg(design, lookup, { title: title(ctx) }));
  else if (format === "dxf") downloadDxf(name("dxf"), flowDxf(design, lookup, { title: title(ctx) }));
  else
    printHtml(
      drawingSheetHtml({ svg: flowSheetSvg(design, lookup), kind: "Flowmap", project: ctx.project, room: ctx.room?.name, name: ctx.name, revision: ctx.revision, sheet: ctx.sheet }),
      name("pdf").replace(/\.pdf$/, ""),
    );
  logged("option", ctx.optionId, format, "flowmap");
}

/** Download a site sketch drawing. DXF is to scale, in millimetres. */
export async function exportSketch(format: DrawingFormat, design: RoomDesign, ctx: DrawingContext & { roomId: string }) {
  const name = (ext: string) => fileName([...base(ctx), "Sketch"], ext);
  if (format === "png") await downloadPng(name("png"), sketchDrawingSvg(design, { title: title(ctx) }));
  else if (format === "svg") downloadSvg(name("svg"), sketchDrawingSvg(design, { title: title(ctx) }));
  else if (format === "dxf") downloadDxf(name("dxf"), sketchDxf(design));
  else
    printHtml(
      drawingSheetHtml({ svg: sketchSheetSvg(design), kind: "Site sketch", project: ctx.project, room: ctx.room?.name, name: ctx.name, revision: ctx.revision, sheet: ctx.sheet }),
      name("pdf").replace(/\.pdf$/, ""),
    );
  logged("survey", ctx.roomId, format, "sketch");
}

/**
 * Download a flowmap's BOM. CSV follows the grouping on screen; the Excel
 * workbook has both, one sheet each.
 */
export function exportBom(format: "csv" | "xlsx", design: RoomDesign, lookup: ProductLookup, ctx: DrawingContext & { optionId: string; grouping: "area" | "product"; pricing?: Pricing }) {
  const bom = generateBom(design, lookup, ctx.pricing);
  const name = fileName([...base(ctx), "BOM"], format);
  if (format === "csv") downloadCsv(name, { name: "BOM", ...bomTable(bom, ctx.grouping) });
  else
    downloadXlsx(
      name,
      (ctx.grouping === "area" ? (["area", "product"] as const) : (["product", "area"] as const)).map((g) => ({
        name: g === "area" ? "By area" : "By product",
        ...bomTable(bom, g),
      })),
    );
  logged("option", ctx.optionId, format, "bom");
}

/** Tell the activity log (fails quietly: the file is already saved). */
export function logged(kind: ItemKind, id: string, format: string, what: string) {
  void api.exported(kind, id, format, what);
}
