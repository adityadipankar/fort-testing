import type { FloorPlan } from "@signal/core";

export type Crop = FloorPlan["crop"];
export const CROP_SIDES = ["n", "s", "e", "w", "nw", "ne", "sw", "se"] as const;
export type CropSide = (typeof CROP_SIDES)[number];

/** The least a crop can be, of the page's longer side. */
const MIN_CROP = 0.02;

/** A crop with one side or corner pulled this far, in the page's units. It stays on the page. */
export function pullCrop(was: Crop, side: CropSide, dx: number, dy: number, page: { width: number; height: number }): Crop {
  const least = Math.max(page.width, page.height) * MIN_CROP;
  let [x0, y0, x1, y1] = [was.x, was.y, was.x + was.width, was.y + was.height];
  if (side.includes("w")) x0 = Math.min(Math.max(0, x0 + dx), x1 - least);
  if (side.includes("e")) x1 = Math.max(Math.min(page.width, x1 + dx), x0 + least);
  if (side.includes("n")) y0 = Math.min(Math.max(0, y0 + dy), y1 - least);
  if (side.includes("s")) y1 = Math.max(Math.min(page.height, y1 + dy), y0 + least);
  return { x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
}

/** The same crop somewhere else on the page. */
export const moveCrop = (was: Crop, dx: number, dy: number, page: { width: number; height: number }): Crop => ({
  ...was,
  x: Math.min(Math.max(0, was.x + dx), page.width - was.width),
  y: Math.min(Math.max(0, was.y + dy), page.height - was.height),
});

/** Where a side's or corner's handle is on a frame. */
export const handleAt = (side: CropSide, f: Crop) => ({
  x: f.x + (side.includes("w") ? 0 : side.includes("e") ? f.width : f.width / 2),
  y: f.y + (side.includes("n") ? 0 : side.includes("s") ? f.height : f.height / 2),
});

/** What of the page is in view while cropping: the middle of it, in the page's units, and how big a unit is drawn. */
export interface CropView {
  x: number;
  y: number;
  perUnit: number;
}
/** How much of the space the kept part fills, so there is some of the rest around it to pull into. */
const FILL = 0.85;
/** The smallest the page is ever drawn: all of it. */
export const leastView = (page: { width: number; height: number }, space: { width: number; height: number }) => Math.min(space.width / page.width, space.height / page.height) * FILL;
/** The kept part, as big as the space allows. */
export const viewOf = (crop: Crop, space: { width: number; height: number }): CropView => ({ x: crop.x + crop.width / 2, y: crop.y + crop.height / 2, perUnit: Math.min(space.width / crop.width, space.height / crop.height) * FILL });

/** A CAD drawing's lines as a part of what is shown: about 0.2 mm across an A3 sheet. */
export const CAD_LINE = 0.0005;
