import { MIN_SCALE, type Bounds, type Viewport } from "@signal/core";

/** A region of the screen, in screen pixels. */
export interface ScreenBox {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/**
 * The smallest change to `v` that brings world `bounds` inside `box`, keeping
 * `pad` pixels clear around it. Pans only as far as needed; zooms out only when
 * the bounds can't fit at the current scale. Returns `v` itself when the bounds
 * are already in view.
 */
export function revealViewport(v: Viewport, bounds: Bounds, box: ScreenBox, pad = 24): Viewport {
  const availW = box.right - box.left - 2 * pad;
  const availH = box.bottom - box.top - 2 * pad;
  if (availW <= 0 || availH <= 0) return v;
  const w = bounds.maxX - bounds.minX;
  const h = bounds.maxY - bounds.minY;
  const scale = w * v.scale > availW || h * v.scale > availH ? Math.max(MIN_SCALE, Math.min(availW / Math.max(w, 1), availH / Math.max(h, 1))) : v.scale;
  // Zoom about the bounds' centre so it stays put on screen, then shift it into the box.
  const cx = (bounds.minX + bounds.maxX) / 2;
  const cy = (bounds.minY + bounds.maxY) / 2;
  let tx = cx * v.scale + v.tx - cx * scale;
  let ty = cy * v.scale + v.ty - cy * scale;
  tx += shift(bounds.minX * scale + tx, bounds.maxX * scale + tx, box.left + pad, box.right - pad);
  ty += shift(bounds.minY * scale + ty, bounds.maxY * scale + ty, box.top + pad, box.bottom - pad);
  if (scale === v.scale && Math.abs(tx - v.tx) < 0.5 && Math.abs(ty - v.ty) < 0.5) return v;
  return { scale, tx, ty };
}

/** How far to move [lo, hi] to sit inside [min, max]; centred when it is too big to fit. */
function shift(lo: number, hi: number, min: number, max: number): number {
  if (hi - lo > max - min) return (min + max) / 2 - (lo + hi) / 2;
  if (lo < min) return min - lo;
  if (hi > max) return max - hi;
  return 0;
}

/** Viewport part way from `a` to `b`, t in [0, 1]. */
export function lerpViewport(a: Viewport, b: Viewport, t: number): Viewport {
  return { scale: a.scale + (b.scale - a.scale) * t, tx: a.tx + (b.tx - a.tx) * t, ty: a.ty + (b.ty - a.ty) * t };
}

/**
 * The view after the window changes size (an iPad turned, or put in Split View): what was in the
 * middle stays in the middle. If all of `content` was in sight before, it still is, zoomed out
 * only when it no longer fits.
 */
export function resizeViewport(v: Viewport, content: Bounds | undefined, from: ScreenBox, to: ScreenBox): Viewport {
  const next = {
    scale: v.scale,
    tx: v.tx + (to.left + to.right - from.left - from.right) / 2,
    ty: v.ty + (to.top + to.bottom - from.top - from.bottom) / 2,
  };
  const inSight =
    !!content &&
    content.minX * v.scale + v.tx >= from.left &&
    content.maxX * v.scale + v.tx <= from.right &&
    content.minY * v.scale + v.ty >= from.top &&
    content.maxY * v.scale + v.ty <= from.bottom;
  return inSight ? revealViewport(next, content, to) : next;
}
