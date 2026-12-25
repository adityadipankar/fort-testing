import { normaliseDeg } from "@signal/core";
import { middleOf, swing } from "@signal/report";
import type { CropSide } from "./crop";

export const CORNERS = ["nw", "ne", "sw", "se"] as const satisfies readonly CropSide[];
export type Corner = (typeof CORNERS)[number];
/** How far from a corner the pointer still turns the plan, in screen pixels. */
export const TURN_PX = 30;
/** With Shift, a plan turns in these steps. */
const STEP_DEG = 15;

/** The arrows that resize by a corner pointing this way, clockwise from up. */
export const resizeCursor = (deg: number) => (["ns-resize", "nesw-resize", "ew-resize", "nwse-resize"] as const)[((Math.round(deg / 45) % 4) + 4) % 4]!;

/** How far a plan is turned once the pointer went this far round it: a degree at a time, or in the steps. */
export const spunTo = (from: number, by: number, steps: boolean) => normaliseDeg(steps ? Math.round((from + by) / STEP_DEG) * STEP_DEG : Math.round(from + by));

interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Nearer to the middle of the sheet than this on the paper, a moved plan goes to it. */
const MIDDLE_MM = 2.5;

/** A resized plan this near to a standard scale takes it: 1.5% of its size. */
const NEAR = 0.015;
/** The smallest a plan can be made, as in 1:5,000. */
const LEAST_SCALE = 5000;

/** A plan moved this far on the paper. */
export function moveOnSheet(was: Box, dx: number, dy: number, space: { width: number; height: number }, free: boolean, /** How far what should be in the middle, the room itself, is from the middle of the box. */ off = { x: 0, y: 0 }): Box {
  const to = (at: number, long: number, room: number, o: number) => (!free && Math.abs(at + long / 2 + o - room / 2) < MIDDLE_MM ? room / 2 - long / 2 - o : at);
  return { ...was, x: to(was.x + dx, was.width, space.width, off.x), y: to(was.y + dy, was.height, space.height, off.y) };
}

/**
 * A plan with one corner pulled this far on the paper, the opposite one staying
 * put. It follows the pointer, and holds on to a standard scale it comes close
 * to, as what prints is easiest to measure at one. From the middle (Aditya,
 * 2026-12-25), that stays put instead, and every side moves as much.
 */
export function resizeOnSheet(was: Box, scale: number, corner: Corner, dx: number, dy: number, scales: readonly { n: number }[], free = false, middle = false): Box & { scale: number } {
  const each = middle ? 2 : 1;
  const [w, h] = [Math.max(1, was.width + (corner.includes("e") ? dx : -dx) * each), Math.max(1, was.height + (corner.includes("s") ? dy : -dy) * each)];
  // Along the diagonal, so either side can lead.
  const by = (w * was.width + h * was.height) / (was.width ** 2 + was.height ** 2);
  const off = (n: number) => Math.abs(Math.log(scale / n / by));
  const near = free ? undefined : scales.find((s) => off(s.n) < NEAR);
  // As it is written, so a length measured on paper comes out right.
  const next = near?.n ?? Math.min(LEAST_SCALE, Math.max(1, +(scale / by).toFixed(1)));
  const [width, height] = [(was.width * scale) / next, (was.height * scale) / next];
  if (middle) return { x: was.x + (was.width - width) / 2, y: was.y + (was.height - height) / 2, width, height, scale: next };
  return { x: corner.includes("w") ? was.x + was.width - width : was.x, y: corner.includes("n") ? was.y + was.height - height : was.y, width, height, scale: next };
}

/** The same for a plan that is turned: pulled along its own sides, with the opposite corner staying put on the sheet. */
export function resizeTurned(was: Box, scale: number, corner: Corner, dx: number, dy: number, scales: readonly { n: number }[], free: boolean, middle: boolean, angle = 0): Box & { scale: number } {
  const by = swing({ x: dx, y: dy }, -angle);
  const to = resizeOnSheet(was, scale, corner, by.x, by.y, scales, free, middle);
  if (!angle) return to;
  const [a, b] = [middleOf(was), middleOf(to)];
  const v = swing({ x: b.x - a.x, y: b.y - a.y }, angle);
  return { ...to, x: a.x + v.x - to.width / 2, y: a.y + v.y - to.height / 2 };
}
