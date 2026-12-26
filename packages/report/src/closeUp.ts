import { formatLength, formatSize, isImperial, type CloseUp, type LengthUnit } from "@signal/core";
import { fontFamily, palette } from "@signal/tokens";
import type { DrawingPen } from "./dxf";
import { sheetDrawingArea, type DrawingSheetInput, type SheetLegend } from "./export";
import type { SheetCloseUp } from "./elevationMarks";
import { besideMiniPlan, miniPlanSvg } from "./miniPlan";
import { sheetScale } from "./scales";
import { esc } from "./svg";

/*
 * A close-up: one item from the front and the side, with everything needed to
 * mount it (Aditya, 2026-12-26). Its size, how deep it is, what it weighs, the
 * holes on its back and how high it goes. The item is to scale. The empty
 * space under it is cut short where it would only make the item smaller.
 */

const P = palette.print;
const MONO = fontFamily.mono.replace(/"/g, "'");
const TEXT = 2.6;
const SMALL = 2.1;
/** Room for the heights on the left, the item's own height between the views, and the wall on the right. */
const LEFT = 40;
const BETWEEN = 36;
const RIGHT = 16;
/** Above for the widths and the ceiling, below for the floor's name and the views'. */
const TOP = 20;
const FOOT = 12;
/** The most paper the space between the floor and the item takes. */
const DROP = 30;
/** And between the item and the ceiling. */
const HANG = 8;
const HOLE_R = 0.7;
const GUESS = "1.6 1.2";
const NOT_SET = "Not set";

const LB = 0.45359237;
const weightText = (kg: number | undefined, unit: LengthUnit) => (!kg ? NOT_SET : isImperial(unit) ? `${Number((kg / LB).toFixed(1))} lb (${Number(kg.toFixed(1))} kg)` : `${Number(kg.toFixed(1))} kg`);
const quantity = (i: CloseUp["items"][number]) => (i.quantity > 1 ? `${i.ref} ×${i.quantity}` : i.ref);
/** Its tags in a title: the first few, and how many more. All of them are in the list on the sheet. */
const tags = (c: CloseUp) => (c.items.length > 4 ? `${c.items.slice(0, 3).map(quantity).join(", ")} +${c.items.length - 3}` : c.items.map(quantity).join(", "));

/** From the finished floor to its bottom, center and top. Without its own height, only the center is known. */
function heights(c: CloseUp): { bottom?: number; center?: number; top?: number } {
  const half = c.size.heightMm / 2;
  if (c.mount === "floor") return { bottom: 0, ...(c.known.heightMm ? { center: half, top: 2 * half } : {}) };
  if (c.centerMm === undefined) return {};
  // Against the ceiling, its top is known whatever its size.
  if (c.usual && c.mount === "ceiling" && !c.known.heightMm) return { top: c.ceilingMm };
  return { center: c.centerMm, ...(c.known.heightMm ? { bottom: Math.max(0, c.centerMm - half), top: c.centerMm + half } : {}) };
}

function legendOf(c: CloseUp, unit: LengthUnit): SheetLegend {
  const h = heights(c);
  const size = (["widthMm", "heightMm", "depthMm"] as const).map((f) => (c.known[f] ? formatSize(c.size[f], unit) : NOT_SET)).join(" × ");
  const high = (mm: number | undefined) => (mm === undefined ? NOT_SET : `${formatLength(mm, unit)}${c.usual ? " (usual)" : ""}`);
  const floor = c.mount === "floor";
  const spec = [
    size,
    weightText(c.weightKg, unit),
    ...(floor ? ["On the floor"] : [c.holes ? `${formatSize(c.holes.widthMm, unit)} × ${formatSize(c.holes.heightMm, unit)}` : NOT_SET, high(h.bottom), high(h.center)]),
    high(h.top),
  ];
  const known = Object.values(c.known).every(Boolean);
  const note = [
    "Heights are from the finished floor.",
    ...(c.usual ? [`Usual: nobody has set the height yet, so it is ${c.mount === "ceiling" ? "against the ceiling" : "the usual one for this kind of item"}.`] : []),
    ...(known ? [] : ["Dashed: its size isn't set, so it is drawn at a typical one."]),
    ...(c.holes && !floor ? ["Mounting holes are across × down, center to center, shown centered on the back. Check where they are on the maker's drawing."] : []),
    ...(c.mount === "wall" ? ["Depth is the item's own, without its mount."] : []),
  ].join(" ");
  return {
    head: ["Tag", "Item", "Width × height × depth", "Weight", ...(floor ? ["Stands"] : ["Mounting holes", "Bottom", "Center"]), "Top"],
    rows: c.items.map((i) => [quantity(i), c.product && !i.name.includes(c.product) ? `${i.name} (${c.product})` : i.name, ...spec]),
    widths: floor ? [10, 32, 24, 13, 11, 10] : [8, 24, 20, 11, 13, 8, 8, 8],
    note,
  };
}

interface Frame {
  scale: number;
  scaleLabel?: string;
  /** The left edge of each view and the top of the item, in millimetres of paper. */
  front: number;
  side: number;
  top: number;
  w: number;
  h: number;
  d: number;
  /** The finished floor. Absent when nothing says how high the item is. */
  floor?: number;
  /** The space under it is longer than it is drawn. */
  cut: boolean;
  ceiling?: number;
}

/** Where it is drawn, clear of the small floor plan. */
const frameOf = (c: SheetCloseUp, unit: LengthUnit, area: { width: number; height: number }): Frame =>
  besideMiniPlan(
    c.mini,
    area,
    (space) => frameIn(c, unit, space),
    (f) => ({ left: f.front - LEFT, top: (f.ceiling ?? f.top) - TOP }),
    (f, dx, dy) => ({ ...f, front: f.front + dx, side: f.side + dx, top: f.top + dy, ...(f.floor === undefined ? {} : { floor: f.floor + dy }), ...(f.ceiling === undefined ? {} : { ceiling: f.ceiling + dy }) }),
  );

function frameIn(c: CloseUp, unit: LengthUnit, area: { width: number; height: number }): Frame {
  const { widthMm, heightMm, depthMm } = c.size;
  const under = c.mount === "floor" ? 0 : c.centerMm === undefined ? undefined : Math.max(0, c.centerMm - heightMm / 2);
  const above = c.ceilingMm === undefined || c.centerMm === undefined ? undefined : Math.max(0, c.ceilingMm - c.centerMm - heightMm / 2);
  const fit = Math.min((area.width - LEFT - BETWEEN - RIGHT) / (widthMm + depthMm), (area.height - TOP - FOOT - (above ? HANG : 0) - (under ? DROP : 0)) / heightMm);
  const { n, label } = sheetScale(fit, unit, true);
  const scale = 1 / n;
  const [w, h, d] = [widthMm * scale, heightMm * scale, depthMm * scale];
  const drop = under === undefined ? 0 : Math.min(DROP, under * scale);
  const hang = above === undefined ? 0 : Math.min(HANG, above * scale);
  const front = LEFT + (area.width - LEFT - BETWEEN - RIGHT - w - d) / 2;
  const top = (area.height - TOP - FOOT - hang - h - drop) / 2 + TOP + hang;
  return {
    scale,
    // Nobody can measure off the sheet what nobody has given.
    ...(Object.values(c.known).every(Boolean) ? { scaleLabel: label } : {}),
    front,
    side: front + w + BETWEEN,
    top,
    w,
    h,
    d,
    ...(under === undefined ? {} : { floor: top + h + drop }),
    cut: under !== undefined && under * scale > DROP + 0.01,
    ...(above === undefined ? {} : { ceiling: top - hang }),
  };
}

export function closeUpSvg(c: SheetCloseUp, unit: LengthUnit, area: { width: number; height: number }): string {
  const f = frameOf(c, unit, area);
  const n = (v: number) => String(Math.round(v * 100) / 100);
  const line = (ax: number, ay: number, bx: number, by: number, width = 0.15, stroke: string = P.grey, dash?: string) =>
    `<line x1="${n(ax)}" y1="${n(ay)}" x2="${n(bx)}" y2="${n(by)}" stroke="${stroke}" stroke-width="${width}"${dash ? ` stroke-dasharray="${dash}"` : ""}/>`;
  const text = (x: number, y: number, s: string, o: { size?: number; anchor?: string; turn?: boolean; fill?: string } = {}) =>
    `<text x="${n(x)}" y="${n(y)}" font-size="${o.size ?? SMALL}" font-family="${MONO}" fill="${o.fill ?? P.ink}" text-anchor="${o.anchor ?? "middle"}"${o.turn ? ` transform="rotate(-90 ${n(x)} ${n(y)})"` : ""}>${esc(s)}</text>`;
  const tick = (x: number, y: number) => line(x - 0.7, y + 0.7, x + 0.7, y - 0.7, 0.3);
  const across = (a: number, b: number, y: number, s: string) => line(a, y, b, y) + tick(a, y) + tick(b, y) + text((a + b) / 2, y - 0.9, s);
  const down = (a: number, b: number, x: number, s: string) => line(x, a, x, b) + tick(x, a) + tick(x, b) + text(x + 2.6, (a + b) / 2, s, { turn: true });
  const said = (known: boolean, what: string, mm: number) => (known ? formatSize(mm, unit) : `${what} not set`);
  const { front, side, top, w, h, d } = f;
  const bottom = top + h;
  const known = Object.values(c.known).every(Boolean);
  const out: string[] = [miniPlanSvg(c.mini, area)];

  // What it goes on: the wall behind it, the ceiling over it, the floor under it.
  const end = side + d;
  const hatch = (ax: number, ay: number, bx: number, by: number, dx: number, dy: number) => {
    const count = Math.max(1, Math.floor(Math.hypot(bx - ax, by - ay) / 3));
    return Array.from({ length: count }, (_, i) => [ax + ((bx - ax) * (i + 0.5)) / count, ay + ((by - ay) * (i + 0.5)) / count] as const)
      .map(([x, y]) => line(x, y, x + dx, y + dy, 0.12))
      .join("");
  };
  if (c.mount === "wall") {
    const [from, to] = [top - 5, f.floor ?? bottom + 5];
    out.push(line(end, from, end, to, 0.5, P.ink), hatch(end, from, end, to, 2, -2), text(end + 5, (top + bottom) / 2, "Wall", { turn: true, fill: P.grey }));
  }
  if (f.ceiling !== undefined) out.push(line(front - 4, f.ceiling, end + 4, f.ceiling, 0.5, P.ink), hatch(front - 4, f.ceiling, end + 4, f.ceiling, 2, -2), text(end + 5, f.ceiling + SMALL * 0.35, "Ceiling", { anchor: "start", fill: P.grey }));

  // The item, from the front and the side.
  const box = (x: number, wide: number) => `<rect x="${n(x)}" y="${n(top)}" width="${n(wide)}" height="${n(h)}" fill="${P.white}" stroke="${P.ink}" stroke-width="0.35"${known ? "" : ` stroke-dasharray="${GUESS}"`}/>`;
  const [cx, cy] = [front + w / 2, top + h / 2];
  out.push(box(front, w), box(side, d), line(cx - 1.5, cy, cx + 1.5, cy), line(cx, cy - 1.5, cx, cy + 1.5));

  // Over the item, so what stands on the floor doesn't hide it.
  if (f.floor !== undefined) out.push(line(front - 30, f.floor, end + 6, f.floor, 0.6, P.ink), text(front - 30, f.floor + 3.4, "Finished floor", { anchor: "start", fill: P.grey }));

  // The holes on its back, where it is known to have room for them.
  if (c.holes && c.mount !== "floor" && c.holes.widthMm < c.size.widthMm && c.holes.heightMm < c.size.heightMm) {
    const [hw, hh] = [(c.holes.widthMm * f.scale) / 2, (c.holes.heightMm * f.scale) / 2];
    for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) out.push(`<circle class="cu-hole" cx="${n(cx + sx * hw)}" cy="${n(cy + sy * hh)}" r="${HOLE_R}" fill="none" stroke="${P.ink}" stroke-width="0.25"/>`);
    out.push(`<rect x="${n(cx - hw)}" y="${n(cy - hh)}" width="${n(2 * hw)}" height="${n(2 * hh)}" fill="none" stroke="${P.grey}" stroke-width="0.12" stroke-dasharray="0.8 0.8"/>`);
    // Written on the item only where there is room. They are always in the list.
    const [wide, high] = [formatSize(c.holes.widthMm, unit), formatSize(c.holes.heightMm, unit)];
    if (2 * hw > wide.length * SMALL * 0.62 + 2 && h / 2 - hh > 6) out.push(across(cx - hw, cx + hw, cy + hh + 4.5, wide));
    if (2 * hh > high.length * SMALL * 0.62 + 2 && w / 2 - hw > 7) out.push(down(cy - hh, cy + hh, cx + hw + 3, high));
  }

  // Its own size.
  const over = (f.ceiling ?? top) - (f.ceiling === undefined ? 4 : 5);
  const reach = (x: number, y: number) => line(x, y + 0.5, x, over - 1, 0.12);
  out.push(reach(front, top - 1.5), reach(front + w, top - 1.5), across(front, front + w, over, said(c.known.widthMm, "Width", c.size.widthMm)));
  if (c.mount !== "wall") out.push(reach(end, top - 1.5));
  out.push(reach(side, top - 1.5), across(side, end, over - (c.mount === "wall" ? 3 : 0), said(c.known.depthMm, "Depth", c.size.depthMm)));
  out.push(line(front + w + 1, top, front + w + 6, top, 0.12), line(front + w + 1, bottom, front + w + 6, bottom, 0.12), down(top, bottom, front + w + 5, said(c.known.heightMm, "Height", c.size.heightMm)));

  // How high it goes, from the floor.
  const at = heights(c);
  if (f.floor !== undefined) {
    const levels = [
      { what: "Top", y: top, mm: at.top },
      ...(c.mount === "floor" ? [] : [{ what: "Center", y: cy, mm: at.center }, { what: "Bottom", y: bottom, mm: at.bottom }]),
    ];
    const x = front - 7;
    let last = -Infinity;
    for (const l of levels) {
      // Each on a line of its own, whatever its size.
      const y = (last = Math.max(l.y, last + SMALL + 1));
      out.push(line(front - 1, l.y, x, l.y, 0.12, P.grey, "0.8 0.8"), tick(x, l.y), line(x, l.y, x - 2, y, 0.12), text(x - 2.6, y + SMALL * 0.35, `${l.what} ${l.mm === undefined ? "not set" : formatLength(l.mm, unit)}${l.mm !== undefined && c.usual ? " (usual)" : ""}`, { anchor: "end" }));
    }
    out.push(tick(x, f.floor));
    if (f.cut) {
      // The usual sign for a length cut short.
      const m = (bottom + f.floor) / 2;
      out.push(line(x, top, x, m - 2), `<path class="cu-cut" d="M${n(x)} ${n(m - 2)}l1.4 1l-2.8 2l1.4 1" fill="none" stroke="${P.grey}" stroke-width="0.15"/>`, line(x, m + 2, x, f.floor));
    } else out.push(line(x, top, x, f.floor));
  } else out.push(text(front - 5, cy + SMALL * 0.35, "Height not set", { anchor: "end" }));

  const names = (f.floor ?? bottom) + 8.5;
  out.push(text(cx, names, "FRONT", { size: TEXT }), text(side + d / 2, names, "SIDE", { size: TEXT }));
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n(area.width)} ${n(area.height)}">${out.join("")}</svg>`;
}

