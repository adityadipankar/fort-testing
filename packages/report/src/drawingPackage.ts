import {
  cableIdRanges,
  connectorOf,
  designLookup,
  deviceSchedule,
  partySchedule,
  siteSchedule,
  formatLength,
  packageCables,
  packagePart,
  partLabel,
  planOfPart,
  planWallOpenings,
  SHEET_SIZES,
  sheetNumber,
  SIGNAL_SYSTEMS,
  signalName,
  signalSystem,
  versionName,
  wallElevations,
  type CableRow,
  type DeviceObject,
  type PackageContent,
  type PackageFlowmap,
  type PackagePart,
  type PackagePartKind,
  type PackageVersionInfo,
  type ProductLookup,
  type RoomDesign,
  type SheetNote,
  type SignalSystem,
} from "@signal/core";
import { fontFamily, fontWeight, letterSpacing, palette, print, textStyle } from "@signal/tokens";
import { closeUpSheets } from "./closeUp";
import { elevationSheets } from "./elevation";
import { packageCloseUps, packageWalls } from "./elevationMarks";
import { flowSheetSvg, LEGEND_ROWS, sheetDrawingArea, sheetPage, sheetsDocument, sheetsHead, type DrawingSheetInput, type SheetLegend } from "./export";
import { floorPlanSvg, isClean, planSheet } from "./floorPlan";
import { flowSize, type FlowBundling } from "./flow";
import { rackSvg } from "./rack";
import { COVER_VIEW_NOTE, coverAsk, coverViewSvg } from "./coverView";
import { packageRoomView } from "./roomView";
import { formatDate, paginate } from "./report";
import { esc } from "./svg";

/*
 * A drawing package as printable sheets: a cover with the sheet index and the
 * named versions, then each part's sheets in order, all in the frame and title block
 * of the single drawing sheets (export.ts).
 */

const P = palette.print;

export interface PackageRenderInput {
  content: PackageContent;
  name: string;
  /** Every named version up to this one, oldest first. The last names the revision. */
  issues: PackageVersionInfo[];
  /** Drawn from the flowmaps as they are now, which have changed since the last version (Aditya, 2026-12-26: there are no drafts, the package is always the current one). */
  draft: boolean;
  logoUrl?: string | null;
  locale?: string;
  /** While it is live: when it last changed, for the title block. */
  date?: string;
  /** Show the floor plan sheets that still wait for a plan, for someone who can add it. They never print. An added page always does, empty or not. */
  waiting?: boolean;
  /** For the team in the app: while the cover can't have its picture, say why in its place. It never prints. */
  team?: boolean;
  /** Links to the stored floor plans, by key. */
  plans?: Record<string, string>;
}

/** One sheet of the drawn package. */
export interface PackageSheet {
  /** The part it belongs to; null for the cover. */
  blockId: string | null;
  kind: "cover" | PackagePartKind;
  /** "AV-301". */
  number: string;
  /** "Elevation · Front wall". */
  title: string;
  room: string;
  /** For the page list. */
  label: string;
  /** The room it is listed under, and what it is called there. */
  heading?: { id: string; name: string };
  short?: string;
  html: string;
  /** What is drawn, without the title block: two packages can be compared by it. */
  drawing: string;
  /** It asks for its floor plan, and has no number until it has one. */
  waiting?: boolean;
}

export interface PackageRender {
  html: string;
  head: string;
  pages: PackageSheet[];
  /** Parts with nothing to draw yet, such as the racks of a flowmap that has none. They take no sheet. */
  empty: PackagePart[];
  widthMm: number;
  heightMm: number;
}

const none: ProductLookup = () => undefined;

type Drawn = Pick<DrawingSheetInput, "svg" | "kind" | "name" | "scale" | "legend" | "full" | "text"> & {
  /** What this sheet holds of a part spread over several, for the page list: "Audio". */
  part?: string;
  /** The stored drawing it shows. `svg` names it by its key, since its link changes by the hour. */
  file?: string;
};

/** The smallest a flow drawing prints, in mm per drawing unit, before it is split: product names (7 units) at about 3.5 pt. */
const FLOW_MIN_MM = 0.17;

