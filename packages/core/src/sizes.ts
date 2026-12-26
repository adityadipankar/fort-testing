import type { DeviceTypeSettings, TeamDeviceTypes } from "./deviceSpecs";
import { deviceTypeOf, specValue } from "./deviceTypes";
import { guessScreenInches } from "./itemTypeGuess";
import { libraryItemOf } from "./libraryUse";
import type { Product, Rack, RoomDesign } from "./model";
import { isImperial, parseLength, type LengthUnit } from "./units";

/**
 * How big a device really is, for drawing its outline to scale on floor plans
 * and elevations (Aditya, 2026-12-24). A product's own size comes first, from
 * the team's catalog; a display's follows from its screen size. What neither
 * says is the usual size of its device type, and is marked as typical so
 * nobody builds from it.
 */

export interface TypeSize {
  widthMm: number;
  /** Front to back: how far it stands out from a wall. */
  depthMm: number;
  heightMm: number;
}
export type SizeField = keyof TypeSize;
export const SIZE_FIELDS: readonly SizeField[] = ["widthMm", "depthMm", "heightMm"];
export const SIZE_LABEL: Record<SizeField, string> = { widthMm: "Width", depthMm: "Depth", heightMm: "Height" };

export interface DeviceSize extends TypeSize {
  /** Its outline from above is, at least in part, the usual one for its type. */
  typical: boolean;
  /** So is its outline from the front, as an elevation draws it. */
  typicalFront?: boolean;
  /** Round from above. */
  round?: boolean;
}

const IN = 25.4;
const inches = (w: number, d: number, h: number): TypeSize => ({ widthMm: Math.round(w * IN), depthMm: Math.round(d * IN), heightMm: Math.round(h * IN) });

const WALL_PLATE = inches(2.75, 0.25, 4.5);
const DISPLAY_DEPTH = Math.round(3 * IN);
/** Drawn for a display nobody has given a screen size: a 65". */
const DISPLAY_INCHES = 65;
/** The case is this much wider than the picture, all told. */
const SCREEN_CASE_IN = 24;
const ROUND = new Set(["type_ceiling_speaker_6", "type_ceiling_speaker_poe", "type_pendant_speaker", "type_sound_masking_emitter"]);

/** Usual sizes by device type, from the data sheets of common products in each. */
const BY_TYPE: Readonly<Record<string, TypeSize>> = {
  display: { ...picture(DISPLAY_INCHES), depthMm: DISPLAY_DEPTH },
  projection_screen: inches(120 * 0.8716 + SCREEN_CASE_IN, 8, 8),
  projector: inches(17.3, 12.6, 5.4),
  touch_panel: inches(9.5, 2, 5.9),
  ptz_camera: inches(5.6, 6.7, 6.5),
  floor_box: inches(10.5, 12.5, 4),
  rack: inches(22, 28, 46),
  type_video_bar: inches(35.8, 5.1, 6.5),
  type_usb_conference_camera: inches(5.6, 6.7, 6.5),
  type_ceiling_mic_array: inches(24, 24, 2),
  type_table_mic_array: inches(5.3, 5.3, 1.4),
  type_boundary_mic: inches(5.3, 5.3, 1.4),
  type_usb_speakerphone: inches(5.3, 5.3, 1.4),
  type_ceiling_speaker_6: inches(11, 11, 9.3),
  type_ceiling_speaker_poe: inches(11, 11, 9.3),
  type_pendant_speaker: inches(11, 11, 12),
  type_surface_speaker: inches(7, 6, 11),
  type_soundbar: inches(35.8, 5.1, 6.5),
  type_wireless_ap: inches(8.5, 8.5, 1.7),
  type_wireless_ap_high_density: inches(8.5, 8.5, 1.7),
  type_table_box: inches(7.1, 5.75, 5),
  type_cable_cubby: inches(7.1, 5.75, 5),
  type_touch_panel_table: inches(9.5, 6, 5.9),
  type_conferencing_touch_controller: inches(9.5, 6, 5.9),
  type_room_scheduler: inches(9.5, 2, 5.9),
  type_keypad: WALL_PLATE,
  type_wall_plate_hdbaset: WALL_PLATE,
  type_wall_plate_lan: WALL_PLATE,
  type_wall_plate_xlr: WALL_PLATE,
  type_wall_plate_hdmi_usbc: WALL_PLATE,
  type_wall_plate_hdmi: WALL_PLATE,
  type_power_outlet_duplex: WALL_PLATE,
  type_power_outlet_quad: inches(4.5, 0.25, 4.5),
  type_lectern: inches(24, 20, 46),
  type_av_credenza: inches(48, 20, 30),
};

