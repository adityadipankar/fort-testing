import { setLineNotes } from "./bom";
import { deriveOptionDesign } from "./flowmapStart";
import { CABLE_DEFS, GENERIC_PRODUCTS } from "./generic";
import { shapeBounds } from "./geometry";
import { guessItemType } from "./itemTypeGuess";
import { CABLE_TYPES, ITEM_TYPES } from "./itemTypes";
import { libraryGroup, rankedPicks } from "./libraryTiers";
import { BomItem, Product, RoomDesign, type Connection, type DeviceObject, type Money, type Port, type Rack, type SignalType } from "./model";
import { getObjectType } from "./objectTypes";
import { nextRef, portsFromProduct } from "./ops";
import { BASE_TIER, convertMoney, exchangeRate, teamHasLabourRate, type Pricing } from "./pricing";
import type { RoomType } from "./roomTypes";
import { CATEGORY_PREFIX, LOCAL_CABLE, RUN_CABLE, objectTypeFor } from "./starterBuilder";
import { alternativeTiers, matchPorts, setAlternative } from "./tiers";

/**
 * An indicative flowmap and BOM worked out from a survey sketch, for a budget
 * proposal sent before anyone has done the engineering (Aditya, 2026-12-23).
 *
 * The rack gear a room like this needs is added and marked "(assumed)",
 * devices are wired by simple rules, cable lengths come from the size of the
 * room, and products come from the team's library where it has picks. What the
 * library can't price gets our rough price, marked as an estimate
 * (`priceBasis: "estimate"`), until someone types their own.
 *
 * Only meeting rooms keep the wiring. Other rooms get the same gear and
 * cables as BOM lines, since the rules aren't good enough to draw for them.
 */

/** The note on a BOM line whose price or quantity we worked out. */
export const ESTIMATE_NOTE = "Estimate";
/** The note on the BOM line of a device nobody surveyed. */
export const ASSUMED_NOTE = "Assumed";
/** After its name on the flowmap. */
export const ASSUMED_SUFFIX = " (assumed)";
/** Under the flowmap in the proposal. A note that starts with a star puts one after the drawing's title. */
export const INDICATIVE_NOTE = "*Indicative flowmap, based on our understanding of the room. The final design may change.";
/** Installation, as a share of the equipment it covers, for equipment with no install hours. A stand-in until the team's own figures are in. */
export const INSTALL_SHARE = 0.4;
/** The BOM line that share goes on: kept up to date until someone edits it. */
export const INSTALL_LINE = "est_install";

/** Rooms whose wiring is good enough to show the client. */
export const canDrawIndicative = (type: RoomType): boolean => type === "meeting";

/** Rooms where cameras and microphones mean video calls. */
const CALLS: readonly RoomType[] = ["meeting", "classroom", "room"];

/**
 * What a dollar is worth, roughly, for teams that haven't entered a rate from
 * USD. Good enough for prices that are rough in the first place.
 */
const ROUGH_USD: Readonly<Record<string, number>> = {
  EUR: 0.88, GBP: 0.76, INR: 88, CAD: 1.4, AUD: 1.53, NZD: 1.74, SGD: 1.3, AED: 3.67, SAR: 3.75, QAR: 3.64,
  CHF: 0.81, SEK: 9.5, NOK: 10.1, DKK: 6.5, PLN: 3.7, CZK: 21, JPY: 153, CNY: 7.1, HKD: 7.8, ZAR: 17.3,
  MXN: 18.5, BRL: 5.4, MYR: 4.2, THB: 32.5, PHP: 58, IDR: 16600, KRW: 1430, ILS: 3.3, TRY: 42, KES: 129, NGN: 1450,
};

/** Rough prices for kinds the price list doesn't have, in whole USD. */
const EXTRA_PRICES: Readonly<Record<string, number>> = { usb_hub: 60 };

const roughById = new Map(GENERIC_PRODUCTS.map((p) => [p.id, p]));
const typeById = new Map([...ITEM_TYPES, ...CABLE_TYPES].map((p) => [p.id, p]));
const cableDef = new Map(CABLE_DEFS.map((c) => [c.key, c]));

/** A rough USD price in the project's currency, to about two figures. Null when we can't convert it. */
export function roughMoney(usdCents: number, pricing?: Pricing): Money | null {
  if (!pricing || pricing.currency === "USD") return { amount: usdCents, currency: "USD" };
  const direct = exchangeRate(pricing, "USD", pricing.currency) ?? ROUGH_USD[pricing.currency];
  if (!direct) return null;
  const raw = usdCents * direct;
  const step = raw < 1000 ? 10 : 10 ** (Math.floor(Math.log10(raw)) - 1);
  return { amount: Math.round(raw / step) * step, currency: pricing.currency };
}

/** Whether a price is our rough estimate rather than the team's. */
export const isEstimated = (p: Pick<Product, "id" | "priceBasis"> | undefined): boolean => p?.priceBasis === "estimate" && /^(type_|est_)/.test(p.id);