/** The sheets of one part, without their numbers. `ctx` is what takes space on every sheet. */
function drawPart(part: PackagePart, f: PackageFlowmap, content: PackageContent, ctx: Pick<DrawingSheetInput, "paper" | "revisions">): Drawn[] {
  const { design } = f;
  const { unit, paper } = content.doc;
  switch (part.kind) {
    case "floor":
    case "page":
    case "ceiling": {
      const plan = planOfPart(content.doc, part);
      if (!plan) return [];
      const { space, below, legend, devices, frame, marks } = planSheet(plan, part.optionId, content, part.kind);
      // Without anything on its ceiling, a room has no use for a drawing of it.
      if (part.kind === "ceiling" && !devices?.items.length) return [];
      return [{ svg: floorPlanSvg(plan, space, unit, plan.key, devices?.placed, content, below, part.kind === "ceiling" ? "ceiling" : "floor", marks), kind: partLabel(part), name: "", scale: frame.scaleLabel, legend, full: content.fills, file: isClean(plan) ? undefined : plan.key }];
    }
    case "view": {
      const svg = packageRoomView(content, part, sheetDrawingArea({ paper, full: content.fills }));
      return svg ? [{ svg, kind: partLabel(part), name: "", scale: "Not to scale", full: content.fills }] : [];
    }
    case "elevations":
      return [...elevationSheets({ ...ctx, walls: packageWalls(design, content, part.optionId), unit, name: f.name, dims: part.dims }), ...closeUpSheets({ ...ctx, closeUps: packageCloseUps(design, content, part), unit })];
    case "flowmap": {
      if (!design.objects.length) return [];
      // Installers pull from this sheet, so no cable hides in a bundle: each has its own line and number.
      const cables = packageCables(design, content);
      const scheduled = content.doc.parts.some((p) => p.kind === "cables" && p.optionId === part.optionId);
      const lookup = designLookup(design);
      const connector: FlowBundling["connector"] = content.connectors ? (o, port) => connectorOf(port, o.productId ? lookup(o.productId) : undefined, content.deviceTypes) : undefined;
      const sheet = (shown: RoomDesign, rows: CableRow[], what?: string): Drawn & { mmPerUnit: number } => {
        const legend = rows.length ? cableLegend(rows, paper, scheduled) : undefined;
        const numbers = new Map(rows.map((c) => [c.connectionId, c.id]));
        const area = sheetDrawingArea({ paper, legend });
        const drawn = flowSize(shown, none, area.width / area.height, { bundle: false, numbers, connector });
        return {
          svg: flowSheetSvg(shown, none, paper, { bundle: false, numbers, connector }, legend),
          kind: "Signal flow",
          name: what ? `${f.name} · ${what}` : f.name,
          part: what,
          legend,
          mmPerUnit: Math.min(area.width / drawn.w, area.height / drawn.h),
        };
      };
      const whole = sheet(design, cables);
      if (whole.mmPerUnit >= FLOW_MIN_MM) return [whole];
      // Too much for one sheet: one for each system, then whatever has no cable yet, so nothing goes missing.
      const systems = SIGNAL_SYSTEMS.flatMap((system) => {
        const rows = cables.filter((c) => signalSystem(c.signal) === system);
        return rows.length ? [sheet(onlySystem(design, rows, system), rows, system)] : [];
      });
      const loose = withoutCables(design);
      const split = [...systems, ...(loose ? [sheet(loose, [], "No cables yet")] : [])];
      return split.length > 1 ? split : [whole];
    }
    case "racks":
      return design.racks.length ? [{ svg: rackSvg(design, none), kind: "Rack layout", name: f.name }] : [];
    case "devices":
      return tables(
        [
          { label: "Tag", width: 9 },
          { label: "Device", width: 27 },
          { label: "Make and model", width: 27 },
          { label: "Qty", width: 6 },
          { label: "Location", width: 18 },
          { label: "Height AFF", width: 13 },
        ],
        deviceSchedule(design, none, content.deviceTypes).map((d) => [d.ref, d.name, d.product || "Not chosen", String(d.quantity), d.location, d.heightMm === undefined ? "—" : `${formatLength(d.heightMm, unit)}${d.usual ? " (usual)" : ""}`]),
        ctx,
      ).map((svg) => ({ svg, text: true, kind: "Device schedule", name: f.name }));
    case "parties":
      return tables(
        [
          { label: "Tag", width: 9 },
          { label: "Device", width: 24 },
          { label: "Make and model", width: 23 },
          { label: "Qty", width: 6 },
          { label: "Location", width: 14 },
          { label: "Supplied by", width: 12 },
          { label: "Installed by", width: 12 },
        ],
        partySchedule(design, none).map((d) => [d.ref, d.name, d.product || "Not chosen", String(d.quantity), d.location || "—", d.suppliedBy, d.installedBy]),
        ctx,
      ).map((svg) => ({ svg, text: true, kind: "Supply and install", name: f.name }));
    case "site": {
      const rows = siteSchedule(design, none, content.deviceTypes);
      const sum = (of: (r: (typeof rows)[number]) => number) => String(rows.reduce((n, r) => n + of(r), 0));
      const count = (n: number) => (n ? String(n) : "—");
      return tables(
        [
          { label: "Tag", width: 8 },
          { label: "Device", width: 23 },
          { label: "Qty", width: 5 },
          { label: "Location", width: 13 },
          { label: "Height AFF", width: 9 },
          { label: "Power outlets", width: 8 },
          { label: "Data points", width: 7 },
          { label: "Box or plate", width: 11 },
          { label: "Wall backing", width: 7 },
          { label: "Based on", width: 9 },
        ],
        rows.length
          ? [
              ...rows.map((r) => [
                r.ref,
                r.name,
                String(r.quantity),
                r.location || "—",
                r.heightMm === undefined ? "—" : formatLength(r.heightMm, unit),
                count(r.outlets),
                count(r.data),
                r.plate || "—",
                r.backing ? "Yes" : "—",
                r.usual ? "Usual for type" : "Set for device",
              ]),
              ["Total", "", "", "", "", sum((r) => r.outlets), sum((r) => r.data), "", "", ""],
            ]
          : [],
        ctx,
      ).map((svg) => ({ svg, text: true, kind: "Site requirements", name: f.name }));
    }
    case "cables": {
      const ends = content.connectors ? [{ label: "Connector", width: 9 }] : [];
      const end = (e: CableRow["from"]) => [`${e.ref} ${e.device}`, e.port, ...(content.connectors ? [e.connector || "—"] : [])];
      return tables(
        [
          { label: "Cable", width: 8 },
          { label: "From", width: content.connectors ? 17 : 20 },
          { label: "Port", width: 10 },
          ...ends,
          { label: "To", width: content.connectors ? 17 : 20 },
          { label: "Port", width: 10 },
          ...ends,
          { label: "Signal", width: 9 },
          { label: "Cable type", width: 15 },
          { label: "Length", width: 8 },
        ],
        packageCables(design, content).map((c) => [
          c.id,
          ...end(c.from),
          ...end(c.to),
          signalName(c.signal),
          c.cableType || "Not chosen",
          c.lengthM === undefined ? "—" : `${Number(c.lengthM.toFixed(1))} m`,
        ]),
        ctx,
      ).map((svg) => ({ svg, text: true, kind: "Cable schedule", name: f.name }));
    }
  }
}

