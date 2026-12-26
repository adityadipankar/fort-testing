import { carryDims, lineUp, movedFills, normaliseDeg, wallsDrawn, type FloorPlan, type PlanPicture, type Point } from "@signal/core";
import { swing } from "@signal/report";
import { cropAround, type Crop } from "./crop";
import type { PlanPage } from "./planFile";

/*
 * A newer file for a room that has a floor plan (Aditya, 2026-12-24): the old
 * plan is found in it, and its crop, outline, doors and devices go to the same
 * place on the new drawing. When it can't be found, two points that are on
 * both say where it is.
 */

type Size = { width: number; height: number };

/** From the old drawing to the new one, in their own units: `scale` new ones to an old one, turned clockwise, `from` landing on `to`. */
export interface Moved {
  scale: number;
  deg: number;
  from: Point;
  to: Point;
}
export function mover({ scale, deg, from, to }: Moved): (p: Point) => Point {
  const [c, s] = [scale * Math.cos((deg * Math.PI) / 180), scale * Math.sin((deg * Math.PI) / 180)];
  return (p) => ({ x: to.x + (p.x - from.x) * c - (p.y - from.y) * s, y: to.y + (p.x - from.x) * s + (p.y - from.y) * c });
}

const middle = ([a, b]: readonly Point[]): Point => ({ x: (a!.x + b!.x) / 2, y: (a!.y + b!.y) / 2 });
const long = ([a, b]: readonly Point[]) => Math.hypot(b!.x - a!.x, b!.y - a!.y);
const way = ([a, b]: readonly Point[]) => (Math.atan2(b!.y - a!.y, b!.x - a!.x) * 180) / Math.PI;
/** Turned by less than this, it was the hand that was off. */
const LEAST_DEG = 0.5;

/** By two points on the old drawing and the same two on the new one. `scale`: when both drawings' sizes are known. */
export function movedByPoints(old: readonly Point[], now: readonly Point[], scale?: number): Moved | null {
  if (!long(old) || !long(now)) return null;
  const deg = ((((way(now) - way(old)) % 360) + 540) % 360) - 180;
  return { scale: scale ?? long(now) / long(old), deg: Math.abs(deg) < LEAST_DEG ? 0 : deg, from: middle(old), to: middle(now) };
}

/** What a new drawing takes over from the old one, in its own units. */
export function carriedOver(old: FloorPlan, moved: Moved, page: Size, mmPerUnit: number) {
  const to = mover(moved);
  const wholePage: Crop = { x: 0, y: 0, width: page.width, height: page.height };
  const box = (points: Point[]): Crop => {
    const [xs, ys] = [points.map((p) => p.x), points.map((p) => p.y)];
    const [x, y] = [Math.max(0, Math.min(...xs)), Math.max(0, Math.min(...ys))];
    const [width, height] = [Math.min(page.width, Math.max(...xs)) - x, Math.min(page.height, Math.max(...ys)) - y];
    return width > 0 && height > 0 ? { x, y, width, height } : wholePage;
  };
  const { crop } = old;
  const cropShape = old.cropShape?.map(to);
  // Someone who kept the whole page wants the whole new one.
  const all = crop.width >= old.width * 0.99 && crop.height >= old.height * 0.99;
  const mid = to({ x: crop.x + crop.width / 2, y: crop.y + crop.height / 2 });
  const [w, h] = [(crop.width * moved.scale) / 2, (crop.height * moved.scale) / 2];
  // The page may have grown to one side: the lines stay where they are on the sheet, not the page.
  const put = to({ x: old.width / 2, y: old.height / 2 });
  // Turned by hand, it stays as it was turned, whichever way up the new file is.
  const angle = old.angle ? normaliseDeg(old.angle - moved.deg) || undefined : undefined;
  const by = swing({ x: page.width / 2 - put.x, y: page.height / 2 - put.y }, angle);
  return {
    crop: cropShape ? box(cropShape) : all ? wholePage : box([{ x: mid.x - w, y: mid.y - h }, { x: mid.x + w, y: mid.y + h }]),
    cropShape,
    room: old.room.map(to),
    walls: old.walls?.map((t) => t && t * moved.scale),
    openings: old.openings?.map((o) => ({ ...o, a: to(o.a), b: to(o.b) })),
    measure: old.measure?.map(to),
    placed: old.placed?.map((p) => ({ ...p, ...to(p), angle: ((((p.angle + moved.deg) % 360) + 540) % 360) - 180 })),
    dims: carryDims(old.dims, to, moved.deg),
    fills: movedFills(old.fills, to),
    sheet: old.sheet && { ...old.sheet, x: old.sheet.x + (by.x * mmPerUnit) / old.sheet.scale, y: old.sheet.y + (by.y * mmPerUnit) / old.sheet.scale },
    angle,
  };
}