/** For a survey object nobody has given a product, or one that says too little: the type whose usual size stands in. */
export const TYPE_OF_OBJECT: Readonly<Record<string, string>> = {
  flat_panel_display: "display",
  projection_screen: "projection_screen",
  ptz_camera: "ptz_camera",
  wireless_ap: "type_wireless_ap",
  wall_plate: "type_wall_plate_hdmi",
  control_panel: "touch_panel",
  power_duplex: "type_power_outlet_duplex",
  power_quad: "type_power_outlet_quad",
  power_clock: "type_power_outlet_duplex",
  projector: "projector",
  ceiling_speaker: "type_ceiling_speaker_6",
  ceiling_mic_array: "type_ceiling_mic_array",
  floor_box: "floor_box",
  floor_core: "floor_box",
  table_box: "type_table_box",
  table_mic: "type_table_mic_array",
};
/** Nothing says what it is: about the size of a small box of electronics, or of rack gear. */
const ANYTHING = inches(8, 6, 4);
const RACK_GEAR = inches(17.3, 12, 1.75);
const GEAR = new Set(["dsp", "switcher", "network"]);
/** One rack unit, and what a rack has above and below them. */
const RACK_UNIT = 44.45;
const RACK_FRAME = 100;

/** The picture of a 16:9 screen. */
function picture(diagonal: number): Pick<TypeSize, "widthMm" | "heightMm"> {
  const k = (diagonal * IN) / Math.hypot(16, 9);
  return { widthMm: Math.round(16 * k), heightMm: Math.round(9 * k) };
}

/** What Rigg ships for a type, whole. Undefined for a type it has no size for. */
export const shippedTypeSize = (typeId: string): TypeSize | undefined => BY_TYPE[typeId];

/** The usual size of a device type: the team's own, field by field, else the one Rigg ships. */
export function usualTypeSize(typeId: string, team?: TeamDeviceTypes): Partial<TypeSize> | undefined {
  const own = team?.[typeId]?.size;
  const usual = BY_TYPE[typeId];
  return own || usual ? { ...usual, ...own } : undefined;
}

/** The team's changes with one part of a type's usual size set, or back to the one Rigg ships. */
export function setTypeSize(team: TeamDeviceTypes | undefined, typeId: string, field: SizeField, mm: number | undefined): TeamDeviceTypes {
  const { [typeId]: mine, ...others } = team ?? {};
  const { size: was, ...rest } = mine ?? {};
  const { [field]: _old, ...size } = was ?? {};
  const next = mm === undefined || mm === BY_TYPE[typeId]?.[field] ? size : { ...size, [field]: mm };
  const kept: DeviceTypeSettings = Object.keys(next).length ? { ...rest, size: next } : rest;
  return Object.keys(kept).length ? { ...others, [typeId]: kept } : others;
}

/** What a display's or a projection screen's size is by its diagonal. */
function fromScreen(p: Product, typeId: string | undefined): Partial<TypeSize> {
  if (typeId !== "display" && typeId !== "projection_screen") return {};
  const diagonal = p.screenInches ?? guessScreenInches(p);
  if (!diagonal) return {};
  const { widthMm, heightMm } = picture(diagonal);
  // A projection screen is its case from above; the picture comes down from it.
  return typeId === "display" ? { widthMm, heightMm } : { widthMm: widthMm + Math.round(SCREEN_CASE_IN * IN), heightMm };
}

/** What the catalog says for the drawings: a product's own size, its mounting holes and its weight. */
export const DRAWN_FACTS = [...SIZE_FIELDS, "holesWidthMm", "holesHeightMm", "weightKg"] as const;
const drawnFacts = (p: Product | undefined, facts: readonly (typeof DRAWN_FACTS)[number][] = DRAWN_FACTS): Partial<Pick<Product, (typeof DRAWN_FACTS)[number]>> => Object.fromEntries(facts.flatMap((f) => (p?.[f] ? [[f, p[f]]] : [])));
const ownSize = (p: Product | undefined): Partial<TypeSize> => Object.fromEntries(SIZE_FIELDS.flatMap((f) => (p?.[f] ? [[f, p[f]]] : [])));

/** Which parts of a size its product says, rather than its type. */
export function knownSize(p: Product | undefined): Record<SizeField, boolean> {
  const has = { ...(p ? fromScreen(p, deviceTypeOf(p)?.id) : {}), ...(p?.rackUnits ? { heightMm: 1 } : {}), ...ownSize(p) };
  return { widthMm: !!has.widthMm, depthMm: !!has.depthMm, heightMm: !!has.heightMm };
}

