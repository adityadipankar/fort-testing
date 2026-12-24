import { CABLE_TYPES, ITEM_TYPES } from "./itemTypes";
import { RoomDesign, type Area, type AreaKind, type Connection, type DeviceObject, type Mount, type Port, type Product, type ProductCategory, type Rack, type Shape, type SignalType } from "./model";
import { getObjectType } from "./objectTypes";
import type { RoomType } from "./roomTypes";

/**
 * What the built-in starter templates are written with: a small builder that
 * places devices, runs cables, feeds power, fills the rack and draws the
 * matching sketch. The templates themselves are in starters/.
 */

/** The groups the templates are listed under, in order. */
export const STARTER_GROUPS = [
  { id: "meeting", label: "Meeting rooms and offices" },
  { id: "education", label: "Education" },
  { id: "venue", label: "Worship, performance and events" },
  { id: "hospitality", label: "Hospitality, retail and leisure" },
  { id: "government", label: "Government and transport" },
  { id: "healthcare", label: "Healthcare" },
  { id: "studio", label: "Studios" },
  { id: "residential", label: "Residential" },
  { id: "security", label: "Security and life safety" },
  { id: "building", label: "Building-wide systems" },
] as const;
export type StarterGroup = (typeof STARTER_GROUPS)[number]["id"];

export type NewId = (prefix: string) => string;

/** Where a device goes when it sits in the rack, not in an area. */
export const RACK = "rack";

const typeById = new Map<string, Product>([...ITEM_TYPES, ...CABLE_TYPES].map((p) => [p.id, p]));
function itemType(key: string): Product {
  const t = typeById.get(`type_${key}`);
  if (!t) throw new Error(`Unknown item type ${key}`);
  return t;
}

/** Cables for a link inside one rack or one area, by signal. */
export const LOCAL_CABLE: Record<SignalType, string> = {
  hdmi: "hdmi",
  hdbaset: "cat6a_patch",
  displayport: "displayport",
  sdi: "sdi_12g",
  usb: "usb_a_b",
  ethernet: "cat6_patch",
  poe: "cat6_patch",
  dante: "cat6_patch",
  ndi: "cat6_patch",
  analog_audio: "xlr",
  speaker: "bulk_speaker_16awg",
  cec: "hdmi",
  rs232: "rs232_db9",
  ir: "ir_emitter",
  control: "bulk_control_22_4",
  power: "power_iec",
  other: "fiber_om3_lc",
};
/** Cables for a run between areas, or from the room back to the rack. */
export const RUN_CABLE: Record<SignalType, string> = {
  hdmi: "hdmi_aoc",
  hdbaset: "bulk_cat6a",
  displayport: "displayport",
  sdi: "bulk_coax_rg6",
  usb: "usb_active",
  ethernet: "bulk_cat6a_poe",
  poe: "bulk_cat6a_poe",
  dante: "bulk_cat6a_poe",
  ndi: "bulk_cat6a_poe",
  analog_audio: "bulk_mic_22awg",
  speaker: "bulk_speaker_14awg",
  cec: "hdmi_aoc",
  rs232: "bulk_rs232",
  ir: "ir_emitter",
  control: "bulk_control_22_4",
  power: "power_iec",
  other: "bulk_fiber_om3_12",
};

/** Reference prefixes for devices whose object type is a generic marker. */
export const CATEGORY_PREFIX: Record<ProductCategory, string> = {
  display: "FP",
  projector: "PR",
  screen: "SC",
  camera: "CA",
  microphone: "MI",
  speaker: "SP",
  dsp: "DS",
  switcher: "VS",
  extender: "EX",
  network: "NW",
  wireless_ap: "AP",
  control: "CT",
  floor_box: "FB",
  connectivity: "WP",
  rack: "RK",
  mount: "MT",
  cable: "CB",
  accessory: "AC",
};