/** Whether anything on this flowmap's BOM is still priced or counted by us. */
export function hasEstimates(d: RoomDesign): boolean {
  const used = new Set([...d.objects.map((o) => o.productId), ...d.racks.map((r) => r.productId), ...d.connections.map((c) => c.cable.productId)]);
  return [...used].some((id) => !!id && isEstimated(d.products[id])) || (d.bomExtras ?? []).some((x) => x.id.startsWith("est_") && x.notes === ESTIMATE_NOTE);
}

export interface IndicativeInput {
  survey: RoomDesign;
  roomType: RoomType;
  /** The team's library. */
  library: readonly Product[];
  pricing?: Pricing;
  newId: (prefix: string) => string;
  now?: Date;
}

export interface IndicativeResult {
  design: RoomDesign;
  /** The wiring was kept, so the flowmap can go in the proposal. */
  drawn: boolean;
}

export function indicativeDesign(input: IndicativeInput): IndicativeResult {
  const b = new Indicative(input);
  b.wire();
  const drawn = canDrawIndicative(input.roomType);
  return { design: b.finish(drawn), drawn };
}

type Dir = "in" | "out";

class Indicative {
  private d: RoomDesign;
  private used = new Set<string>();
  /** The rack was added by us, so its size is ours to choose. */
  private ownRack: boolean;
  private room: { w: number; d: number; h: number };

  constructor(private input: IndicativeInput) {
    const survey = { ...input.survey, comments: [], connections: [] };
    this.d = deriveOptionDesign(survey, input.newId);
    this.ownRack = !input.survey.racks.length;
    this.room = roomSize(input.survey);
    this.nameMarkers();
  }

  /** Markers nobody named after a kind ("Wall object") still go on the BOM, without a price. */
  private nameMarkers(): void {
    const made = new Map<string, Product>();
    for (const o of this.d.objects) {
      if (o.productId) continue;
      const key = o.name.trim().toLowerCase().replace(/\s+\d+$/, "");
      let p = made.get(key);
      if (!p) {
        p = Product.parse({ id: this.input.newId("pd"), name: o.name.trim().replace(/\s+\d+$/, "") || o.name, category: "accessory", unitPrice: { amount: 0, currency: this.input.pricing?.currency ?? "USD" } });
        made.set(key, p);
        this.d.products[p.id] = p;
      }
      o.productId = p.id;
    }
  }

  // ------------------------------------------------------------- finding things

  private product(o: DeviceObject): Product | undefined {
    return o.productId ? this.d.products[o.productId] : undefined;
  }
  /** Its built-in kind, e.g. "video_bar". */
  private kind(o: DeviceObject): string {
    const p = this.product(o);
    return (p && guessItemType(p)?.replace(/^type_/, "")) ?? "";
  }
  private all(test: (o: DeviceObject, category: Product["category"], kind: string) => boolean): DeviceObject[] {
    return this.d.objects.filter((o) => {
      const p = this.product(o);
      return !!p && test(o, p.category, this.kind(o));
    });
  }
  private ports(o: DeviceObject, signals: SignalType | SignalType[], dir: Dir, not?: RegExp): Port[] {
    const want = Array.isArray(signals) ? signals : [signals];
    return o.ports.filter((p) => !this.used.has(p.id) && want.includes(p.signal) && (p.direction === dir || p.direction === "bidirectional") && !not?.test(p.name));
  }
  private inRack(o: DeviceObject): boolean {
    return o.placement.kind === "rack" || o.mount === "rack";
  }

  // --------------------------------------------------------------- adding things

  /** Rack gear the room needs and nobody surveyed. */
  private assume(key: string, name?: string): DeviceObject {
    const type = typeById.get(`type_${key}`)!;
    this.d.products[type.id] ??= structuredClone(type);
    const objectType = objectTypeFor(type.category, "rack");
    const ot = getObjectType(objectType);
    const o: DeviceObject = {
      id: this.input.newId("ob"),
      ref: nextRef(this.d, key === "pdu_basic" ? "PDU" : ot?.categories.length ? ot.refPrefix : CATEGORY_PREFIX[type.category]),
      name: `${name ?? type.name}${ASSUMED_SUFFIX}`,
      objectType,
      // The slot is set once everything is in (see rack).
      placement: { kind: "room" },
      mount: "rack",
      notes: "Added automatically from the sketch.",
      media: [],
      productId: type.id,
      bomQuantity: 1,
      ports: portsFromProduct(type, [], () => this.input.newId("pt")),
    };
    this.d.objects.push(o);
    this.assumed.push(o);
    return o;
  }
  private assumed: DeviceObject[] = [];