// ---------------------------------------------------------------------------
// A large room's flow, split
// ---------------------------------------------------------------------------

/** One system's cables, the devices they join and those devices' ports for it. A rack keeps all it holds, so no unit looks free. */
function onlySystem(design: RoomDesign, rows: CableRow[], system: SignalSystem): RoomDesign {
  const ids = new Set(rows.map((r) => r.connectionId));
  const connections = design.connections.filter((c) => ids.has(c.id));
  const ends = connections.flatMap((c) => [c.from, c.to]);
  const joined = new Set(ends.map((e) => e.objectId));
  const used = new Set(ends.map((e) => `${e.objectId}~${e.portId}`));
  const shown = keepDevices(design, (o) => joined.has(o.id));
  return { ...shown, connections, objects: shown.objects.map((o) => ({ ...o, ports: o.ports.filter((p) => used.has(`${o.id}~${p.id}`) || signalSystem(p.signal) === system) })) };
}

/** The devices no cable reaches, or null when there are none. */
function withoutCables(design: RoomDesign): RoomDesign | null {
  const joined = new Set(design.connections.flatMap((c) => [c.from.objectId, c.to.objectId]));
  if (design.objects.every((o) => joined.has(o.id))) return null;
  return { ...keepDevices(design, (o) => !joined.has(o.id)), connections: [] };
}

function keepDevices(design: RoomDesign, keep: (o: DeviceObject) => boolean): RoomDesign {
  const kept = design.objects.filter(keep);
  const racks = new Set(kept.flatMap((o) => (o.placement.kind === "rack" ? [o.placement.rackId] : [])));
  const areas = new Set(kept.flatMap((o) => (o.placement.kind === "area" ? [o.placement.areaId] : [])));
  return {
    ...design,
    areas: design.areas.filter((a) => areas.has(a.id)),
    racks: design.racks.filter((r) => racks.has(r.id)),
    objects: design.objects.filter((o) => keep(o) || (o.placement.kind === "rack" && racks.has(o.placement.rackId))),
  };
}

// ---------------------------------------------------------------------------
// Cable legend
// ---------------------------------------------------------------------------

const LEGEND_WIDTHS = [16, 28, 8, 48];

/** What the cable numbers on a flow sheet stand for: every number, under its signal and cable type. */
function cableLegend(cables: CableRow[], paper: DrawingSheetInput["paper"], scheduled: boolean): SheetLegend {
  const kinds = new Map<string, { signal: string; type: string; ids: string[] }>();
  for (const c of cables) {
    const kind = { signal: signalName(c.signal), type: c.cableType || c.label || "Not chosen", ids: [] };
    const key = `${kind.signal}|${kind.type}`;
    if (!kinds.has(key)) kinds.set(key, kind);
    kinds.get(key)!.ids.push(c.id);
  }
  const list = [...kinds.values()].sort((a, b) => a.signal.localeCompare(b.signal) || a.type.localeCompare(b.type));
  // A long list of numbers goes on in the next row; rows in two columns are half as wide.
  const rowsAt = (cols: number) => {
    const widthMm = ((sheetDrawingArea({ paper }).width / cols) * LEGEND_WIDTHS[3]!) / 100 - 2 * print.space[5];
    const max = Math.floor(widthMm / (print.type.caption * PT_MM * 0.62));
    return list.flatMap((k) => wrapList(cableIdRanges(k.ids, Infinity), max).map((ids, i) => (i ? ["", "", "", ids] : [k.signal, k.type, String(k.ids.length), ids])));
  };
  const wide = rowsAt(1);
  return {
    head: ["Signal", "Cable type", "Qty", "Cables"],
    rows: wide.length > LEGEND_ROWS ? rowsAt(2) : wide,
    widths: LEGEND_WIDTHS,
    note: [cables.some((c) => !c.productId) && "Dashed: cable not chosen yet.", scheduled && "Both ends of every cable are in the cable schedule."].filter(Boolean).join(" ") || undefined,
  };
}

/** "a, b, c" over as many lines as it takes to keep each within `max` characters. */
function wrapList(text: string, max: number): string[] {
  const lines: string[] = [];
  for (const item of text.split(", ")) {
    const last = lines[lines.length - 1];
    if (last !== undefined && last.length + item.length + 3 <= max) lines[lines.length - 1] = `${last}, ${item}`;
    else lines.push(item);
  }
  return lines.map((l, i) => (i < lines.length - 1 ? `${l},` : l));
}

