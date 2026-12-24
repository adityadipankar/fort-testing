import type { SiteNeeds, TeamDeviceTypes } from "./deviceSpecs";
import { deviceTypeOf } from "./deviceTypes";
import type { DeviceObject, Rack, RoomDesign } from "./model";
import type { ProductLookup } from "./ops";
import { areaWalls, objectSurface } from "./roomPlaces";

/**
 * What a device needs from the building where it goes: power, data, a box or
 * plate in the wall, and backing to fix it to. Its type says what is usual, a
 * team can change that, and one device can differ.
 */

const PANEL: SiteNeeds = { data: 1, plate: "1-gang box" };
const PLATE: SiteNeeds = { plate: "1-gang box" };
const POE: SiteNeeds = { data: 1 };
const HANGS: SiteNeeds = { backing: true };
const POWERED: SiteNeeds = { outlets: 1 };
/**
 * What is usual by device type: common practice in the sample drawings. Types
 * that normally sit in a rack, or need nothing of their own, aren't listed.
 */
const USUAL_BY_TYPE: Readonly<Record<string, SiteNeeds>> = {
  display: { outlets: 1, data: 1, plate: "Recessed box", backing: true },
  type_led_wall_cabinet: { outlets: 1, backing: true },
  type_display_outdoor: { outlets: 1, data: 1, plate: "Recessed box", backing: true },
  type_ip_clock: PANEL,
  projector: { outlets: 1, data: 1 },
  projection_screen: { outlets: 1, backing: true },
  touch_panel: PANEL,
  type_room_scheduler: PANEL,
  type_conferencing_touch_controller: PANEL,
  type_keypad: PANEL,
  type_video_door_station: PANEL,
  type_call_point: PANEL,
  ptz_camera: { data: 1, plate: "1-gang box", backing: true },
  type_video_bar: { outlets: 1, data: 1, backing: true },
  type_ip_camera_bullet: POE,
  type_ip_camera_dome: POE,
  type_ip_camera_ptz_outdoor: POE,
  type_wireless_ap: POE,
  type_wireless_ap_high_density: POE,
  type_ceiling_mic_array: POE,
  type_ceiling_speaker_poe: POE,
  type_ip_speaker_talkback: POE,
  type_column_speaker: HANGS,
  type_line_array: HANGS,
  type_surface_speaker: HANGS,
  type_soundbar: { outlets: 1, backing: true },
  type_powered_speaker: { outlets: 1, backing: true },
  type_shade_motor: POWERED,
  type_room_pc: { outlets: 1, data: 1 },
  type_digital_signage_player: { outlets: 1, data: 1 },
  type_wall_plate_hdbaset: PLATE,
  type_wall_plate_lan: { data: 1, plate: "1-gang box" },
  type_wall_plate_xlr: PLATE,
  type_wall_plate_hdmi_usbc: { data: 1, plate: "1-gang box" },
  type_wall_plate_hdmi: PLATE,
  type_power_outlet_duplex: { outlets: 1, plate: "1-gang box" },
  type_power_outlet_quad: { outlets: 2, plate: "2-gang box" },
  floor_box: { outlets: 1, data: 1 },
  type_table_box: { outlets: 1, data: 1 },
  type_touch_panel_table: POE,
  rack: { outlets: 2, data: 2 },
};
/** The type to go by when there is no product, or it doesn't say its type. */
const TYPE_OF_OBJECT: Readonly<Record<string, string>> = {
  flat_panel_display: "display",
  ptz_camera: "ptz_camera",
  control_panel: "touch_panel",
  wall_plate: "type_wall_plate_hdbaset",
  power_duplex: "type_power_outlet_duplex",
  power_quad: "type_power_outlet_quad",
  projection_screen: "projection_screen",
  projector: "projector",
  wireless_ap: "type_wireless_ap",
  ceiling_mic_array: "type_ceiling_mic_array",
  floor_box: "floor_box",
};

const NEEDS = ["outlets", "data", "plate", "backing"] as const satisfies readonly (keyof SiteNeeds)[];

