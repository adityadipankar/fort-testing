import { packagePart, sheetNumber, DEFAULT_AROUND_FADE, DEFAULT_FADE, designLookup, formatLength, areaOf, formatSize, alongWall, hasWalls, isClosedRoom, nearestWall, noWall, onWall, wallLine, isImperial, noWallSpans, openingsOnWalls, planDevices, planOfPart, type DeviceSize, type FloorPlan, type LengthUnit, type FillColor, type OpeningOnWall, type PlanFill, type PackageContent, type PlanDevice, type PlanDevices, type PlanLayer, type PlanSpot, windingOf } from "@signal/core";
import { fontFamily, palette } from "@signal/tokens";
import { dimsSvg, lengthSize, planDims } from "./dims";
import { sheetDrawingArea, type SheetLegend } from "./export";
import { elevationMarks, marksSvg, type ElevationMark } from "./elevationMarks";
import { esc } from "./svg";

/*
 * A room's floor plan on its sheet: the cropped part of the architect's
 * drawing, in light gray so what goes on top of it stands out, at the largest
 * standard scale that fits, and the room's devices on it as their outlines from
 * above, to the same scale. Drawn in millimetres of paper.
 */

const P = palette.print;
const MONO = fontFamily.mono.replace(/"/g, "'");

/** The scales floor plans are drawn to, largest first. */
const METRIC = [5, 10, 20, 25, 50, 75, 100, 125, 150, 200, 250, 300, 400, 500, 750, 1000, 1250, 2000].map((n) => ({ n, label: `1:${n}` }));
const IMPERIAL = [
  { n: 8, label: `1 1/2" = 1'-0"` },
  { n: 12, label: `1" = 1'-0"` },
  { n: 16, label: `3/4" = 1'-0"` },
  { n: 24, label: `1/2" = 1'-0"` },
  { n: 32, label: `3/8" = 1'-0"` },
  { n: 48, label: `1/4" = 1'-0"` },
  { n: 64, label: `3/16" = 1'-0"` },
  { n: 96, label: `1/8" = 1'-0"` },
  { n: 128, label: `3/32" = 1'-0"` },
  { n: 192, label: `1/16" = 1'-0"` },
  { n: 384, label: `1/32" = 1'-0"` },
];
/** How strongly the architect's lines show under a room that is being traced, or was. */
export const PLAN_OPACITY = 0.45;

export interface PlanFrame {
  /** Where the cropped part starts on the paper. */
  x: number;
  y: number;
  width: number;
  height: number;
  /** Millimetres of paper for one unit of the plan. */
  perUnit: number;
  scaleLabel: string;
  /** Turned this many degrees clockwise around its middle. The rest says where it would be without that. */
  angle?: number;
}

type Shown = Pick<FloorPlan, "crop" | "mmPerUnit" | "room" | "openings" | "clean"> & Partial<Pick<FloorPlan, "cropShape" | "walls" | "width" | "height" | "sheet" | "unscaled" | "moreRooms" | "traced" | "around" | "lengths" | "angle" | "fills">>;
type Pt = { x: number; y: number };

/** A step across the sheet, turned clockwise. */
export function swing(v: Pt, deg = 0): Pt {
  if (!deg) return v;
  const [cos, sin] = [Math.cos((deg * Math.PI) / 180), Math.sin((deg * Math.PI) / 180)];
  return { x: v.x * cos - v.y * sin, y: v.x * sin + v.y * cos };
}
export const middleOf = (f: Pick<PlanFrame, "x" | "y" | "width" | "height">): Pt => ({ x: f.x + f.width / 2, y: f.y + f.height / 2 });
/** A place on the paper, turned with a frame. */
export function turnedWith(f: PlanFrame, p: Pt, deg = f.angle): Pt {
  if (!deg) return p;
  const c = middleOf(f);
  const v = swing({ x: p.x - c.x, y: p.y - c.y }, deg);
  return { x: c.x + v.x, y: c.y + v.y };
}
/** How much of the sheet something takes across and down once it is turned. */
function reachOf(width: number, height: number, deg = 0) {
  if (!deg) return { width, height };
  const [cos, sin] = [Math.abs(Math.cos((deg * Math.PI) / 180)), Math.abs(Math.sin((deg * Math.PI) / 180))];
  return { width: width * cos + height * sin, height: width * sin + height * cos };
}
/** The upright box around a frame, turned as it is. */
export function frameBox(f: PlanFrame) {
  const [c, r] = [middleOf(f), reachOf(f.width, f.height, f.angle)];
  return { x: c.x - r.width / 2, y: c.y - r.height / 2, ...r };
}
/** Draw something as if the frame weren't turned, and turn all of it. */
const turnedAs = (f: PlanFrame, inner: string) => (f.angle && inner ? `<g transform="${turnOf(f)}">${inner}</g>` : inner);
export const turnOf = (f: PlanFrame) => `rotate(${n2(f.angle ?? 0)} ${+middleOf(f).x.toFixed(3)} ${+middleOf(f).y.toFixed(3)})`;

/** How thick a traced wall is drawn when the drawing doesn't tell: the outline only says where its inside face is. */
export const WALL_MM = 150;
/** How thick one of the room's walls is, in the plan's units. */
export const wallThick = (plan: Pick<FloorPlan, "walls" | "mmPerUnit">, wall: number) => plan.walls?.[wall] ?? WALL_MM / plan.mmPerUnit;
/** What a sheet says for its scale until someone has set it. */
const NO_SCALE = "Not to scale";
/** The paper around a clean plan for its wall lengths. */
const DIMS = 9;

/** Whether a plan is drawn from the room's corners. Without an outline there is nothing to draw it from. */
export const isClean = (plan: Outlined) => !!plan.clean && drawsRoom(plan);
type Outlined = Pick<FloorPlan, "room"> & Partial<Pick<FloorPlan, "clean" | "moreRooms" | "walls" | "traced">>;
/** Whether the sheet draws rooms of its own on this plan. One that was picked is only outlined until it is traced (Aditya, 2026-12-26), and so are several from before they could be. */
export const drawsRoom = (plan: Outlined) => hasWalls(plan) && plan.traced !== false && (!!plan.traced || !plan.moreRooms?.length);

/** Each room of a plan as a plan of its own. */
export const eachRoom = <T extends Shown>(plan: T): T[] => (plan.moreRooms?.length ? [{ ...plan, moreRooms: undefined }, ...plan.moreRooms.map((r) => ({ ...plan, moreRooms: undefined, room: r.room, walls: r.walls, openings: r.openings }))] : [plan]);
/** The one of a plan's rooms that a place is in, or whose wall is nearest. */
export function roomUnder<T extends Shown>(plan: T, at: Pt): T {
  const rooms = eachRoom(plan);
  if (rooms.length === 1) return plan;
  const far = (r: T) => nearestWall(r.room, at, r.walls)?.far ?? Infinity;
  return rooms.find((r) => isIn(at, r.room)) ?? rooms.reduce((best, r) => (far(r) < far(best) ? r : best));
}

/** What the sheet shows of a plan: the crop, or the traced room with its walls. */
export function planPart(plan: Shown): FloorPlan["crop"] {
  if (!isClean(plan)) return plan.crop;
  if (plan.moreRooms?.length) {
    const parts = eachRoom(plan).map(planPart);
    const [x, y] = [Math.min(...parts.map((p) => p.x)), Math.min(...parts.map((p) => p.y))];
    return { x, y, width: Math.max(...parts.map((p) => p.x + p.width)) - x, height: Math.max(...parts.map((p) => p.y + p.height)) - y };
  }
  const wall = Math.max(...plan.room.map((_, i) => wallThick(plan, i)));
  const [xs, ys] = [plan.room.map((p) => p.x), plan.room.map((p) => p.y)];
  // A door that opens out swings past the walls.
  const turn = windingOf(plan.room);
  const doors = openingsOnWalls(plan)
    .filter((o) => o.opening.kind === "door" && o.opening.flipY)
    .flatMap(({ from, to }) => [from, to].map((p) => ({ x: p.x + (to.y - from.y) * turn, y: p.y - (to.x - from.x) * turn })));
  const [dx, dy] = [doors.map((p) => p.x), doors.map((p) => p.y)];
  const [x, y] = [Math.min(...xs, ...dx) - wall, Math.min(...ys, ...dy) - wall];
  return { x, y, width: Math.max(...xs, ...dx) + wall - x, height: Math.max(...ys, ...dy) + wall - y };
}

/** The scales a plan can be drawn to, largest first. */
export const planScales = (unit: LengthUnit): readonly { n: number; label: string }[] => (isImperial(unit) ? IMPERIAL : METRIC);
/** However far a plan is moved, this much of it stays on the sheet to take hold of. */
const KEEP = 20;
/** Of one that is less deep than that, such as a single wall, this part does, so that a trace near the sheet's edge stays where it is. */
const KEEP_OF = 1 / 4;

/** The scale a plan prints at in a space, and where it lands. */
export function planFrame(plan: Shown, space: { width: number; height: number }, unit: LengthUnit, fills = false): PlanFrame {
  const part = planPart(plan);
  const edge = isClean(plan) ? 2 * DIMS : 0;
  const [w, h] = [part.width * plan.mmPerUnit, part.height * plan.mmPerUnit];
  const turned = plan.angle ? { angle: plan.angle } : {};
  if (plan.sheet && plan.width && plan.height) {
    const { scale } = plan.sheet;
    const perUnit = plan.mmPerUnit / scale;
    const [width, height] = [w / scale, h / scale];
    const kept = (at: number, long: number, room: number) => {
      const keep = Math.min(KEEP, long * KEEP_OF);
      return Math.min(Math.max(at, keep - long), room - keep);
    };
    // It is the page that turns, around its own middle, so that a new crop leaves a turned plan where it is too.
    const c = swing({ x: part.x + (part.width - plan.width) / 2, y: part.y + (part.height - plan.height) / 2 }, plan.angle);
    const r = reachOf(width, height, plan.angle);
    const at = (middle: number, long: number, room: number) => kept(middle - long / 2, long, room) + long / 2;
    return {
      ...turned,
      x: at(space.width / 2 + plan.sheet.x + c.x * perUnit, r.width, space.width) - width / 2,
      y: at(space.height / 2 + plan.sheet.y + c.y * perUnit, r.height, space.height) - height / 2,
      width,
      height,
      perUnit,
      scaleLabel: plan.unscaled ? NO_SCALE : planScales(unit).find((s) => s.n === scale)?.label ?? `1:${+scale.toFixed(1)}`,
    };
  }
  const r = reachOf(w, h, plan.angle);
  const least = Math.max(1, r.width / (space.width - edge), r.height / (space.height - edge));
  const round = Math.max(1, Math.ceil(least / 500) * 500);
  // Without a scale there is none to keep to, so it fills the sheet.
  const s = (fills && plan.unscaled ? { n: least, label: NO_SCALE } : planScales(unit).find((x) => x.n >= least)) ?? { n: round, label: `1:${round}` };
  const [width, height] = [w / s.n, h / s.n];
  return { ...turned, x: (space.width - width) / 2, y: (space.height - height) / 2, width, height, perUnit: plan.mmPerUnit / s.n, scaleLabel: plan.unscaled ? NO_SCALE : s.label };
}

const TAG = 2.4;
/** The smallest anything is drawn, so a wall plate can still be seen, and taken hold of. */
const LEAST = 0.6;
const HOLD = 4;
const n2 = (v: number) => +v.toFixed(2);

/** How big a device's outline is on the paper, and which way round. */
const outline = (size: DeviceSize, perMm: number) => ({ w: Math.max(LEAST, size.widthMm * perMm), d: Math.max(LEAST, size.depthMm * perMm) });

/** Where a spot on the plan is on the paper, and back. */
export function planToPaper(plan: Shown, f: PlanFrame, p: Pt): Pt {
  const part = planPart(plan);
  return turnedWith(f, { x: f.x + (p.x - part.x) * f.perUnit, y: f.y + (p.y - part.y) * f.perUnit });
}
export function paperToPlan(plan: Shown, f: PlanFrame, on: Pt): Pt {
  const part = planPart(plan);
  const p = turnedWith(f, on, -(f.angle ?? 0));
  return { x: part.x + (p.x - f.x) / f.perUnit, y: part.y + (p.y - f.y) / f.perUnit };
}

/** A device's outline from above, on the paper. Dashed when its size is only the usual one for its type. */
export function planOutline(plan: Shown, f: PlanFrame, size: DeviceSize, at: PlanSpot): string {
  const { x, y } = planToPaper(plan, f, at);
  const { w, d } = outline(size, f.perUnit / plan.mmPerUnit);
  const look = `class="fp-shape" fill="${P.white}" stroke="${P.ink}" stroke-width="0.3"${size.typical ? ' stroke-dasharray="1 0.7"' : ""}`;
  const turn = `transform="translate(${n2(x)} ${n2(y)}) rotate(${n2(at.angle + (f.angle ?? 0))})"`;
  const box = (cls: string, bw: number, bd: number, rest: string) => `<rect ${cls} x="${n2(-bw / 2)}" y="${n2(-bd / 2)}" width="${n2(bw)}" height="${n2(bd)}" ${rest}/>`;
  return `<g ${turn}>${box('class="fp-hit"', Math.max(w, HOLD), Math.max(d, HOLD), 'fill="none" pointer-events="all"')}${size.round ? `<circle ${look} r="${n2(w / 2)}"/>` : box(look, w, d, "")}</g>`;
}

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}
const overlap = (a: Box, b: Box) => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));

