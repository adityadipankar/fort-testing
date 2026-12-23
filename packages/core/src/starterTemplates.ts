import { CABLE_TYPES, ITEM_TYPES } from "./itemTypes";
import { RoomDesign, type Area, type AreaKind, type Connection, type DeviceObject, type Mount, type Port, type Product, type ProductCategory, type Rack, type Shape, type SignalType } from "./model";
import { getObjectType } from "./objectTypes";
import { surveyOnly } from "./ops";
import type { CoverPresetId } from "./proposal";
import type { RoomTemplateContent } from "./roomTemplate";
import type { RoomType } from "./roomTypes";

/**
 * Built-in starter templates: one ready flowmap for each kind of room or
 * system the 12 built-in cover pictures show (see COVER_PRESETS). Each is a
 * typical design an AV team would start from: the devices with their ports,
 * the cables between them, a rack filled with the head-end gear and power
 * from rack PDUs and room outlets. Everything is a brand-neutral item type,
 * so the team types in brands, models and prices as the design firms up.
 *
 * Templates are built in code (not stored), with fresh ids every time one is
 * used. Ids are "starter:<cover id>"; the picture is the cover picture
 * served by the web app from /proposal-covers/<cover id>.webp.
 */

export const STARTER_PREFIX = "starter:";
export const isStarterTemplateId = (id: string) => id.startsWith(STARTER_PREFIX);

type NewId = (prefix: string) => string;

const RACK = "rack";

const typeById = new Map<string, Product>([...ITEM_TYPES, ...CABLE_TYPES].map((p) => [p.id, p]));
function itemType(key: string): Product {
  const t = typeById.get(`type_${key}`);
  if (!t) throw new Error(`Unknown item type ${key}`);
  return t;
}

