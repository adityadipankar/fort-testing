import { formatLength, formatSize, fromNearestCorner, HELD_MM, type CloseUp, type ElevationDevice, type ElevationOpening, type LengthUnit, type SheetDim, type WallElevation } from "@signal/core";
import { fontFamily, palette } from "@signal/tokens";
import { drawCloseUps } from "./closeUp";
import { dimsSvg, wallDims } from "./dims";
import { Dxf, type DrawingPen } from "./dxf";
import { drawingSheetsHtml, sheetDrawingArea, type DrawingSheetInput, type SheetLegend } from "./export";
import type { SheetWall } from "./elevationMarks";
import { besideMiniPlan, miniPlanSvg } from "./miniPlan";
import { sheetScale } from "./scales";
import { esc } from "./svg";

/*
 * A wall elevation: the wall as someone facing it sees it, every device where
 * it goes, with its tag, its height from the floor and its distance from the
 * nearest corner. Drawn in millimetres of paper, so a sheet is to a real scale
 * ("1:25", "1/2" = 1'-0""). On screen the same drawing just fits its box.
 */

const P = palette.print;
const MONO = fontFamily.mono.replace(/"/g, "'");
const SANS = `'Report Sans', 'Merriweather Sans', Arial, sans-serif`;

export interface ElevationOptions {
  unit: LengthUnit;
  /** The space it is drawn in, in millimetres of paper. */
  width: number;
  height: number;
  /** To the largest standard scale that fits, named under the drawing. Otherwise it fills the space. */
  toScale?: boolean;
  /** Laid out like this whatever the wall holds, so the drawing stays put while a device is dragged on it. */
  frame?: ElevationFrame;
  /** The dimensions put on the room's walls by hand. Only this wall's are drawn. */
  dims?: readonly SheetDim[];
}

/** Where a wall lands on the paper, so a point on the drawing can be read back as a place on the wall. */
export interface ElevationFrame {
  /** The wall's left end and the floor, in millimetres of paper. */
  x: number;
  floor: number;
  /** Millimetres of paper for one on the wall. */
  scale: number;
  width: number;
  height: number;
  scaleLabel?: string;
}

const TEXT = 2.6;
const SMALL = 2.1;
const ROW = 5;
/** Room for heights on the left, the ceiling's on the right, and the ceiling line above. */
const LEFT = 21;
const RIGHT = 15;
const TOP = 6;
const SYMBOL = 2.6;

interface Span {
  from: number;
  to: number;
  label: string;
  row: number;
}

/** Distances from the nearest corner, each on the first row where it has room. */
function spans(wall: WallElevation, unit: LengthUnit, perMm: number): { list: Span[]; rows: number } {
  const seen = new Set<number>();
  const list: Span[] = [];
  const reach = (d: ElevationDevice) => fromNearestCorner(d.xMm, wall.lengthMm);
  for (const d of [...wall.devices].sort((a, b) => reach(a).mm - reach(b).mm)) {
    if (!d.xSet || seen.has(d.xMm) || reach(d).mm <= 0) continue;
    seen.add(d.xMm);
    const { corner, mm } = reach(d);
    const [from, to] = corner === "left" ? [0, d.xMm] : [d.xMm, wall.lengthMm];
    const label = formatLength(mm, unit);
    // The number may be wider than what it measures.
    const pad = Math.max(0, (label.length * SMALL * 0.62) / perMm - (to - from)) / 2;
    let row = 0;
    while (list.some((s) => s.row === row && s.from < to + pad && from - pad < s.to)) row++;
    list.push({ from, to, label, row });
  }
  return { list, rows: list.length ? Math.max(...list.map((s) => s.row)) + 1 : 0 };
}

/** The most rows of distances the drawing leaves room for: one a device at worst. */
const rowsAtMost = (wall: WallElevation) => new Set(wall.devices.filter((d) => d.xSet).map((d) => d.xMm)).size;
/** On screen there is always room for a few, so the wall keeps its size while the first distances are set. */
const rowsOnScreen = (wall: WallElevation, rows: number) => Math.max(rows, Math.min(3, wall.devices.length));
const footOf = (rows: number) => 3 + (rows + 1) * ROW + 5;

/** Where a wall is drawn. On a sheet it keeps clear of the small floor plan. */
export function elevationFrame(wall: SheetWall, opts: ElevationOptions): ElevationFrame {
  if (!opts.toScale) return frameIn(wall, opts);
  const top = topOf(wall);
  return besideMiniPlan(
    wall.mini,
    opts,
    (space) => frameIn(wall, { ...opts, ...space }),
    (f) => ({ left: f.x - LEFT, top: f.floor - top * f.scale - TOP }),
    (f, dx, dy) => ({ ...f, x: f.x + dx, floor: f.floor + dy, width: opts.width, height: opts.height }),
  );
}

/** The ceiling, or whatever sticks out above it. */
const topOf = (wall: WallElevation) => Math.max(wall.heightMm, ...wall.devices.map((d) => d.heightMm + (d.size?.h ?? 0) / 2));

function frameIn(wall: WallElevation, opts: ElevationOptions): ElevationFrame {
  const top = topOf(wall);
  const fit = (rows: number) => Math.min((opts.width - LEFT - RIGHT) / wall.lengthMm, (opts.height - TOP - footOf(rows)) / top);
  const used = spans(wall, opts.unit, fit(rowsAtMost(wall))).rows;
  const rows = opts.toScale ? used : rowsOnScreen(wall, used);
  let scale = fit(rows);
  let scaleLabel: string | undefined;
  if (opts.toScale) {
    const s = sheetScale(scale, opts.unit);
    scale = 1 / s.n;
    // A wall whose size nobody has given can't be measured off the sheet.
    scaleLabel = wall.length === "none" || !wall.heightKnown ? undefined : s.label;
  }
  const w = wall.lengthMm * scale;
  const h = top * scale;
  const block = TOP + h + footOf(rows);
  // A sheet centers it. On screen it stays put while a drag adds or drops a row of distances.
  const above = opts.toScale ? (opts.height - block) / 2 : 0;
  return { x: LEFT + (opts.width - LEFT - RIGHT - w) / 2, floor: above + TOP + h, scale, width: opts.width, height: opts.height, ...(scaleLabel ? { scaleLabel } : {}) };
}

/** How tall a drawing `width` wide has to be for its wall, up to `max`. */
export function elevationHeight(wall: WallElevation, width: number, max: number): number {
  const top = topOf(wall);
  return Math.min(max, Math.ceil(TOP + (top * (width - LEFT - RIGHT)) / wall.lengthMm + footOf(rowsOnScreen(wall, rowsAtMost(wall)))));
}

/** Labels one above another, each at least a line apart, as near to where they belong as that allows. */
function spread(at: number[], gap: number): number[] {
  const order = at.map((y, i) => ({ y, i })).sort((a, b) => b.y - a.y);
  const out = [...at];
  let last = Infinity;
  for (const { y, i } of order) out[i] = last = Math.min(y, last - gap);
  return out;
}

/** The heights to name, each once, with the way it was set. */
function levels(wall: WallElevation) {
  const by = new Map<number, number>();
  for (const d of wall.devices) if (d.height !== "none" && d.height !== "floor") by.set(d.heightMm, Math.min(by.get(d.heightMm) ?? Infinity, d.xMm));
  return [...by].map(([mm, xMm]) => ({ mm, xMm }));
}

/** Standing in the room rather than against the wall it is drawn on. */
const isOffWall = (d: ElevationDevice) => (d.awayMm ?? 0) > HELD_MM;

const tag = (d: ElevationDevice) => (d.quantity > 1 ? `${d.ref} ×${d.quantity}` : d.ref);

/** Whether a device's outline has room for its tag. Before every device had a size, a screen's always went in it. */
const holdsTag = (d: ElevationDevice, scale: number) => !!d.size && (d.typicalSize === undefined || (d.size.w * scale > tag(d).length * TEXT * 0.62 + 1 && d.size.h * scale > 2 * (TEXT + 2)));
/** Half of what a device takes up, in millimetres of paper. */
const reachOf = (d: ElevationDevice, scale: number) => (d.size ? { w: (d.size.w * scale) / 2, h: (d.size.h * scale) / 2 } : { w: SYMBOL, h: SYMBOL });
const keyOf = (d: ElevationDevice) => `${d.id}#${d.unit}`;

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}
const overlap = (a: Box, b: Box) => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));