/** The devices with their tags. A tag goes inside an outline that has room for it, else beside it where nothing else is: into the room first. What they cover is added to `taken`. */
function devicesSvg(plan: FloorPlan, f: PlanFrame, space: { width: number; height: number }, placed: PlanDevice[], tag: number, taken: Box[]): string {
  const perMm = f.perUnit / plan.mmPerUnit;
  const marks = placed.map((d) => {
    const c = planToPaper(plan, f, d);
    const o = outline(d.size, perMm);
    const angle = ((d.angle + (f.angle ?? 0)) * Math.PI) / 180;
    const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
    // What it covers on the page, turned.
    const [w, h] = [Math.abs(o.w * cos) + Math.abs(o.d * sin), Math.abs(o.w * sin) + Math.abs(o.d * cos)];
    return { d, c, w, h, box: { x: c.x - w / 2, y: c.y - h / 2, w, h }, wide: d.ref.length * tag * 0.62, front: { x: -sin, y: cos } };
  });
  taken.push(...marks.map((m) => m.box));
  const page: Box = { x: 0, y: 0, w: space.width, h: space.height };
  const tags = marks.map((m) => {
    if (m.w > m.wide + 1 && m.h > tag + 0.8) return { x: m.c.x, y: m.c.y };
    const [gx, gy] = [m.w / 2 + 0.8 + m.wide / 2, m.h / 2 + 0.5 + tag / 2];
    const ways = [
      { x: 0, y: 1 },
      { x: 0, y: -1 },
      { x: 1, y: 0 },
      { x: -1, y: 0 },
      { x: 1, y: 1 },
      { x: -1, y: 1 },
      { x: 1, y: -1 },
      { x: -1, y: -1 },
    ];
    const spots = [1, 2].flatMap((far) => ways.map((v) => ({ v, far, at: { x: m.c.x + v.x * gx, y: m.c.y + v.y * (gy + (far - 1) * tag * 1.2) } })));
    const boxAt = (p: { x: number; y: number }): Box => ({ x: p.x - m.wide / 2, y: p.y - tag / 2, w: m.wide, h: tag });
    const cost = (s: (typeof spots)[number]) => {
      const b = boxAt(s.at);
      const out = b.w * b.h - overlap(b, page);
      return taken.reduce((sum, t) => sum + overlap(b, t), 0) * 10 + out * 20 + s.far - 1 + (1 - (s.v.x * m.front.x + s.v.y * m.front.y) / Math.hypot(s.v.x, s.v.y)) / 2;
    };
    const best = spots.map((s) => ({ s, c: cost(s) })).reduce((a, b) => (b.c < a.c - 1e-6 ? b : a)).s;
    taken.push(boxAt(best.at));
    return best.at;
  });
  return marks
    .map(({ d }, i) => {
      const t = tags[i]!;
      return `<g class="fp-device" data-key="${esc(d.key)}"><title>${esc(`${d.ref} ${d.name}`)}</title>${planOutline(plan, f, d.size, d)}<text class="fp-tag" x="${n2(t.x)}" y="${n2(t.y + tag * 0.35)}" font-size="${tag}" font-family="${MONO}" text-anchor="middle" fill="${P.ink}" stroke="${P.white}" stroke-width="${n2(tag / 4)}" stroke-linejoin="round" paint-order="stroke">${esc(d.ref)}</text></g>`;
    })
    .join("");
}