/** The survey object type a device of this category starts as, where it sits. */
export function objectTypeFor(category: ProductCategory, where: AreaKind | "rack"): string {
  const generic = where === "wall" ? "wall_object" : where === "ceiling" ? "ceiling_object" : "floor_object";
  switch (category) {
    case "display":
      return "flat_panel_display";
    case "projector":
      return "projector";
    case "screen":
      return "projection_screen";
    case "camera":
      return "ptz_camera";
    case "wireless_ap":
      return "wireless_ap";
    case "floor_box":
      return "floor_box";
    case "microphone":
      return where === "ceiling" ? "ceiling_mic_array" : where === "table" ? "table_mic" : generic;
    case "speaker":
      return where === "ceiling" ? "ceiling_speaker" : where === "rack" ? "amplifier" : generic;
    case "dsp":
      return where === "rack" ? "dsp" : generic;
    case "switcher":
      return where === "rack" ? "matrix_switcher" : generic;
    case "network":
      return where === "rack" ? "network_switch" : generic;
    case "control":
      return where === "rack" ? "control_processor" : where === "wall" ? "control_panel" : generic;
    case "connectivity":
      return where === "wall" ? "wall_plate" : where === "table" ? "table_box" : generic;
    default:
      return generic;
  }
}

/** The prefix of a device's reference: its object type's, or its category's when the type is a generic marker. */
export function refPrefixFor(category: ProductCategory, objectType: string): string {
  const ot = getObjectType(objectType);
  return ot && ot.categories.length > 0 ? ot.refPrefix : CATEGORY_PREFIX[category];
}

type Side = "north" | "south" | "east" | "west";
/** Where an area is drawn on the sketch, as fractions of the room: x, y, width, height. */
export type AreaBox = [number, number, number, number];
interface AreaSpec {
  id: string;
  name: string;
  kind: AreaKind;
  side?: Side;
  at?: AreaBox;
}

/** A rectangle on the sketch in mm: x, y, width, height. */
type Box = [number, number, number, number];

const overlaps = (a: Box, b: Box) => a[0] < b[0] + b[2] && b[0] < a[0] + a[2] && a[1] < b[1] + b[3] && b[1] < a[1] + a[3];

/** The tallest strip of `box` that no box in `under` reaches into, so ceiling devices stay clear of the table's. */
function freeBand(box: Box, under: Box[]): Box {
  const [x, y, w, h] = box;
  let best: [number, number] = [y, 0];
  let from = y;
  for (const [, top, , height] of [...under].sort((p, q) => p[1] - q[1])) {
    if (top - from > best[1]) best = [from, top - from];
    from = Math.max(from, top + height);
  }
  if (y + h - from > best[1]) best = [from, y + h - from];
  return best[1] > 0 ? [x, best[0], w, best[1]] : box;
}

/** `n` spots spread evenly over a box: one line along its longer side, or rows when a line would put them closer than `pitch`. */
function spread(n: number, [x, y, w, h]: Box, pitch: number): { x: number; y: number }[] {
  const across = w >= h;
  const perLine = Math.max(1, Math.floor((across ? w : h / 1.5) / pitch) - 1);
  const room = Math.max(1, Math.floor((across ? h / 1.5 : w) / pitch) - 1);
  const lines = Math.min(Math.ceil(n / perLine), room);
  const each = Math.ceil(n / lines);
  return Array.from({ length: n }, (_, i) => {
    const line = Math.floor(i / each);
    const along = ((i % each) + 1) / (Math.min(each, n - line * each) + 1);
    const over = (line + 1) / (lines + 1);
    return { x: Math.round(x + w * (across ? along : over)), y: Math.round(y + h * (across ? over : along)) };
  });
}

/** Writes one design: areas, devices and cables, then the rack, power and the sketch. */
export class TemplateBuilder {
  private areas: AreaSpec[] = [];
  private objects: DeviceObject[] = [];
  private connections: Connection[] = [];
  private products: Record<string, Product> = {};
  private used = new Set<string>();
  private refs = new Map<string, number>();

  constructor(
    private newId: NewId,
    private opts: { runM: number; size: [number, number]; rackName: string; rackLocation: string; cables?: Partial<Record<SignalType, string>> },
  ) {}