/** A device's size, from its product or, without one, from what kind of object it is. */
export function deviceSize(product: Product | undefined, objectType: string, team?: TeamDeviceTypes): DeviceSize {
  const ofProduct = product && deviceTypeOf(product)?.id;
  // A product whose type has no usual size, or that has no type, takes that of the object it is drawn as.
  const typeId = ofProduct && usualTypeSize(ofProduct, team) ? ofProduct : TYPE_OF_OBJECT[objectType];
  const own = ownSize(product);
  const screen = product ? fromScreen(product, typeId) : {};
  const usual = (typeId && usualTypeSize(typeId, team)) || {};
  const rest = product && GEAR.has(product.category) ? RACK_GEAR : ANYTHING;
  const units = product?.rackUnits ? { heightMm: Math.round(product.rackUnits * RACK_UNIT) } : {};
  return {
    ...rest,
    ...usual,
    ...units,
    ...screen,
    ...own,
    // A display's screen size says how wide it is, and how deep hardly shows.
    typical: !(own.widthMm && own.depthMm) && !screen.widthMm,
    ...((own.widthMm ?? screen.widthMm) && (own.heightMm ?? screen.heightMm) ? {} : { typicalFront: true }),
    ...(typeId && ROUND.has(typeId) ? { round: true } : {}),
  };
}

/** What stands in for the parts of a product's size nobody has given, when its type says. */
export function usualProductSize(product: Product, team?: TeamDeviceTypes): Partial<TypeSize> | undefined {
  const type = deviceTypeOf(product);
  if (!type || type.id === "rack") return undefined;
  const size = { ...usualTypeSize(type.id, team), ...fromScreen(product, type.id) };
  return Object.keys(size).length ? size : undefined;
}

/** A rack made to hang on a wall, rather than stand on the floor. */
export function isWallRack(product: Product | undefined): boolean {
  const type = product && deviceTypeOf(product);
  return type?.id === "rack" && specValue(product!, type, { id: "mounting" }) === "Wall";
}

/** A rack's size. Its height follows from its units. */
export function rackSize(rack: Pick<Rack, "sizeU">, product?: Product, team?: TeamDeviceTypes): DeviceSize {
  const own = ownSize(product);
  const usual = usualTypeSize("rack", team)!;
  return {
    widthMm: usual.widthMm!,
    depthMm: isWallRack(product) && !team?.rack?.size?.depthMm ? Math.round(18 * IN) : usual.depthMm!,
    heightMm: Math.round(rack.sizeU * RACK_UNIT + RACK_FRAME),
    ...own,
    typical: !(own.widthMm && own.depthMm),
  };
}

/** A design with its products at the sizes, holes and weights the catalog has for them now, so filling one in there is enough for every drawing. */
export function withCatalogSizes(design: RoomDesign, library: readonly Product[]): RoomDesign {
  const sized = library.filter((p) => DRAWN_FACTS.some((f) => p[f]));
  if (!sized.length) return design;
  let changed = false;
  const products = Object.fromEntries(
    Object.entries(design.products).map(([id, p]) => {
      const item = libraryItemOf(p, sized);
      if (!item || DRAWN_FACTS.every((f) => !item[f] || item[f] === p[f])) return [id, p];
      changed = true;
      return [id, { ...p, ...drawnFacts(item) }];
    }),
  );
  return changed ? { ...design, products } : design;
}

/** Every app has known the weight, so one it leaves out was taken off. */
const NEWER_FACTS = DRAWN_FACTS.filter((f) => f !== "weightKg");

/** Put back what an app from before sizes drops when it saves: products' own sizes and holes, and where a device's other units are. */
export function keepSizes(saved: RoomDesign, incoming: RoomDesign): RoomDesign {
  const units = new Map(saved.objects.filter((o) => o.moreUnits).map((o) => [o.id, o]));
  return {
    ...incoming,
    products: Object.fromEntries(Object.entries(incoming.products).map(([id, p]) => [id, { ...drawnFacts(saved.products[id], NEWER_FACTS), ...p }])),
    objects: units.size
      ? incoming.objects.map((o) => {
          const was = units.get(o.id);
          return was && was.mount === o.mount && !o.moreUnits ? { ...o, moreUnits: was.moreUnits } : o;
        })
      : incoming.objects,
  };
}

/** A product's length as a data sheet says it: `35.8"` or "909 mm". Feet, or an inch in eighths, would lose some of it. */
export function formatSize(mm: number, unit: LengthUnit): string {
  if (!isImperial(unit)) return `${Number(mm.toFixed(1))} mm`;
  return `${Number((mm / IN).toFixed(1))}"`;
}

/** Read one typed in: a bare number is in inches or millimetres. Null when it isn't a length. */
export function parseSize(text: string, unit: LengthUnit): number | null {
  const mm = parseLength(text, isImperial(unit) ? "in" : "mm");
  return mm !== null && mm > 0 && mm <= 100_000 ? Math.round(mm * 100) / 100 : null;
}