/** Where the tag goes of each device that has no room for it, by its left and baseline: under it, or whichever side of it is clear. */
function tagSpots(wall: WallElevation, f: ElevationFrame): Map<string, { x: number; y: number }> {
  const at = (d: ElevationDevice) => ({ x: f.x + d.xMm * f.scale, y: f.floor - d.heightMm * f.scale });
  const wide = (d: ElevationDevice) => tag(d).length * TEXT * 0.62;
  const symbols = wall.devices.filter((d) => !holdsTag(d, f.scale));
  const taken: Box[] = [
    ...symbols.map((d) => ({ d, r: reachOf(d, f.scale) })).map(({ d, r }) => ({ x: at(d).x - r.w, y: at(d).y - r.h, w: 2 * r.w, h: 2 * r.h })),
    ...wall.devices.flatMap((d): Box[] => {
      if (!d.size || !holdsTag(d, f.scale)) return [];
      const [{ x, y }, w, h] = [at(d), d.size.w * f.scale, d.size.h * f.scale];
      // A screen's outline and its own tag; the rest of it is free to write on.
      return [
        { x: x - w / 2, y: y - h / 2 - 0.2, w, h: 0.4 },
        { x: x - w / 2, y: y + h / 2 - 0.2, w, h: 0.4 },
        { x: x - w / 2 - 0.2, y: y - h / 2, w: 0.4, h },
        { x: x + w / 2 - 0.2, y: y - h / 2, w: 0.4, h },
        { x: x - wide(d) / 2, y: y + 1.2, w: wide(d), h: TEXT },
      ];
    }),
  ];
  const out = new Map<string, { x: number; y: number }>();
  for (const d of symbols) {
    const { x, y } = at(d);
    const w = wide(d);
    const r = reachOf(d, f.scale);
    const under = d.size ? 0.6 : 0;
    const spots = [
      { x: x - w / 2, y: y + r.h + under + TEXT },
      { x: x - w / 2, y: y - r.h - 0.8 },
      { x: x + r.w + 0.8, y: y + TEXT * 0.35 },
      { x: x - r.w - 0.8 - w, y: y + TEXT * 0.35 },
    ].map((s) => ({ s, box: { x: s.x, y: s.y - TEXT * 0.8, w, h: TEXT } }));
    const cost = (b: Box) => taken.reduce((sum, t) => sum + overlap(b, t), 0);
    const best = spots.reduce((a, b) => (cost(b.box) < cost(a.box) - 1e-6 ? b : a));
    taken.push(best.box);
    out.set(keyOf(d), best.s);
  }
  return out;
}