/** The elevations' marks, clear of what is `taken` and of where the doors swing. */
function planMarks(plan: FloorPlan, f: PlanFrame, space: { width: number }, marks: readonly ElevationMark[], taken: readonly Box[]): string {
  const rooms = eachRoom(plan).map((r) => ({ r, pts: r.room.map((p) => planToPaper(plan, f, p)) }));
  const inside = (p: Pt) => rooms.some(({ pts }) => isIn(p, pts));
  const doors = rooms.flatMap(({ r }) =>
    openingsOnWalls(r).flatMap(({ opening, from, to }) => {
      if (opening.kind !== "door" || opening.flipY) return [];
      const [a, b] = [from, to].map((p) => planToPaper(plan, f, p)) as [Pt, Pt];
      const into = { x: a.y - b.y, y: b.x - a.x };
      const way = inside({ x: (a.x + b.x) / 2 + into.x * 0.05, y: (a.y + b.y) / 2 + into.y * 0.05 }) ? 1 : -1;
      return [boxOf([a, b, ...[a, b].map((p) => ({ x: p.x + into.x * way, y: p.y + into.y * way }))])];
    }),
  );
  return `<g class="fp-marks" pointer-events="none">${marksSvg(marks, plan, (p) => planToPaper(plan, f, p), inside, [...taken, ...doors], lengthSize(space.width))}</g>`;
}
const boxOf = (pts: readonly Pt[], by = 0): Box => {
  const [x, y] = [Math.min(...pts.map((p) => p.x)) - by, Math.min(...pts.map((p) => p.y)) - by];
  return { x, y, w: Math.max(...pts.map((p) => p.x)) + by - x, h: Math.max(...pts.map((p) => p.y)) + by - y };
};

const sizeText = (s: DeviceSize, unit: LengthUnit) => `${s.round ? `${formatSize(s.widthMm, unit)} round` : `${formatSize(s.widthMm, unit)} × ${formatSize(s.depthMm, unit)}`}${s.typical ? " (typical)" : ""}`;

/** What is on the plan, by tag. It leaves space for everything that will be, so the plan stays put while devices are placed. */
function planLegend({ items }: PlanDevices, unit: LengthUnit, most: number, unscaled = false): SheetLegend | undefined {
  if (!items.length) return undefined;
  const on = items.filter((i) => i.left.length < i.quantity);
  const typical = on.some((i) => i.size.typical);
  return {
    head: ["Tag", "Device", "Qty", "Width × depth"],
    rows: on.map((i) => [i.ref, i.name, i.left.length ? `${i.quantity - i.left.length} of ${i.quantity}` : String(i.quantity), sizeText(i.size, unit)]),
    widths: [14, 42, 14, 30],
    most: Math.max(items.length, most),
    note: `${unscaled ? "Seen from above. The plan isn't to scale yet." : "Outlines are to scale, seen from above."}${typical ? " Dashed: the typical size for its type." : ""}`,
  };
}

/** A room's floor plan sheet, its ceiling plan or a page added to it: how it is laid out, and what is on it. An added page has no devices. */
export function planSheet(plan: FloorPlan, optionId: string, content: PackageContent, layer: PlanLayer | "page" = "floor") {
  const { unit, paper } = content.doc;
  const design = content.sizes && layer !== "page" ? content.flowmaps[optionId]?.design : undefined;
  const devices = design && layer !== "page" ? planDevices(plan, design, designLookup(design), content.deviceTypes, layer) : undefined;
  // A ceiling plan on its room's floor plan is a sheet to lay over it: with as much space for the legend, both are drawn to the same scale and in the same place.
  const parts = content.doc.parts.filter((p) => p.optionId === optionId && (p.kind === "floor" || p.kind === "ceiling"));
  const paired = design && parts.length > 1 && parts.every((p) => planOfPart(content.doc, p)?.key === plan.key);
  const other = paired ? planDevices(plan, design, designLookup(design), content.deviceTypes, layer === "floor" ? "ceiling" : "floor") : undefined;
  const legend = devices && planLegend(devices, unit, other?.items.length ?? 0, plan.unscaled);
  const full = content.fills;
  const [whole, above] = [sheetDrawingArea({ paper, full }), sheetDrawingArea({ paper, legend, full })];
  // Until the first device is on it there is nothing to list, so the plan has the legend's space too. One that was put somewhere stays there.
  const bare = full && !devices?.placed.length && !other?.placed.length;
  const fit = bare ? whole : above;
  const space = plan.sheet ? above : fit;
  return {
    space,
    /** Which elevation each wall is on. */
    marks: design && layer === "floor" ? elevationMarks(content, optionId, (n) => sheetNumber(packagePart("elevations").hundred, n)) : [],
    below: whole.height - space.height,
    legend: space === whole ? undefined : legend,
    devices,
    frame: planFrame(plan, space, unit, full),
    /** The space it is fitted to, and the one its place on the sheet is kept in. */
    fit,
    kept: above,
    /** The scale it has when it fits the sheet, as it is written. */
    fitLabel: planFrame({ ...plan, sheet: undefined }, fit, unit, full).scaleLabel,
  };
}

/** The same plan put where a frame has it, for `planFrame` to draw it there again. */
export function planOnSheet(plan: FloorPlan, space: { width: number; height: number }, at: Pick<PlanFrame, "x" | "y">, scale: number): FloorPlan {
  const part = planPart(plan);
  const perUnit = plan.mmPerUnit / scale;
  const c = swing({ x: part.x + (part.width - plan.width) / 2, y: part.y + (part.height - plan.height) / 2 }, plan.angle);
  return { ...plan, sheet: { scale, x: at.x + ((part.width - space.width / perUnit) / 2 - c.x) * perUnit, y: at.y + ((part.height - space.height / perUnit) / 2 - c.y) * perUnit } };
}

/** Of the sheet, how much a room that was just picked takes. */
const LANDS_AT = 0.6;
/**
 * How far the middle of the room itself, inside its walls, is from the middle
 * of its frame on the paper. The frame takes in the walls and the space around,
 * which aren't the same on every side, and it is the room that should sit in
 * the middle of the sheet (Aditya, 2026-12-25). Nothing without an outline.
 */
export function middleOff(plan: Shown, f: PlanFrame): Pt {
  const all = [plan.room, ...(plan.moreRooms ?? []).map((r) => r.room)].flat();
  if (!hasWalls(plan)) return { x: 0, y: 0 };
  const on = all.map((p) => planToPaper(plan, f, p));
  const [xs, ys] = [on.map((p) => p.x), on.map((p) => p.y)];
  const c = middleOf(f);
  return { x: (Math.min(...xs) + Math.max(...xs)) / 2 - c.x, y: (Math.min(...ys) + Math.max(...ys)) / 2 - c.y };
}

/** A room as it lands on its sheet (Aditya, 2026-12-25): in the middle, with space around it to move and resize it, and to a standard scale once it has one. `sheet` is how it fills it. */
export function planLanded(plan: FloorPlan, { frame, fit, kept }: Pick<ReturnType<typeof planSheet>, "frame" | "fit" | "kept">, unit: LengthUnit): FloorPlan {
  const full = plan.mmPerUnit / frame.perUnit;
  const wanted = full / LANDS_AT;
  const off = (n: number) => Math.abs(Math.log(n / wanted));
  const scale = plan.unscaled ? wanted : planScales(unit).map((s) => s.n).filter((n) => n > full).sort((a, b) => off(a) - off(b))[0] ?? wanted;
  const by = full / scale;
  const [width, height] = [frame.width * by, frame.height * by];
  // The room itself in the middle: its frame goes the other way by as much as the room is off the frame's middle.
  const room = middleOff(plan, frame);
  return planOnSheet(plan, kept, { x: (fit.width - width) / 2 - room.x * by, y: (fit.height - height) / 2 - room.y * by }, scale);
}

/** The same plan turned around the middle of what the sheet shows of it, which stays where it is and as big. */
export function planTurned(plan: FloorPlan, { frame, kept }: Pick<ReturnType<typeof planSheet>, "frame" | "kept">, angle: number): FloorPlan {
  const { angle: _was, ...rest } = plan;
  return planOnSheet(angle ? { ...rest, angle } : rest, kept, frame, plan.mmPerUnit / frame.perUnit);
}