  /**
   * An area of the room (a wall, the ceiling, a table…). Returns its key for
   * `add`. Walls take a side; give `at` when the usual spot for its kind is
   * already taken (two ceilings, several zones).
   */
  area(name: string, kind: AreaKind, where?: Side | AreaBox): string {
    const id = this.newId("ar");
    this.areas.push({ id, name, kind, ...(Array.isArray(where) ? { at: where } : { side: where }) });
    return id;
  }

  /** A device of an item type, in an area or in the rack. */
  add(type: string, where: string, o: { name?: string; ref?: string; quantity?: number } = {}): DeviceObject {
    const product = itemType(type);
    if (!this.products[product.id]) this.products[product.id] = structuredClone(product);
    const area = this.areas.find((a) => a.id === where);
    if (!area && where !== RACK) throw new Error(`Unknown area for ${type}`);
    const place = area ? area.kind : "rack";
    const objectType = objectTypeFor(product.category, place);
    const prefix = o.ref ?? refPrefixFor(product.category, objectType);
    const n = (this.refs.get(prefix) ?? 0) + 1;
    this.refs.set(prefix, n);
    const mount: Mount = place === "rack" ? "rack" : place === "other" ? "other" : place;
    const obj: DeviceObject = {
      id: this.newId("ob"),
      ref: `${prefix}-${String(n).padStart(2, "0")}`,
      name: o.name ?? product.name,
      objectType,
      // The rack slot is set once every device is in (see build).
      placement: area ? { kind: "area", areaId: area.id } : { kind: "rack", rackId: "", startU: 1 },
      mount,
      notes: "",
      media: [],
      productId: product.id,
      bomQuantity: o.quantity ?? 1,
      ports: product.ports.map((p) => ({ ...p, id: this.newId("pt") })),
    };
    this.objects.push(obj);
    return obj;
  }

  /** `count` devices of one type, named "<name> 1", "<name> 2"… */
  many(count: number, type: string, where: string, o: { name?: string; ref?: string } = {}): DeviceObject[] {
    const base = o.name ?? itemType(type).name;
    return Array.from({ length: count }, (_, i) => this.add(type, where, { ...o, name: `${base} ${i + 1}` }));
  }

  /** The first free port named `name`, or numbered after it ("HDMI IN" finds "HDMI IN 2" once 1 is taken). */
  private port(o: DeviceObject, name: string): Port {
    const free = (p: Port) => !this.used.has(p.id);
    const p = o.ports.find((x) => x.name === name && free(x)) ?? o.ports.find((x) => x.name.startsWith(`${name} `) && /^\d+$/.test(x.name.slice(name.length + 1)) && free(x));
    if (!p) throw new Error(`${o.ref} ${o.name} has no free port "${name}"`);
    return p;
  }

  private placeOf(o: DeviceObject): string {
    return o.placement.kind === "area" ? o.placement.areaId : o.placement.kind;
  }

  /** A cable from a port on one device to a port on another (either order: it is stored OUT to IN). */
  link(a: DeviceObject, aPort: string, b: DeviceObject, bPort: string, o: { cable?: string; m?: number } = {}): void {
    const pa = this.port(a, aPort);
    const pb = this.port(b, bPort);
    this.used.add(pa.id);
    this.used.add(pb.id);
    const reversed = pa.direction === "in" || pb.direction === "out";
    const [from, fromPort, to, toPort] = reversed ? [b, pb, a, pa] : [a, pa, b, pb];
    const signal = fromPort.signal === "other" ? toPort.signal : fromPort.signal;
    const local = this.placeOf(a) === this.placeOf(b);
    const cableKey = o.cable ?? this.opts.cables?.[signal] ?? (local ? LOCAL_CABLE : RUN_CABLE)[signal];
    const cable = itemType(`cbl_${cableKey}`);
    if (!this.products[cable.id]) this.products[cable.id] = structuredClone(cable);
    const inRack = a.placement.kind === "rack" && b.placement.kind === "rack";
    const lengthM = o.m ?? (local ? (inRack ? 1 : 2) : this.opts.runM);
    this.connections.push({
      id: this.newId("cn"),
      from: { objectId: from.id, portId: fromPort.id },
      to: { objectId: to.id, portId: toPort.id },
      cable: { productId: cable.id, lengthM },
      note: "",
    });
  }