/** One wall as an SVG. Each part has an `el-*` class (the web app draws it in the theme's colors) and each device its id. */
/** How high a door or window is drawn when nobody has measured it: a door from the floor, a window from its sill. */
const DOOR_MM = 2100;
const SILL_MM = 900;
const HEAD_MM = 2100;
/** Likely heights for an opening, under the ceiling. */
export function openingHeights(o: ElevationOpening, ceilingMm: number): { fromMm: number; toMm: number } {
  const top = Math.min(o.kind === "window" ? HEAD_MM : DOOR_MM, ceilingMm - 100);
  return { fromMm: o.kind === "window" ? Math.min(SILL_MM, top - 300) : 0, toMm: top };
}

export function elevationSvg(wall: SheetWall, opts: ElevationOptions): string {
  const f = opts.frame ?? elevationFrame(wall, opts);
  const { list } = spans(wall, opts.unit, f.scale);
  const n = (v: number) => String(Math.round(v * 100) / 100);
  const X = (mm: number) => f.x + mm * f.scale;
  const Y = (mm: number) => f.floor - mm * f.scale;
  const [x0, x1, top] = [X(0), X(wall.lengthMm), Y(wall.heightMm)];
  const len = (mm: number) => formatLength(mm, opts.unit);
  const line = (cls: string, ax: number, ay: number, bx: number, by: number, stroke: string, width: number, dash?: string) =>
    `<line class="${cls}" x1="${n(ax)}" y1="${n(ay)}" x2="${n(bx)}" y2="${n(by)}" stroke="${stroke}" stroke-width="${width}"${dash ? ` stroke-dasharray="${dash}"` : ""}/>`;
  const text = (cls: string, x: number, y: number, s: string, o: { size?: number; anchor?: string; fill?: string; mono?: boolean; turn?: boolean } = {}) =>
    `<text class="${cls}" x="${n(x)}" y="${n(y)}" font-size="${o.size ?? SMALL}" font-family="${o.mono === false ? SANS : MONO}" fill="${o.fill ?? P.ink}" text-anchor="${o.anchor ?? "middle"}"${o.turn ? ` transform="rotate(-90 ${n(x)} ${n(y)})"` : ""}>${esc(s)}</text>`;
  /** A measured line with a tick at each end. */
  const across = (a: number, b: number, y: number, s: string) =>
    line("el-dim", a, y, b, y, P.grey, 0.15) +
    [a, b].map((x) => line("el-dim", x - 0.7, y + 0.7, x + 0.7, y - 0.7, P.grey, 0.3)).join("") +
    text("el-num", (a + b) / 2, y - 0.8, s);

  const out: string[] = [];
  if (opts.toScale) out.push(miniPlanSvg(wall.mini, opts));
  // The wall. Its floor is always real; an edge nobody has measured is dashed.
  out.push(`<rect class="el-wall" x="${n(x0)}" y="${n(top)}" width="${n(x1 - x0)}" height="${n(f.floor - top)}" fill="${P.white}"/>`);
  const guess = "1.6 1.2";
  out.push(line("el-edge", x0, top, x1, top, P.ink, 0.25, wall.heightKnown ? undefined : guess));
  for (const x of [x0, x1]) out.push(line("el-edge", x, top, x, f.floor, P.ink, 0.25, wall.length === "none" ? guess : undefined));
  out.push(line("el-edge", x0 - 3, f.floor, x1 + 3, f.floor, P.ink, 0.6));

  // Its doors and windows, where the floor plan has them; how high they are is a guess, so they are dashed.
  for (const o of wall.openings ?? []) {
    const { fromMm, toMm } = openingHeights(o, wall.heightMm);
    const [l, r, t, b] = [X(o.fromMm), X(o.toMm), Y(toMm), Y(fromMm)];
    const look = `fill="${P.white}" stroke="${P.ink}" stroke-width="0.25" stroke-dasharray="${guess}"`;
    const name = o.kind === "gap" ? "Opening" : o.kind === "door" ? "Door" : "Window";
    out.push(`<g class="el-opening" data-kind="${o.kind}"><title>${esc(`${name}, ${len(o.toMm - o.fromMm)} wide. Height not set`)}</title><rect x="${n(l)}" y="${n(t)}" width="${n(r - l)}" height="${n(b - t)}" ${look}/>`);
    const inset = Math.min(50 * f.scale, (r - l) / 4);
    if (o.kind === "window") out.push(`<rect x="${n(l + inset)}" y="${n(t + inset)}" width="${n(r - l - 2 * inset)}" height="${n(b - t - 2 * inset)}" fill="none" stroke="${P.ink}" stroke-width="0.15"/>`);
    if (o.kind === "door") out.push(line("el-opening-leaf", l + inset, b, l + inset, t + inset, P.ink, 0.15), line("el-opening-leaf", l + inset, t + inset, r - inset, t + inset, P.ink, 0.15), line("el-opening-leaf", r - inset, t + inset, r - inset, b, P.ink, 0.15));
    out.push("</g>");
  }

  // Heights, on the left.
  const lv = levels(wall);
  const labelY = spread(lv.map((l) => Y(l.mm)), SMALL + 0.7);
  lv.forEach((l, i) => {
    const y = Y(l.mm);
    out.push(line("el-dim", x0 - 3, y, X(l.xMm), y, P.grey, 0.12, "0.8 0.8"), line("el-dim", x0 - 3, y, x0 - 4.5, labelY[i]!, P.grey, 0.12));
    out.push(text("el-num", x0 - 5, labelY[i]! + SMALL * 0.35, len(l.mm), { anchor: "end" }));
  });
  // The ceiling's, on the right.
  const cx = x1 + 6;
  out.push(line("el-dim", cx, top, cx, f.floor, P.grey, 0.15), ...[top, f.floor].map((y) => line("el-dim", cx - 0.7, y + 0.7, cx + 0.7, y - 0.7, P.grey, 0.3)));
  out.push(text("el-num", cx + 3, (top + f.floor) / 2, wall.heightKnown ? `${len(wall.heightMm)} ceiling` : "Ceiling not set", { turn: true }));

  // Distances from the nearest corner, then the whole wall.
  const rowY = (row: number) => f.floor + 3 + (row + 0.7) * ROW;
  const rows = list.length ? Math.max(...list.map((s) => s.row)) + 1 : 0;
  for (const s of list) {
    const inner = s.from === 0 ? s.to : s.from;
    out.push(line("el-dim", X(inner), f.floor, X(inner), rowY(s.row) + 0.7, P.grey, 0.12, "0.8 0.8"), across(X(s.from), X(s.to), rowY(s.row), s.label));
  }
  out.push(across(x0, x1, rowY(rows), wall.length === "none" ? "Length not set" : len(wall.lengthMm)));

  // Devices, the big ones behind.
  const spots = tagSpots(wall, f);
  const area = (d: ElevationDevice) => (d.size ? d.size.w * d.size.h : 0);
  const inFront = wall.devices.filter(isOffWall);
  // Where to take hold of what stands in front, under the wall's own devices so those stay in reach.
  for (const d of inFront) out.push(`<g class="el-device" data-id="${esc(d.id)}"${d.unit > 1 ? ` data-unit="${d.unit}"` : ""}><rect class="el-hit" x="${n(X(d.xMm - d.size!.w / 2))}" y="${n(Y(d.heightMm + d.size!.h / 2))}" width="${n(d.size!.w * f.scale)}" height="${n(d.size!.h * f.scale)}" fill="none" pointer-events="all"/></g>`);
  for (const d of [...wall.devices.filter((d) => !isOffWall(d)).sort((a, b) => area(b) - area(a)), ...inFront.sort((a, b) => (b.awayMm ?? 0) - (a.awayMm ?? 0))]) {
    const [x, y] = [X(d.xMm), Y(d.heightMm)];
    const off = isOffWall(d);
    // Not decided yet, in either direction.
    const dash = d.xSet && d.height !== "none" ? "" : ` stroke-dasharray="${guess}"`;
    // Off the wall it is lighter, and what is behind it still shows and can be taken hold of.
    const look = off ? `fill="none" stroke="${P.grey}" stroke-width="0.25"${dash}` : `fill="${P.white}" stroke="${P.ink}" stroke-width="0.35"${dash}`;
    out.push(`<g class="el-device${off ? " el-off" : ""}" data-id="${esc(d.id)}"${d.unit > 1 ? ` data-unit="${d.unit}"` : ""}><title>${esc(`${d.ref} ${d.name}`)}</title>`);
    if (d.size) {
      const [w, h] = [d.size.w * f.scale, d.size.h * f.scale];
      out.push(`<rect class="el-shape" x="${n(x - w / 2)}" y="${n(y - h / 2)}" width="${n(w)}" height="${n(h)}" ${look}/>`);
      if (holdsTag(d, f.scale)) {
        out.push(line("el-dim", x - 1.2, y, x + 1.2, y, P.grey, 0.15), line("el-dim", x, y - 1.2, x, y + 1.2, P.grey, 0.15));
        out.push(text("el-tag", x, y + 1.2 + TEXT, tag(d), { size: TEXT, ...(off ? { fill: P.grey } : {}) }));
      } else {
        const spot = spots.get(keyOf(d))!;
        // Something to take hold of, for a wall plate a millimeter wide.
        out.push(`<rect class="el-hit" x="${n(x - Math.max(w / 2, SYMBOL))}" y="${n(y - Math.max(h / 2, SYMBOL))}" width="${n(Math.max(w, 2 * SYMBOL))}" height="${n(Math.max(h, 2 * SYMBOL))}" fill="none" pointer-events="all"/>`);
        out.push(text("el-tag", spot.x, spot.y, tag(d), { size: TEXT, anchor: "start" }));
      }
    } else {
      out.push(`<circle class="el-shape" cx="${n(x)}" cy="${n(y)}" r="${SYMBOL}" ${look}/>`);
      out.push(text("el-sym", x, y + SMALL * 0.35, d.ref.split("-")[0] ?? "", { size: SMALL }));
      const spot = spots.get(keyOf(d))!;
      out.push(text("el-tag", spot.x, spot.y, tag(d), { size: TEXT, anchor: "start" }));
    }
    out.push("</g>");
  }
  if (opts.dims?.length) out.push(dimsSvg(opts.dims, wallDims(wall, f), opts.unit));
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n(f.width)} ${n(f.height)}">${out.join("")}</svg>`;
}