/** The close-ups as sheets, one each. */
export function closeUpSheets({ closeUps, unit, ...ctx }: Pick<DrawingSheetInput, "project" | "room" | "revision" | "date" | "locale" | "paper" | "revisions" | "status"> & { closeUps: readonly SheetCloseUp[]; unit: LengthUnit }): DrawingSheetInput[] {
  return closeUps.map((c) => {
    const legend = legendOf(c, unit);
    const area = sheetDrawingArea({ ...ctx, legend });
    return { ...ctx, svg: closeUpSvg(c, unit, area), kind: "Close-up", name: tags(c), scale: frameOf(c, unit, area).scaleLabel ?? "Not to scale", legend };
  });
}

/** Between the two views, and one close-up and the next, in the DXF. */
const VIEWS_APART = 600;
const APART = 1500;

/** The close-ups side by side at full size, on the floor line of the walls before them, which end at `x0`. */
export function drawCloseUps<Pen extends DrawingPen>(pen: Pen, closeUps: readonly CloseUp[], unit: LengthUnit, x0: number): Pen {
  if (!closeUps.length) return pen;
  pen.layer("CLOSE-UPS", 1).layer("CLOSE-UP-HOLES", 6).layer("CLOSE-UP-TEXT", 7);
  for (const c of closeUps) {
    const { widthMm: w, heightMm: h, depthMm: d } = c.size;
    const at = heights(c);
    const under = c.mount === "floor" || c.centerMm === undefined ? 0 : Math.max(0, c.centerMm - h / 2);
    const side = x0 + w + VIEWS_APART;
    const dashed = !Object.values(c.known).every(Boolean);
    pen.rect("CLOSE-UPS", x0, -under - h, w, h, { dashed }).rect("CLOSE-UPS", side, -under - h, d, h, { dashed });
    if (c.mount === "wall") pen.line("WALLS", side + d, 0, side + d, -under - h - 200);
    pen.line("WALLS", x0 - 200, 0, side + d + 200, 0);
    const [cx, cy] = [x0 + w / 2, -under - h / 2];
    if (c.holes && c.mount !== "floor") for (const sx of [-1, 1]) for (const sy of [-1, 1]) pen.circle("CLOSE-UP-HOLES", cx + (sx * c.holes.widthMm) / 2, cy + (sy * c.holes.heightMm) / 2, 4);
    pen.text("CLOSE-UP-TEXT", x0, -under - h - 150, `CLOSE-UP ${c.items.map(quantity).join(", ")}`, 80);
    const high = (mm: number | undefined) => (mm === undefined ? NOT_SET : `${formatLength(mm, unit)}${c.usual ? " (usual)" : ""}`);
    const size = (f: "widthMm" | "heightMm" | "depthMm") => (c.known[f] ? formatSize(c.size[f], unit) : NOT_SET);
    [
      ...(c.product ? [c.product] : []),
      `Width: ${size("widthMm")}  Height: ${size("heightMm")}  Depth: ${size("depthMm")}`,
      `Weight: ${weightText(c.weightKg, unit)}`,
      ...(c.mount === "floor"
        ? [`Stands on the floor. Top: ${high(at.top)}`]
        : [`Mounting holes: ${c.holes ? `${formatSize(c.holes.widthMm, unit)} x ${formatSize(c.holes.heightMm, unit)}, shown centered` : NOT_SET}`, `From the finished floor. Bottom: ${high(at.bottom)}  Center: ${high(at.center)}  Top: ${high(at.top)}`]),
    ].forEach((s, i) => pen.text("CLOSE-UP-TEXT", x0, 200 + i * 90, s, 50));
    // Clear of the lines of text under it too.
    x0 += Math.max(w + VIEWS_APART + d, 3000) + APART;
  }
  return pen;
}