// ---------------------------------------------------------------------------
// Tables
// ---------------------------------------------------------------------------

const PT_MM = 25.4 / 72;
const LINE_MM = print.type.body * PT_MM * print.line.normal;
const PAD_MM = print.space[2];
const HEAD_MM = 8;
/** A letter's usual width, on the generous side so a row never needs more lines than it is given. */
const CHAR_MM = print.type.body * PT_MM * 0.6;

/** How many lines a cell takes, breaking only between words, as the browser does. */
function linesOf(text: string, widthMm: number): number {
  const max = Math.max(1, Math.floor((widthMm - 2 * PAD_MM) / CHAR_MM));
  let lines = 1;
  let used = 0;
  for (const word of text.split(/\s+/)) {
    if (used && used + 1 + word.length > max) (lines++, (used = 0));
    // A word longer than the cell is broken across lines.
    used += (used ? 1 : 0) + word.length;
    while (used > max) (lines++, (used -= max));
  }
  return lines;
}

/** A schedule as tables, each filling a sheet. No rows, no sheets. */
function tables(cols: { label: string; width: number }[], rows: string[][], ctx: Pick<DrawingSheetInput, "paper" | "revisions">): string[] {
  if (!rows.length) return [];
  const area = sheetDrawingArea(ctx);
  const total = cols.reduce((s, c) => s + c.width, 0);
  const height = (r: string[]) => Math.max(...r.map((v, i) => linesOf(v, (cols[i]!.width / total) * area.width))) * LINE_MM + 2 * PAD_MM;
  const room = area.height - HEAD_MM;
  const head = `<colgroup>${cols.map((c) => `<col style="width:${((c.width / total) * 100).toFixed(2)}%">`).join("")}</colgroup><tr>${cols.map((c) => `<th>${esc(c.label)}</th>`).join("")}</tr>`;
  return paginate(rows, height, room, room).map((page) => `<table class="sched">${head}${page.map((r) => `<tr>${r.map((v) => `<td>${esc(v)}</td>`).join("")}</tr>`).join("")}</table>`);
}

// ---------------------------------------------------------------------------
// Cover and index
// ---------------------------------------------------------------------------

const INDEX_ROW_MM = 6;
/** The title block's height, as on every sheet. */
const TITLE_MM = 19;
/** Light behind the room on the cover, so that its glass stands out. */
const COVER_BACK = `linear-gradient(0deg, ${palette.neutral[150]} 0%, ${palette.neutral[75]} 55%, ${palette.neutral[0]} 100%)`;
/** The list beside the 3D view: the room under the name of each drawing, in a fifth of the cover (Aditya, 2026-12-26). */
const SLIM_ROW_MM = 10;
/** On small paper the names still need this much. */
const SLIM_MIN_MM = 60;
const SLIM_NUMBER_MM = 16;
/** Under its room's name a sheet takes one line, and the name has some air above it. */
const HEADED_ROW_MM = 7;
const ROOM_ROW_MM = 11;
type IndexRow = Pick<PackageSheet, "number" | "title" | "room" | "heading">;

/** What a link to a sheet goes by. */
const sheetId = (number: string) => `sheet-${number}`;
/** Each row leads to its sheet, on the screen and in the PDF (Aditya, 2026-12-26). The keyboard stops once a row. */
const indexCell = (r: IndexRow, text: string, stop = false) => `<td>${text ? `<a href="#${esc(sheetId(r.number))}"${stop ? "" : ' tabindex="-1"'}>${esc(text)}</a>` : ""}</td>`;
const indexTable = (rows: IndexRow[]) =>
  `<table class="index"><tr><th>Sheet</th><th>Drawing</th><th>Room</th></tr>${rows.map((r) => `<tr data-to="${esc(sheetId(r.number))}">${indexCell(r, r.number, true)}${indexCell(r, r.title)}${indexCell(r, r.room)}</tr>`).join("")}</table>`;
/** In two columns, with the room below the drawing. */
const slimIndex = (rows: IndexRow[]) =>
  `<table class="index slim"><tr><th>Sheet</th><th>Drawing</th></tr>${rows
    .map((r) => `<tr data-to="${esc(sheetId(r.number))}">${indexCell(r, r.number, true)}<td><a href="#${esc(sheetId(r.number))}" tabindex="-1">${esc(r.title)}${r.room ? `<small>${esc(r.room)}</small>` : ""}</a></td></tr>`)
    .join("")}</table>`;

/** Whether a row starts a room: on every sheet of the index, so that one that runs on says again whose sheets these are. */
const startsRoom = (rows: readonly IndexRow[], i: number) => !!rows[i]!.heading && rows[i]!.heading!.id !== rows[i - 1]?.heading?.id;
/** With each room's sheets under its name (Aditya, 2026-12-26). */
const headedIndex = (rows: readonly IndexRow[], slim: boolean) =>
  `<table class="index headed${slim ? " slim" : ""}"><tr><th>Sheet</th><th>Drawing</th></tr>${rows
    .map((r, i) => `${startsRoom(rows, i) ? `<tr class="room"><th colspan="2">${esc(r.room)}</th></tr>` : ""}<tr data-to="${esc(sheetId(r.number))}">${indexCell(r, r.number, true)}${indexCell(r, r.title)}</tr>`)
    .join("")}</table>`;