  /** Cable between the first free ports that fit. False when either side has none. */
  private link(a: DeviceObject, pa: Port | undefined, b: DeviceObject, pb: Port | undefined): boolean {
    if (!pa || !pb || a.id === b.id) return false;
    this.used.add(pa.id);
    this.used.add(pb.id);
    const signal = pa.signal === "other" ? pb.signal : pa.signal;
    const { key, lengthM } = this.cableFor(signal, a, b);
    // Stored OUT to IN, whichever end it was found from (see connect).
    const ends = [{ objectId: a.id, portId: pa.id }, { objectId: b.id, portId: pb.id }] as const;
    const [from, to] = pa.direction === "in" || pb.direction === "out" ? [ends[1], ends[0]] : ends;
    const c: Connection = {
      id: this.input.newId("cn"),
      from,
      to,
      cable: { productId: this.cable(key, lengthM), lengthM },
      note: "",
    };
    this.d.connections.push(c);
    return true;
  }

  private cableFor(signal: SignalType, a: DeviceObject, b: DeviceObject): { key: string; lengthM: number } {
    const lengthM = this.runLength(a, b);
    const local = LOCAL_CABLE[signal];
    const longest = cableDef.get(local)?.lengths?.at(-1)?.[0] ?? Infinity;
    // A ready-made lead while one is long enough; network cable between places is pulled, not patched.
    const patch = signal === "ethernet" || signal === "poe" || signal === "dante" || signal === "ndi" || signal === "analog_audio" || signal === "speaker";
    const near = this.inRack(a) && this.inRack(b);
    return { key: near || (!patch && lengthM <= longest) || (patch && lengthM <= 3) ? local : RUN_CABLE[signal], lengthM };
  }

  /** The cable as a product: ready-made ones in the next length up, each length a line of its own. */
  private cable(key: string, lengthM: number): string {
    const def = cableDef.get(key)!;
    const length = def.lengths && (def.lengths.find(([m]) => m >= lengthM) ?? def.lengths.at(-1)!);
    const id = length ? `est_cbl_${key}_${String(length[0]).replace(".", "_")}m` : `est_cbl_${key}`;
    if (!this.d.products[id]) {
      const price = roughMoney(length ? length[1] * 100 : def.perMeterCents!, this.input.pricing);
      this.d.products[id] = Product.parse({
        id,
        name: length ? `${def.name}, ${length[0]} m` : def.name,
        category: "cable",
        itemType: `type_cbl_${key}`,
        priceUnit: length ? "each" : "meter",
        cableSignal: def.signal,
        unitPrice: price ?? { amount: 0, currency: this.input.pricing?.currency ?? "USD" },
        ...(price ? { priceBasis: "estimate" } : {}),
      });
    }
    return id;
  }

  /**
   * How long a run is: half the room's length and width, up to the ceiling and
   * down again, and a bit over for slack. Things side by side get a short lead.
   */
  private runLength(a: DeviceObject, b: DeviceObject): number {
    if (this.inRack(a) && this.inRack(b)) return 1;
    const up = (n: number) => Math.ceil(n * 2) / 2;
    const pa = a.placement;
    const pb = b.placement;
    const { w, d, h } = this.room;
    if (pa.kind === "area" && pb.kind === "area" && pa.areaId === pb.areaId) {
      const apart = pa.position && pb.position ? (Math.abs(pa.position.x - pb.position.x) + Math.abs(pa.position.y - pb.position.y)) / 1000 : 2;
      return up(Math.min(Math.max(apart * 1.1 + 1, 2), w + d));
    }
    const drop = (o: DeviceObject) => (o.mount === "ceiling" ? 0.5 : o.mount === "wall" ? h / 2 : h);
    return up(Math.min(((w + d) / 2 + drop(a) + drop(b)) * 1.15 + 1, 90));
  }

  // --------------------------------------------------------------------- wiring

  wire(): void {
    const calls = CALLS.includes(this.input.roomType);
    const hdmiIn = (o: DeviceObject) => this.ports(o, "hdmi", "in");
    const hdmiOut = (o: DeviceObject) => this.ports(o, "hdmi", "out");

    const screens = this.all((o, c) => (c === "display" || c === "projector") && hdmiIn(o).length > 0);
    const bars = this.all((_o, _c, k) => k === "video_bar");
    const cameras = this.all((o, c) => c === "camera" && !bars.includes(o) && (hdmiOut(o).length > 0 || this.ports(o, "usb", "out").length > 0));
    const mics = this.all((o, c) => c === "microphone");
    const codecs = this.all((_o, _c, k) => k === "video_conference_codec" || k === "room_pc");
    const switchers = this.all((o, c) => c === "switcher" && !codecs.includes(o) && hdmiIn(o).length >= 2 && hdmiOut(o).length >= 1);
    const sources = this.all(
      (o, c) => !screens.includes(o) && !bars.includes(o) && !codecs.includes(o) && !switchers.includes(o) && !cameras.includes(o) && ["connectivity", "floor_box", "switcher", "accessory"].includes(c) && hdmiOut(o).length > 0,
    );
    const isAmp = (o: DeviceObject) => o.ports.filter((p) => p.signal === "speaker" && p.direction === "out").length >= 2;
    const speakers = this.all((o, c) => c === "speaker" && !isAmp(o) && this.ports(o, "speaker", "in").length > 0);

    const onCalls = calls && !bars.length && (cameras.length > 0 || mics.length > 0);
    let codec = codecs[0];
    if (!codec && onCalls) codec = this.assume("video_conference_codec", "Video conferencing PC");

    this.audio(mics, speakers, isAmp, codec);
    this.video(screens, bars, codec, switchers, calls ? sources : [...sources, ...cameras.filter((c) => hdmiOut(c).length)]);
    if (calls && codec) this.usbCameras(cameras, codec);
    this.network();
    this.power();
    this.rack();
  }

