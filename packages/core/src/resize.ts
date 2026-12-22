/**
 * Resizing a box by its handles, as in Figma: any edge or corner, from the
 * opposite side or (⌥/Alt) from the middle, freely or (⇧) in proportion.
 * Plain geometry with no units, shared by the flowmap and the sketch.
 */
import { normaliseRect, shapeVertices } from "./geometry";
import type { Comment, LayoutBox, Point, Shape } from "./model";
import type { SnapBox } from "./snap";

/** A resize handle: which side it pulls (-1 left/top, 1 right/bottom, 0 that axis stays). */
export interface ResizeHandle {
  hx: -1 | 0 | 1;
  hy: -1 | 0 | 1;
}

/** The eight handles of a box: edges first, so corners drawn after them win where they meet. */
export const RESIZE_HANDLES: ResizeHandle[] = [
  { hx: 0, hy: -1 },
  { hx: 1, hy: 0 },
  { hx: 0, hy: 1 },
  { hx: -1, hy: 0 },
  { hx: -1, hy: -1 },
  { hx: 1, hy: -1 },
  { hx: 1, hy: 1 },
  { hx: -1, hy: 1 },
];

export interface ResizeOptions {
  /** ⌥/Alt: the middle stays put and both sides move. */
  fromCentre?: boolean;
  /** ⇧: width and height keep their proportion. */
  keepRatio?: boolean;
  minW?: number;
  minH?: number;
  maxW?: number;
  /** What the box has to go on holding (same coordinates as the box). */
  hold?: SnapBox | null;
}

/** The box after its handle is dragged by (dx, dy). It never flips: it stops at its smallest size. */
export function pullHandle(b: SnapBox, h: ResizeHandle, dx: number, dy: number, o: ResizeOptions = {}): SnapBox {
  const pull = o.fromCentre ? 2 : 1;
  // Which part of the box stays put along each axis: 0 its start, 1 its end, 0.5 its middle.
  const anchor = (side: -1 | 0 | 1) => (o.fromCentre || side === 0 ? 0.5 : side === 1 ? 0 : 1);
  const fx = anchor(h.hx);
  const fy = anchor(h.hy);
  const ox = b.x + fx * b.w;
  const oy = b.y + fy * b.h;
  /** The smallest length that still reaches both ends of what the box holds, growing about `at`. */
  const reach = (at: number, f: number, from: number, to: number) => Math.max(f > 0 ? (at - from) / f : 0, f < 1 ? (to - at) / (1 - f) : 0);
  const minW = Math.max(o.minW ?? 0, o.hold ? reach(ox, fx, o.hold.x, o.hold.x + o.hold.w) : 0);
  const minH = Math.max(o.minH ?? 0, o.hold ? reach(oy, fy, o.hold.y, o.hold.y + o.hold.h) : 0);
  let w = b.w + h.hx * dx * pull;
  let ht = b.h + h.hy * dy * pull;
  if (o.keepRatio && b.w > 0 && b.h > 0) {
    let k = h.hx && h.hy ? Math.max(w / b.w, ht / b.h) : h.hx ? w / b.w : ht / b.h;
    k = Math.max(k, minW / b.w, minH / b.h);
    if (o.maxW) k = Math.min(k, o.maxW / b.w);
    w = b.w * k;
    ht = b.h * k;
  } else {
    // An axis the handle doesn't pull stays exactly as it was.
    w = h.hx ? Math.min(o.maxW ?? Infinity, Math.max(minW, w)) : b.w;
    ht = h.hy ? Math.max(minH, ht) : b.h;
  }
  return { x: ox - fx * w, y: oy - fy * ht, w, h: ht };
}

/** The scale factors with the same proportion both ways (⇧): the bigger one wins on a corner, the pulled one on an edge. */
export function evenScale(h: ResizeHandle, sx: number, sy: number): { sx: number; sy: number } {
  const k = h.hx && h.hy ? Math.max(Math.abs(sx), Math.abs(sy)) : Math.abs(h.hx ? sx : sy);
  return { sx: (Math.sign(sx) || 1) * k, sy: (Math.sign(sy) || 1) * k };
}

/** A rectangle with one corner dragged to `to`: from its opposite corner, or from its middle, freely or in proportion. */
export function dragRectCorner(s: Shape, index: number, to: Point, o: Pick<ResizeOptions, "fromCentre" | "keepRatio"> = {}): { points: [Point, Point]; corner: Point; from: Point } {
  const c = shapeVertices(s);
  const at = c[index]!;
  const opposite = c[(index + 2) % 4]!;
  const from = o.fromCentre ? { x: (at.x + opposite.x) / 2, y: (at.y + opposite.y) / 2 } : opposite;
  let corner = to;
  const was = { x: at.x - from.x, y: at.y - from.y };
  if (o.keepRatio && was.x && was.y) {
    const k = Math.max(Math.abs((to.x - from.x) / was.x), Math.abs((to.y - from.y) / was.y));
    const side = (d: number, w: number) => (Math.sign(d) || Math.sign(w)) * Math.abs(w) * k;
    corner = { x: from.x + side(to.x - from.x, was.x), y: from.y + side(to.y - from.y, was.y) };
  }
  const far = o.fromCentre ? { x: 2 * from.x - corner.x, y: 2 * from.y - corner.y } : opposite;
  return { points: normaliseRect(far, corner), corner, from };
}

/** ⇧ while moving: only along the axis it has gone furthest. */
export function alongAxis(dx: number, dy: number): { dx: number; dy: number; axis: "x" | "y" } {
  return Math.abs(dx) >= Math.abs(dy) ? { dx, dy: 0, axis: "x" } : { dx: 0, dy, axis: "y" };
}

/** ⇧ while drawing from `a`: a square, or a line on the nearest 45°. */
export function evenDraw(kind: "rectangle" | "line", a: Point, to: Point): Point {
  const dx = to.x - a.x;
  const dy = to.y - a.y;
  if (kind === "rectangle") {
    const side = Math.max(Math.abs(dx), Math.abs(dy));
    return { x: a.x + (Math.sign(dx) || 1) * side, y: a.y + (Math.sign(dy) || 1) * side };
  }
  const step = Math.PI / 4;
  const turn = Math.round(Math.atan2(dy, dx) / step) * step;
  // How far the pointer has gone along that direction.
  const len = dx * Math.cos(turn) + dy * Math.sin(turn);
  const near = (n: number) => (Math.abs(n) < 1e-9 ? 0 : n);
  return { x: a.x + near(Math.cos(turn)) * len, y: a.y + near(Math.sin(turn)) * len };
}

/**
 * Comment pins sit relative to their area's top-left corner, so they move with
 * it. When a resize moved that corner, what's in the area stayed where it was:
 * shift its pins back so they stay by what they are about. A plain move never
 * changes a size, which is how the two are told apart (undo and redo too).
 */
export function holdPins(comments: Comment[], before: Record<string, LayoutBox> | undefined, after: Record<string, LayoutBox> | undefined): Comment[] {
  let changed = false;
  const next = comments.map((c) => {
    if (c.target.kind !== "canvas" || !c.target.pinned || !c.target.areaId || !c.target.position) return c;
    const a = before?.[c.target.areaId];
    const b = after?.[c.target.areaId];
    if (!a || !b || (a.w === b.w && a.h === b.h) || (a.x === b.x && a.y === b.y)) return c;
    changed = true;
    return { ...c, target: { ...c.target, position: { x: c.target.position.x + a.x - b.x, y: c.target.position.y + a.y - b.y } } };
  });
  return changed ? next : comments;
}