/** The rows on each sheet of that index, the cover first. */
function headedPages(rows: readonly IndexRow[], heightMm: number): IndexRow[][] {
  const pages: IndexRow[][] = [];
  let left = 0;
  for (const r of rows) {
    const page = pages.at(-1);
    const need = HEADED_ROW_MM + (r.heading && page?.at(-1)?.heading?.id !== r.heading.id ? ROOM_ROW_MM : 0);
    if (page && need <= left) {
      page.push(r);
      left -= need;
    } else {
      pages.push([r]);
      left = heightMm - INDEX_ROW_MM - HEADED_ROW_MM - (r.heading ? ROOM_ROW_MM : 0);
    }
  }
  return pages;
}

const versionsTable = (versions: PackageVersionInfo[], locale: string) =>
  `<table class="issues"><tr><th>Rev</th><th>Date</th><th>Version</th><th>Description</th><th>By</th></tr>${[...versions]
    .reverse()
    .slice(0, COVER_VERSIONS)
    .map((r) => `<tr><td>${esc(r.rev)}</td><td>${esc(formatDate(`${r.date}T12:00:00Z`, locale).date)}</td><td>${esc(versionName(r))}</td><td>${esc(r.description)}</td><td>${esc(r.by)}</td></tr>`)
    .join("")}</table>`;
/** The newest versions the cover has room for. */
const COVER_VERSIONS = 8;

/**
 * An empty floor plan sheet stays an empty sheet, with one quiet line on it
 * (Aditya, 2026-12-24): the whole of it takes the file. Only ever on screen. It
 * is the app speaking, not the document, so it is set like the rest of the
 * app, over a faint neutral fill (Aditya, 2026-12-25): the app brings the
 * typeface along, and `--ui-zoom` keeps the line at its size on the screen
 * however small the page is shown.
 */
const planDrop = (what: string) =>
  `<div class="plan-drop"><p>Drag and drop ${esc(what)} here, or <button type="button" aria-label="Upload ${esc(what)}">upload it</button><br/>PDF, DWG, DXF, PNG, JPG or WebP</p></div>`;

/** The notes on one of a part's `sheets`. One from a sheet that is no longer there is on the last. */
const notesOn = (notes: readonly SheetNote[] | undefined, page: number, sheets: number) => (notes ?? []).filter((n) => Math.min(n.page, sheets - 1) === page);
const pct = (share: number) => `${+(share * 100).toFixed(3)}%`;
const notesHtml = (notes: readonly SheetNote[]) =>
  notes.map((n) => `<div class="note" data-note="${esc(n.id)}" style="left:${pct(n.x)};top:${pct(n.y)};width:${pct(n.width)}">${esc(n.text)}</div>`).join("");
/** As big on any paper as it is on A3, to be read on a screen and at arm's length. */
const noteSize = (widthMm: number) => `.note { font-size: ${+((print.type.subtitle * widthMm) / SHEET_SIZES.A3.widthMm).toFixed(2)}pt; }\n`;

