import { z } from "zod";
import { WallSide } from "./model";

/**
 * Dimensions someone put on a floor plan or a wall elevation (Aditya,
 * 2026-12-24): two points, and a line beside them that says how far apart they
 * are. The length is never kept, only worked out, so it can't go stale: an end
 * on a device goes along when the device is moved.
 */

const at = z.number().finite().min(-1e6).max(1e6);
export const SheetDimEnd = z.object({
  /** On a floor plan, a place in the file's units. On a wall, millimetres from its left corner and up from the floor. */
  x: at,
  y: at,
  /** A device's key, or "wall" for the wall of an elevation: `x` and `y` then go from -1 to 1 across it, 0 being its middle. */
  on: z.string().min(1).max(110).optional(),
});
export type SheetDimEnd = z.infer<typeof SheetDimEnd>;
/** The most dimensions a plan or a wall sheet keeps. */
export const MOST_DIMS = 500;
export const ON_WALL = "wall";

export const SheetDim = z.object({
  a: SheetDimEnd,
  b: SheetDimEnd,
  /** Only the distance across the sheet, or up it, is measured. Absent, it is the straight line between the two. */
  way: z.enum(["x", "y"]).optional(),
  /** Put on a plan that was turned: how many degrees on from the plan its "across the sheet" is. It turns with the plan from there. */
  turn: z.number().finite().min(-360).max(360).optional(),
  /** From `a` to the line, in millimetres of paper. */
  off: z.number().finite().min(-2000).max(2000),
  /** On an elevation: which wall's sheet it is on. On a plan, that it is on the ceiling plan and not on the floor plan. */
  wall: z.union([WallSide, z.literal("ceiling")]).optional(),
  /** On an elevation of one of several walls on that side: the wall's own key (wallFaces.ts). */
  on: z.string().min(1).max(40).optional(),
});
export type SheetDim = z.infer<typeof SheetDim>;

/** The same dimensions on a drawing that was moved or turned, its places going where `to` says. Those on devices follow the devices. */
export function carryDims(dims: readonly SheetDim[] | undefined, to: (p: { x: number; y: number }) => { x: number; y: number }, deg = 0): SheetDim[] | undefined {
  const end = (e: SheetDimEnd): SheetDimEnd => (e.on ? e : to(e));
  // On its side, across is up.
  const side = Math.abs(Math.sin((deg * Math.PI) / 180)) > Math.SQRT1_2;
  return dims?.map((d) => ({ ...d, a: end(d.a), b: end(d.b), ...(d.way && side ? { way: d.way === "x" ? ("y" as const) : ("x" as const) } : {}) }));
}

/** Whether a dimension belongs on a sheet. */
export const dimOn = (d: Pick<SheetDim, "wall" | "on">, sheet: Pick<SheetDim, "wall" | "on">): boolean => d.wall === sheet.wall && d.on === sheet.on;
