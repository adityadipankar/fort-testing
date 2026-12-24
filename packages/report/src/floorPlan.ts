import { isImperial, type FloorPlan, type LengthUnit } from "@signal/core";
import { esc } from "./svg";

/*
 * A room's floor plan on its sheet: the cropped part of the architect's
 * drawing, in light gray so what goes on top of it stands out, at the largest
 * standard scale that fits. Drawn in millimetres of paper.
 */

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

/** The plan as it prints. `href` is a link to the stored drawing. */
export function floorPlanSvg(plan: FloorPlan, space: { width: number; height: number }, unit: LengthUnit, href: string): string {
  const f = planFrame(plan, space, unit);
  const c = plan.crop;
  const n = (v: number) => +v.toFixed(3);
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${space.width} ${space.height}" width="${space.width}mm" height="${space.height}mm" role="img" aria-label="Floor plan">` +
    `<svg x="${n(f.x)}" y="${n(f.y)}" width="${n(f.width)}" height="${n(f.height)}" viewBox="${n(c.x)} ${n(c.y)} ${n(c.width)} ${n(c.height)}" preserveAspectRatio="none" overflow="hidden">` +
    `<image href="${esc(href)}" width="${n(plan.width)}" height="${n(plan.height)}" preserveAspectRatio="none" opacity="${PLAN_OPACITY}"/></svg></svg>`
  );
}
