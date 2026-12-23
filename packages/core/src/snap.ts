/**
 * Smart alignment while dragging, as in drawing tools: a moved box snaps so
 * its left, centre or right edge (and top, middle or bottom) lines up with
 * the same lines of other boxes nearby, and guide lines show which ones line up.
 *
 * Plain geometry with no units: the flowmap uses canvas px, the sketch uses
 * millimetres. Both the web editors and the mobile sketch canvas can use it.
 */
import { shapeBounds, shapeVertices, snapOrthogonal, type Bounds } from "./geometry";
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
export const SKETCH_OBJECT_RADIUS_MM = 260;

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

// ---------------------------------------------------------- align/distribute

export type ArrangeOp = "left" | "hcenter" | "right" | "top" | "vcenter" | "bottom" | "hspace" | "vspace";

/**
 * Line up or evenly space several boxes (Figma's align and distribute).
 * Align moves every box to the outermost edge (or the middle) of them all;
 * distribute keeps the first and last box and makes the gaps between them equal.
 * Returns the new top-left of each box that moves.
 */
export function arrangeBoxes(boxes: Record<string, SnapBox>, op: ArrangeOp): Record<string, { x: number; y: number }> {
  const ids = Object.keys(boxes);
  const out: Record<string, { x: number; y: number }> = {};
  if (ids.length < 2) return out;
  const all = ids.map((id) => boxes[id]!);
  const minX = Math.min(...all.map((b) => b.x));
  const maxX = Math.max(...all.map((b) => b.x + b.w));
  const minY = Math.min(...all.map((b) => b.y));
  const maxY = Math.max(...all.map((b) => b.y + b.h));
  const set = (id: string, x: number, y: number) => {
    const b = boxes[id]!;
    if (Math.round(x) !== Math.round(b.x) || Math.round(y) !== Math.round(b.y)) out[id] = { x: Math.round(x), y: Math.round(y) };
  };
  if (op === "hspace" || op === "vspace") {
    if (ids.length < 3) return out;
    const h = op === "hspace";
    const sorted = [...ids].sort((a, b) => (h ? boxes[a]!.x - boxes[b]!.x : boxes[a]!.y - boxes[b]!.y));
    const size = sorted.reduce((s, id) => s + (h ? boxes[id]!.w : boxes[id]!.h), 0);
    const gapSize = ((h ? maxX - minX : maxY - minY) - size) / (sorted.length - 1);
    let at = h ? minX : minY;
    for (const id of sorted) {
      const b = boxes[id]!;
      if (h) set(id, at, b.y);
      else set(id, b.x, at);
      at += (h ? b.w : b.h) + gapSize;
    }
    return out;
  }
  for (const id of ids) {
    const b = boxes[id]!;
    if (op === "left") set(id, minX, b.y);
    else if (op === "right") set(id, maxX - b.w, b.y);
    else if (op === "hcenter") set(id, (minX + maxX) / 2 - b.w / 2, b.y);
    else if (op === "top") set(id, b.x, minY);
    else if (op === "bottom") set(id, b.x, maxY - b.h);
    else set(id, b.x, (minY + maxY) / 2 - b.h / 2);
  }
  return out;
}

/**
 * Tidy the cards of a flowmap area: neat columns, evenly spaced, from the area's
 * padding. Cards keep the column they're roughly in (within half a card of its
 * leftmost one) and their order down it. `fixed` cards (locked ones) stay where
 * they are, and the others step past them. Positions are from the area's top-left
 * corner; returns the new place of each card that moves.
 */
export function tidyCards(
  cards: Record<string, { x: number; y: number; h: number }>,
  o: { cardW: number; left: number; top: number; gap: number; colGap: number; fixed?: (id: string) => boolean },
): Record<string, { x: number; y: number }> {
  const out: Record<string, { x: number; y: number }> = {};
  const columns: { x: number; ids: string[] }[] = [];
  for (const id of Object.keys(cards).sort((a, b) => cards[a]!.x - cards[b]!.x)) {
    const col = columns.at(-1);
    if (col && cards[id]!.x - col.x < o.cardW / 2) col.ids.push(id);
    else columns.push({ x: cards[id]!.x, ids: [id] });
  }
  const held = Object.keys(cards)
    .filter((id) => o.fixed?.(id))
    .map((id) => cards[id]!)
    .sort((a, b) => a.y - b.y);
  columns.forEach((col, i) => {
    const x = o.left + i * (o.cardW + o.colGap);
    let y = o.top;
    for (const id of col.ids.filter((c) => !o.fixed?.(c)).sort((a, b) => cards[a]!.y - cards[b]!.y || cards[a]!.x - cards[b]!.x)) {
      const c = cards[id]!;
      for (const f of held) if (Math.abs(f.x - x) < o.cardW && y < f.y + f.h + o.gap && f.y < y + c.h + o.gap) y = f.y + f.h + o.gap;
      const at = { x: Math.round(x), y: Math.round(y) };
      if (at.x !== Math.round(c.x) || at.y !== Math.round(c.y)) out[id] = at;
      y += c.h + o.gap;
    }
  });
  return out;
}

