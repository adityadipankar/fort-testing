import type { TeamDeviceTypes } from "./deviceSpecs";
import type { RoomDesign } from "./model";
import type { ProductLookup } from "./ops";
import { areaWalls, objectSurface, usualHeight } from "./roomPlaces";
import { deviceSize, isWallRack, rackSize } from "./sizes";
import { standsOnFloor } from "./standing";

/** Off the floor for something on a wall that nothing says the height of, and the middle of a rack that hangs there, as on its elevation. */
const ON_WALL_MM = 1200;
/** The top of a usual table: a room has no tables of its own. */
const TABLE_MM = 740;

export interface DeviceHeight {
  /** From the finished floor to its bottom and its top. */
  fromMm: number;
  toMm: number;
  /** Nobody has set it: it is the usual one for such a device, or a likely one. */
  usual: boolean;
  /** What holds it up. One on the ceiling or a table has nothing under it on a drawing without them. */
  on: "floor" | "wall" | "ceiling" | "table";
}

/** How high every device and rack of a room is, by id, under a ceiling this high. What is in a rack goes by its rack. */
export function deviceHeights(design: RoomDesign, lookup: ProductLookup, ceilingMm: number, team?: TeamDeviceTypes): Map<string, DeviceHeight> {
  const sides = areaWalls(design, lookup);
  const around = (center: number, h: number): Pick<DeviceHeight, "fromMm" | "toMm"> => {
    const fromMm = Math.max(0, center - h / 2);
    return { fromMm, toMm: fromMm + h };
  };
  const out = new Map<string, DeviceHeight>();
  for (const r of design.racks) {
    const product = r.productId ? lookup(r.productId) : undefined;
    const h = rackSize(r, product, team).heightMm;
    out.set(r.id, isWallRack(product) ? { ...around(ON_WALL_MM, h), usual: true, on: "wall" } : { fromMm: 0, toMm: h, usual: false, on: "floor" });
  }
  for (const o of design.objects) {
    if (o.placement.kind === "rack") continue;
    const product = o.productId ? lookup(o.productId) : undefined;
    const surface = objectSurface(design, o, lookup, sides);
    const h = deviceSize(product, o.objectType, team).heightMm;
    const set = o.heightAffMm;
    if (surface?.kind === "wall" && !standsOnFloor(o, product, surface)) out.set(o.id, { ...around(set ?? usualHeight(design, o, product, surface, team) ?? ON_WALL_MM, h), usual: set === undefined, on: "wall" });
    // Nobody has said how far down it hangs, so it is up against the ceiling.
    else if (surface?.kind === "ceiling") out.set(o.id, { ...around(set ?? ceilingMm - h / 2, h), usual: set === undefined, on: "ceiling" });
    else if (surface?.kind === "table") out.set(o.id, { ...(set === undefined ? { fromMm: TABLE_MM, toMm: TABLE_MM + h } : around(set, h)), usual: set === undefined, on: "table" });
    // Flush with the floor: only its lid shows.
    else if (set === undefined && !standsOnFloor(o, product, surface)) out.set(o.id, { fromMm: 0, toMm: surface?.kind === "floor" ? 0 : h, usual: false, on: "floor" });
    else out.set(o.id, { ...(set === undefined ? { fromMm: 0, toMm: h } : around(set, h)), usual: false, on: "floor" });
  }
  return out;
}