  /**
   * Network cables from devices to a switch: each device's PoE port, or its
   * network or LAN port. Name the port for another one (["Dante"]).
   */
  net(sw: DeviceObject, ...devices: (DeviceObject | [DeviceObject, string])[]): void {
    for (const d of devices) {
      const [o, name] = Array.isArray(d) ? d : [d, ["PoE", "Network", "LAN"].find((n) => d.ports.some((p) => p.name === n && !this.used.has(p.id))) ?? "LAN"];
      this.link(o, name, sw, "Port");
    }
  }

  /** A daisy chain: `first` feeds the first device, each passes on to the next (70 V speakers, detector loops). */
  chain(first: DeviceObject, firstPort: string, devices: DeviceObject[], inPort: string, outPort: string, back?: { to: DeviceObject; port: string }): void {
    let prev = first;
    let prevPort = firstPort;
    for (const d of devices) {
      this.link(prev, prevPort, d, inPort, prev === first ? {} : { m: Math.max(3, Math.round(this.opts.runM / 3)) });
      prev = d;
      prevPort = outPort;
    }
    if (back) this.link(prev, prevPort, back.to, back.port);
  }

  /** Every device that takes mains power gets it: rack gear from rack PDUs, room devices from an outlet in their area. */
  private power(): void {
    const needs = (o: DeviceObject) =>
      !o.ports.some((p) => p.signal === "power" && p.direction === "out") ? o.ports.filter((p) => p.signal === "power" && p.direction === "in" && !this.used.has(p.id)) : [];
    const groups = new Map<string, DeviceObject[]>();
    for (const o of this.objects) if (needs(o).length) groups.set(this.placeOf(o), [...(groups.get(this.placeOf(o)) ?? []), o]);
    for (const [place, devices] of groups) {
      const rack = place === RACK;
      const per = rack ? 8 : 4;
      let source: DeviceObject | null = null;
      let left = 0;
      for (const d of devices) {
        for (const p of needs(d)) {
          if (left === 0) {
            source = rack ? this.add("pdu_basic", RACK, { ref: "PDU", name: "Rack PDU" }) : this.add("power_outlet_quad", place, { name: "Quad power outlet" });
            left = per;
          }
          this.link(source!, "Outlet", d, p.name);
          left--;
        }
      }
    }
  }

  /** Rack size from what it holds (with room to grow), devices from the top down, PDUs at the bottom. */
  private rack(): Rack | null {
    const inRack = this.objects.filter((o) => o.placement.kind === "rack");
    if (!inRack.length) return null;
    const height = (o: DeviceObject) => this.products[o.productId!]?.rackUnits ?? 1;
    const total = inRack.reduce((n, o) => n + height(o), 0);
    const options: [number, string][] = [[6, "rack_6u_wall"], [12, "rack_12u_wall"], [24, "rack_24u_floor"], [42, "rack_42u_floor"]];
    const [sizeU, type] = options.find(([u]) => u >= total + Math.max(2, Math.ceil(total / 4))) ?? options[options.length - 1]!;
    const product = itemType(type);
    this.products[product.id] = structuredClone(product);
    const rack: Rack = { id: this.newId("rk"), ref: "RK-01", name: this.opts.rackName, productId: product.id, sizeU, location: this.opts.rackLocation, splitUs: [] };
    const pdus = inRack.filter((o) => o.productId === "type_pdu_basic");
    let top = sizeU;
    for (const o of inRack.filter((x) => !pdus.includes(x))) {
      const h = height(o);
      o.placement = { kind: "rack", rackId: rack.id, startU: top - h + 1 };
      top -= h;
    }
    pdus.forEach((o, i) => (o.placement = { kind: "rack", rackId: rack.id, startU: 1 + i }));
    return rack;
  }

