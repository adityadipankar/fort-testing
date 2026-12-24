import type { Product, ProductCategory } from "./model";
import { TYPE_OF_OBJECT } from "./sizes";
import { deviceTypeOf } from "./deviceTypes";

/** What a device looks like at a glance, for the small pictures beside its name. */
export type DeviceIconKind = "display" | "screen" | "projector" | "camera" | "videobar" | "microphone" | "speaker" | "touchpanel" | "wifi" | "power" | "plate" | "box" | "lectern" | "furniture" | "network" | "rack" | "device";

/** By the start of the device type's id. First match wins. */
const BY_TYPE: readonly (readonly [string, DeviceIconKind])[] = [
  ["display", "display"],
  ["projection_screen", "screen"],
  ["projector", "projector"],
  ["touch_panel", "touchpanel"],
  ["ptz_camera", "camera"],
  ["floor_box", "box"],
  ["rack", "rack"],
  ["type_video_bar", "videobar"],
  ["type_usb_conference_camera", "camera"],
  ["type_ceiling_mic", "microphone"],
  ["type_table_mic", "microphone"],
  ["type_boundary_mic", "microphone"],
  ["type_usb_speakerphone", "microphone"],
  ["type_ceiling_speaker", "speaker"],
  ["type_pendant_speaker", "speaker"],
  ["type_surface_speaker", "speaker"],
  ["type_soundbar", "speaker"],
  ["type_wireless_ap", "wifi"],
  ["type_table_box", "box"],
  ["type_cable_cubby", "box"],
  ["type_touch_panel", "touchpanel"],
  ["type_conferencing_touch", "touchpanel"],
  ["type_room_scheduler", "touchpanel"],
  ["type_keypad", "touchpanel"],
  ["type_wall_plate", "plate"],
  ["type_power_outlet", "power"],
  ["type_lectern", "lectern"],
  ["type_av_credenza", "furniture"],
];

const BY_CATEGORY: Partial<Record<ProductCategory, DeviceIconKind>> = {
  display: "display",
  projector: "projector",
  screen: "screen",
  camera: "camera",
  microphone: "microphone",
  speaker: "speaker",
  network: "network",
  wireless_ap: "wifi",
  control: "touchpanel",
  floor_box: "box",
  connectivity: "plate",
  rack: "rack",
};

const ofType = (id: string | undefined) => (id ? BY_TYPE.find(([start]) => id.startsWith(start))?.[1] : undefined);

/** From the product's type, else its category, else the kind of object it is drawn as. */
export function deviceIcon(product: Product | undefined, objectType: string): DeviceIconKind {
  return ofType(product && deviceTypeOf(product)?.id) ?? (product && BY_CATEGORY[product.category]) ?? ofType(TYPE_OF_OBJECT[objectType]) ?? "device";
}