/** A plan to be drawn exactly where a sheet has it now, whatever the scale turns out to be (Aditya, 2026-12-25): a trace lies on its original, and setting the scale moves nothing. */
export function planInPlace(plan: FloorPlan, { frame, kept }: Pick<ReturnType<typeof planSheet>, "frame" | "kept">, mmPerUnit = plan.mmPerUnit): FloorPlan["sheet"] {
  const { sheet } = planOnSheet(plan, kept, frame, plan.mmPerUnit / frame.perUnit);
  const scale = mmPerUnit / frame.perUnit;
  return sheet && scale >= 1 && scale <= 100_000 ? { ...sheet, scale } : undefined;
}

/** How big the room is inside its walls, or several rooms together, in millimetres. Null without an outline or a scale. */
export function roomSize(plan: Pick<FloorPlan, "room" | "moreRooms" | "unscaled" | "mmPerUnit">): { widthMm: number; depthMm: number } | null {
  if (plan.unscaled || plan.room.length < 3) return null;
  const all = [plan.room, ...(plan.moreRooms ?? []).map((r) => r.room)].flat();
  const long = (of: "x" | "y") => (Math.max(...all.map((p) => p[of])) - Math.min(...all.map((p) => p[of]))) * plan.mmPerUnit;
  return { widthMm: long("x"), depthMm: long("y") };
}

/** The room's walls as they were outlined, drawn firmly over the architect's lines. */
export const planRoom = (plan: Shown, f: PlanFrame) =>
  !hasWalls(plan) || plan.traced === false
    ? ""
    : `<path class="fp-walls" d="${[plan, ...(plan.moreRooms ?? [])]
        .map((r) => {
          const at = (p: Pt) => planToPaper(plan, f, p);
          // It stops at each door, window and gap (Aditya, 2026-12-25).
          const gaps = openingsOnWalls({ room: r.room, walls: r.walls, openings: r.openings, mmPerUnit: plan.mmPerUnit }).map((o) => [at(o.from), at(o.to)] as [Pt, Pt]);
          const inside = r.room.map(at);
          return outlined(inside, [...gaps, ...noWallSpans(inside, r)]);
        })
        .join("")}" fill="none" stroke="${P.ink}" stroke-width="0.5" stroke-linejoin="miter" pointer-events="none"/>`;

/**
 * The doors, windows and gaps found in a picked room's walls, marked over the
 * architect's lines on the screen for checking (Aditya, 2026-12-25): a tinted
 * band across the wall, with a door's leaf and swing or a window's panes. Each
 * knows its room and its place, for the sheet to pick it. Never printed: the
 * drawing shows them already.
 */
export function foundOpenings(plan: Shown, f: PlanFrame): string {
  const rooms = [plan, ...(plan.moreRooms ?? [])];
  const marks = rooms.flatMap((r, i) => {
    const of = { room: r.room, walls: r.walls, openings: r.openings, mmPerUnit: plan.mmPerUnit };
    return openingsOnWalls(of).map((o) => {
      const thick = wallThick(of, o.wall) * f.perUnit;
      const { kind, wide, spot, jambs, thin } = openingShape(o, r.room, (p) => planToPaper(plan, f, p), thick);
      const band = [spot(0, 0), spot(wide, 0), spot(wide, thick), spot(0, thick)];
      return `<g class="fp-found-one" data-room="${i}" data-opening="${r.openings!.indexOf(o.opening)}" data-kind="${kind}"><path class="fp-found-band" d="${ring(band)}"/><path d="${jambs}" fill="none" stroke-width="0.5" stroke-linecap="square"/>${thin && `<path class="fp-found-in" d="${thin}" stroke-width="0.35"/>`}</g>`;
    });
  });
  return marks.length ? `<g class="fp-found">${marks.join("")}</g>` : "";
}

/** What of an odd-shaped crop's frame isn't in it, as blank paper. */
export function planCut(plan: Shown, f: PlanFrame): string {
  if (!plan.cropShape) return "";
  // A hair past the frame, or the drawing would show along its edge.
  const [x, y, w, h] = [f.x - 0.1, f.y - 0.1, f.width + 0.2, f.height + 0.2];
  return `<path class="fp-cut" fill="${P.white}" fill-rule="evenodd" pointer-events="none" d="M${n2(x)} ${n2(y)}h${n2(w)}v${n2(h)}h${n2(-w)}z${ring(plan.cropShape.map((p) => planToPaper(plan, f, p)))}"/>`;
}

/** How many steps the space around a room goes to nothing in. */
const SOFT_STEPS = 32;
/** How soon it does at most, as a power of how far it is from the edge. */
const SOFTEST = 24;
/**
 * What is outside the room and its walls, in gray (Aditya, 2026-12-25). The
 * space shown around it is strongest beside it and gone at its edge. The
 * color goes with a blend and the rest with lines ever closer to the walls, not
 * with filters: those would print as pixels.
 */
function planSoft(plan: Shown & Pick<FloorPlan, "fade" | "aroundFade">, f: PlanFrame): string {
  if (plan.room.length < 3) return "";
  // Well past the frame: a mask is soft at its own edge when it prints, and the drawing would show there as a line.
  const v = { ...f, x: f.x - 1, y: f.y - 1, width: f.width + 2, height: f.height + 2 };
  const all = [plan, ...(plan.moreRooms ?? []).map((r) => ({ ...r, mmPerUnit: plan.mmPerUnit }))];
  const d = all.map((r) => ring(shownCorners({ ...r, traced: plan.traced }).map((p) => planToPaper(plan, f, p)))).join("");
  // Measured from the room itself, so it is the same on every side, whatever each wall's thickness.
  const inner = all.map((r) => ring(r.room.map((p) => planToPaper(plan, f, p)))).join("");
  const far = (plan.around ?? 0) * f.perUnit;
  const box = `x="${n2(v.x)}" y="${n2(v.y)}" width="${n2(v.width)}" height="${n2(v.height)}"`;
  const id = `fp-soft-${hashOf(`${d}${inner}${n2(far)}|${plan.aroundFade ?? ""}|${box}`)}`;
  const mask = (name: string, kept: string, lines = "") => `<mask id="${id}${name}" maskUnits="userSpaceOnUse" ${box}><rect ${box} fill="white"/>${lines}<path d="${kept}" fill="black" stroke="none"/></mask>`;
  const gray = `${mask("g", d)}<rect ${box} fill="${P.white}" style="mix-blend-mode:saturation" mask="url(#${id}g)"/>`;
  if (plan.around === undefined) return `<g class="fp-gray" pointer-events="none">${gray}</g>${planFade(plan, f)}`;
  if (far <= 0) return planFade({ ...plan, fade: 100 }, f);
  // Full beside the room and nothing at the edge, without a step on the way (Aditya, 2026-12-25). More fade gets there sooner.
  const sooner = Math.min(SOFTEST, 100 / Math.max(1, 100 - (plan.aroundFade ?? DEFAULT_AROUND_FADE)));
  // From the edge in, each taking away some of what the last left of the veil.
  const veil = (i: number) => (i < 0 ? 1 : 1 - ((i + 0.5) / SOFT_STEPS) ** sooner);
  const steps = Array.from({ length: SOFT_STEPS }, (_, i) => `<path d="${inner}" stroke-opacity="${+(1 - veil(i) / veil(i - 1)).toFixed(4)}" stroke-width="${n2(2 * far * (1 - i / SOFT_STEPS))}"/>`).join("");
  return `<g class="fp-gray" pointer-events="none">${gray}</g><g class="fp-fade" pointer-events="none">${mask("", inner, `<g fill="none" stroke="black" stroke-linejoin="round">${steps}</g>`)}<rect ${box} fill="${P.white}" mask="url(#${id})"/></g>`;
}
const hashOf = (s: string) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7).toString(36);

/** What lies over the drawing outside the room. `soft`: as it is now, and not as in a package issued before. */
export const planOutside = (plan: Shown & Pick<FloorPlan, "fade" | "aroundFade">, f: PlanFrame, soft = true) => turnedAs(f, (soft ? planSoft : planFade)(plan, { ...f, angle: undefined }));

