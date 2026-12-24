import { snapBox, type SnapBox, type SnapGuide } from "@signal/core";

/*
 * Devices line up with each other and with their room or wall while they are
 * dragged on a sheet, with the guides and the pull of the sketch and the
 * flowmap (Aditya, 2026-12-24). ⌘ or Ctrl lets go; Shift keeps to one way.
 */

/** Within this many screen pixels something lines up, as on the sketch. */
export const SNAP_PX = 6;

/** The upright box around something turned about its middle. */
export function turnedBox(c: { x: number; y: number }, w: number, h: number, deg: number): SnapBox {
  const [cos, sin] = [Math.abs(Math.cos((deg * Math.PI) / 180)), Math.abs(Math.sin((deg * Math.PI) / 180))];
  const [bw, bh] = [w * cos + h * sin, w * sin + h * cos];
  return { x: c.x - bw / 2, y: c.y - bh / 2, w: bw, h: bh };
}

export interface Ways {
  x: boolean;
  y: boolean;
}
export const BOTH: Ways = { x: true, y: true };

/** How far to move a box so it lines up, only in the ways it can go. */
export function lineUp(moving: SnapBox, others: SnapBox[], near: number, ways: Ways = BOTH): { dx: number; dy: number; guides: SnapGuide[] } {
  const s = snapBox(moving, others, near);
  return { dx: ways.x ? s.dx : 0, dy: ways.y ? s.dy : 0, guides: s.guides.filter((g) => ways[g.axis]) };
}

/** The guides as lines of an SVG, `width` thick. */
export const guideLines = (guides: readonly SnapGuide[], width: number): string =>
  guides
    .map(({ axis, at, from, to }) => (axis === "x" ? `x1="${at}" x2="${at}" y1="${from}" y2="${to}"` : `x1="${from}" x2="${to}" y1="${at}" y2="${at}"`))
    .map((ends) => `<line class="fp-guide" ${ends} stroke-width="${width}"/>`)
    .join("");