const css = `
.note { position: absolute; z-index: 2; padding: ${print.space[3]}mm ${print.space[5]}mm; background: ${P.white}; border: ${print.rule}pt solid ${P.ink}; color: ${P.ink}; line-height: ${print.line.normal}; text-align: left; white-space: pre-wrap; overflow-wrap: anywhere; }
.plan-drop { height: 100%; display: flex; align-items: center; justify-content: center; padding: ${print.space[13]}mm; text-align: center; background: ${palette.neutral[75]}; }
.plan-drop p { margin: 0; color: ${palette.neutral[500]}; font-family: ${fontFamily.sans}; font-size: ${textStyle["body-sm"].size}px; line-height: ${textStyle["body-sm"].lineHeight}px; font-weight: ${fontWeight.regular}; letter-spacing: ${letterSpacing.ui}; zoom: var(--ui-zoom, 1); overflow-wrap: anywhere; }
@media print { .plan-drop { visibility: hidden; } }
/* Doors and windows draw in the plan's own ink; one being edited (.on, or .ghost while it moves or is added) is amber, violet, or blue for a gap (Aditya, 2026-12-25). */
.fp-found { color: ${P.ink}; }
.fp-found path { stroke: currentColor; fill: none; }
.fp-found .fp-found-band { fill: currentColor; fill-opacity: 0; stroke: none; }
.fp-found .fp-found-in { fill: currentColor; fill-opacity: 0; }
.fp-found .fp-found-one.on, .fp-found .fp-found-one.ghost { color: ${palette.azure[600]}; }
.fp-found .fp-found-one.on[data-kind=door], .fp-found .fp-found-one.ghost[data-kind=door] { color: ${palette.warning[600]}; }
.fp-found .fp-found-one.on[data-kind=window], .fp-found .fp-found-one.ghost[data-kind=window] { color: ${palette.violet[700]}; }
.fp-found .fp-found-one.on .fp-found-band, .fp-found .fp-found-one.ghost .fp-found-band { fill-opacity: 0.3; }
.fp-found .fp-found-one.on .fp-found-in, .fp-found .fp-found-one.ghost .fp-found-in { fill-opacity: 0.18; }
.plan-drop button { padding: 0; border: 0; background: none; color: inherit; font: inherit; text-decoration: underline; text-underline-offset: 0.2em; cursor: pointer; }
.sched { width: 100%; border-collapse: collapse; table-layout: fixed; font-size: ${print.type.body}pt; line-height: ${print.line.normal}; }
.sched th, .sched td { padding: ${PAD_MM}mm; border-bottom: ${print.rule}pt solid ${P.line}; text-align: left; vertical-align: top; overflow-wrap: anywhere; }
.sched th, .index th, .issues th { color: ${P.grey}; font-size: ${print.type.caption}pt; font-weight: ${fontWeight.regular}; text-transform: uppercase; letter-spacing: ${print.tracking.caps}; }
.sched th { height: ${HEAD_MM}mm; vertical-align: middle; border-bottom-color: ${P.ink}; }
.cover-sheet { height: 100%; display: grid; grid-template-columns: 2fr 3fr; column-gap: ${print.space[13]}mm; text-align: left; }
.cover-sheet .about { display: flex; flex-direction: column; min-width: 0; }
.cover-sheet .logo { height: ${print.space[13]}mm; }
.cover-sheet .logo img { display: block; max-width: 70%; height: 100%; object-fit: contain; object-position: left center; }
.cover-sheet .logo span { font-size: ${print.type.title}pt; }
.cover-sheet h1 { margin: auto 0 0; font-size: ${print.type.display}pt; line-height: ${print.line.title}; letter-spacing: ${print.tracking.display}; font-weight: ${fontWeight.regular}; overflow-wrap: anywhere; }
.cover-sheet .view { flex: 1 1 0; min-height: 0; margin: ${print.space[6]}mm 0 0; }
.cover-sheet .view-note { margin: ${print.space[3]}mm 0 ${print.space[8]}mm; color: ${P.grey}; font-size: ${print.type.caption}pt; }
.cover-sheet .view.ask { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: ${print.space[8]}mm; }
.cover-sheet .view.ask svg { flex: 0 1 auto; min-height: 0; width: 60%; height: auto; }
.cover-sheet .view.ask + .foot { margin-top: ${print.space[8]}mm; }
.cover-sheet .view.ask p { margin: 0; color: ${P.grey}; font-size: ${print.type.lead}pt; text-align: center; }
.cover-sheet .view svg { display: block; width: 100%; height: 100%; }
.cover-sheet .what { margin: ${print.space[5]}mm 0 0; font-size: ${print.type.subtitle}pt; color: ${P.grey}; }
.cover-sheet dl { display: grid; grid-template-columns: max-content 1fr; gap: ${print.space[2]}mm ${print.space[8]}mm; margin: ${print.space[13]}mm 0 0; font-size: ${print.type.emphasis}pt; }
.cover-sheet dt { color: ${P.grey}; }
.cover-sheet dd { margin: 0; overflow-wrap: anywhere; }
.cover-sheet .lists { display: flex; flex-direction: column; justify-content: space-between; min-width: 0; }
.cover-sheet.wide { grid-template-columns: minmax(0, 1fr) max(20%, ${SLIM_MIN_MM}mm); grid-template-rows: 100%; column-gap: ${print.space[8]}mm; }
/* Behind the glass case, down to the title block (Aditya, 2026-12-26). Solid colors, which print as they are. */
.frame:has(.cover-sheet.lit) { background: ${COVER_BACK} no-repeat 0 0 / 100% calc(100% - ${TITLE_MM}mm); }
.cover-sheet.wide .foot { display: flex; align-items: flex-end; justify-content: space-between; gap: ${print.space[13]}mm; margin: auto 0 0; }
.cover-sheet.wide .view-note + .foot { margin-top: 0; }
.cover-sheet.wide .foot > div { min-width: 0; }
.cover-sheet.wide dl { flex: none; max-width: 50%; margin: 0; }
.cover-sheet.wide .issues { margin: ${print.space[8]}mm 0 0; }
.index, .issues { width: 100%; border-collapse: collapse; table-layout: fixed; font-size: ${print.type.body}pt; }
.index th, .index td, .issues th, .issues td { height: ${INDEX_ROW_MM}mm; padding: 0 ${PAD_MM}mm; border-bottom: ${print.rule}pt solid ${P.line}; text-align: left; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.index tr:first-child th, .issues tr:first-child th { border-bottom-color: ${P.ink}; }
.index a { display: block; margin: 0 -${PAD_MM}mm; padding: 0 ${PAD_MM}mm; line-height: ${INDEX_ROW_MM}mm; overflow: hidden; text-overflow: ellipsis; color: inherit; text-decoration: none; }
@media screen { .index tr[data-to] { cursor: pointer; } .index tr[data-to]:hover, .index tr[data-to]:focus-within { background: ${palette.neutral[100]}; } .lit .index tr[data-to]:hover, .lit .index tr[data-to]:focus-within { background: color-mix(in srgb, ${P.ink} 6%, transparent); } }
.index th:first-child { width: 14%; }
.index th:nth-child(2) { width: 52%; }
.index.slim td { height: auto; vertical-align: top; }
.index.slim a { height: calc(${SLIM_ROW_MM}mm - ${print.rule}pt); box-sizing: border-box; padding-top: ${print.space[2]}mm; line-height: ${print.line.snug}; }
.index.slim small { display: block; overflow: hidden; text-overflow: ellipsis; color: ${P.grey}; font-size: ${print.type.caption}pt; }
.index.slim th:first-child { width: ${SLIM_NUMBER_MM}mm; }
.index.slim th:nth-child(2) { width: auto; }
.index.headed td { height: auto; vertical-align: top; }
.index.headed a { height: calc(${HEADED_ROW_MM}mm - ${print.rule}pt); padding-top: 0; line-height: calc(${HEADED_ROW_MM}mm - ${print.rule}pt); }
.index.headed .room th { height: ${ROOM_ROW_MM}mm; box-sizing: border-box; padding-bottom: ${print.space[2]}mm; vertical-align: bottom; border-bottom-color: ${P.ink}; color: ${P.ink}; font-size: ${print.type.body}pt; font-weight: ${fontWeight.medium}; line-height: ${print.line.snug}; text-transform: none; letter-spacing: normal; }
.index.headed:not(.slim) th:nth-child(2) { width: auto; }
.issues th:first-child { width: 8%; }
.issues th:nth-child(2) { width: 17%; }
.issues th:nth-child(3) { width: 20%; }
.issues th:last-child { width: 18%; }
`;