// ---------------------------------------------------------------------------
// Sheets, one a wall
// ---------------------------------------------------------------------------

const cornerText = (d: ElevationDevice, wall: WallElevation, unit: LengthUnit) => {
  if (!d.xSet) return "Not set";
  const { corner, mm } = fromNearestCorner(d.xMm, wall.lengthMm);
  return `${formatLength(mm, unit)} from ${corner}${isOffWall(d) ? `, ${formatLength(d.awayMm!, unit)} off the wall` : ""}`;
};
const heightText = (d: ElevationDevice, unit: LengthUnit) => (d.height === "none" ? "Not set" : d.height === "floor" ? "On the floor" : formatLength(d.heightMm, unit));

function legendOf(wall: WallElevation, unit: LengthUnit): SheetLegend {
  const open = wall.length === "none" || !wall.heightKnown || wall.devices.some((d) => !d.xSet || d.height === "none");
  const sized = wall.devices.some((d) => d.typicalSize !== undefined);
  const sizeText = (d: ElevationDevice) => (d.size ? `${formatSize(d.size.w, unit)} × ${formatSize(d.size.h, unit)}${d.typicalSize ? " (typical)" : ""}` : "—");
  return {
    head: ["Tag", "Device", ...(sized ? ["Width × height"] : []), "Height AFF", "Position"],
    rows: wall.devices.map((d) => [tag(d), d.name, ...(sized ? [sizeText(d)] : []), heightText(d, unit), cornerText(d, wall, unit)]),
    ...(sized ? { widths: [11, 27, 28, 14, 20] } : {}),
    note: `Heights are from the finished floor to the center of the device.${open ? " Dashed: not set yet, shown in a likely place." : ""}${wall.devices.some(isOffWall) ? " Lighter: stands in front of the wall, not against it." : ""}`,
  };
}

