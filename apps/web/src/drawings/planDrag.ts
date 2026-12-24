import type { CropSide } from "./crop";

export const CORNERS = ["nw", "ne", "sw", "se"] as const satisfies readonly CropSide[];
export type Corner = (typeof CORNERS)[number];

interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Nearer to the middle of the sheet than this on the paper, a moved plan goes to it. */
const MIDDLE_MM = 2.5;

/** A plan moved this far on the paper. */
export function moveOnSheet(was: Box, dx: number, dy: number, space: { width: number; height: number }, free: boolean): Box {
  const to = (at: number, long: number, room: number) => (!free && Math.abs(at - (room - long) / 2) < MIDDLE_MM ? (room - long) / 2 : at);
  return { ...was, x: to(was.x + dx, was.width, space.width), y: to(was.y + dy, was.height, space.height) };
}

/**
 * A plan with one corner pulled this far on the paper, the opposite one staying
 * put. It goes to the nearest standard scale, so that what prints can be measured.
 */
export function resizeOnSheet(was: Box, scale: number, corner: Corner, dx: number, dy: number, scales: readonly { n: number }[]): Box & { scale: number } {
  const [w, h] = [Math.max(1, was.width + (corner.includes("e") ? dx : -dx)), Math.max(1, was.height + (corner.includes("s") ? dy : -dy))];
  // Along the diagonal, so either side can lead.
  const by = (w * was.width + h * was.height) / (was.width ** 2 + was.height ** 2);
  const off = (n: number) => Math.abs(Math.log((scale / n) / by));
  const next = scales.reduce((a, b) => (off(b.n) < off(a.n) ? b : a)).n;
  const [width, height] = [(was.width * scale) / next, (was.height * scale) / next];
  return { x: corner.includes("w") ? was.x + was.width - width : was.x, y: corner.includes("n") ? was.y + was.height - height : was.y, width, height, scale: next };
}
