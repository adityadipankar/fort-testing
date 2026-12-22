import { type Point, type Shape, shapeBounds, shapePivot, toScreen, type Viewport } from "@signal/core";
import { space } from "@signal/tokens";

/**
 * How a selected item on the sketch looks, in screen px: the same dashed ring,
 * spacing, rotate handle and angle label as Rigg Survey (apps/mobile
 * SketchCanvas). Colours are in styles.css under "Selection".
 */

/** The rotate handle's radius. */
export const ROTATE_HANDLE_R = 14;
/** How near the handle's middle a press catches it. */
export const ROTATE_HIT_PX = ROTATE_HANDLE_R + space[2];
/** How far an area's line to its handle runs; the handle sits twice this below its bottom edge. */
export const ROTATE_HANDLE_GAP = 22;
/** How far an object's handle sits out from its ring: three times an area's. */
export const OBJECT_HANDLE_GAP = ROTATE_HANDLE_GAP * 3;
/** Handles hang straight below the selection, whichever way it faces, clear of the menu above. */
export const HANDLE_DEG = 180;
/** The corner handles' radius. */
export const CORNER_HANDLE_R = 6;

/** The radius of a selected object's dashed ring, from its symbol's radius: clear of the symbol by a few px. */
export function selectionRing(r: number): number {
  return r + Math.max(4, 7 * (r / 12)) + space[3];
}

/** A point `reach` from `c` at `deg` clockwise from up. */
export function polar(c: Point, reach: number, deg: number): Point {
  const a = (deg * Math.PI) / 180;
  return { x: c.x + reach * Math.sin(a), y: c.y - reach * Math.cos(a) };
}

/** Clockwise-from-up angle from a centre to a point, in degrees. */
export function bearing(c: Point, pt: Point): number {
  return (Math.atan2(pt.x - c.x, -(pt.y - c.y)) * 180) / Math.PI;
}

/** The point an outline turns about, on screen, and how far its handle is from it. */
export function shapeHandle(shape: Shape, v: Viewport): { pivot: Point; reach: number } {
  const pivot = toScreen(shapePivot(shape), v);
  const bottom = toScreen({ x: 0, y: shapeBounds(shape).maxY }, v).y;
  return { pivot, reach: Math.max(bottom - pivot.y, 0) + ROTATE_HANDLE_GAP * 2 };
}

/** The angle label up and to the right of a rotate handle, bigger while turning. */
export function anglePill(handle: Point, label: string, big = false): { x: number; y: number; w: number; h: number } {
  const w = big ? label.length * 10 + 20 : label.length * 7 + 12;
  const h = big ? 32 : 22;
  const d = (ROTATE_HANDLE_R + space[5]) * Math.SQRT1_2;
  return { x: handle.x + d, y: handle.y - d - h, w, h };
}

/**
 * Where the menu of a selected item goes: centred above it, `space[3]` clear,
 * kept on the canvas; under it when there is no room above.
 */
export function menuPosition(
  at: { x: number; top: number; bottom: number },
  menu: { w: number; h: number },
  canvas: { w: number; inset: number },
): Point {
  const min = canvas.inset + space[3];
  const x = Math.max(min, Math.min(canvas.w - menu.w - space[3], at.x - menu.w / 2));
  const above = at.top - menu.h - space[3];
  return { x, y: above < min ? Math.max(min, at.bottom + space[3]) : above };
}