export interface ElevationSheetsInput extends Pick<DrawingSheetInput, "project" | "room" | "revision" | "date" | "locale" | "paper" | "revisions" | "status"> {
  walls: SheetWall[];
  unit: LengthUnit;
  /** The flowmap's name. */
  name: string;
  dims?: readonly SheetDim[];
}

/** The walls as printable sheets, one each: to scale, with a legend and numbered EL-01 on. */
export function elevationSheetsHtml(input: ElevationSheetsInput): string {
  return drawingSheetsHtml(elevationSheets(input), [input.room, input.name, "Elevations"].filter(Boolean).join(" "));
}

/** What a wall's sheet says under the drawing, and the space that leaves for it. */
export function elevationLayout(wall: SheetWall, unit: LengthUnit, ctx: Pick<DrawingSheetInput, "paper" | "revisions">) {
  const legend = legendOf(wall, unit);
  return { legend, opts: { ...sheetDrawingArea({ ...ctx, legend }), unit, toScale: true } satisfies ElevationOptions };
}

/** The same sheets before they are put in a document. */
export function elevationSheets({ walls, unit, name: _name, dims, ...ctx }: ElevationSheetsInput): DrawingSheetInput[] {
  return walls.map((wall, i): DrawingSheetInput => {
    const { legend, opts } = elevationLayout(wall, unit, ctx);
    return {
      ...ctx,
      svg: elevationSvg(wall, { ...opts, dims }),
      kind: "Elevation",
      name: wall.areaName ? `${wall.label} (${wall.areaName})` : wall.label,
      sheet: `EL-${String(i + 1).padStart(2, "0")}`,
      scale: elevationFrame(wall, opts).scaleLabel ?? "Not to scale",
      legend,
    };
  });
}