  private audio(mics: DeviceObject[], speakers: DeviceObject[], isAmp: (o: DeviceObject) => boolean, codec?: DeviceObject): void {
    const analog = mics.filter((m) => this.ports(m, "analog_audio", "out").length && !this.ports(m, "poe", "in").length);
    const wired = mics.filter((m) => analog.includes(m) || m.ports.some((p) => p.signal === "dante"));
    let amps = this.all((o) => isAmp(o));
    let dsps = this.all((o, c) => c === "dsp" && this.ports(o, ["analog_audio", "dante"], "in").length > 0);
    if (!dsps.length && (wired.length || speakers.length)) {
      const small = analog.length <= 4;
      // One box with an amplifier built in does a small room.
      const key = speakers.length && !amps.length && small ? "dsp_amp" : small ? "dsp_small" : "dsp_medium";
      dsps = [this.assume(key, "Audio processor")];
      amps = this.all((o) => isAmp(o));
    }
    const dsp = dsps[0];
    for (const m of analog) {
      const to = dsps.find((x) => this.ports(x, "analog_audio", "in").length);
      if (to) this.link(m, this.ports(m, "analog_audio", "out")[0], to, this.ports(to, "analog_audio", "in")[0]);
    }
    if (dsp && codec) this.link(dsp, this.ports(dsp, "usb", "out")[0], codec, this.ports(codec, "usb", "in")[0]);
    this.speakers(speakers, amps, dsp);
  }

  /** Speakers passed on from one to the next, about six to an amplifier channel. */
  private speakers(speakers: DeviceObject[], amps: DeviceObject[], dsp?: DeviceObject): void {
    const PER_CHANNEL = 6;
    let tail: { o: DeviceObject; port: Port } | null = null;
    let onChannel = 0;
    const channel = (): { o: DeviceObject; port: Port } => {
      let amp = amps.find((a) => this.ports(a, "speaker", "out").length);
      if (!amp) amps.push((amp = this.assume("amplifier_4ch", "Amplifier")));
      const port = this.ports(amp, "speaker", "out")[0]!;
      // A separate amplifier takes the matching channel from the audio processor.
      if (dsp && amp !== dsp) this.link(dsp, this.ports(dsp, "analog_audio", "out")[0], amp, this.ports(amp, "analog_audio", "in")[0]);
      return { o: amp, port };
    };
    for (const s of speakers) {
      if (!tail || onChannel >= PER_CHANNEL) {
        tail = channel();
        onChannel = 0;
      }
      this.link(tail.o, tail.port, s, this.ports(s, "speaker", "in")[0]);
      onChannel++;
      const thru = this.ports(s, "speaker", "out")[0];
      tail = thru ? { o: s, port: thru } : null;
    }
  }

