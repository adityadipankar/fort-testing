/**
 * Typed lengths while drawing (like CAD dynamic input): after the first point,
 * a typed length (and optionally an angle) fixes where the next point lands.
 * Angles are in degrees from +x, counter-clockwise as seen on screen (plan
 * y grows downwards).
 */
import type { Point } from "./model";

/** The angle from a to b, in degrees 0–360, counter-clockwise on screen. */
export function angleOf(a: Point, b: Point): number {
  const deg = (Math.atan2(-(b.y - a.y), b.x - a.x) * 180) / Math.PI;
  return (deg + 360) % 360;
}

/** The point `lengthMm` from `from`, at `angleDeg` if given, else towards `toward` (along +x when that is `from` itself). */
export function pointAtLength(from: Point, toward: Point, lengthMm: number, angleDeg?: number | null): Point {
  const deg = angleDeg ?? (toward.x === from.x && toward.y === from.y ? 0 : angleOf(from, toward));
  const rad = (deg * Math.PI) / 180;
  const round = (n: number) => Math.round(n * 1000) / 1000;
  return { x: round(from.x + Math.cos(rad) * lengthMm), y: round(from.y - Math.sin(rad) * lengthMm) };
}

/** The far corner of a rectangle from corner `a`, sized by any typed width/height, on the side the pointer is. */
export function rectCorner(a: Point, pointer: Point, widthMm?: number | null, heightMm?: number | null): Point {
  const sx = pointer.x < a.x ? -1 : 1;
  const sy = pointer.y < a.y ? -1 : 1;
  return {
    x: widthMm != null ? a.x + sx * widthMm : pointer.x,
    y: heightMm != null ? a.y + sy * heightMm : pointer.y,
  };
}
