import type { CanvasImage, Point, RoomDesign } from "./model";

/** Picture types a canvas takes, by MIME type (the same as floor plans). */
export const CANVAS_IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp"] as const;
export const isCanvasImageType = (t: string): t is (typeof CANVAS_IMAGE_TYPES)[number] => (CANVAS_IMAGE_TYPES as readonly string[]).includes(t);

export type ImageCanvas = "sketch" | "map";
export type ImageBox = Pick<CanvasImage, "x" | "y" | "w" | "h">;
export type ImageCorner = "nw" | "ne" | "sw" | "se";

/** The pictures on one canvas. */
export const canvasImages = (d: RoomDesign, on: ImageCanvas): CanvasImage[] => (on === "sketch" ? d.sketch.images : d.mapImages) ?? [];

/** The design with one canvas's pictures replaced. */
export function setCanvasImages(d: RoomDesign, on: ImageCanvas, images: CanvasImage[]): RoomDesign {
  return on === "sketch" ? { ...d, sketch: { ...d.sketch, images } } : { ...d, mapImages: images };
}

/** Every stored picture the design names, on either canvas: only these may be read back. */
export const designImageKeys = (d: RoomDesign): Set<string> => new Set([...(d.sketch.images ?? []), ...(d.mapImages ?? [])].map((i) => i.key));

/**
 * Where a dropped picture lands: centred on the drop point, at its natural
 * size on screen (`unitsPerScreenPx` canvas units per screen pixel), its
 * longest side at most `maxScreenPx`.
 */
export function dropBox(at: Point, px: { w: number; h: number }, unitsPerScreenPx: number, maxScreenPx: number): ImageBox {
  const fit = Math.min(1, maxScreenPx / Math.max(px.w, px.h));
  const w = px.w * fit * unitsPerScreenPx;
  const h = px.h * fit * unitsPerScreenPx;
  return { x: at.x - w / 2, y: at.y - h / 2, w, h };
}

/**
 * A box resized by dragging one corner by `d` (canvas units); the opposite
 * corner stays put. Unless `free`, the box keeps its proportions, following
 * whichever side the drag changed more. No side goes below `min`.
 * `fromCentre` (⌥/Alt): the middle stays put instead and it grows both ways.
 */
export function resizeBox(b: ImageBox, corner: ImageCorner, d: Point, free: boolean, min: number, fromCentre = false): ImageBox {
  if (fromCentre) {
    const { w, h } = resizeBox(b, corner, { x: 2 * d.x, y: 2 * d.y }, free, min);
    return { x: b.x + (b.w - w) / 2, y: b.y + (b.h - h) / 2, w, h };
  }
  const west = corner === "nw" || corner === "sw";
  const north = corner === "nw" || corner === "ne";
  let w = Math.max(min, b.w + (west ? -d.x : d.x));
  let h = Math.max(min, b.h + (north ? -d.y : d.y));
  if (!free) {
    const sw = w / b.w;
    const sh = h / b.h;
    const s = Math.max(Math.abs(sw - 1) >= Math.abs(sh - 1) ? sw : sh, min / Math.min(b.w, b.h));
    w = b.w * s;
    h = b.h * s;
  }
  return { x: west ? b.x + b.w - w : b.x, y: north ? b.y + b.h - h : b.y, w, h };
}
