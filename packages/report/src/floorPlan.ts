import { designLookup, formatSize, isImperial, planDevices, type DeviceSize, type FloorPlan, type LengthUnit, type PackageContent, type PlanDevice, type PlanDevices, type PlanSpot } from "@signal/core";
import { fontFamily, palette } from "@signal/tokens";
import { sheetDrawingArea, type SheetLegend } from "./export";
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
/** How strongly the architect's lines print. */
const PLAN_OPACITY = 0.45;

export interface PlanFrame {
  /** Where the cropped part starts on the paper. */
  x: number;
  y: number;
  width: number;
  height: number;
  /** Millimetres of paper for one unit of the plan. */
  perUnit: number;
  scaleLabel: string;
}

/** The scale a plan prints at in a space, and where it lands. */
export function planFrame(plan: Pick<FloorPlan, "crop" | "mmPerUnit">, space: { width: number; height: number }, unit: LengthUnit): PlanFrame {
  const [w, h] = [plan.crop.width * plan.mmPerUnit, plan.crop.height * plan.mmPerUnit];
  const least = Math.max(w / space.width, h / space.height);
  const round = Math.max(1, Math.ceil(least / 500) * 500);
  const s = (isImperial(unit) ? IMPERIAL : METRIC).find((x) => x.n >= least) ?? { n: round, label: `1:${round}` };
  const [width, height] = [w / s.n, h / s.n];
  return { x: (space.width - width) / 2, y: (space.height - height) / 2, width, height, perUnit: plan.mmPerUnit / s.n, scaleLabel: s.label };
}

const TAG = 2.4;
const LETTER = TAG * 0.62;
/** The smallest anything is drawn, so a wall plate can still be seen, and taken hold of. */
const LEAST = 0.6;
const HOLD = 4;
const n2 = (v: number) => +v.toFixed(2);

/** How big a device's outline is on the paper, and which way round. */
const outline = (size: DeviceSize, perMm: number) => ({ w: Math.max(LEAST, size.widthMm * perMm), d: Math.max(LEAST, size.depthMm * perMm) });

/** Where a spot on the plan is on the paper, and back. */
export const planToPaper = (plan: Pick<FloorPlan, "crop">, f: PlanFrame, p: { x: number; y: number }) => ({ x: f.x + (p.x - plan.crop.x) * f.perUnit, y: f.y + (p.y - plan.crop.y) * f.perUnit });
export const paperToPlan = (plan: Pick<FloorPlan, "crop">, f: PlanFrame, p: { x: number; y: number }) => ({ x: plan.crop.x + (p.x - f.x) / f.perUnit, y: plan.crop.y + (p.y - f.y) / f.perUnit });