/** A veil over everything but the room and its walls, so the rooms next door stay in sight without competing with it. */
function planFade(plan: Shown & Pick<FloorPlan, "fade">, f: PlanFrame): string {
  const fade = plan.fade ?? DEFAULT_FADE;
  if (plan.room.length < 3 || !fade) return "";
  // Past the frame, or the drawing would show along its edge as a line.
  const v = { ...f, x: f.x - 1, y: f.y - 1, width: f.width + 2, height: f.height + 2 };
  if (plan.around !== undefined) return fadeAround([plan, ...(plan.moreRooms ?? [])].map((r) => r.room.map((p) => planToPaper(plan, f, p))), v, fade, plan.around * f.perUnit);
  const rooms = [plan, ...(plan.moreRooms ?? [])].map((r) => shownCorners({ room: r.room, walls: r.walls, mmPerUnit: plan.mmPerUnit, traced: plan.traced })).map((r) => r.map((p) => planToPaper(plan, f, p)));
  if (rooms.length > 1) return fadeAround(rooms, v, fade);
  const kept = ring(rooms[0]!);
  // The room can reach past the crop, where there is nothing to veil: this is cut to the crop.
  return `<svg class="fp-fade" x="${n2(v.x)}" y="${n2(v.y)}" width="${n2(v.width)}" height="${n2(v.height)}" viewBox="${n2(v.x)} ${n2(v.y)} ${n2(v.width)} ${n2(v.height)}" overflow="hidden" pointer-events="none"><path fill="${P.white}" fill-opacity="${n2(fade / 100)}" fill-rule="evenodd" d="M${n2(v.x)} ${n2(v.y)}h${n2(v.width)}v${n2(v.height)}h${n2(-v.width)}z${kept}"/></svg>`;
}

/** The same veil around several rooms, or this far from them. They share walls, so what is left out of it is cut with a mask, where a path would veil the overlaps. */
function fadeAround(rooms: Pt[][], f: PlanFrame, fade: number, by = 0): string {
  const d = rooms.map(ring).join("");
  // The same sheet is on the page more than once, with the same mask under the same name.
  const id = `fp-rooms-${hashOf(`${d}${by ? n2(by) : ""}`)}`;
  const box = `x="${n2(f.x)}" y="${n2(f.y)}" width="${n2(f.width)}" height="${n2(f.height)}"`;
  return `<g class="fp-fade" pointer-events="none"><mask id="${id}" maskUnits="userSpaceOnUse" ${box}><rect ${box} fill="white"/><path d="${d}" fill="black"${by ? ` stroke="black" stroke-width="${n2(2 * by)}" stroke-linejoin="miter" stroke-miterlimit="2"` : ""}/></mask><rect ${box} fill="${P.white}" fill-opacity="${n2(fade / 100)}" mask="url(#${id})"/></g>`;
}

/** The room's corners moved out by the thickness of the walls that meet there, in the plan's units. Sharp corners are cut short so none runs off. */
export const outerCorners = (plan: Pick<FloorPlan, "room" | "walls" | "mmPerUnit">): Pt[] => outerCornersOf(plan).flat();

/** Of a wall's thickness, how much more shows past the back of one that is as the architect drew it, so its outer line isn't half cut away. */
const PAST_WALL = 0.25;
/** How far a room's own part of the drawing goes: up to the back of its walls, and just past them until Rigg draws them. */
export const shownCorners = (plan: Pick<FloorPlan, "room" | "walls" | "mmPerUnit" | "traced">): Pt[] => outerCorners(plan.traced === false ? { ...plan, walls: plan.room.map((_, i) => wallThick(plan, i) * (1 + PAST_WALL)) } : plan);

/** A room's outer corners, corner by corner: one point, two where the walls don't meet, or none for a corner that is on the next one. */
export function outerCornersOf(plan: Pick<FloorPlan, "room" | "walls" | "mmPerUnit">): Pt[][] {
  const { room } = plan;
  const turn = windingOf(room);
  const all: Pt[][] = room.map(() => []);
  const pts = room.map((p, i) => ({ ...p, i, by: wallThick(plan, i) })).filter((p, i) => Math.hypot(p.x - room[(i + 1) % room.length]!.x, p.y - room[(i + 1) % room.length]!.y) > 1e-6);
  const out = (a: Pt, b: Pt) => {
    const l = Math.hypot(b.x - a.x, b.y - a.y) * turn;
    return { x: (b.y - a.y) / l, y: -(b.x - a.x) / l };
  };
  const at = (p: (typeof pts)[number], i: number): Pt[] => {
    const before = pts[(i + pts.length - 1) % pts.length]!;
    const [m, n] = [out(before, p), out(p, pts[(i + 1) % pts.length]!)];
    const [dm, dn] = [before.by, p.by];
    // An end of an open outline: the wall is cut square there.
    if (!dm || !dn) return dn ? [{ x: p.x, y: p.y }, { x: p.x + n.x * dn, y: p.y + n.y * dn }] : [{ x: p.x + m.x * dm, y: p.y + m.y * dm }, { x: p.x, y: p.y }];
    const k = 1 + m.x * n.x + m.y * n.y;
    const across = m.x * n.y - m.y * n.x;
    // Too sharp to meet, or one wall going on as a thicker one: a step.
    if (k < 0.2 || (Math.abs(across) < 0.2 && Math.abs(dm - dn) > 1e-6)) return [{ x: p.x + m.x * dm, y: p.y + m.y * dm }, { x: p.x + n.x * dn, y: p.y + n.y * dn }];
    if (Math.abs(across) < 0.2) return [{ x: p.x + ((m.x + n.x) / k) * dm, y: p.y + ((m.y + n.y) / k) * dm }];
    return [{ x: p.x + (dm * n.y - dn * m.y) / across, y: p.y + (dn * m.x - dm * n.x) / across }];
  };
  pts.forEach((p, i) => (all[p.i] = at(p, i)));
  return all;
}
const ring = (pts: Pt[]) => `M${pts.map((p) => `${n2(p.x)} ${n2(p.y)}`).join("L")}Z`;

/** A wall's outline with the `gaps` left out of it: its openings, and the sides that have no wall (the way back of an open outline, a gap cut out of a wall), given whole. */
function outlined(pts: Pt[], gaps: [Pt, Pt][]): string {
  const cuts = pts.map((p, i) => {
    const q = pts[(i + 1) % pts.length]!;
    const long = Math.hypot(q.x - p.x, q.y - p.y);
    if (long < 1e-6) return [];
    const u = { x: (q.x - p.x) / long, y: (q.y - p.y) / long };
    const on = (e: Pt) => (Math.abs((e.x - p.x) * u.y - (e.y - p.y) * u.x) < 1e-3 ? (e.x - p.x) * u.x + (e.y - p.y) * u.y : NaN);
    return gaps
      .map(([a, b]) => [on(a), on(b)].sort((x, y) => x - y).map((t) => Math.min(long, Math.max(0, t))) as [number, number])
      .filter(([a, b]) => b - a > 1e-6)
      .sort((x, y) => x[0] - y[0])
      .map(([a, b]) => [a, b].map((t) => ({ x: p.x + u.x * t, y: p.y + u.y * t, t })) as [Pt & { t: number }, Pt & { t: number }]);
  });
  const first = cuts.findIndex((c) => c.length);
  if (first < 0) return ring(pts);
  // Around once, starting with the wall of the first gap: the corners join up, and only gaps lift the pen.
  const xy = (p: Pt) => `${n2(p.x)} ${n2(p.y)}`;
  let d = `M${xy(pts[first]!)}`;
  for (let k = 0; k < pts.length; k++) {
    const i = (first + k) % pts.length;
    let reached = 0;
    for (const [a, b] of cuts[i]!) {
      if (a.t > reached) d += `L${xy(a)}`;
      if (b.t > reached) d += `M${xy(b)}`;
      reached = Math.max(reached, b.t);
    }
    d += `L${xy(pts[(i + 1) % pts.length]!)}`;
  }
  return d;
}

/** An opening as it is drawn, with `at` from the plan to the drawing and walls `thick` in the drawing's units: its cut edges, and its panes or leaf. */
export function openingShape({ opening, from, to, turned }: OpeningOnWall, room: readonly Pt[], at: (p: Pt) => Pt, thick: number) {
  const { kind, flipX, flipY } = opening;
  const turn = windingOf(room);
  const [p, q] = [at(from), at(to)];
  const wide = Math.hypot(q.x - p.x, q.y - p.y);
  const u = { x: (q.x - p.x) / wide, y: (q.y - p.y) / wide };
  // Out of the room, through the wall.
  const v = { x: u.y * turn, y: -u.x * turn };
  const spot = (along: number, out: number): Pt => ({ x: p.x + u.x * along + v.x * out, y: p.y + u.y * along + v.y * out });
  const xy = (e: Pt) => `${n2(e.x)} ${n2(e.y)}`;
  const line = (a: Pt, b: Pt) => `M${xy(a)}L${xy(b)}`;
  const jambs = line(spot(0, 0), spot(0, thick)) + line(spot(wide, 0), spot(wide, thick));
  let thin = "";
  if (kind === "window") thin = [0, 0.4, 0.6, 1].map((k) => line(spot(0, thick * k), spot(wide, thick * k))).join("");
  if (kind === "door") {
    const hinge = !!flipX !== turned ? wide : 0;
    const face = flipY ? thick : 0;
    const open = spot(hinge, face + (flipY ? wide : -wide));
    const [h, shut] = [spot(hinge, face), spot(wide - hinge, face)];
    const sweep = (open.x - h.x) * (shut.y - h.y) - (open.y - h.y) * (shut.x - h.x) > 0 ? 1 : 0;
    thin = `${line(h, open)}A${n2(wide)} ${n2(wide)} 0 0 ${sweep} ${xy(shut)}`;
  }
  return { kind, wide, spot, jambs, thin };
}

