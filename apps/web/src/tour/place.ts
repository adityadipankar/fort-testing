import { gap, inset, size } from "@signal/tokens";
import type { Side } from "./steps";

export interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}
export interface Placed {
  left: number;
  top: number;
  /** The side of the control the popup is on; "inside" when there's no room beside it (a whole canvas). */
  side: Side;
  /** Where the arrow's middle sits along the popup's edge. */
  arrow: number;
}

const MARGIN = inset.md;
/** From the control to the popup: the ring around the control, the arrow and a little air. */
const AWAY = gap.lg;
/** The arrow keeps clear of the popup's rounded corners. */
const CORNER = size["icon-lg"];

const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(n, Math.max(lo, hi)));

/** Puts a popup beside a control: on the side asked for, else the first side with room, and always on screen. */
export function placeBeside(target: Box, pop: { width: number; height: number }, view: { width: number; height: number }, prefer: Side): Placed {
  // The part of the control that is on screen.
  const l = clamp(target.left, 0, view.width);
  const t = clamp(target.top, 0, view.height);
  const r = clamp(target.left + target.width, 0, view.width);
  const b = clamp(target.top + target.height, 0, view.height);
  const cx = (l + r) / 2;
  const cy = (t + b) / 2;
  const fits: Record<Exclude<Side, "inside">, boolean> = {
    top: t - AWAY - pop.height >= MARGIN,
    bottom: b + AWAY + pop.height <= view.height - MARGIN,
    left: l - AWAY - pop.width >= MARGIN,
    right: r + AWAY + pop.width <= view.width - MARGIN,
  };
  const side = prefer !== "inside" && [prefer, ...(["right", "left", "bottom", "top"] as const)].find((s) => fits[s]);
  if (!side) return { left: clamp(r - pop.width - AWAY, MARGIN, view.width - pop.width - MARGIN), top: clamp(b - pop.height - AWAY, MARGIN, view.height - pop.height - MARGIN), side: "inside", arrow: 0 };
  if (side === "top" || side === "bottom") {
    const left = clamp(cx - pop.width / 2, MARGIN, view.width - pop.width - MARGIN);
    return { left, top: side === "top" ? t - AWAY - pop.height : b + AWAY, side, arrow: clamp(cx - left, CORNER, pop.width - CORNER) };
  }
  const top = clamp(cy - pop.height / 2, MARGIN, view.height - pop.height - MARGIN);
  return { left: side === "left" ? l - AWAY - pop.width : r + AWAY, top, side, arrow: clamp(cy - top, CORNER, pop.height - CORNER) };
}