  private video(screens: DeviceObject[], bars: DeviceObject[], codec: DeviceObject | undefined, switchers: DeviceObject[], sources: DeviceObject[]): void {
    const hdmi = (a: DeviceObject, b: DeviceObject) => this.link(a, this.ports(a, "hdmi", "out")[0], b, this.ports(b, "hdmi", "in")[0]);
    /** One picture on every screen, split when there is more than one. */
    const feed = (from: DeviceObject, to: DeviceObject[]): void => {
      if (!to.length) return;
      if (to.length === 1) return void hdmi(from, to[0]!);
      const splitter = this.assume("hdmi_splitter_1x4", "HDMI splitter");
      hdmi(from, splitter);
      const size = Math.ceil(to.length / 4);
      for (let i = 0; i < to.length; i += size) feed(splitter, to.slice(i, i + size));
    };
    const matrixFor = (n: number) => this.assume(n <= 4 ? "matrix_4x4" : n <= 8 ? "matrix_8x8" : "matrix_16x16", "Video matrix");
    const outs = (o: DeviceObject) => this.ports(o, "hdmi", "out").length;

    if (bars.length) {
      const [bar] = bars as [DeviceObject];
      const [first, ...rest] = sources;
      if (first) hdmi(first, bar);
      feed(bar, screens);
      // What the bar has no input for goes straight to the screen.
      if (screens[0]) for (const s of rest) hdmi(s, screens[0]);
      return;
    }
    let sw = switchers[0];
    if (codec) {
      if (!sw && sources.length > 1) sw = sources.length === 2 ? this.assume("presentation_switcher_usb", "Presentation switcher") : sources.length === 3 ? this.assume("presentation_switcher_4x1", "Presentation switcher") : matrixFor(Math.max(sources.length + 1, screens.length + 1));
      if (!sw) {
        if (sources[0]) hdmi(sources[0], codec);
      } else {
        for (const s of sources) hdmi(s, sw);
        if (outs(sw) >= 2) {
          // A matrix sends the call and the laptops to any screen, and one of them into the call.
          hdmi(codec, sw);
          hdmi(sw, codec);
          for (const s of screens) if (!hdmi(sw, s)) break;
          return;
        }
        hdmi(sw, codec);
      }
      const half = outs(codec) >= 2 && screens.length >= 2 ? Math.ceil(screens.length / 2) : screens.length;
      feed(codec, screens.slice(0, half));
      feed(codec, screens.slice(half));
      return;
    }
    if (!screens.length || (!sources.length && !sw)) return;
    if (!sw) {
      if (screens.length === 1 && sources.length <= this.ports(screens[0]!, "hdmi", "in").length) {
        for (const s of sources) hdmi(s, screens[0]!);
        return;
      }
      if (sources.length === 1) return feed(sources[0]!, screens);
      sw = matrixFor(Math.max(sources.length, screens.length));
    }
    for (const s of sources) hdmi(s, sw);
    if (outs(sw) >= 2) for (const s of screens) hdmi(sw, s);
    else feed(sw, screens);
  }

  private usbCameras(cameras: DeviceObject[], codec: DeviceObject): void {
    const list = cameras.filter((c) => this.ports(c, "usb", "out").length);
    const usb = (a: DeviceObject, b: DeviceObject) => this.link(a, this.ports(a, "usb", "out")[0], b, this.ports(b, "usb", "in")[0]);
    if (list.length <= this.ports(codec, "usb", "in").length) return void list.forEach((c) => usb(c, codec));
    const hub = this.assume("usb_hub", "USB hub");
    // Listed as a computer sees it. Here pictures go in at the device ports and out to the computer.
    const turned = <T extends { name: string; direction: Port["direction"] }>(p: T): T => ({ ...p, direction: p.name === "USB Host" ? "out" : p.direction === "out" ? "in" : p.direction });
    hub.ports = hub.ports.map((p) => (p.signal === "usb" ? turned(p) : p));
    const product = this.product(hub)!;
    this.d.products[product.id] = { ...product, ports: product.ports.map((p) => (p.signal === "usb" ? turned(p) : p)) };
    const hubPorts = hub.ports.filter((p) => p.signal === "usb" && p.name !== "USB Host");
    this.link(hub, hub.ports.find((p) => p.name === "USB Host"), codec, this.ports(codec, "usb", "in")[0]);
    list.slice(0, hubPorts.length).forEach((c, i) => this.link(c, this.ports(c, "usb", "out")[0], hub, hubPorts[i]));
  }

  private network(): void {
    const isSwitch = (o: DeviceObject) => this.product(o)?.category === "network";
    const open = (o: DeviceObject) => this.ports(o, ["poe", "ethernet"], "out", /uplink|wan/i);
    const devices: [DeviceObject, Port][] = [];
    for (const o of this.d.objects) {
      if (isSwitch(o)) continue;
      const p = this.ports(o, "poe", "in")[0] ?? this.ports(o, "ethernet", "in", /^(cat link|data|led)/i)[0];
      if (p) devices.push([o, p]);
      // The audio processor hears network microphones and speakers through the switch.
      const dante = this.product(o)?.category === "dsp" ? this.ports(o, "dante", "in")[0] : undefined;
      if (dante && this.d.objects.some((x) => x !== o && x.ports.some((q) => q.signal === "dante") && this.product(x)?.category !== "dsp")) devices.push([o, dante]);
    }
    const powered = devices.some(([, p]) => p.signal === "poe");
    const switches = this.d.objects.filter(isSwitch);
    if (!switches.length && !powered && devices.length < 2) return;
    const free = switches.reduce((n, s) => n + open(s).length, 0);
    let need = devices.length - free;
    while (need > 0) {
      const size = [8, 16, 24, 48].find((n) => n >= need + (switches.length ? 0 : 1)) ?? 48;
      switches.push(this.assume(`poe_switch_${size}`, "Network switch"));
      need -= size;
    }
    for (const [o, p] of devices) {
      const sw = switches.find((s) => open(s).length);
      if (sw) this.link(o, p, sw, open(sw)[0]);
    }
  }