// ---------------------------------------------------------------------------

export function renderPackage(input: PackageRenderInput): PackageRender {
  const { content, issues: versions, draft: live, locale = "en-US" } = input;
  const { doc, project } = content;
  const last = versions[versions.length - 1];
  const size = SHEET_SIZES[doc.paper];
  const revision = !last ? "—" : live ? `After ${last.rev}` : last.rev;
  const base = {
    paper: doc.paper,
    project: project.name,
    status: live || !last ? undefined : versionName(last),
    revision,
    date: live || !last ? input.date : `${last.date}T12:00:00Z`,
    locale,
  };

  const count = new Map<number, number>();
  const sheets: PackageSheet[] = [];
  const empty: PackagePart[] = [];
  // A small plan leads to its room's floor plan (Aditya, 2026-12-26), which can come later in the package, so pages are made once all have a number.
  const planOf = new Map<string, string>();
  const make: (() => void)[] = [];
  const headed = !!content.roomHeadings;
  const roomOf = (p: PackagePart) => content.flowmaps[p.optionId]?.roomId ?? content.flowmaps[p.optionId]?.roomName;
  // A room has one heading, also in a package last saved before its rooms were kept together.
  const rooms = [...new Set(doc.parts.map(roomOf))];
  for (const part of headed ? rooms.flatMap((r) => doc.parts.filter((p) => roomOf(p) === r)) : doc.parts) {
    const f = content.flowmaps[part.optionId];
    if (!f) continue;
    const under = headed ? { heading: { id: f.roomId ?? f.roomName, name: f.roomName } } : {};
    if (part.kind === "floor" && !part.plan) {
      if (!input.waiting) continue;
      const room = f.roomCode ? `${f.roomName} (${f.roomCode})` : f.roomName;
      sheets.push({ blockId: part.id, kind: "floor", number: "", title: "Floor plan", room, label: `Floor plan · ${f.roomName}`, ...under, ...(headed ? { short: "Floor plan" } : {}), html: sheetPage({ ...base, svg: planDrop(`the ${f.roomName} floor plan`), text: true, full: true, kind: "Floor plan", name: "", room, over: notesHtml(notesOn(part.notes, 0, 1)) }, part.id), drawing: "", waiting: true });
      continue;
    }
    // An added page is a sheet of its own from the start, with room to draw on when it is printed.
    const drawn = part.kind === "page" && !part.plan ? [{ svg: input.waiting ? planDrop("a drawing") : "", text: true, full: true, kind: partLabel(part), name: "" }] : drawPart(part, f, content, { paper: doc.paper });
    if (!drawn.length) empty.push(part);
    drawn.forEach((d, i) => {
      const { hundred } = packagePart(part.kind);
      const n = (count.get(hundred) ?? 0) + 1;
      count.set(hundred, n);
      const number = sheetNumber(hundred, n);
      const room = f.roomCode ? `${f.roomName} (${f.roomCode})` : f.roomName;
      // A schedule that runs over says which of its sheets this is.
      const name = d.text && drawn.length > 1 ? `${d.name} (${i + 1} of ${drawn.length})` : d.name;
      const title = [d.kind, name].filter(Boolean).join(" · ");
      const over = notesHtml(notesOn(part.notes, i, drawn.length));
      if (part.kind === "floor" && !planOf.has(part.optionId)) planOf.set(part.optionId, sheetId(number));
      const short = d.kind === "Close-up" ? `${d.kind} ${d.name}` : part.kind === "elevations" ? d.name.replace(/ \(.*\)$/, "") : [partLabel(part), d.part?.toLowerCase()].filter(Boolean).join(", ");
      const sheet: PackageSheet = {
        blockId: part.id,
        kind: part.kind,
        number,
        title,
        room,
        label: `${short} · ${f.roomName}`,
        ...under,
        ...(headed ? { short } : {}),
        html: "",
        drawing: [f.roomName, d.kind, d.name, d.scale ?? "", d.legend ? JSON.stringify(d.legend) : "", part.kind === "page" && !part.plan ? "" : d.svg, ...(over ? [over] : [])].join("\n"),
      };
      sheets.push(sheet);
      make.push(() => {
        sheet.html = sheetPage({ ...base, ...d, svg: d.file ? d.svg.replace(`href="${esc(d.file)}"`, () => `href="${esc(input.plans?.[d.file!] ?? "")}"`) : d.svg, name, room, sheet: number, over, planTo: planOf.get(part.optionId) }, part.id, sheetId(number));
      });
    });
  }
  for (const run of make) run();

  // The cover keeps room for the versions; an index that doesn't fit runs on to sheets of its own.
  const area = sheetDrawingArea({ paper: doc.paper });
  const versionRows = Math.min(versions.length, COVER_VERSIONS);
  const versionsMm = versionRows ? (versionRows + 1) * INDEX_ROW_MM + print.space[10] : 0;
  // With a 3D view the list has the full height, and the versions are under the project's name.
  const wide = !!content.coverViews;
  const first = Math.max(1, wide ? Math.floor((area.height - INDEX_ROW_MM) / SLIM_ROW_MM) : Math.floor((area.height - versionsMm) / INDEX_ROW_MM) - 1);
  const rest = Math.max(1, Math.floor(area.height / INDEX_ROW_MM) - 1);
  // The cover sheets are in the index too, and how many there are depends on its length.
  let covers = 1;
  const drawn = sheets.filter((s) => !s.waiting);
  const listing = (): IndexRow[] => [
    ...Array.from({ length: covers }, (_, i) => ({ number: sheetNumber(0, i + 1), title: i ? "Sheet index, continued" : "Cover and sheet index", room: "" })),
    ...drawn,
  ];
  if (headed) while (headedPages(listing(), area.height).length > covers) covers++;
  else while (drawn.length + covers > first + (covers - 1) * rest) covers++;
  const all = listing();
  const lists = headed ? headedPages(all, area.height) : Array.from({ length: covers }, (_, i) => (i ? all.slice(first + (i - 1) * rest, first + i * rest) : all.slice(0, first)));
  const about = [
    ["Client", project.client],
    ["Site", project.site],
    ["Prepared by", content.companyName],
  ].filter(([, v]) => v);
  const logo = `<div class="logo">${input.logoUrl ? `<img src="${esc(input.logoUrl)}" alt="">` : `<span>${esc(content.companyName)}</span>`}</div>`;
  const heading = `<h1>${esc(doc.title || project.name)}</h1><p class="what">${esc(["Drawing package", base.status].filter(Boolean).join(" · "))}</p>`;
  const facts = `<dl>${about.map(([k, v]) => `<dt>${esc(k!)}</dt><dd>${esc(v!)}</dd>`).join("")}</dl>`;
  const saved = versionRows ? versionsTable(versions, locale) : "";
  const listed = lists[0]!;
  const cover = (ask = "") => {
    if (!wide) return `<div class="cover-sheet"><div class="about">${logo}${heading}${facts}</div><div class="lists">${indexTable(listed)}${saved}</div></div>`;
    const view = coverViewSvg(content, { width: area.width - Math.max(area.width / 5, SLIM_MIN_MM) - print.space[8], height: area.height - versionsMm });
    return `<div class="cover-sheet wide${view ? " lit" : ""}"><div class="about">${logo}${view ? `<div class="view">${view}</div><p class="view-note">${COVER_VIEW_NOTE}</p>` : ask}<div class="foot"><div>${heading}</div>${facts}</div>${saved}</div><div class="lists">${headed ? headedIndex(listed, true) : slimIndex(listed)}</div></div>`;
  };
  // What the picture on the cover still needs is only for the team, and never printed.
  const ask = input.team ? coverAsk(content, !!input.waiting) : "";
  let printed = "";
  const coverSheets = Array.from({ length: covers }, (_, i): PackageSheet => {
    const { number, title } = all[i]!;
    const rows = lists[i] ?? [];
    const body = i ? (headed ? headedIndex(rows, false) : indexTable(rows)) : cover();
    const page = (svg: string) => sheetPage({ ...base, svg, text: true, kind: "", name: title, sheet: number, over: notesHtml(notesOn(doc.notes, i, covers)) }, undefined, sheetId(number));
    if (!i) printed = page(body);
    return { blockId: null, kind: "cover", number, title, room: "", label: i ? "Index" : "Cover", html: i || !ask ? page(body) : page(cover(ask)), drawing: body };
  });

  const pages = [...coverSheets, ...sheets];
  const head = `${sheetsHead(doc.paper)}<style>${css}${noteSize(size.widthMm)}</style>`;
  const title = [project.name, input.name, last && !live ? `Rev ${last.rev}` : ""].filter(Boolean).join(" ");
  return { html: sheetsDocument(head, [printed, ...[...coverSheets.slice(1), ...drawn].map((p) => p.html)], title), head, pages, empty, widthMm: size.widthMm, heightMm: size.heightMm };
}

/** The numbers of the sheets in `now` that aren't in `then`, or are drawn differently. The cover follows from the rest, so it doesn't count. */
export function changedSheets(then: PackageRender, now: PackageRender): { changed: string[]; removed: string[] } {
  const was = new Map(then.pages.filter((p) => p.kind !== "cover" && !p.waiting).map((p) => [p.number, p.drawing]));
  const is = now.pages.filter((p) => p.kind !== "cover" && !p.waiting);
  const numbers = new Set(is.map((p) => p.number));
  return { changed: is.filter((p) => was.get(p.number) !== p.drawing).map((p) => p.number), removed: [...was.keys()].filter((n) => !numbers.has(n)) };
}