/** A device's outline from above, on the paper. Dashed when its size is only the usual one for its type. */
export function planOutline(plan: Pick<FloorPlan, "crop" | "mmPerUnit">, f: PlanFrame, size: DeviceSize, at: PlanSpot): string {
  const { x, y } = planToPaper(plan, f, at);
  const { w, d } = outline(size, f.perUnit / plan.mmPerUnit);
  const look = `class="fp-shape" fill="${P.white}" stroke="${P.ink}" stroke-width="0.3"${size.typical ? ' stroke-dasharray="1 0.7"' : ""}`;
  const turn = `transform="translate(${n2(x)} ${n2(y)}) rotate(${n2(at.angle)})"`;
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

/** The devices with their tags. A tag goes inside an outline that has room for it, else beside it where nothing else is: into the room first. */
function devicesSvg(plan: FloorPlan, f: PlanFrame, space: { width: number; height: number }, placed: PlanDevice[]): string {
  const perMm = f.perUnit / plan.mmPerUnit;
  const marks = placed.map((d) => {
    const c = planToPaper(plan, f, d);
    const o = outline(d.size, perMm);
    const [cos, sin] = [Math.cos((d.angle * Math.PI) / 180), Math.sin((d.angle * Math.PI) / 180)];
    // What it covers on the page, turned.
    const [w, h] = [Math.abs(o.w * cos) + Math.abs(o.d * sin), Math.abs(o.w * sin) + Math.abs(o.d * cos)];
    return { d, c, w, h, box: { x: c.x - w / 2, y: c.y - h / 2, w, h }, wide: d.ref.length * LETTER, front: { x: -sin, y: cos } };
  });
  const taken: Box[] = marks.map((m) => m.box);
  const page: Box = { x: 0, y: 0, w: space.width, h: space.height };
  const tags = marks.map((m) => {
    if (m.w > m.wide + 1 && m.h > TAG + 0.8) return { x: m.c.x, y: m.c.y };
    const [gx, gy] = [m.w / 2 + 0.8 + m.wide / 2, m.h / 2 + 0.5 + TAG / 2];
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
    const spots = [1, 2].flatMap((far) => ways.map((v) => ({ v, far, at: { x: m.c.x + v.x * gx, y: m.c.y + v.y * (gy + (far - 1) * TAG * 1.2) } })));
    const boxAt = (p: { x: number; y: number }): Box => ({ x: p.x - m.wide / 2, y: p.y - TAG / 2, w: m.wide, h: TAG });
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
      return `<g class="fp-device" data-key="${esc(d.key)}"><title>${esc(`${d.ref} ${d.name}`)}</title>${planOutline(plan, f, d.size, d)}<text class="fp-tag" x="${n2(t.x)}" y="${n2(t.y + TAG * 0.35)}" font-size="${TAG}" font-family="${MONO}" text-anchor="middle" fill="${P.ink}" stroke="${P.white}" stroke-width="0.6" stroke-linejoin="round" paint-order="stroke">${esc(d.ref)}</text></g>`;
    })
    .join("");
}

const sizeText = (s: DeviceSize, unit: LengthUnit) => `${s.round ? `${formatSize(s.widthMm, unit)} round` : `${formatSize(s.widthMm, unit)} × ${formatSize(s.depthMm, unit)}`}${s.typical ? " (typical)" : ""}`;

/** What is on the plan, by tag. It leaves space for everything that will be, so the plan stays put while devices are placed. */
function planLegend({ items }: PlanDevices, unit: LengthUnit): SheetLegend | undefined {
  if (!items.length) return undefined;
  const on = items.filter((i) => i.left.length < i.quantity);
  const typical = on.some((i) => i.size.typical);
  return {
    head: ["Tag", "Device", "Qty", "Width × depth"],
    rows: on.map((i) => [i.ref, i.name, i.left.length ? `${i.quantity - i.left.length} of ${i.quantity}` : String(i.quantity), sizeText(i.size, unit)]),
    widths: [14, 42, 14, 30],
    most: items.length,
    note: `Outlines are to scale, seen from above.${typical ? " Dashed: the typical size for its type." : ""}`,
  };
}

/** A room's floor plan sheet: how it is laid out, and what is on it. */
export function planSheet(plan: FloorPlan, optionId: string, content: PackageContent) {
  const { unit, paper } = content.doc;
  const design = content.sizes ? content.flowmaps[optionId]?.design : undefined;
  const devices = design ? planDevices(plan, design, designLookup(design), content.deviceTypes) : undefined;
  const legend = devices && planLegend(devices, unit);
  const space = sheetDrawingArea({ paper, legend });
  return { space, legend, devices, frame: planFrame(plan, space, unit) };
}

/** The room's walls as they were outlined, drawn firmly over the architect's lines. */
export const planRoom = (plan: Pick<FloorPlan, "room" | "crop">, f: PlanFrame) =>
  plan.room.length < 3 ? "" : `<path class="fp-walls" d="M${plan.room.map((p) => planToPaper(plan, f, p)).map((p) => `${n2(p.x)} ${n2(p.y)}`).join("L")}Z" fill="none" stroke="${P.ink}" stroke-width="0.5" stroke-linejoin="miter" pointer-events="none"/>`;

/** The plan as it prints. `href` is a link to the stored drawing. */
export function floorPlanSvg(plan: FloorPlan, space: { width: number; height: number }, unit: LengthUnit, href: string, placed: PlanDevice[] = [], outline = false): string {
  const f = planFrame(plan, space, unit);
  const c = plan.crop;
  const n = (v: number) => +v.toFixed(3);
  // Walls outside the crop are cut off with the rest of the plan, a hair past its edge so one along it keeps its full line.
  const kept = `x="${n(f.x - 1)}" y="${n(f.y - 1)}" width="${n(f.width + 2)}" height="${n(f.height + 2)}"`;
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${space.width} ${space.height}" width="${space.width}mm" height="${space.height}mm" role="img" aria-label="Floor plan">` +
    `<svg x="${n(f.x)}" y="${n(f.y)}" width="${n(f.width)}" height="${n(f.height)}" viewBox="${n(c.x)} ${n(c.y)} ${n(c.width)} ${n(c.height)}" preserveAspectRatio="none" overflow="hidden">` +
    `<image href="${esc(href)}" width="${n(plan.width)}" height="${n(plan.height)}" preserveAspectRatio="none" opacity="${PLAN_OPACITY}"/></svg>${outline && plan.room.length ? `<svg ${kept} viewBox="${n(f.x - 1)} ${n(f.y - 1)} ${n(f.width + 2)} ${n(f.height + 2)}" overflow="hidden" pointer-events="none">${planRoom(plan, f)}</svg>` : ""}${devicesSvg(plan, f, space, placed)}</svg>`
  );
}