  /** Rack gear from rack PDUs. In the room, only from outlets someone surveyed: the rest is the electrician's. */
  private power(): void {
    const needs = (o: DeviceObject) => (o.ports.some((p) => p.signal === "power" && p.direction === "out") ? [] : this.ports(o, "power", "in"));
    const outlets = (o: DeviceObject) => o.ports.filter((p) => p.signal === "power" && p.direction === "out" && !this.used.has(p.id));
    const racked = this.d.objects.filter((o) => this.inRack(o) && needs(o).length);
    const pdus = this.d.objects.filter((o) => this.inRack(o) && outlets(o).length);
    for (const o of racked) {
      for (const p of needs(o)) {
        let pdu = pdus.find((x) => outlets(x).length);
        if (!pdu) pdus.push((pdu = this.assume("pdu_basic", "Rack power strip")));
        this.link(pdu, outlets(pdu)[0], o, p);
      }
    }
    for (const o of this.d.objects) {
      const at = o.placement;
      if (this.inRack(o) || at.kind !== "area") continue;
      for (const p of needs(o)) {
        const from = this.d.objects.find((x) => x.placement.kind === "area" && x.placement.areaId === at.areaId && outlets(x).length);
        if (from) this.link(from, outlets(from)[0], o, p);
      }
    }
  }

  /** What we added goes in the rack: a surveyed one while there is room, else one sized to fit. */
  private rack(): void {
    const height = (o: DeviceObject) => this.product(o)?.rackUnits ?? 1;
    const place = (o: DeviceObject, rack: Rack): boolean => {
      const taken = new Set<number>(rack.splitUs);
      for (const x of this.d.objects) if (x.placement.kind === "rack" && x.placement.rackId === rack.id) for (let i = 0; i < height(x); i++) taken.add(x.placement.startU + i);
      const h = height(o);
      const fits = (u: number) => Array.from({ length: h }, (_, i) => u + i).every((n) => n >= 1 && n <= rack.sizeU && !taken.has(n));
      const starts = Array.from({ length: Math.max(0, rack.sizeU - h + 1) }, (_, i) => i + 1);
      // Power strips at the bottom, the rest from the top down.
      const u = (this.kind(o) === "pdu_basic" ? starts : starts.reverse()).find(fits);
      if (u === undefined) return false;
      o.placement = { kind: "rack", rackId: rack.id, startU: u };
      return true;
    };
    const sized = (total: number): Product => {
      const wanted = total + Math.max(2, Math.ceil(total / 4));
      const key = wanted <= 6 ? "rack_6u_wall" : wanted <= 12 ? "rack_12u_wall" : wanted <= 24 ? "rack_24u_floor" : "rack_42u_floor";
      const p = typeById.get(`type_${key}`)!;
      return (this.d.products[p.id] ??= structuredClone(p));
    };
    let left = this.assumed;
    if (this.ownRack) {
      const old = this.d.racks[0];
      // Gear someone drew on the sketch goes in this rack too, so it has to be big enough for it.
      const drawn = this.d.objects.filter((o) => o.mount === "rack" && !left.includes(o));
      if (!left.length && !drawn.length) this.d.racks = [];
      else if (old) {
        const p = sized([...left, ...drawn].reduce((n, o) => n + height(o), 0));
        old.productId = p.id;
        old.sizeU = p.capacityU ?? old.sizeU;
      }
      const inUse = new Set(this.d.racks.map((r) => r.productId));
      for (const id of Object.keys(this.d.products)) if (this.d.products[id]!.category === "rack" && !inUse.has(id) && id.startsWith("type_")) delete this.d.products[id];
    }
    left = left.filter((o) => !this.d.racks.some((r) => place(o, r)));
    while (left.length) {
      const p = sized(left.reduce((n, o) => n + height(o), 0));
      const rack: Rack = { id: this.input.newId("rk"), ref: nextRef(this.d, "RK"), name: `Rack ${this.d.racks.length + 1}${ASSUMED_SUFFIX}`, productId: p.id, sizeU: p.capacityU ?? 24, location: "", splitUs: [] };
      this.d.racks.push(rack);
      const before = left.length;
      left = left.filter((o) => !place(o, rack));
      if (left.length === before) break;
    }
  }

  // --------------------------------------------------------- products and prices

  finish(drawn: boolean): RoomDesign {
    const { library, pricing } = this.input;
    this.roughPrices();
    let d = this.d;
    const groups = new Map<string, Product[]>();
    for (const p of library) {
      const g = libraryGroup(p);
      if (g.known) groups.set(g.key, [...(groups.get(g.key) ?? []), p]);
    }
    for (const id of new Set(d.objects.flatMap((o) => (o.productId ? [o.productId] : [])))) d = this.fromLibrary(d, id, groups);
    d = this.racksFromLibrary(d, groups);
    d = this.cablesFromLibrary(d, groups);
    if (!drawn) d = cablesAsLines(d);
    const inUse = usedProducts(d);
    // Hours nobody can charge for would print as a line at zero: the installation share covers those instead.
    const hours = (p: Product): Product => (p.labourHours && !teamHasLabourRate(pricing) ? { ...p, labourHours: undefined } : p);
    d = { ...d, products: Object.fromEntries(Object.entries(d.products).filter(([id]) => inUse.has(id)).map(([id, p]) => [id, hours(p)])) };
    d = { ...d, bom: { name: "Indicative BOM", createdAt: (this.input.now ?? new Date()).toISOString() } };
    // What we worked out says so on its BOM line, until someone edits the line.
    const assumed = [...this.assumed.map((o) => o.id), ...d.racks.filter((r) => !this.input.survey.racks.some((x) => x.id === r.id)).map((r) => r.id)];
    d = setLineNotes(d, [{ line: { sourceIds: assumed }, text: ASSUMED_NOTE }, { line: { sourceIds: d.connections.map((c) => c.id) }, text: ESTIMATE_NOTE }]);
    return RoomDesign.parse(withInstallation(d, pricing, true));
  }