/** The box around several boxes. */
export function unionBox(boxes: SnapBox[]): SnapBox | null {
  if (!boxes.length) return null;
  const x = Math.min(...boxes.map((b) => b.x));
  const y = Math.min(...boxes.map((b) => b.y));
  return { x, y, w: Math.max(...boxes.map((b) => b.x + b.w)) - x, h: Math.max(...boxes.map((b) => b.y + b.h)) - y };
}

/** Do two boxes touch or overlap? */
export function boxesTouch(a: SnapBox, b: SnapBox): boolean {
  return a.x <= b.x + b.w && b.x <= a.x + a.w && a.y <= b.y + b.h && b.y <= a.y + a.h;
}

/** Is `inner` wholly inside `outer`? */
export function boxInside(inner: SnapBox, outer: SnapBox): boolean {
  return inner.x >= outer.x && inner.y >= outer.y && inner.x + inner.w <= outer.x + outer.w && inner.y + inner.h <= outer.y + outer.h;
}

/** The members of each usable group (two or more of them still exist), by group id. */
export function liveGroups(groups: { id: string; ids: string[] }[] | undefined, exists: (id: string) => boolean): Map<string, string[]> {
  const out = new Map<string, string[]>();
  for (const g of groups ?? []) {
    const ids = g.ids.filter(exists);
    if (ids.length >= 2) out.set(g.id, ids);
  }
  return out;
}

/**
 * Where the next point of a polygon being drawn lands. Close to the first
 * point (with three or more placed) it lands right on it, to close the shape.
 * Otherwise a wall within a few degrees of level or plumb is squared up, and the
 * point lines up with any earlier point that is within `tol` across or down,
 * the first point above all, so the last corner meets the first wall square.
 * `guides` are the lines it lined up along. `free` (⌘/Ctrl held) turns it all off.
 */
export function snapPolygonPoint(
  points: Point[],
  at: Point,
  tol: number,
  free = false,
  closeTol = tol,
): { point: Point; guides: SnapGuide[]; closes: boolean } {
  const first = points[0];
  const prev = points[points.length - 1];
  if (free || !first || !prev) return { point: at, guides: [], closes: false };
  if (points.length >= 3 && Math.hypot(at.x - first.x, at.y - first.y) <= closeTol) return { point: { ...first }, guides: [], closes: true };
  const sq = snapOrthogonal(prev, at);
  const p = { ...sq.point };
  // Level: y is fixed by the previous point, so only x may line up (and the reverse when plumb).
  const level = sq.snapped && p.y === prev.y;
  const plumb = sq.snapped && p.x === prev.x;
  const earlier = points.slice(0, -1);
  const best = (axis: "x" | "y") => {
    const near = earlier.filter((q) => Math.abs(q[axis] - at[axis]) <= tol);
    // The first point wins, then the nearest.
    if (near.includes(first)) return first;
    return near.sort((q, r) => Math.abs(q[axis] - at[axis]) - Math.abs(r[axis] - at[axis]))[0];
  };
  const guides: SnapGuide[] = [];
  const gx = plumb ? undefined : best("x");
  if (gx) p.x = gx.x;
  const gy = level ? undefined : best("y");
  if (gy) p.y = gy.y;
  if (gx) guides.push({ axis: "x", at: gx.x, from: Math.min(gx.y, p.y), to: Math.max(gx.y, p.y) });
  if (gy) guides.push({ axis: "y", at: gy.y, from: Math.min(gy.x, p.x), to: Math.max(gy.x, p.x) });
  return { point: p, guides, closes: false };
}