// ---------------------------------------------------------------------------
// DXF, at full size in millimetres
// ---------------------------------------------------------------------------

/** Space between two walls in the DXF. */
const APART = 1500;

/** The walls side by side in real millimetres, standing on one floor line, and the close-ups after them. */
export function elevationsDxf(walls: WallElevation[], unit: LengthUnit, closeUps: readonly CloseUp[] = []): string {
  return drawElevations(new Dxf({ units: "mm" }), walls, unit, closeUps).toString();
}

export function drawElevations<Pen extends DrawingPen>(d: Pen, walls: WallElevation[], unit: LengthUnit, closeUps: readonly CloseUp[] = []): Pen {
  d.layer("WALLS", 7).layer("WALL-NAMES", 8).layer("DEVICES", 1).layer("DEVICE-TAGS", 1).layer("DIMENSIONS", 4);
  if (walls.some((w) => w.devices.some(isOffWall))) d.layer("DEVICES-OFF-WALL", 8);
  let x0 = 0;
  for (const wall of walls) {
    d.rect("WALLS", x0, -wall.heightMm, wall.lengthMm, wall.heightMm, { dashed: wall.length === "none" || !wall.heightKnown });
    for (const o of wall.openings ?? []) {
      const { fromMm, toMm } = openingHeights(o, wall.heightMm);
      d.rect("WALLS", x0 + o.fromMm, -toMm, o.toMm - o.fromMm, toMm - fromMm, { dashed: true });
    }
    d.text("WALL-NAMES", x0, -wall.heightMm - 150, (wall.areaName ? `${wall.label} (${wall.areaName})` : wall.label).toUpperCase(), 120);
    d.text("DIMENSIONS", x0 + wall.lengthMm / 2, 250, wall.length === "none" ? "Length not set" : formatLength(wall.lengthMm, unit), 80, { align: "center" });
    for (const v of wall.devices) {
      const [x, y] = [x0 + v.xMm, -v.heightMm];
      if (v.size) d.rect(isOffWall(v) ? "DEVICES-OFF-WALL" : "DEVICES", x - v.size.w / 2, y - v.size.h / 2, v.size.w, v.size.h);
      else d.circle("DEVICES", x, y, 60);
      d.text("DEVICE-TAGS", x, y + 180, tag(v), 70, { align: "center" });
      d.text("DIMENSIONS", x, y + 280, `${heightText(v, unit)}${v.height === "floor" ? "" : " AFF"}, ${cornerText(v, wall, unit)}`, 50, { align: "center" });
    }
    x0 += wall.lengthMm + APART;
  }
  return drawCloseUps(d, closeUps, unit, x0);
}