/**
 * An outline's walls as they are drawn, with `at` from the plan to the drawing
 * at `perUnit`: their `face` and `back` with the openings cut out, and what is
 * left between the two, as rings to fill by the even-odd rule.
 */
export function wallShapes(plan: Pick<FloorPlan, "room" | "walls" | "mmPerUnit">, on: readonly OpeningOnWall[], at: (p: Pt) => Pt, perUnit: number) {
  const inside = plan.room.map(at);
  const outside = outerCorners(plan).map(at);
  // Where there is no wall, neither face is drawn (Aditya, 2026-12-25: a gap splits the wall in two, each cut square at the gap).
  const none = noWallSpans(inside, plan);
  const openings = on.map((o) => {
    const thick = wallThick(plan, o.wall) * perUnit;
    return { ...openingShape(o, plan.room, at, thick), thick };
  });
  // An opening is one more outline to what fills the walls, so that stops at it.
  const holes = openings.map((o) => [o.spot(0, 0), o.spot(o.wide, 0), o.spot(o.wide, o.thick), o.spot(0, o.thick)]);
  const backs = openings.map((o) => [o.spot(0, o.thick), o.spot(o.wide, o.thick)] as [Pt, Pt]);
  return {
    inside,
    outside,
    openings,
    holes,
    none,
    backs,
    face: outlined(inside, [...openings.map((o) => [o.spot(0, 0), o.spot(o.wide, 0)] as [Pt, Pt]), ...none]),
    back: outlined(outside, [...backs, ...none]),
    fill: [outside, inside, ...holes].map(ring).join(""),
  };
}

// ── Colors ──────────────────────────────────────────────────────────────────

/** Soft enough for lines and text to stay easy to read on them. */
export const FILLS: Record<FillColor, string> = { green: palette.primary[250], blue: palette.info[250], violet: palette.violet[250], red: palette.error[250], amber: palette.warning[250], gray: palette.neutral[300] };

/**
 * The traced wall at a place, as far as it goes on without an opening, around
 * corners too: the closed shape that its lines make on the sheet, in pieces, in
 * the plan's units.
 */
export function wallRun(all: Shown, at: Pt): Pt[][] {
  const plan = roomUnder(all, at);
  const near = nearestWall(plan.room, at, plan.walls);
  if (!near) return [];
  const n = plan.room.length;
  const cuts = openingsOnWalls(plan);
  /** What is left of a wall between its openings, along it. */
  const parts = (wall: number): [number, number][] => {
    const line = noWall(plan, wall) ? null : wallLine(plan.room, wall);
    if (!line) return [];
    const holes = cuts.filter((o) => o.wall === wall).map((o) => [alongWall(line, o.from), alongWall(line, o.to)].sort((a, b) => a - b) as [number, number]).sort((a, b) => a[0] - b[0]);
    const out: [number, number][] = [];
    let from = 0;
    for (const [a, b] of [...holes, [line.long, line.long]]) (a! - from > 1e-6 && out.push([from, a!]), (from = Math.max(from, b!)));
    return out;
  };
  const corners = outerCornersOf(plan);
  const off = (part: [number, number]) => Math.max(part[0] - near.along, near.along - part[1], 0);
  const first = parts(near.wall).sort((a, b) => off(a) - off(b))[0];
  if (!first) return [];
  const run: { wall: number; part: [number, number] }[] = [{ wall: near.wall, part: first }];
  const longOf = (wall: number) => wallLine(plan.room, wall)!.long;
  const whole = (e: { wall: number; part: [number, number] }) => e.part[1] >= longOf(e.wall) - 1e-6;
  for (let e = run[0]!; whole(e) && run.length <= n; ) {
    const wall = (e.wall + 1) % n;
    const part = parts(wall)[0];
    if (!part || part[0] > 1e-6 || (wall === near.wall && part[0] === first[0])) break;
    run.push((e = { wall, part }));
  }
  for (let e = run[0]!; e.part[0] <= 1e-6 && run.length <= n; ) {
    const wall = (e.wall + n - 1) % n;
    const part = parts(wall).at(-1);
    if (!part || part[1] < longOf(wall) - 1e-6 || run.some((r) => r.wall === wall && r.part[0] === part[0])) break;
    run.unshift((e = { wall, part }));
  }
  return run.flatMap(({ wall, part: [a, b] }) => {
    const line = wallLine(plan.room, wall)!;
    const thick = wallThick(plan, wall);
    const [start, end] = [corners[wall]!, corners[(wall + 1) % n]!];
    const cut = (t: number, out: Pt[], which: "first" | "last"): Pt => (which === "last" && t <= 1e-6 && out.length ? out[out.length - 1]! : which === "first" && t >= line.long - 1e-6 && out.length ? out[0]! : onWall(line, t, thick));
    // An open outline's end is cut square, whatever is listed for its corner.
    const outA = noWall(plan, (wall + n - 1) % n) ? onWall(line, a, thick) : cut(a, start, "last");
    const outB = noWall(plan, (wall + 1) % n) ? onWall(line, b, thick) : cut(b, end, "first");
    const piece = [onWall(line, a), onWall(line, b), outB, outA];
    // Where two walls meet too sharply for their faces to, the corner between them is cut short.
    const next = b >= line.long - 1e-6 && end.length === 2 && !noWall(plan, (wall + 1) % n) && run.some((r) => r.wall === (wall + 1) % n && r.part[0] <= 1e-6);
    return next ? [piece, [onWall(line, b), end[0]!, end[1]!]] : [piece];
  });
}

/** An area of the drawing this much of the traced room's size, or that much larger, is the room. */
const THE_ROOM = 0.5;

/** What a color covers, as rings to fill in the plan's units, or null when it has nothing to: a room that was opened again waits until it is closed. */
export function fillRings(whole: Shown, fill: Pick<PlanFill, "at" | "rings" | "traced">): Pt[][] | null {
  const plan = roomUnder(whole, fill.at);
  if (!fill.traced) {
    if (!isClean(whole)) return fill.rings ?? null;
    // With the picture hidden, what was filled on it has nothing around it, but for the room itself.
    const share = fill.rings && isClosedRoom(plan) && isIn(fill.at, plan.room) ? areaOf(fill.rings[0]!) / areaOf(plan.room) : 0;
    return share > THE_ROOM && share < 1 / THE_ROOM ? [plan.room] : null;
  }
  if (!drawsRoom(whole)) return null;
  if (fill.traced === "room") return isClosedRoom(plan) ? [plan.room] : null;
  const run = wallRun(plan, fill.at);
  return run.length ? run : null;
}

/** An area as a path on the paper. The pieces of a wall lie side by side and all go the same way round; an area's holes are left out by the even-odd rule. */
export const fillPath = (plan: Shown, f: PlanFrame, rings: readonly Pt[][]) => rings.map((r) => ring(r.map((p) => planToPaper(plan, f, p)))).join("");

/**
 * The colors. Under a clean room's own lines they are drawn as they are. Over
 * the architect's drawing they darken the paper and leave its lines showing.
 */
export function planFills(plan: Shown, f: PlanFrame): string {
  const clean = isClean(plan);
  const paths = (plan.fills ?? []).flatMap((fill, i) => {
    const rings = fillRings(plan, fill);
    return rings ? [`<path data-fill="${i}" fill="${FILLS[fill.color]}" fill-rule="${fill.traced ? "nonzero" : "evenodd"}" d="${fillPath(plan, f, rings)}"/>`] : [];
  });
  // Each over the last one, and all of them together over the drawing.
  return paths.length ? `<g class="fp-fills" pointer-events="none">${paths.join("")}</g>` : "";
}

