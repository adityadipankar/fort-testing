import { getObjectType, type DeviceObject } from "@signal/core";
import { Icon, type IconSize } from "./Icon";
import { TechIcon, techContext, type TechMark } from "./TechIcon";

const OUTLET: Record<string, TechMark> = { power_clock: "clock", power_duplex: "duplex", power_quad: "quad" };

/**
 * The design's technical object symbol for an object: the outline says where it
 * is mounted (wall, ceiling or floor) and the mark says whether it is an object
 * or a clock, duplex or quad outlet. Rack-mounted devices get the rack icon.
 */
export function ObjectIcon({ object, size = "sm" }: { object: Pick<DeviceObject, "objectType" | "mount" | "placement">; size?: IconSize }) {
  const where = object.mount ?? getObjectType(object.objectType)?.defaultMount ?? "wall";
  if (object.placement.kind === "rack" || where === "rack") return <Icon name="rack" size={size === "lg" ? "md" : size === "md" ? "sm" : "xs"} />;
  return <TechIcon context={techContext(where)} mark={OUTLET[object.objectType] ?? "object"} size={size} />;
}
