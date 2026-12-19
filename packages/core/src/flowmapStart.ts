import { ITEM_TYPES } from "./itemTypes";
import { RoomDesign, type DeviceObject, type Product } from "./model";
import { OBJECT_TYPES } from "./objectTypes";
import { nextRef, portsFromProduct } from "./ops";

/**
 * The item type each survey object type starts as on a new flowmap: a typical
 * unit of that kind, with its usual ports. Engineering then types in the brand
 * and model (or swaps the type) as the design firms up.
 *
 * Generic markers ("Wall object") and the clock outlet have no fixed kind, so
 * they start without ports unless the surveyor named them after a kind.
 */
export const DEFAULT_ITEM_TYPE: Readonly<Record<string, string>> = {
  power_duplex: "type_power_outlet_duplex",
  power_quad: "type_power_outlet_quad",
  flat_panel_display: "type_display_65",
  ptz_camera: "type_ptz_camera_hdmi",
  wireless_ap: "type_wireless_ap",
  wall_plate: "type_wall_plate_hdmi",
  control_panel: "type_touch_panel_10",
  projection_screen: "type_screen_fixed_120",
  projector: "type_projector_5k",
  ceiling_speaker: "type_ceiling_speaker_6",
  ceiling_mic_array: "type_ceiling_mic_array",
  floor_box: "type_floor_box_4",
  floor_core: "type_floor_box_4",
  table_box: "type_table_box",
  table_mic: "type_boundary_mic",
  dsp: "type_dsp_small",
  matrix_switcher: "type_matrix_4x4",
  network_switch: "type_poe_switch_16",
  amplifier: "type_amplifier_4ch",
  control_processor: "type_control_processor",
};

/** The rack every new flowmap starts with when the survey has none. */
export const STARTER_RACK_TYPE = "type_rack_24u_floor";

const typesById = new Map(ITEM_TYPES.map((t) => [t.id, t]));
const norm = (s: string) => s.trim().toLowerCase().replace(/\s+\d+$/, "");
/** "Wireless lavalier mic system" and also its short forms: before a comma or bracket, either side of a slash. */
function aliases(name: string): string[] {
  const head = name.split(/,| \(/)[0]!;
  return [name, head, ...head.split(" / ")].map(norm);
}
const typesByName = new Map<string, Product>();
for (const t of ITEM_TYPES) for (const a of aliases(t.name)) if (!typesByName.has(a)) typesByName.set(a, t);
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** The one item type whose name says what the surveyor wrote ("video bar"), if exactly one does. */
function typeNamed(name: string): Product | undefined {
  const exact = typesByName.get(name);
  if (exact || name.length < 3) return exact;
  const word = new RegExp(`(^|[^a-z0-9])${escape(name)}($|[^a-z0-9])`);
  const hits = ITEM_TYPES.filter((t) => word.test(t.name.toLowerCase()));
  return hits.length === 1 ? hits[0] : undefined;
}
const objectTypeByLabel = new Map(OBJECT_TYPES.map((t) => [norm(t.label), t.key]));

/**
 * The item type a survey object starts as: by its object type, or, for a
 * generic marker, by what the surveyor called it ("Projector 2", "Video bar").
 */
export function defaultItemType(o: Pick<DeviceObject, "objectType" | "name">): Product | undefined {
  const byType = DEFAULT_ITEM_TYPE[o.objectType];
  if (byType) return typesById.get(byType);
  const name = norm(o.name);
  const labelled = objectTypeByLabel.get(name);
  if (labelled && DEFAULT_ITEM_TYPE[labelled]) return typesById.get(DEFAULT_ITEM_TYPE[labelled]);
  return typeNamed(name);
}

const randomId = (prefix: string) => `${prefix}_${globalThis.crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`;

/**
 * Start a flowmap from a room's survey. Everything the survey holds is kept
 * (sketch, areas, objects with their ids, refs, media and notes, comments), so
 * the flowmap begins exactly where the survey ended, and:
 *
 * - every surveyed object without ports becomes a device of its default item
 *   type, with that type's ports, staying in its area so the map is grouped
 *   the way the room was surveyed. Objects of one type share one product in
 *   the design, as when a type is picked by hand: naming the brand and model
 *   once names it for all of them ("Make this one separate" splits one off).
 * - an empty 24U rack is added when the survey has no rack, so devices have
 *   somewhere to connect back to.
 *
 * Objects that already have ports or a product the surveyor chose keep them.
 */
export function deriveOptionDesign(survey: RoomDesign, newId: (prefix: string) => string = randomId): RoomDesign {
  const design = RoomDesign.parse(structuredClone(survey));
  const products = { ...design.products };

  const objects = design.objects.map((o) => {
    if (o.ports.length > 0) return o;
    const chosen = o.productId ? products[o.productId] : undefined;
    const product = chosen ?? (o.productId ? undefined : defaultItemType(o));
    if (!product) return o;
    if (!products[product.id]) products[product.id] = structuredClone(product);
    return { ...o, productId: product.id, ports: portsFromProduct(products[product.id]!, [], () => newId("pt")) };
  });

  let racks = design.racks;
  if (racks.length === 0) {
    const rackType = typesById.get(STARTER_RACK_TYPE) ?? ITEM_TYPES.find((t) => t.category === "rack");
    if (rackType && !products[rackType.id]) products[rackType.id] = structuredClone(rackType);
    racks = [
      {
        id: newId("rk"),
        ref: nextRef(design, "RK"),
        name: "Rack 1",
        productId: rackType?.id,
        sizeU: rackType?.capacityU ?? 24,
        location: "",
        splitUs: [],
      },
    ];
  }

  return RoomDesign.parse({ ...design, objects, racks, products });
}