  /**
   * A simple sketch of the room: its outline, a shape per area (walls along
   * the sides, the ceiling inset, tables in the middle) and the devices
   * spread out along their area, so the sketch matches the flowmap.
   */
  private sketch(): { shapes: Shape[]; areas: Area[] } {
    const [W, D] = this.opts.size;
    const shapes: Shape[] = [{ id: this.newId("sh"), kind: "rectangle", points: [{ x: 0, y: 0 }, { x: W, y: D }], closed: true, edgeLengthsMm: { "0": W, "1": D, "2": W, "3": D } }];
    const sides: Side[] = ["north", "south", "east", "west"];
    let wallNo = 0;
    let otherNo = 0;
    const t = 300;
    const boxOf = (a: AreaSpec): Box => {
      if (a.at) return [a.at[0] * W, a.at[1] * D, a.at[2] * W, a.at[3] * D];
      if (a.kind === "wall") {
        const side = a.side ?? sides[wallNo++ % 4]!;
        // Clear of the corners, so two walls' name tags never sit on top of each other (small rooms need the length instead).
        const m = Math.min(W, D) < 4000 ? 300 : 1000;
        return side === "north" ? [m, 0, W - 2 * m, t] : side === "south" ? [m, D - t, W - 2 * m, t] : side === "east" ? [W - t, m, t, D - 2 * m] : [0, m, t, D - 2 * m];
      }
      // Inner areas step down from the top wall, so their name tags stack instead of overlapping.
      if (a.kind === "ceiling") return [W * 0.05, D * 0.08, W * 0.9, D * 0.84];
      if (a.kind === "table") return [W * 0.25, D * 0.42, W * 0.5, D * 0.24];
      if (a.kind === "floor") return [W * 0.2, D * 0.16, W * 0.6, D * 0.22];
      const corner = otherNo++ % 4;
      return [corner % 2 ? 450 : W * 0.72, corner < 2 ? D * 0.72 : 450, W * 0.25, D * 0.25];
    };
    const placed = this.areas.map((a) => ({ a, box: boxOf(a).map(Math.round) as Box, shapeId: this.newId("sh") }));
    // Ceilings are drawn first: they cover the room, and what stands under them shows on top.
    for (const { box: [x, y, w, h], shapeId } of [...placed.filter((p) => p.a.kind === "ceiling"), ...placed.filter((p) => p.a.kind !== "ceiling")])
      shapes.push({ id: shapeId, kind: "rectangle", points: [{ x, y }, { x: x + w, y: y + h }], closed: true, edgeLengthsMm: {} });
    for (const { a, box } of placed) {
      const inside = this.objects.filter((o) => o.placement.kind === "area" && o.placement.areaId === a.id);
      const under = placed.filter((p) => a.kind === "ceiling" && p.a !== a && overlaps(p.box, box)).map((p) => p.box);
      const spots = spread(inside.length, freeBand(box, under), Math.max(W, D) * 0.05);
      inside.forEach((o, i) => (o.placement = { kind: "area", areaId: a.id, position: spots[i]! }));
    }
    const areas: Area[] = placed.map(({ a, shapeId }) => ({ id: a.id, name: a.name, kind: a.kind, shapeId, notes: "" }));
    return { shapes, areas };
  }

  build(): RoomDesign {
    this.power();
    const rack = this.rack();
    const { shapes, areas } = this.sketch();
    return RoomDesign.parse({
      sketch: { shapes, fixtures: [], annotations: [] },
      areas,
      objects: this.objects,
      racks: rack ? [rack] : [],
      connections: this.connections,
      products: this.products,
    });
  }
}

export interface StarterSpec {
  id: string;
  name: string;
  group: StarterGroup;
  /** What kind of room a room made from it is; a plain room when left out. */
  roomType?: RoomType;
  /** One line on what it is, shown under the name. */
  description: string;
  /** Room size in mm, for the sketch. */
  size: [number, number];
  /** Typical cable run from the room back to the rack, in metres. */
  runM: number;
  rackName: string;
  rackLocation: string;
  cables?: Partial<Record<SignalType, string>>;
  build: (b: TemplateBuilder) => void;
}
