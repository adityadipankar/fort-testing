import { deviceIcon } from "./deviceIcon";
import type { DeviceObject, Product } from "./model";
import type { Surface } from "./roomPlaces";

/**
 * What stands on the floor of a room, so the elevation of the nearest wall
 * shows it (Aditya, 2026-12-26): racks, lecterns, and other things put on the
 * floor. What is flush with the floor, on a table or on the ceiling doesn't.
 */

const FLUSH = new Set(["box", "plate", "power"]);

/** A lectern or a credenza: it stands on the floor whatever its flowmap says, as nobody hangs one on a wall. */
export function isFurniture(o: Pick<DeviceObject, "objectType">, product: Product | undefined): boolean {
  const icon = deviceIcon(product, o.objectType);
  return icon === "lectern" || icon === "furniture";
}

export function standsOnFloor(o: Pick<DeviceObject, "objectType">, product: Product | undefined, surface: Surface | undefined): boolean {
  if (!surface || surface.kind === "ceiling" || surface.kind === "table") return false;
  return isFurniture(o, product) || (surface.kind === "floor" && !FLUSH.has(deviceIcon(product, o.objectType)));
}