/** Only what is said. */
const said = (n: SiteNeeds): SiteNeeds => Object.fromEntries(NEEDS.flatMap((k) => (n[k] === undefined ? [] : [[k, n[k]]])));

/** What a device type usually needs on a wall: the team's own, else what Rigg ships. */
export function usualTypeNeeds(typeId: string, team?: TeamDeviceTypes): SiteNeeds {
  return { ...USUAL_BY_TYPE[typeId], ...said(team?.[typeId]?.needs ?? {}) };
}

const isNone = (v: SiteNeeds[keyof SiteNeeds]) => !v;

/** The team's changes with one need of a type set, or (undefined, or the same as Rigg's) back to what Rigg ships. */
export function setTypeNeeds(team: TeamDeviceTypes | undefined, typeId: string, patch: SiteNeeds): TeamDeviceTypes {
  const { [typeId]: mine, ...others } = team ?? {};
  const { needs: was, ...rest } = mine ?? {};
  const rigg = usualTypeNeeds(typeId);
  const next = said({ ...was, ...patch });
  const needs = Object.fromEntries(Object.entries(next).filter(([k, v]) => v !== rigg[k as keyof SiteNeeds] && !(isNone(v) && isNone(rigg[k as keyof SiteNeeds]))));
  const kept = Object.keys(needs).length ? { ...rest, needs } : rest;
  return Object.keys(kept).length ? { ...others, [typeId]: kept } : others;
}

/** One device's or rack's own needs with some changed. Undefined goes back to the usual, and so does the whole when nothing is left. */
export function changeSiteNeeds(own: SiteNeeds | undefined, patch: SiteNeeds): SiteNeeds | undefined {
  const next = said({ ...own, ...patch });
  return Object.keys(next).length ? next : undefined;
}

/** What is usual for a device where it is. Nothing in a rack, which is fed at the rack; a box and backing only on a wall. */
export function usualSiteNeeds(design: RoomDesign, o: DeviceObject, lookup: ProductLookup, team?: TeamDeviceTypes, walls = areaWalls(design, lookup)): SiteNeeds {
  const surface = objectSurface(design, o, lookup, walls);
  if (!surface) return {};
  const product = o.productId ? lookup(o.productId) : undefined;
  const type = (product && deviceTypeOf(product)?.id) ?? TYPE_OF_OBJECT[o.objectType];
  if (!type) return {};
  const { plate, backing, ...rest } = usualTypeNeeds(type, team);
  return surface.kind === "wall" ? { ...rest, ...(plate ? { plate } : {}), ...(backing ? { backing } : {}) } : rest;
}

export const usualRackNeeds = (team?: TeamDeviceTypes): SiteNeeds => usualTypeNeeds("rack", team);

/** What goes where, with anything set by hand over what is usual. */
export const siteNeedsOf = (own: SiteNeeds | undefined, usual: SiteNeeds): SiteNeeds => ({ ...usual, ...said(own ?? {}) });

export const needsAnything = (n: SiteNeeds): boolean => NEEDS.some((k) => !isNone(n[k]));

/** Put back who does what and what is needed on site, which an app from before them drops when it saves. */
export function keepSiteWork(saved: RoomDesign, incoming: RoomDesign): RoomDesign {
  const keep = <T extends DeviceObject | Rack>(was: readonly T[], now: T[]): T[] => {
    const had = new Map(was.filter((x) => x.suppliedBy || x.installedBy || x.siteNeeds).map((x) => [x.id, x]));
    if (!had.size) return now;
    return now.map((x) => {
      const s = had.get(x.id);
      return s ? { ...x, ...(s.suppliedBy ? { suppliedBy: s.suppliedBy } : {}), ...(s.installedBy ? { installedBy: s.installedBy } : {}), ...(s.siteNeeds ? { siteNeeds: s.siteNeeds } : {}) } : x;
    });
  };
  return { ...incoming, objects: keep(saved.objects, incoming.objects), racks: keep(saved.racks, incoming.racks) };
}
