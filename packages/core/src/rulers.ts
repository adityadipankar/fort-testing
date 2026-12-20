import type { Point, RoomDesign, SketchGuide } from "./model";

/** Grid and ruler steps in mm, from fine to coarse. */
const STEPS_MM = [10, 25, 50, 100, 250, 500, 1000, 2500, 5000, 10000, 25000, 50000, 100000];

/** The finest step that is at least `minPx` apart on screen at `scale` px per mm. */
export function stepForScale(scale: number, minPx: number): number {
  return STEPS_MM.find((s) => s * scale >= minPx) ?? STEPS_MM[STEPS_MM.length - 1]!;
}

/** The sketch grid's spacing in mm at a zoom: its dots stay at least 16 px apart. */
export const gridStepMm = (scale: number) => stepForScale(scale, 16);

export const snapToGrid = (p: Point, stepMm: number): Point => ({ x: Math.round(p.x / stepMm) * stepMm + 0, y: Math.round(p.y / stepMm) * stepMm + 0 });

/**
 * Ticks for a ruler showing plan positions `fromMm`..`toMm`: labelled major
 * ticks at least 72 px apart, with minor ticks between them.
 */
export function rulerTicks(fromMm: number, toMm: number, scale: number): { major: number[]; minor: number[] } {
  const major = stepForScale(scale, 72);
  const minor = stepForScale(scale, 8);
  const ticks = (step: number) => {
    const out: number[] = [];
    for (let v = Math.ceil(fromMm / step) * step; v <= toMm && out.length < 2000; v += step) out.push(v + 0);
    return out;
  };
  const majors = ticks(major);
  return { major: majors, minor: minor < major ? ticks(minor).filter((v) => v % major !== 0) : [] };
}

/** Add or move a ruler guide. */
export function setGuide(d: RoomDesign, guide: SketchGuide): RoomDesign {
  const guides = d.sketch.guides ?? [];
  const next = guides.some((g) => g.id === guide.id) ? guides.map((g) => (g.id === guide.id ? guide : g)) : [...guides, guide];
  return { ...d, sketch: { ...d.sketch, guides: next } };
}

export function deleteGuide(d: RoomDesign, id: string): RoomDesign {
  return { ...d, sketch: { ...d.sketch, guides: (d.sketch.guides ?? []).filter((g) => g.id !== id) } };
}
