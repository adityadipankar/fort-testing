/**
 * Smart alignment while dragging, as in drawing tools: a moved box snaps so
 * its left, centre or right edge (and top, middle or bottom) lines up with
 * the same lines of other boxes nearby, and guide lines show which ones line up.
 *
 * Plain geometry with no units: the flowmap uses canvas px, the sketch uses
 * millimetres. Both the web editors and the mobile sketch canvas can use it.
 */
import { shapeBounds, shapeVertices, type Bounds } from "./geometry";
import type { Point, RoomDesign } from "./model";
import { backgroundBounds } from "./survey";

/** A box by its top-left corner and size. A point is a box with no size. */
export interface SnapBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * A guide to draw. axis "x": a vertical line at x = `at`, from y = `from` to `to`.
 * axis "y": a horizontal line at y = `at`, from x = `from` to `to`.
 */
export interface SnapGuide {
  axis: "x" | "y";
  at: number;
  from: number;
  to: number;
}

export interface SnapResult {
  /** How far to move the box so it lines up (0 when nothing is close enough). */
  dx: number;
  dy: number;
  guides: SnapGuide[];
}

/** The three lines of a box along one axis: start, centre, end. */
function lines(b: SnapBox, axis: "x" | "y"): number[] {
  const s = axis === "x" ? b.x : b.y;
  const len = axis === "x" ? b.w : b.h;
  return len === 0 ? [s] : [s, s + len / 2, s + len];
}

/** The smallest shift (within `threshold`) that puts one of the box's lines on one of the others'. */
function bestShift(moving: SnapBox, others: SnapBox[], axis: "x" | "y", threshold: number): number | null {
  let best: number | null = null;
  const mine = lines(moving, axis);
  for (const o of others)
    for (const t of lines(o, axis))
      for (const m of mine) {
        const d = t - m;
        if (Math.abs(d) <= threshold && (best === null || Math.abs(d) < Math.abs(best))) best = d;
      }
  return best;
}

/**
 * Snap `moving` (where the pointer would put it) to `others`.
 * `threshold` is how close a line has to be to snap, in the same units as the
 * boxes: pass a few screen pixels divided by the zoom, so it feels the same at
 * every zoom level.
 */
export function snapBox(moving: SnapBox, others: SnapBox[], threshold: number): SnapResult {
  const dx = bestShift(moving, others, "x", threshold);
  const dy = bestShift(moving, others, "y", threshold);
  const snapped = { ...moving, x: moving.x + (dx ?? 0), y: moving.y + (dy ?? 0) };
  return { dx: dx ?? 0, dy: dy ?? 0, guides: [...(dx === null ? [] : guidesFor(snapped, others, "x")), ...(dy === null ? [] : guidesFor(snapped, others, "y"))] };
}

/** One guide per line the snapped box shares with other boxes, spanning all of them. */
function guidesFor(box: SnapBox, others: SnapBox[], axis: "x" | "y"): SnapGuide[] {
  const eps = 0.5;
  const cross = (b: SnapBox): [number, number] => (axis === "x" ? [b.y, b.y + b.h] : [b.x, b.x + b.w]);
  const out: SnapGuide[] = [];
  for (const at of lines(box, axis)) {
    const hits = others.filter((o) => lines(o, axis).some((t) => Math.abs(t - at) <= eps));
    if (!hits.length) continue;
    const spans = [box, ...hits].map(cross);
    out.push({ axis, at, from: Math.min(...spans.map((s) => s[0])), to: Math.max(...spans.map((s) => s[1])) });
  }
  return out;
}

// ------------------------------------------------------------------ sketch

/** Something on the sketch that can be dragged. */
export type SketchSnapItem = { kind: "object" | "shape" | "fixture" | "annotation" | "background"; id: string };

/** Object symbols are drawn 640 mm across on the plan (web and mobile). */
export const SKETCH_OBJECT_RADIUS_MM = 320;

const fromBounds = (b: Bounds): SnapBox => ({ x: b.minX, y: b.minY, w: b.maxX - b.minX, h: b.maxY - b.minY });
const atPoint = (p: Point, r = 0): SnapBox => ({ x: p.x - r, y: p.y - r, w: 2 * r, h: 2 * r });

/** The box of a sketch item (mm), or null if it isn't drawn on the plan. */
export function sketchItemBox(d: RoomDesign, it: SketchSnapItem, objectRadiusMm = SKETCH_OBJECT_RADIUS_MM): SnapBox | null {
  if (it.kind === "object") {
    const o = d.objects.find((x) => x.id === it.id);
    return o?.placement.kind === "area" && o.placement.position ? atPoint(o.placement.position, objectRadiusMm) : null;
  }
  if (it.kind === "shape") {
    const s = d.sketch.shapes.find((x) => x.id === it.id);
    return s ? fromBounds(shapeBounds(s)) : null;
  }
  if (it.kind === "fixture") {
    const f = d.sketch.fixtures.find((x) => x.id === it.id);
    return f ? atPoint(f.position) : null;
  }
  if (it.kind === "annotation") {
    const a = d.sketch.annotations.find((x) => x.id === it.id);
    return a ? atPoint(a.position) : null;
  }
  const bg = d.sketch.background;
  return bg ? fromBounds(backgroundBounds(bg)) : null;
}

/**
 * What a dragged sketch item (or a shape's corner) can line up with: other
 * objects, the bounds and corners of shapes, doors, windows and notes. Not the
 * floor plan image, which is usually far bigger than the room.
 * `skip` leaves out the item being dragged; `skipVertex` leaves out one corner
 * (the one being dragged) while keeping the rest of its shape's corners.
 */
export function sketchSnapTargets(d: RoomDesign, skip: SketchSnapItem | null, skipVertex?: { shapeId: string; index: number }, objectRadiusMm = SKETCH_OBJECT_RADIUS_MM): SnapBox[] {
  const out: SnapBox[] = [];
  const skipped = (kind: SketchSnapItem["kind"], id: string) => skip?.kind === kind && skip.id === id;
  for (const o of d.objects) if (o.placement.kind === "area" && o.placement.position && !skipped("object", o.id)) out.push(atPoint(o.placement.position, objectRadiusMm));
  for (const s of d.sketch.shapes) {
    if (skipped("shape", s.id)) continue;
    const vx = skipVertex?.shapeId === s.id;
    // A rectangle's other corners move with the dragged one; a polygon's stay put.
    if (vx && s.kind === "rectangle") continue;
    if (!vx) out.push(fromBounds(shapeBounds(s)));
    if (s.kind !== "circle") shapeVertices(s).forEach((p, i) => (!vx || i !== skipVertex!.index) && out.push(atPoint(p)));
  }
  for (const f of d.sketch.fixtures) if (!skipped("fixture", f.id)) out.push(atPoint(f.position));
  for (const a of d.sketch.annotations) if (!skipped("annotation", a.id)) out.push(atPoint(a.position));
  return out;
}