/** Pixels along the old plan's longer side, and at most along the new page's. */
const [LOOK_PX, PAGE_PX] = [500, 2400];
const CLOSE_PX = 1500;
/** Less than this in common, and it is another drawing, or drawn too differently to tell. */
const ENOUGH = 0.6;

/** Where the old plan is in the new file, or null when it can't be told. `mmPerUnit`: the new one's scale, when the file says. */
export async function findOldPlan(old: FloorPlan, was: PlanPage, now: PlanPage, mmPerUnit?: number): Promise<Moved | null> {
  const part = old.room.length >= 3 ? cropAround(old.room, old.mmPerUnit, was) : old.crop;
  const [wide, high] = [now.width / old.width, now.height / old.height];
  // A page prints at the same size as before, or it is the same page at another size.
  const scales = mmPerUnit ? [old.mmPerUnit / mmPerUnit] : Math.abs(wide / high - 1) < 0.02 && Math.abs(wide - 1) > 0.005 ? [wide, 1] : [1];
  let best: { moved: Moved; fit: number } | null = null;
  for (const scale of scales) {
    const k = Math.min(LOOK_PX / Math.max(part.width, part.height), (PAGE_PX * scale) / Math.max(now.width, now.height));
    const [a, b] = await Promise.all([look(was, part, k), look(now, { x: 0, y: 0, width: now.width, height: now.height }, k / scale)]);
    const at = a && b && lineUp(a, b, { dx: part.x * k, dy: part.y * k });
    if (!at || at.fit < ENOUGH || (best && at.fit <= best.fit)) continue;
    let to = { x: (at.dx * scale) / k, y: (at.dy * scale) / k };
    // Once more from nearby: a pixel of a whole floor is a few centimeters.
    const near = CLOSE_PX / Math.max(part.width, part.height);
    if (near > k) {
      const edge = (4 * scale) / k;
      const [c, d] = await Promise.all([look(was, part, near), look(now, { x: to.x - edge, y: to.y - edge, width: part.width * scale + 2 * edge, height: part.height * scale + 2 * edge }, near / scale)]);
      const closer = c && d && lineUp(c, d, { dx: (edge * near) / scale, dy: (edge * near) / scale });
      if (closer && closer.fit > ENOUGH / 2) to = { x: to.x - edge + (closer.dx * scale) / near, y: to.y - edge + (closer.dy * scale) / near };
    }
    best = { moved: { scale, deg: 0, from: { x: part.x, y: part.y }, to }, fit: at.fit };
  }
  return best && best.moved;
}
const look = (page: PlanPage, part: Crop, k: number): Promise<PlanPicture | null> => page.picture(part, part.width * k, part.height * k);

/** Less of a wall than this drawn, and it isn't there any more. */
const GONE = 0.35;
const WALLS_PX = 1500;

/** Which of the room's walls the new drawing doesn't show where the old one did. */
export async function movedWalls(old: FloorPlan, was: PlanPage, now: PlanPage, room: Point[], mmPerUnit: number): Promise<boolean[]> {
  const drawn = async (page: PlanPage, points: Point[], mm: number) => {
    const part = cropAround(points, mm, page);
    const k = WALLS_PX / Math.max(part.width, part.height);
    const picture = await look(page, part, k);
    return picture ? wallsDrawn(picture, mm / k, points.map((p) => ({ x: (p.x - part.x) * k, y: (p.y - part.y) * k }))) : points.map(() => 1);
  };
  const [before, after] = [await drawn(was, old.room, old.mmPerUnit), await drawn(now, room, mmPerUnit)];
  return after.map((d, i) => d < GONE && before[i]! >= GONE);
}