  private roughPrices(): void {
    for (const [id, p] of Object.entries(this.d.products)) {
      if (p.unitPrice.amount || p.category === "cable") continue;
      const key = guessItemType(p)?.replace(/^type_/, "");
      const usd = key ? (roughById.get(`gen_${key}`)?.unitPrice.amount ?? (EXTRA_PRICES[key] ?? 0) * 100) : 0;
      const price = usd ? roughMoney(usd, this.input.pricing) : null;
      const currency = this.input.pricing?.currency ?? "USD";
      // Only what we drew ourselves: a product someone chose keeps its own (missing) price.
      this.d.products[id] = price && id.startsWith("type_") ? { ...p, unitPrice: price, priceBasis: "estimate" } : { ...p, unitPrice: { amount: 0, currency } };
    }
  }

  /** The library's product on the drawing for Standard, and its picks for the other tiers. */
  private fromLibrary(design: RoomDesign, productId: string, groups: ReadonlyMap<string, Product[]>): RoomDesign {
    const product = design.products[productId];
    const g = product && libraryGroup(product);
    const items = g?.known ? groups.get(g.key) : undefined;
    if (!product || !items) return design;
    const using = design.objects.filter((o) => o.productId === productId);
    const linked = new Set(design.connections.flatMap((c) => [c.from.portId, c.to.portId]));
    const fits = (p: Product) => using.every((o) => !matchPorts(o.ports, p.ports, new Set(o.ports.filter((x) => linked.has(x.id)).map((x) => x.id))).lost.length);
    let d = design;
    let base = productId;
    if (productId.startsWith("type_")) {
      // Nothing marked Standard: the cheapest item of this kind the team hasn't filed under another tier.
      const marked = rankedPicks(items, BASE_TIER, this.input.pricing);
      const picks = marked.length ? marked : rankedPicks(items.filter((p) => !p.budgetTier).map((p) => ({ ...p, budgetTier: BASE_TIER })), BASE_TIER, this.input.pricing);
      const pick = picks.find(fits) ?? picks[0];
      if (pick) {
        base = pick.id;
        d = {
          ...d,
          products: { ...d.products, [pick.id]: inDesign(pick) },
          objects: d.objects.map((o) => (o.productId === productId ? { ...o, productId: pick.id, ports: matchPorts(o.ports, pick.ports, linked).ports } : o)),
        };
      }
    }
    for (const tier of alternativeTiers(this.input.pricing)) {
      // One that doesn't fit would keep the whole tier out of the proposal.
      const pick = rankedPicks(items, tier.id, this.input.pricing).find((p) => p.id !== base && fits(p));
      if (pick) d = setAlternative(d, base, tier.id, inDesign(pick));
    }
    return d;
  }

  private racksFromLibrary(d: RoomDesign, groups: ReadonlyMap<string, Product[]>): RoomDesign {
    let products = d.products;
    const racks = d.racks.map((r) => {
      const p = r.productId?.startsWith("type_") ? products[r.productId] : undefined;
      const pick = p && this.standard(groups.get(libraryGroup(p).key));
      if (!pick) return r;
      products = { ...products, [pick.id]: inDesign(pick) };
      return { ...r, productId: pick.id };
    });
    return { ...d, racks, products };
  }

  /** Cable the team sells by the metre, at the team's price. Ready-made leads differ by length, so those stay estimates. */
  private cablesFromLibrary(d: RoomDesign, groups: ReadonlyMap<string, Product[]>): RoomDesign {
    let products = d.products;
    const connections = d.connections.map((c) => {
      const p = c.cable.productId ? products[c.cable.productId] : undefined;
      if (p?.priceUnit !== "meter") return c;
      const pick = this.standard(groups.get(libraryGroup(p).key)?.filter((x) => x.priceUnit === "meter"));
      if (!pick) return c;
      products = { ...products, [pick.id]: inDesign(pick) };
      return { ...c, cable: { ...c.cable, productId: pick.id } };
    });
    return { ...d, connections, products };
  }