/** Cables for a link inside one rack or one area, by signal. */
const LOCAL_CABLE: Record<SignalType, string> = {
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
const RUN_CABLE: Record<SignalType, string> = {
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
const CATEGORY_PREFIX: Record<ProductCategory, string> = {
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
function objectTypeFor(category: ProductCategory, where: AreaKind | "rack"): string {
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

type Side = "north" | "south" | "east" | "west";
interface AreaSpec {
  id: string;
  name: string;
  kind: AreaKind;
  side?: Side;
}

/** Writes one design: areas, devices and cables, then the rack, power and the sketch. */
class TemplateBuilder {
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

  /** An area of the room (a wall, the ceiling, a table…). Returns its key for `add`. */
  area(name: string, kind: AreaKind, side?: Side): string {
    const id = this.newId("ar");
    this.areas.push({ id, name, kind, side });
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
    const ot = getObjectType(objectType);
    const prefix = o.ref ?? (ot && ot.categories.length > 0 ? ot.refPrefix : CATEGORY_PREFIX[product.category]);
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
    const areas: Area[] = [];
    for (const a of this.areas) {
      let r: [number, number, number, number];
      if (a.kind === "wall") {
        const side = a.side ?? sides[wallNo++ % 4]!;
        // Clear of the corners, so two walls' name tags never sit on top of each other.
        const m = 1000;
        r = side === "north" ? [m, 0, W - 2 * m, t] : side === "south" ? [m, D - t, W - 2 * m, t] : side === "east" ? [W - t, m, t, D - 2 * m] : [0, m, t, D - 2 * m];
        // Inner areas step down from the top wall, so their name tags stack instead of overlapping.
      } else if (a.kind === "ceiling") r = [W * 0.05, D * 0.08, W * 0.9, D * 0.84];
      else if (a.kind === "table") r = [W * 0.25, D * 0.42, W * 0.5, D * 0.24];
      else if (a.kind === "floor") r = [W * 0.2, D * 0.16, W * 0.6, D * 0.22];
      else {
        const corner = otherNo++ % 4;
        r = [corner % 2 ? 450 : W * 0.72, corner < 2 ? D * 0.72 : 450, W * 0.25, D * 0.25];
      }
      const [x, y, w, h] = r.map(Math.round) as [number, number, number, number];
      const shape: Shape = { id: this.newId("sh"), kind: "rectangle", points: [{ x, y }, { x: x + w, y: y + h }], closed: true, edgeLengthsMm: {} };
      shapes.push(shape);
      areas.push({ id: a.id, name: a.name, kind: a.kind, shapeId: shape.id, notes: "" });
      const inside = this.objects.filter((o) => o.placement.kind === "area" && o.placement.areaId === a.id);
      inside.forEach((o, i) => {
        const f = (i + 1) / (inside.length + 1);
        const position = w >= h ? { x: Math.round(x + w * f), y: Math.round(y + h / 2) } : { x: Math.round(x + w / 2), y: Math.round(y + h * f) };
        o.placement = { kind: "area", areaId: a.id, position };
      });
    }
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

interface StarterSpec {
  id: CoverPresetId;
  name: string;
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

const SPECS: StarterSpec[] = [
  {
    id: "meeting-room",
    name: "Meeting room",
    description: "Teams or Zoom room for 8–10: PTZ camera, ceiling mic, BYOD table box",
    size: [6000, 4500],
    runM: 10,
    rackName: "Credenza rack",
    rackLocation: "Credenza under the display",
    build: (b) => {
      const front = b.area("Front wall", "wall", "north");
      const ceiling = b.area("Ceiling", "ceiling");
      const table = b.area("Table", "table");
      const display = b.add("display_75", front, { name: "Main display" });
      const camera = b.add("ptz_camera_hdmi", front, { name: "Front camera" });
      const mic = b.add("ceiling_mic_array", ceiling);
      const spk = b.many(2, "ceiling_speaker_6", ceiling, { name: "Ceiling speaker" });
      const box = b.add("table_box", table);
      const touch = b.add("conferencing_touch_controller", table, { ref: "CP" });
      const codec = b.add("video_conference_codec", RACK, { name: "Room PC / codec", ref: "CD" });
      const dsp = b.add("dsp_small", RACK);
      const amp = b.add("amplifier_2ch", RACK);
      const sw = b.add("poe_switch_8", RACK);
      b.link(codec, "HDMI OUT", display, "HDMI IN");
      b.link(box, "HDMI rear", codec, "HDMI IN");
      b.link(camera, "USB OUT", codec, "USB");
      b.link(dsp, "USB audio", codec, "USB");
      b.link(dsp, "Line OUT", amp, "IN");
      b.link(dsp, "Line OUT", amp, "IN");
      b.link(amp, "SPK OUT", spk[0]!, "SPK IN");
      b.link(amp, "SPK OUT", spk[1]!, "SPK IN");
      for (const [d, p] of [[mic, "PoE"], [camera, "PoE"], [touch, "PoE"], [dsp, "Dante"], [codec, "LAN"], [display, "LAN"], [box, "LAN"]] as const) b.link(d, p, sw, "Port");
    },
  },
  {
    id: "auditorium",
    name: "Auditorium",
    description: "300 seats: laser projector, line arrays, Dante stage box and console",
    size: [24000, 30000],
    runM: 45,
    rackName: "Main AV rack",
    rackLocation: "Control room",
    build: (b) => {
      const front = b.area("Front wall", "wall", "north");
      const ceiling = b.area("Ceiling and rigging", "ceiling");
      const stage = b.area("Stage", "floor");
      const booth = b.area("Control booth", "other");
      const screen = b.add("screen_motorized_120", front, { name: "Projection screen" });
      const projector = b.add("projector_8k", ceiling, { name: "Main projector" });
      const camera = b.add("ptz_camera_sdi", ceiling, { name: "Stage camera" });
      const arrays = [b.add("line_array", ceiling, { name: "Line array L" }), b.add("line_array", ceiling, { name: "Line array R" })];
      const sub = b.add("subwoofer", stage);
      const wedges = b.many(2, "stage_monitor", stage, { name: "Stage monitor" });
      b.add("lectern", stage);
      const lecternMic = b.add("gooseneck_mic", stage, { name: "Lectern microphone" });
      const lecternPlate = b.add("wall_plate_hdbaset", stage, { name: "Lectern laptop input" });
      const stagebox = b.add("dante_stagebox", stage);
      const confidence = b.add("display_32", stage, { name: "Confidence monitor" });
      const console = b.add("audio_console_digital", booth, { name: "Mixing console" });
      const touch = b.add("touch_panel_10", booth, { ref: "CP" });
      const listening = b.add("assistive_listening", booth);
      const matrix = b.add("matrix_8x8", RACK);
      const rx = b.add("hdbaset_rx", RACK, { name: "Lectern HDBaseT receiver" });
      const tx = b.add("hdbaset_tx", RACK, { name: "Projector HDBaseT transmitter" });
      const player = b.add("media_player", RACK);
      const encoder = b.add("streaming_encoder", RACK);
      const wireless = b.add("wireless_mic_receiver_4ch", RACK);
      const dsp = b.add("dsp_network", RACK);
      const dante = b.add("dante_interface_2x2", RACK);
      const amp = b.add("amplifier_8ch", RACK);
      const control = b.add("control_processor", RACK);
      const sw = b.add("poe_switch_24", RACK);
      b.link(lecternPlate, "HDBT OUT", rx, "HDBT IN");
      b.link(rx, "HDMI OUT", matrix, "HDMI IN");
      b.link(player, "HDMI OUT", matrix, "HDMI IN");
      b.link(matrix, "HDMI OUT", tx, "HDMI IN");
      b.link(tx, "HDBT OUT", projector, "HDBT IN");
      b.link(matrix, "HDMI OUT", confidence, "HDMI IN");
      b.link(matrix, "HDMI OUT", encoder, "HDMI IN");
      b.link(camera, "SDI OUT", encoder, "SDI IN");
      b.link(lecternMic, "Mic OUT", stagebox, "MIC IN", { m: 5 });
      b.link(amp, "Speaker OUT", arrays[0]!, "Speaker IN");
      b.link(amp, "Speaker OUT", arrays[1]!, "Speaker IN");
      b.link(amp, "Speaker OUT", sub, "SPK IN");
      for (const w of wedges) b.link(amp, "Speaker OUT", w, "Speaker IN");
      b.link(dante, "LINE OUT", listening, "Audio IN");
      b.link(control, "RS-232", projector, "RS-232");
      b.link(control, "Relay", screen, "Trigger IN");
      for (const [d, p] of [
        [stagebox, "Dante"], [console, "Dante"], [wireless, "Dante"], [dsp, "Dante"], [dante, "PoE"], [amp, "Dante"],
        [camera, "PoE"], [touch, "PoE"], [projector, "LAN"], [matrix, "LAN"], [control, "LAN"], [encoder, "LAN"],
      ] as const)
        b.link(d, p, sw, "Port");
    },
  },
  {
    id: "town-hall",
    name: "Town hall",
    description: "All-hands space: LED wall, AV over IP to overflow screens, live cameras",
    size: [20000, 16000],
    runM: 35,
    rackName: "Head-end rack",
    rackLocation: "AV room behind the stage",
    build: (b) => {
      const front = b.area("LED wall", "wall", "north");
      const sides = b.area("Side walls", "wall", "east");
      const ceiling = b.area("Ceiling", "ceiling");
      const stage = b.area("Stage", "floor");
      const desk = b.area("Production desk", "other");
      const cabinets = b.many(4, "led_wall_cabinet", front, { name: "LED cabinet" });
      const overflow = b.many(2, "display_86", sides, { name: "Overflow display" });
      const decoders = b.many(2, "av_over_ip_decoder", sides, { name: "Display decoder" });
      const cams = b.many(2, "ptz_camera_ndi", ceiling, { name: "Camera" });
      const speakers = b.many(4, "ceiling_speaker_poe", ceiling, { name: "Ceiling speaker" });
      const ap = b.add("wireless_ap_high_density", ceiling);
      b.add("lectern", stage);
      const mic = b.add("gooseneck_mic", stage, { name: "Lectern microphone" });
      const floorBox = b.add("floor_box_8", stage, { name: "Stage floor box" });
      const laptop = b.add("laptop_input", stage, { name: "Presenter laptop" });
      const mixer = b.add("video_mixer", desk);
      const touch = b.add("touch_panel_10", desk, { ref: "CP" });
      const ledProc = b.add("led_wall_controller", RACK, { ref: "LP" });
      const encLectern = b.add("av_over_ip_encoder", RACK, { name: "Lectern encoder" });
      const encProgram = b.add("av_over_ip_encoder", RACK, { name: "Program encoder" });
      const decLed = b.add("av_over_ip_decoder", RACK, { name: "LED wall decoder" });
      const stream = b.add("streaming_encoder", RACK);
      const wireless = b.add("wireless_mic_receiver_4ch", RACK);
      const dsp = b.add("dsp_medium", RACK);
      const control = b.add("control_processor", RACK);
      const sw = b.add("poe_switch_24", RACK);
      b.link(laptop, "HDMI OUT", floorBox, "HDMI", { m: 3 });
      b.link(floorBox, "HDMI rear", encLectern, "HDMI IN");
      cams.forEach((c) => b.link(c, "HDMI OUT", mixer, "HDMI IN"));
      b.link(mixer, "PGM OUT", encProgram, "HDMI IN");
      b.link(encProgram, "HDMI loop OUT", stream, "HDMI IN");
      b.link(decLed, "HDMI OUT", ledProc, "HDMI IN");
      b.chain(ledProc, "LED OUT", cabinets, "Data IN", "Data OUT");
      decoders.forEach((d, i) => b.link(d, "HDMI OUT", overflow[i]!, "HDMI IN", { m: 2 }));
      b.link(mic, "Mic OUT", dsp, "Mic/Line IN");
      for (const [d, p] of [
        [encLectern, "Network"], [encProgram, "Network"], [decLed, "Network"], [decoders[0]!, "Network"], [decoders[1]!, "Network"],
        [cams[0]!, "PoE"], [cams[1]!, "PoE"], ...speakers.map((s) => [s, "PoE"] as const), [ap, "PoE"], [touch, "PoE"],
        [wireless, "Dante"], [dsp, "Dante"], [control, "LAN"], [stream, "LAN"], [mixer, "LAN"], [ledProc, "LAN"],
      ] as const)
        b.link(d, p, sw, "Port");
    },
  },
  {
    id: "classroom",
    name: "Classroom",
    description: "40-seat classroom: interactive display, lecture capture, voice lift",
    size: [9000, 7500],
    runM: 12,
    rackName: "Teaching lectern rack",
    rackLocation: "Teacher's lectern",
    build: (b) => {
      const front = b.area("Front wall", "wall", "north");
      const rear = b.area("Rear wall", "wall", "south");
      const ceiling = b.area("Ceiling", "ceiling");
      const desk = b.area("Teacher's desk", "table");
      const display = b.add("display_86_touch", front, { name: "Interactive display" });
      const keypad = b.add("keypad", front, { ref: "CP" });
      const camera = b.add("ptz_camera_hdmi", rear, { name: "Lecture capture camera" });
      const mic = b.add("ceiling_mic_array", ceiling);
      const spk = b.many(4, "ceiling_speaker_6", ceiling, { name: "Ceiling speaker" });
      const docCam = b.add("document_camera", desk);
      const box = b.add("table_box", desk, { name: "Laptop connection box" });
      const lav = b.add("lavalier_wireless_mic", desk, { name: "Teacher's lavalier mic" });
      const switcher = b.add("presentation_switcher_usb", RACK);
      const dsp = b.add("dsp_amp", RACK);
      const sw = b.add("poe_switch_8", RACK);
      b.link(docCam, "HDMI OUT", switcher, "HDMI IN", { m: 2 });
      b.link(box, "HDMI rear", switcher, "HDMI IN", { m: 2 });
      b.link(box, "USB rear", switcher, "USB-C IN", { m: 2 });
      b.link(display, "Touch USB", switcher, "USB-C IN");
      b.link(switcher, "HDMI OUT", display, "HDMI IN");
      b.link(camera, "USB OUT", switcher, "USB device");
      b.link(dsp, "USB audio", switcher, "USB device", { m: 1 });
      b.link(lav, "Audio OUT", dsp, "Mic/Line IN", { m: 2 });
      spk.forEach((s) => b.link(dsp, "SPK OUT", s, "SPK IN"));
      for (const [d, p] of [[mic, "PoE"], [dsp, "Dante"], [keypad, "PoE"], [camera, "PoE"], [display, "LAN"], [switcher, "LAN"], [dsp, "LAN"]] as const) b.link(d, p, sw, "Port");
    },
  },
  {
    id: "video-wall",
    name: "Video wall",
    description: "Lobby 2x2 video wall with signage, IPTV and background music",
    size: [12000, 9000],
    runM: 25,
    rackName: "Lobby AV rack",
    rackLocation: "Comms room",
    build: (b) => {
      const wall = b.area("Feature wall", "wall", "north");
      const ceiling = b.area("Ceiling", "ceiling");
      const desk = b.area("Reception desk", "table");
      const panels = b.many(4, "display_55", wall, { name: "Video wall display" });
      b.add("mount_video_wall", wall, { quantity: 4 });
      const spk = b.many(2, "ceiling_speaker_6", ceiling, { name: "Ceiling speaker" });
      const touch = b.add("touch_panel_7", desk, { ref: "CP" });
      const proc = b.add("video_wall_processor", RACK);
      const signage = b.add("digital_signage_player", RACK);
      const iptv = b.add("iptv_receiver", RACK);
      const player = b.add("media_player", RACK, { name: "Music player" });
      const amp = b.add("amplifier_2ch", RACK);
      const control = b.add("control_processor", RACK);
      const sw = b.add("poe_switch_8", RACK);
      b.link(signage, "HDMI OUT", proc, "HDMI IN");
      b.link(iptv, "HDMI OUT", proc, "HDMI IN");
      b.link(player, "HDMI OUT", proc, "HDMI IN");
      panels.forEach((p) => b.link(proc, "HDMI OUT", p, "HDMI IN"));
      b.link(player, "LINE OUT", amp, "IN");
      spk.forEach((s) => b.link(amp, "SPK OUT", s, "SPK IN"));
      b.link(control, "RS-232", proc, "RS-232");
      b.link(control, "IR", iptv, "IR IN");
      for (const [d, p] of [[touch, "PoE"], [signage, "LAN"], [iptv, "LAN"], [player, "LAN"], [proc, "LAN"], [control, "LAN"]] as const) b.link(d, p, sw, "Port");
    },
  },
  {
    id: "retail-sports-bar",
    name: "Retail and sports bar",
    description: "Six screens on four TV sources, zoned audio and a bar touch panel",
    size: [18000, 12000],
    runM: 30,
    rackName: "Back-office rack",
    rackLocation: "Back office",
    build: (b) => {
      const bar = b.area("Bar wall", "wall", "north");
      const dining = b.area("Dining wall", "wall", "west");
      const ceiling = b.area("Ceiling", "ceiling");
      const patio = b.area("Patio", "other");
      const barTvs = b.many(3, "display_65", bar, { name: "Bar display" });
      const diningTvs = b.many(2, "display_75", dining, { name: "Dining display" });
      const patioTv = b.add("display_55", patio, { name: "Patio display" });
      const touch = b.add("touch_panel_7", bar, { ref: "CP" });
      const barSpk = b.many(3, "ceiling_speaker_6", ceiling, { name: "Bar speaker" });
      const pendants = b.many(2, "pendant_speaker", ceiling, { name: "Dining pendant" });
      const sub = b.add("subwoofer", ceiling);
      const ap = b.add("wireless_ap", ceiling);
      const patioSpk = b.many(2, "surface_speaker", patio, { name: "Patio speaker" });
      const boxes = b.many(4, "iptv_receiver", RACK, { name: "TV receiver" });
      const matrix = b.add("matrix_8x8", RACK);
      const deembed = b.add("audio_embedder", RACK);
      const bt = b.add("bluetooth_audio_receiver", RACK);
      const dsp = b.add("dsp_small", RACK);
      const amp = b.add("amplifier_4ch", RACK);
      const control = b.add("control_processor", RACK);
      const sw = b.add("poe_switch_16", RACK);
      boxes.forEach((r) => b.link(r, "HDMI OUT", matrix, "HDMI IN"));
      [...barTvs, ...diningTvs, patioTv].forEach((t) => b.link(matrix, "HDMI OUT", t, "HDMI IN"));
      b.link(matrix, "HDMI OUT", deembed, "HDMI IN");
      b.link(deembed, "Audio OUT", dsp, "Mic/Line IN");
      b.link(bt, "LINE OUT", dsp, "Mic/Line IN");
      b.link(bt, "LINE OUT", dsp, "Mic/Line IN");
      for (let i = 0; i < 4; i++) b.link(dsp, "Line OUT", amp, "IN");
      b.chain(amp, "SPK OUT", barSpk, "SPK IN", "SPK THRU");
      b.chain(amp, "SPK OUT", pendants, "SPK IN", "SPK THRU");
      b.chain(amp, "SPK OUT", patioSpk, "SPK IN", "SPK THRU");
      b.link(amp, "SPK OUT", sub, "SPK IN");
      boxes.forEach((r) => b.link(control, "IR", r, "IR IN"));
      b.link(control, "RS-232", matrix, "RS-232");
      for (const [d, p] of [[touch, "PoE"], [ap, "PoE"], [control, "LAN"], [matrix, "LAN"], [dsp, "LAN"], ...boxes.map((r) => [r, "LAN"] as const)] as const) b.link(d, p, sw, "Port");
    },
  },
  {
    id: "residential",
    name: "Residential",
    description: "Home cinema with 7.2 surround, kitchen audio zone and whole-home Wi-Fi",
    size: [8000, 6000],
    runM: 15,
    rackName: "Media rack",
    rackLocation: "Media closet",
    build: (b) => {
      const tvWall = b.area("TV wall", "wall", "north");
      const ceiling = b.area("Living room ceiling", "ceiling");
      const rear = b.area("Rear wall", "wall", "south");
      const kitchen = b.area("Kitchen", "other");
      const tv = b.add("display_86", tvWall, { name: "Living room TV" });
      const lcr = ["Front L", "Center", "Front R"].map((n) => b.add("surface_speaker", tvWall, { name: `${n} speaker` }));
      const sub = b.add("powered_speaker", tvWall, { name: "Powered subwoofer" });
      const surrounds = ["Surround L", "Surround R"].map((n) => b.add("surface_speaker", rear, { name: `${n} speaker` }));
      const heights = ["Height L", "Height R"].map((n) => b.add("ceiling_speaker_6", ceiling, { name: `${n} speaker` }));
      const ap1 = b.add("wireless_ap", ceiling, { name: "Living room Wi-Fi" });
      const kitchenSpk = b.many(2, "ceiling_speaker_6", kitchen, { name: "Kitchen speaker" });
      const ap2 = b.add("wireless_ap", kitchen, { name: "Kitchen Wi-Fi" });
      const touch = b.add("touch_panel_7", kitchen, { ref: "CP" });
      const avr = b.add("av_receiver", RACK);
      const streamer = b.add("media_player", RACK, { name: "Streaming player" });
      const sat = b.add("iptv_receiver", RACK, { name: "TV / satellite receiver" });
      const bluray = b.add("bluray_player", RACK);
      const amp = b.add("amplifier_2ch", RACK, { name: "Kitchen zone amplifier" });
      const control = b.add("control_processor", RACK);
      const router = b.add("router_firewall", RACK);
      const sw = b.add("poe_switch_8", RACK);
      b.link(streamer, "HDMI OUT", avr, "HDMI IN");
      b.link(sat, "HDMI OUT", avr, "HDMI IN");
      b.link(bluray, "HDMI OUT", avr, "HDMI IN");
      b.link(avr, "HDMI OUT (eARC)", tv, "HDMI IN");
      b.link(avr, "Front L", lcr[0]!, "SPK IN");
      b.link(avr, "Center", lcr[1]!, "SPK IN");
      b.link(avr, "Front R", lcr[2]!, "SPK IN");
      b.link(avr, "Surround L", surrounds[0]!, "SPK IN");
      b.link(avr, "Surround R", surrounds[1]!, "SPK IN");
      b.link(avr, "Height L", heights[0]!, "SPK IN");
      b.link(avr, "Height R", heights[1]!, "SPK IN");
      b.link(avr, "Sub OUT", sub, "Line IN");
      b.link(avr, "Zone 2 L", amp, "IN");
      b.link(avr, "Zone 2 R", amp, "IN");
      kitchenSpk.forEach((s) => b.link(amp, "SPK OUT", s, "SPK IN"));
      b.link(control, "RS-232", avr, "RS-232");
      b.link(control, "IR", sat, "IR IN");
      b.link(router, "LAN", sw, "Port");
      for (const [d, p] of [[ap1, "PoE"], [ap2, "PoE"], [touch, "PoE"], [avr, "LAN"], [streamer, "LAN"], [control, "LAN"], [tv, "LAN"]] as const) b.link(d, p, sw, "Port");
    },
  },
  {
    id: "access-control",
    name: "Access control",
    description: "Two controlled doors with card readers, locks, exit buttons and a video door station",
    size: [14000, 10000],
    runM: 30,
    rackName: "Security rack",
    rackLocation: "Comms room",
    build: (b) => {
      const entrance = b.area("Main entrance", "wall", "south");
      const office = b.area("Office door", "wall", "east");
      const reception = b.area("Reception desk", "table");
      const doors = [entrance, office].map((area, i) => ({
        reader: b.add("card_reader", area, { ref: "CR" }),
        lock: b.add("door_lock", area, { ref: "LK", name: i === 0 ? "Maglock" : "Electric strike" }),
        contact: b.add("door_contact", area, { ref: "DC" }),
        exit: b.add("request_to_exit", area, { ref: "RX" }),
      }));
      const doorStation = b.add("video_door_station", entrance, { ref: "IC" });
      const answer = b.add("touch_panel_7", reception, { name: "Intercom answering panel", ref: "IC" });
      const pc = b.add("room_pc", reception, { name: "Access control workstation" });
      const monitor = b.add("display_32", reception, { name: "Workstation monitor" });
      const panel = b.add("access_controller_2door", RACK, { ref: "AC" });
      const sw = b.add("poe_switch_8", RACK);
      for (const d of doors) {
        b.link(panel, "Reader", d.reader, "Reader bus");
        b.link(panel, "Lock", d.lock, "Lock IN");
        b.link(d.contact, "Contact OUT", panel, "Door contact");
        b.link(d.exit, "Contact OUT", panel, "Exit button");
      }
      b.link(pc, "HDMI OUT", monitor, "HDMI IN");
      for (const [d, p] of [[panel, "LAN"], [doorStation, "PoE"], [answer, "PoE"], [pc, "LAN"]] as const) b.link(d, p, sw, "Port");
    },
  },
  {
    id: "camera-system",
    name: "Camera system",
    description: "Nine IP cameras on a PoE NVR, spot monitor and a security workstation",
    size: [30000, 20000],
    runM: 40,
    rackName: "Security rack",
    rackLocation: "Security office",
    build: (b) => {
      const entrance = b.area("Entrance", "wall", "south");
      const corridors = b.area("Corridors", "ceiling");
      const exterior = b.area("Building exterior", "wall", "north");
      const carPark = b.area("Parking lot", "other");
      const office = b.area("Security office", "table");
      const domesEntrance = b.many(2, "ip_camera_dome", entrance, { name: "Entrance dome camera" });
      const domesCorridor = b.many(3, "ip_camera_dome", corridors, { name: "Corridor dome camera" });
      const bullets = b.many(3, "ip_camera_bullet", exterior, { name: "Exterior camera" });
      const ptz = b.add("ip_camera_ptz_outdoor", carPark, { name: "Parking lot PTZ camera" });
      const spot = b.add("display_43", office, { name: "Spot monitor" });
      const pc = b.add("room_pc", office, { name: "Security workstation" });
      const monitors = b.many(2, "display_32", office, { name: "Workstation monitor" });
      const nvr = b.add("nvr_16_poe", RACK, { ref: "NVR" });
      const sw = b.add("poe_switch_8", RACK);
      for (const c of [...domesEntrance, ...domesCorridor, ...bullets, ptz]) b.link(nvr, "PoE", c, "PoE");
      b.link(nvr, "HDMI OUT", spot, "HDMI IN");
      monitors.forEach((m) => b.link(pc, "HDMI OUT", m, "HDMI IN"));
      b.link(nvr, "LAN", sw, "Port");
      b.link(pc, "LAN", sw, "Port");
    },
  },
  {
    id: "fire-system",
    name: "Fire system",
    description: "Two-loop addressable fire alarm with sounders, call points and a repeater",
    size: [30000, 20000],
    runM: 25,
    rackName: "Fire panel",
    rackLocation: "",
    cables: { control: "bulk_fire_2c" },
    build: (b) => {
      const reception = b.area("Reception", "wall", "south");
      const ground = b.area("Ground floor ceiling", "ceiling");
      const exits = b.area("Exits and stairs", "wall", "west");
      const first = b.area("First floor", "other");
      const plant = b.area("Plant room", "other");
      const panel = b.add("fire_alarm_panel", reception, { ref: "FACP" });
      const repeater = b.add("fire_repeater_panel", exits, { ref: "FRP" });
      const loop1 = [
        ...b.many(3, "smoke_detector", ground, { name: "Smoke detector", ref: "SD" }),
        ...b.many(2, "manual_call_point", exits, { name: "Call point", ref: "MCP" }),
      ];
      const loop2 = [
        ...b.many(3, "smoke_detector", first, { name: "First floor smoke detector", ref: "SD" }),
        b.add("heat_detector", plant, { ref: "HD" }),
        b.add("manual_call_point", first, { name: "First floor call point", ref: "MCP" }),
      ];
      const sounders1 = b.many(2, "sounder_strobe", ground, { name: "Ground floor sounder", ref: "SB" });
      const sounders2 = b.many(2, "sounder_strobe", first, { name: "First floor sounder", ref: "SB" });
      const holder = b.add("door_holder", exits, { ref: "DH" });
      const relay = b.add("io_relay_module", plant, { name: "AV / PA shutdown relay", ref: "RL" });
      b.chain(panel, "Loop 1 OUT", loop1, "Loop IN", "Loop OUT", { to: panel, port: "Loop 1 IN" });
      b.chain(panel, "Loop 2 OUT", loop2, "Loop IN", "Loop OUT", { to: panel, port: "Loop 2 IN" });
      b.chain(panel, "Sounder circuit", sounders1, "Sounder IN", "Sounder OUT");
      b.chain(panel, "Sounder circuit", sounders2, "Sounder IN", "Sounder OUT");
      b.link(panel, "Relay OUT", holder, "Release IN");
      b.link(panel, "Relay OUT", relay, "I/O");
      b.link(panel, "Panel network", repeater, "Panel network");
    },
  },
  {
    id: "paging-sound-masking",
    name: "Paging and sound masking",
    description: "Dante paging to three zones, background music and two masking zones",
    size: [30000, 20000],
    runM: 35,
    rackName: "Paging rack",
    rackLocation: "Comms room",
    build: (b) => {
      const office = b.area("Open office ceiling", "ceiling");
      const warehouse = b.area("Warehouse", "other");
      const exterior = b.area("Loading dock", "wall", "south");
      const reception = b.area("Reception desk", "table");
      const officeSpk = b.many(4, "ceiling_speaker_6", office, { name: "Office speaker" });
      const emitters1 = b.many(4, "sound_masking_emitter", office, { name: "Office masking emitter" });
      const emitters2 = b.many(2, "sound_masking_emitter", reception, { name: "Reception masking emitter" });
      const horns = b.many(2, "horn_speaker", warehouse, { name: "Warehouse horn" });
      const dockHorn = b.add("horn_speaker", exterior, { name: "Loading dock horn" });
      const station = b.add("paging_station", reception);
      const dsp = b.add("dsp_network", RACK);
      const amp = b.add("amplifier_4ch_dante", RACK);
      const iface = b.add("dante_interface_2x2", RACK);
      const masking = b.add("sound_masking_controller", RACK);
      const player = b.add("media_player", RACK, { name: "Background music player" });
      const sw = b.add("poe_switch_8", RACK);
      b.chain(amp, "SPK OUT", officeSpk, "SPK IN", "SPK THRU");
      b.chain(amp, "SPK OUT", horns, "Speaker IN", "Speaker THRU");
      b.link(amp, "SPK OUT", dockHorn, "Speaker IN");
      b.chain(masking, "Zone OUT", emitters1, "SPK IN", "SPK THRU");
      b.chain(masking, "Zone OUT", emitters2, "SPK IN", "SPK THRU");
      b.link(player, "LINE OUT", iface, "Audio IN", { m: 1 });
      b.link(iface, "LINE OUT", masking, "Audio IN", { m: 1 });
      for (const [d, p] of [[station, "PoE"], [dsp, "Dante"], [amp, "Dante"], [iface, "PoE"], [masking, "LAN"], [player, "LAN"]] as const) b.link(d, p, sw, "Port");
    },
  },
  {
    id: "network-room",
    name: "Network room",
    description: "Comms room: fiber in, firewall, core and access switches, patch panel, server, UPS",
    size: [4000, 3500],
    runM: 30,
    rackName: "Network rack",
    rackLocation: "Comms room",
    build: (b) => {
      const demarc = b.area("Demarc wall", "wall", "north");
      const floor = b.area("Office floor", "ceiling");
      const desks = b.area("Desks", "table");
      const ont = b.add("isp_ont", demarc, { name: "ISP fiber ONT", ref: "ONT" });
      const aps = b.many(4, "wireless_ap_high_density", floor, { name: "Wi-Fi access point" });
      const outlets = b.many(2, "wall_plate_lan", desks, { name: "Desk data outlet" });
      const firewall = b.add("router_firewall", RACK, { name: "Firewall / router" });
      const core = b.add("poe_switch_24", RACK, { name: "Core switch" });
      const access = b.add("poe_switch_48", RACK, { name: "Access switch" });
      const patch = b.add("patch_panel_12_pass", RACK, { ref: "PP" });
      const server = b.add("server_1u", RACK, { ref: "SV" });
      b.add("rack_shelf", RACK);
      b.add("rack_fan", RACK);
      const ups = b.add("ups_1500", RACK);
      b.link(ont, "LAN", firewall, "WAN", { m: 5 });
      b.link(firewall, "LAN", core, "Port");
      b.link(core, "SFP", access, "SFP", { cable: "fiber_om3_lc" });
      b.link(server, "LAN", core, "Port");
      b.link(server, "LAN", core, "Port");
      b.link(ups, "LAN", core, "Port");
      [...aps].forEach((ap) => {
        b.link(ap, "PoE", patch, "Rear");
        b.link(patch, "Front", access, "Port");
      });
      for (const o of outlets)
        for (let i = 0; i < 2; i++) {
          b.link(o, "RJ45", patch, "Rear");
          b.link(patch, "Front", access, "Port");
        }
    },
  },
];

export interface StarterTemplate {
  /** "starter:<cover id>". */
  id: string;
  cover: CoverPresetId;
  name: string;
  description: string;
  /** Counts on the card: devices, cables, rack size. */
  deviceCount: number;
  cableCount: number;
  rackU: number | null;
}

let counter = 0;
const testId: NewId = (prefix) => `${prefix}_${(++counter).toString(36)}`;

/** Every built-in starter template, in cover-picture order. */
export const STARTER_TEMPLATES: readonly StarterTemplate[] = SPECS.map((s) => {
  const design = buildDesign(s, testId);
  return {
    id: `${STARTER_PREFIX}${s.id}`,
    cover: s.id,
    name: s.name,
    description: s.description,
    deviceCount: design.objects.length,
    cableCount: design.connections.length,
    rackU: design.racks[0]?.sizeU ?? null,
  };
});

function buildDesign(s: StarterSpec, newId: NewId): RoomDesign {
  const b = new TemplateBuilder(newId, { runM: s.runM, size: s.size, rackName: s.rackName, rackLocation: s.rackLocation, cables: s.cables });
  s.build(b);
  return b.build();
}

const specOf = (id: string) => SPECS.find((s) => `${STARTER_PREFIX}${s.id}` === id || s.id === id);

/** A starter template's flowmap, with fresh ids. Undefined for an unknown id. */
export function starterTemplateDesign(id: string, newId: NewId): RoomDesign | undefined {
  const s = specOf(id);
  return s && buildDesign(s, newId);
}

/**
 * A starter template as room template content: the sketch a surveyor would
 * have drawn (areas and room devices, no ports, cables or rack) and one flowmap.
 */
/** The room type a room made from a starter gets. */
const STARTER_ROOM_TYPES: Partial<Record<CoverPresetId, RoomType>> = {
  "meeting-room": "meeting",
  auditorium: "auditorium",
  "town-hall": "venue",
  classroom: "classroom",
  "network-room": "equipment",
};

export function starterTemplateContent(id: string, newId: NewId): (RoomTemplateContent & { name: string }) | undefined {
  const s = specOf(id);
  if (!s) return undefined;
  const design = buildDesign(s, newId);
  return { name: s.name, description: s.description, type: STARTER_ROOM_TYPES[s.id], sketch: surveyOnly(design), flowmaps: [{ name: "Option A", design }] };
}