/** Several rooms drawn afresh beside each other (Aditya, 2026-12-26). They share walls, so each one's walls stop at the others' floors, and at their doors. */
function cleanRooms(plan: Shown, f: PlanFrame, over: boolean): string {
  const shapes = eachRoom(plan).map((r) => wallShapes(r, openingsOnWalls(r), (p) => planToPaper(plan, f, p), f.perUnit));
  const holes = shapes.flatMap((s) => s.holes);
  const hatch = shapes
    .map(({ outside, inside }, i) => {
      const [xs, ys] = [outside.map((p) => p.x), outside.map((p) => p.y)];
      return hatched([outside, inside], [...holes, ...shapes.flatMap((s, k) => (k === i ? [] : [s.inside]))], { l: Math.min(...xs), t: Math.min(...ys), r: Math.max(...xs), b: Math.max(...ys) });
    })
    .join("");
  const floors = over ? "" : `<path d="${shapes.map((s) => ring(s.inside)).join("")}" fill="${P.white}"/>${planFills(plan, f)}`;
  // The back of a wall two rooms share is not a line of its own.
  const lines = shapes
    .map((s, i) => outlined(s.outside, [...s.none, ...s.backs, ...insideOf(s.outside, shapes.flatMap((o, k) => (k === i ? [] : [o.outside])))]) + s.face)
    .join("")
    // A line of no length, where a stretch ends at a corner, would print as a dot.
    .replace(/M([^LMZ]+)L\1(?=[LM]|$)/g, "M$1");
  return `<g class="fp-clean"${over ? "" : ' pointer-events="none"'}>${floors}<g pointer-events="none">${hatch}</g><path d="${lines}" fill="none" stroke="${P.ink}" stroke-width="0.35" stroke-linejoin="miter" stroke-linecap="square" pointer-events="none"/>${over ? foundOpenings(plan, f) : shapes.flatMap((s) => s.openings).map(drawnOpening).join("")}</g>`;
}
/** The stretches of an outline whose far side is in one of the `others`. */
function insideOf(pts: Pt[], others: Pt[][]): [Pt, Pt][] {
  const turn = windingOf(pts);
  return pts.flatMap((p, i) => {
    const q = pts[(i + 1) % pts.length]!;
    const long = Math.hypot(q.x - p.x, q.y - p.y);
    if (long < 1e-6) return [];
    const u = { x: (q.x - p.x) / long, y: (q.y - p.y) / long };
    const on = (t: number, out = 0): Pt => ({ x: p.x + u.x * t + u.y * turn * out, y: p.y + u.y * t - u.x * turn * out });
    const side = (e: Pt) => (e.x - p.x) * -u.y + (e.y - p.y) * u.x;
    const along = (e: Pt) => (e.x - p.x) * u.x + (e.y - p.y) * u.y;
    // Every corner beside it and every side across it may be where that changes.
    const stops = others.flatMap((o) =>
      o.flatMap((a, k) => {
        const b = o[(k + 1) % o.length]!;
        const [sa, sb] = [side(a), side(b)];
        return [along(a), ...(sa < 0 !== sb < 0 ? [along(a) + ((along(b) - along(a)) * sa) / (sa - sb)] : [])];
      }),
    );
    const at = [0, ...stops.filter((t) => t > 0 && t < long).sort((x, y) => x - y), long];
    return at.slice(1).flatMap((t, k) => (t - at[k]! > 1e-3 && others.some((o) => isIn(on((t + at[k]!) / 2, 0.01), o)) ? [[on(at[k]!), on(t)] as [Pt, Pt]] : []));
  });
}
const drawnOpening = ({ kind, jambs, thin }: { kind: string; jambs: string; thin: string }) => `<g class="fp-opening" data-kind="${kind}"><path d="${jambs}" fill="none" stroke="${P.ink}" stroke-width="0.35" stroke-linecap="square"/>${thin && `<path d="${thin}" fill="none" stroke="${P.ink}" stroke-width="0.2"/>`}</g>`;

/** The room drawn afresh from its corners: walls in one even hatch, as areas have on the flowmap, around a white floor, with its doors and windows. */
export function cleanRoom(plan: Shown, f: PlanFrame, over = false): string {
  if (plan.moreRooms?.length) return cleanRooms(plan, f, over);
  const { inside, outside, openings, holes, face, back } = wallShapes(plan, openingsOnWalls(plan), (p) => planToPaper(plan, f, p), f.perUnit);
  // Laid over the picture, the openings are the marks that can be picked on the sheet, and the floor shows the picture.
  const drawn = over
    ? foundOpenings(plan, f)
    : openings.map(drawnOpening).join("");
  // Each hatch line is drawn, not a pattern: the same sheet is on the page more than once, and ids would meet.
  const [l, t, r, b] = [Math.min(...outside.map((p) => p.x)), Math.min(...outside.map((p) => p.y)), Math.max(...outside.map((p) => p.x)), Math.max(...outside.map((p) => p.y))];
  return `<g class="fp-clean"${over ? "" : ' pointer-events="none"'}>${over ? `<g pointer-events="none">${hatched([outside, inside], holes, { l, t, r, b })}</g>` : `<path d="${ring(inside)}" fill="${P.white}"/>${planFills(plan, f)}${hatched([outside, inside], holes, { l, t, r, b })}`}<path d="${back + face}" fill="none" stroke="${P.ink}" stroke-width="0.35" stroke-linejoin="miter" stroke-linecap="square" pointer-events="none"/>${drawn}</g>`;
}

/** The room drawn from its corners lies over the picture as a layer of its own (Aditya, 2026-12-25), unless it is hidden. */
export const isDrawnOver = (plan: Outlined) => !plan.clean && drawsRoom(plan);

const HATCH = 1.4;
/** 45 degree lines, kept to between the outlines by counting crossings, and out of the holes. */
function hatched(rings: Pt[][], holes: Pt[][], box: { l: number; t: number; r: number; b: number }): string {
  let d = "";
  // Along x - y = c, by how far across the page.
  const step = HATCH * Math.SQRT2;
  for (let c = Math.ceil((box.l - box.b) / step) * step; c < box.r - box.t; c += step) {
    const spans = (outlines: Pt[][]) => {
      const hits = outlines.flatMap((pts) =>
        pts.flatMap((p, i) => {
          const q = pts[(i + 1) % pts.length]!;
          const [u, v] = [p.x - p.y - c, q.x - q.y - c];
          return u < 0 !== v < 0 ? [p.x + ((q.x - p.x) * u) / (u - v)] : [];
        }),
      );
      hits.sort((a, b) => a - b);
      return hits.flatMap((x, i) => (i % 2 === 0 && i + 1 < hits.length ? [[x, hits[i + 1]!] as const] : []));
    };
    let kept = spans(rings);
    for (const hole of holes) for (const [from, to] of spans([hole])) kept = kept.flatMap(([a, b]) => (to <= a || from >= b ? [[a, b] as const] : ([[a, from], [to, b]] as const).filter(([x, y]) => y - x > 0.02)));
    for (const [a, b] of kept) d += `M${n2(a)} ${n2(a - c)}L${n2(b)} ${n2(b - c)}`;
  }
  return `<path d="${d}" fill="none" stroke="${P.grey}" stroke-width="0.18"/>`;
}

export const isIn = (p: Pt, pts: Pt[]) => pts.reduce((inside, a, i) => {
  const b = pts[(i + 1) % pts.length]!;
  return a.y > p.y !== b.y > p.y && p.x < a.x + ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) ? !inside : inside;
}, false);