  private standard(items: Product[] | undefined): Product | undefined {
    if (!items) return undefined;
    return rankedPicks(items, BASE_TIER, this.input.pricing)[0] ?? rankedPicks(items.filter((p) => !p.budgetTier).map((p) => ({ ...p, budgetTier: BASE_TIER })), BASE_TIER, this.input.pricing)[0];
  }
}

/** A library item as a design keeps it: where the library files it says nothing about its place here. */
function inDesign(p: Product): Product {
  const { budgetTier: _tier, tierRank: _rank, ...product } = structuredClone(p);
  return product;
}

function usedProducts(d: RoomDesign): Set<string> {
  const ids = new Set<string>();
  for (const id of [...d.objects.map((o) => o.productId), ...d.racks.map((r) => r.productId), ...d.connections.map((c) => c.cable.productId)]) if (id) ids.add(id);
  for (const t of Object.values(d.tiers ?? {})) for (const a of Object.values(t.alternatives)) ids.add(a.productId);
  return ids;
}

/** The room in metres: its floor on the sketch, else a typical room. The height comes from a scan's notes. */
export function roomSize(survey: RoomDesign): { w: number; d: number; h: number } {
  const shapeOf = (kind: string) => {
    const a = survey.areas.find((x) => x.kind === kind && x.shapeId);
    return survey.sketch.shapes.find((s) => s.id === a?.shapeId);
  };
  // The biggest closed shape when nobody marked the floor: the room's outline.
  const shape =
    shapeOf("floor") ??
    shapeOf("ceiling") ??
    survey.sketch.shapes.filter((s) => s.closed).sort((a, b) => area(b) - area(a))[0];
  const box = shape && shapeBounds(shape);
  const metres = (mm: number, typical: number) => (mm >= 1500 && mm <= 100_000 ? mm / 1000 : typical);
  const notes = survey.areas.map((a) => a.notes).join(" ");
  const h = Number(/ceiling(?: height)? (\d+(?:\.\d+)?) m\b/i.exec(notes)?.[1]);
  return {
    w: metres(box ? box.maxX - box.minX : 0, 8),
    d: metres(box ? box.maxY - box.minY : 0, 6),
    h: h >= 1.8 && h <= 30 ? h : 2.7,
  };
}
const area = (s: RoomDesign["sketch"]["shapes"][number]) => {
  const b = shapeBounds(s);
  return (b.maxX - b.minX) * (b.maxY - b.minY);
};

/** The cables as BOM lines, for a room whose wiring isn't drawn. */
function cablesAsLines(d: RoomDesign): RoomDesign {
  const lines = new Map<string, BomItem>();
  for (const c of d.connections) {
    const p = c.cable.productId ? d.products[c.cable.productId] : undefined;
    if (!p) continue;
    const line = lines.get(p.id) ?? BomItem.parse({ id: `est_line_${p.id}`.slice(0, 64), name: p.name, brand: p.brand, model: p.model, quantity: 0, priceUnit: p.priceUnit, unitPrice: p.unitPrice, category: "cable", notes: ESTIMATE_NOTE });
    line.quantity += p.priceUnit === "meter" ? (c.cable.lengthM ?? 0) : 1;
    lines.set(p.id, line);
  }
  return { ...d, connections: [], bomExtras: [...(d.bomExtras ?? []), ...lines.values()] };
}

/**
 * The installation line brought up to date: a share of the equipment that has
 * no install hours of its own (hours are charged at the team's labour rate by
 * the BOM itself). `add` puts it on; otherwise it is only updated, and only
 * while nobody has edited or removed it. Cables don't count.
 */
export function withInstallation(d: RoomDesign, pricing?: Pricing, add = false): RoomDesign {
  const extras = d.bomExtras ?? [];
  const old = extras.find((x) => x.id === INSTALL_LINE);
  if (!old && !add) return d;
  if (old && old.notes !== ESTIMATE_NOTE) return d;
  const currency = pricing?.currency ?? "USD";
  const byHours = teamHasLabourRate(pricing);
  let total = 0;
  const count = (id: string | undefined, n: number) => {
    const p = id ? d.products[id] : undefined;
    if (!p || (byHours && p.labourHours !== undefined)) return;
    const price = pricing ? convertMoney(p.unitPrice, pricing) : p.unitPrice;
    if (price?.currency === currency) total += price.amount * n;
  };
  for (const o of d.objects) count(o.productId, o.bomQuantity);
  for (const r of d.racks) count(r.productId, 1);
  const raw = total * INSTALL_SHARE;
  const step = raw < 100_000 ? 1000 : 10_000;
  const amount = Math.round(raw / step) * step;
  const rest = extras.filter((x) => x !== old);
  if (!amount) return old ? { ...d, bomExtras: rest } : d;
  const line = BomItem.parse({ ...old, id: INSTALL_LINE, name: old?.name ?? "Installation", quantity: 1, unitPrice: { amount, currency }, notes: ESTIMATE_NOTE });
  return { ...d, bomExtras: old ? extras.map((x) => (x === old ? line : x)) : [...rest, line] };
}