/** Each wall's length, outside it, or inside where the next wall is in the way, or the edge of the sheet's `space`. A wall too short for its length goes without. Those inside are added to `taken`. */
function wallLengths(plan: Shown, f: PlanFrame, unit: LengthUnit, space?: { width: number; height: number }, taken?: Box[]): string {
  // An issued package keeps the small ones it had.
  const size = space ? lengthSize(space.width) : TAG;
  const letter = size * 0.62;
  const pts = plan.room.map((p) => planToPaper(plan, f, p));
  const walls = outerCorners(plan).map((p) => planToPaper(plan, f, p));
  const turn = windingOf(pts);
  // A door that opens out has its swing where the length would be.
  const swings = new Set(openingsOnWalls(plan).flatMap((o) => (o.opening.kind === "door" && o.opening.flipY ? [o.wall] : [])));
  return pts
    .map((a, i) => {
      if (plan.walls?.[i] === 0) return "";
      const outer = (space ? size * 1.2 : 4) + wallThick(plan, i) * f.perUnit;
      const b = pts[(i + 1) % pts.length]!;
      const long = Math.hypot(b.x - a.x, b.y - a.y);
      const text = formatLength((long / f.perUnit) * plan.mmPerUnit, unit);
      if (long < text.length * letter + 2) return "";
      const o = { x: ((b.y - a.y) / long) * turn, y: (-(b.x - a.x) / long) * turn };
      const u = { x: (b.x - a.x) / long, y: (b.y - a.y) / long };
      const line = (by: number) => [a, b].map((e) => ({ x: e.x + o.x * by, y: e.y + o.y * by })) as [Pt, Pt];
      const half = (text.length * letter) / 2 + 0.5;
      const blocked = swings.has(i) || [-half, 0, half].some((k) => isIn({ x: (a.x + b.x) / 2 + o.x * outer + u.x * k, y: (a.y + b.y) / 2 + o.y * outer + u.y * k }, walls));
      const past = space && line(outer + size / 2).some((e) => (Math.abs(o.x) > 0.5 && (e.x < 0 || e.x > space.width)) || (Math.abs(o.y) > 0.5 && (e.y < 0 || e.y > space.height)));
      const [p, q] = line(blocked || past ? (space ? -size : -3) : outer);
      if (blocked || past) taken?.push(boxOf([p, q], size / 2));
      const tick = (e: Pt) => `M${n2(e.x - u.x * 0.6 - o.x * 0.6)} ${n2(e.y - u.y * 0.6 - o.y * 0.6)}L${n2(e.x + u.x * 0.6 + o.x * 0.6)} ${n2(e.y + u.y * 0.6 + o.y * 0.6)}`;
      // Read from the bottom or the right of the sheet.
      let turned = (Math.atan2(u.y, u.x) * 180) / Math.PI;
      if (turned >= 89.9) turned -= 180;
      if (turned < -90.1) turned += 180;
      const mid = { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 };
      return `<path d="M${n2(p.x)} ${n2(p.y)}L${n2(q.x)} ${n2(q.y)}${tick(p)}${tick(q)}" fill="none" stroke="${P.grey}" stroke-width="0.2"/><text transform="translate(${n2(mid.x)} ${n2(mid.y)}) rotate(${n2(turned)})" y="${n2(size * 0.35)}" font-size="${size}" font-family="${MONO}" text-anchor="middle" fill="${P.ink}" stroke="${P.white}" stroke-width="${space ? n2(size / 2) : 1.2}" paint-order="stroke">${esc(text)}</text>`;
    })
    .join("");
}

/** The plan as it prints. `href` is a link to the stored drawing. One that was put somewhere runs on for `below` mm, under the legend, down to the title block. */
export function floorPlanSvg(plan: FloorPlan, space: { width: number; height: number }, unit: LengthUnit, href: string, placed: PlanDevice[] = [], { outlines, fades, softens, strong, largeTags, fills, lengths }: Pick<PackageContent, "outlines" | "fades" | "softens" | "strong" | "largeTags" | "fills" | "lengths"> = {}, below = 0, layer: PlanLayer = "floor", marks: readonly ElevationMark[] = []): string {
  const f = planFrame(plan, space, unit, fills);
  const tag = largeTags ? lengthSize(space.width) : TAG;
  // The marks go where the devices and what is written leave room, and are drawn under them.
  const inside: Box[] = [];
  const written = (r: Shown) => wallLengths(r, f, unit, lengths ? space : undefined, inside);
  const open = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${space.width} ${space.height}" width="${space.width}mm" height="${space.height}mm" role="img" aria-label="${layer === "ceiling" ? "Ceiling" : "Floor"} plan"${plan.sheet && below ? ` style="overflow:visible;clip-path:inset(0 0 ${n2(-below)}mm 0)"` : ""}>`;
  const dims = plan.dims?.length ? dimsSvg(plan.dims, planDims(plan, f, placed, layer, space.width), unit) : "";
  // Nothing is written on a room that is as the architect drew it.
  const told = lengths !== false && !plan.unscaled && plan.lengths !== false && plan.traced !== false;
  const finish = () => {
    const taken: Box[] = [];
    const devices = devicesSvg(plan, f, space, placed, tag, taken);
    return `${marks.length ? planMarks(plan, f, space, marks, [...taken, ...inside]) : ""}${devices}${dims}</svg>`;
  };
  if (isClean(plan)) return `${open}${cleanRoom(plan, f)}<g class="fp-lengths" pointer-events="none">${told ? eachRoom(plan).map(written).join("") : ""}</g>${finish()}`;
  const rooms = lengths && told && plan.room.length >= 3 ? [plan, ...(plan.moreRooms ?? []).map((r) => ({ ...plan, ...r, walls: r.walls, openings: undefined }))] : [];
  const walls = rooms.length ? `<g class="fp-lengths" pointer-events="none">${rooms.map(written).join("")}</g>` : "";
  const c = plan.crop;
  const n = (v: number) => +v.toFixed(3);
  // Drawn level, and turned as a whole. Only what is written on it stays level.
  const flat: PlanFrame = { ...f, angle: undefined };
  // Walls outside the crop are cut off with the rest of the plan, a hair past its edge so one along it keeps its full line.
  const kept = `x="${n(f.x - 1)}" y="${n(f.y - 1)}" width="${n(f.width + 2)}" height="${n(f.height + 2)}"`;
  const drawing =
    `<svg x="${n(f.x)}" y="${n(f.y)}" width="${n(f.width)}" height="${n(f.height)}" viewBox="${n(c.x)} ${n(c.y)} ${n(c.width)} ${n(c.height)}" preserveAspectRatio="none" overflow="hidden">` +
    `<image class="fp-source" href="${esc(href)}" width="${n(plan.width)}" height="${n(plan.height)}" preserveAspectRatio="none"${strong && !isDrawnOver(plan) ? "" : ` opacity="${PLAN_OPACITY}"`}/></svg>${fades ? planOutside(plan, flat, !!softens) : ""}${plan.fills?.length ? `<svg ${kept} viewBox="${n(f.x - 1)} ${n(f.y - 1)} ${n(f.width + 2)} ${n(f.height + 2)}" overflow="hidden" pointer-events="none" style="mix-blend-mode:multiply">${planFills(plan, flat)}</svg>` : ""}${outlines && plan.room.length ? `<svg ${kept} viewBox="${n(f.x - 1)} ${n(f.y - 1)} ${n(f.width + 2)} ${n(f.height + 2)}" overflow="hidden" pointer-events="none">${planRoom(plan, flat)}</svg>` : ""}${planCut(plan, flat)}${plan.room.length ? `<svg ${kept} viewBox="${n(f.x - 1)} ${n(f.y - 1)} ${n(f.width + 2)} ${n(f.height + 2)}" overflow="hidden">${isDrawnOver(plan) ? cleanRoom(plan, flat, true) : foundOpenings(plan, flat)}</svg>` : ""}`;
  return `${open}<g class="fp-drawing"${f.angle ? ` transform="${turnOf(f)}"` : ""}>${drawing}</g>${walls}${finish()}`;
}

/** The original and the trace of a room, both framed on the room at the same size, and the trace laid over the original. */
export function planLooks(plan: Pick<FloorPlan, "width" | "height" | "crop" | "mmPerUnit" | "room" | "walls" | "openings">, unit: LengthUnit, href: string) {
  const shown: Shown = { ...plan, clean: true };
  const part = planPart(shown);
  // As much paper as the room and its lengths take, with the room's longer side always as long.
  const perUnit = 150 / Math.max(part.width, part.height);
  const edge = DIMS + 3;
  const f: PlanFrame = { x: edge, y: edge, width: part.width * perUnit, height: part.height * perUnit, perUnit, scaleLabel: "" };
  const start = planToPaper(shown, f, { x: 0, y: 0 });
  const image = `<image href="${esc(href)}" x="${n2(start.x)}" y="${n2(start.y)}" width="${n2(plan.width * perUnit)}" height="${n2(plan.height * perUnit)}" preserveAspectRatio="none"/>`;
  const svg = (inner: string) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n2(f.width + 2 * edge)} ${n2(f.height + 2 * edge)}">${inner}</svg>`;
  return {
    original: svg(image),
    traced: svg(cleanRoom(shown, f)),
    both: svg(`${image}<g style="mix-blend-mode:multiply">${cleanRoom(shown, f)}</g>`),
  };
}
