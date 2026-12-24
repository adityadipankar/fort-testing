import type { TeamDeviceTypes } from "./deviceSpecs";
import { deviceTypeOf, type DeviceType } from "./deviceTypes";
import { itemTypeOf } from "./itemTypeGuess";
import type { DeviceObject, PortDirection, PortSpec, Product, RoomDesign, SignalType } from "./model";

/**
 * The connector on each port, so an installer knows how to terminate a cable
 * (Aditya, 2026-12-24). The device type says what is usual for each signal, a
 * product or a device says it only for the ports that differ, and a port
 * named after its connector ("USB-C", "XLR") has said it already.
 */

/** What can be picked, by where it is used. Anything else can be typed. */
export const CONNECTORS = [
  { label: "Video", options: ["HDMI", "Mini HDMI", "Micro HDMI", "DisplayPort", "Mini DisplayPort", "DVI", "VGA", "BNC"] },
  { label: "USB", options: ["USB-A", "USB-B", "USB-C", "Micro USB"] },
  { label: "Network and fiber", options: ["RJ45", "etherCON", "SFP", "LC fiber", "SC fiber"] },
  { label: "Audio", options: ["XLR", "Combo XLR/TRS", "6.35 mm jack", "3.5 mm jack", "RCA", "Terminal block", "speakON", "Binding post", "Toslink"] },
  { label: "Control", options: ["DE-9", "RJ11", "Screw terminal"] },
  { label: "Power", options: ["IEC C14", "IEC C13", "IEC C8", "IEC C20", "IEC C19", "powerCON", "DC barrel", "Power outlet"] },
] as const;

type Way = `${SignalType}:${PortDirection}`;

/** One default per signal and direction, which is as far as a type can speak for all the products it covers. */
export const portWay = (p: Pick<PortSpec, "signal" | "direction">): Way => `${p.signal}:${p.direction}`;

const same = (signal: SignalType, connector: string): Partial<Record<Way, string>> => ({ [`${signal}:in`]: connector, [`${signal}:out`]: connector, [`${signal}:bidirectional`]: connector });

/** Usual whatever the device. Signals that come on many connectors ("other") have none. */
const USUAL: Partial<Record<Way, string>> = {
  ...same("hdmi", "HDMI"),
  ...same("cec", "HDMI"),
  ...same("displayport", "DisplayPort"),
  ...same("sdi", "BNC"),
  ...same("hdbaset", "RJ45"),
  ...same("ethernet", "RJ45"),
  ...same("poe", "RJ45"),
  ...same("dante", "RJ45"),
  ...same("ndi", "RJ45"),
  "usb:in": "USB-B",
  "usb:out": "USB-A",
  "usb:bidirectional": "USB-B",
  ...same("analog_audio", "Terminal block"),
  ...same("speaker", "Terminal block"),
  ...same("rs232", "Terminal block"),
  ...same("control", "Terminal block"),
  ...same("ir", "3.5 mm jack"),
  "power:in": "IEC C14",
  "power:out": "IEC C13",
};

const XLR = same("analog_audio", "XLR");
const MINI_JACK = same("analog_audio", "3.5 mm jack");
const RCA = same("analog_audio", "RCA");
const SPEAKON = same("speaker", "speakON");
const OUTLET: Partial<Record<Way, string>> = { "power:out": "Power outlet" };
const DE9 = same("rs232", "DE-9");

/** Where a type differs from that: common practice, for a team to change. */
const USUAL_BY_TYPE: Readonly<Record<string, Partial<Record<Way, string>>>> = {
  display: { ...DE9, ...MINI_JACK, "usb:out": "USB-B" },
  projector: DE9,
  type_audio_mixer_analog: XLR,
  type_audio_console_digital: XLR,
  type_dante_stagebox: XLR,
  type_mic_preamp: XLR,
  type_powered_speaker: XLR,
  type_boundary_mic: XLR,
  type_gooseneck_mic: XLR,
  wireless_mic: XLR,
  type_wireless_mic_receiver_4ch: XLR,
  type_intercom_base: XLR,
  type_intercom_beltpack: XLR,
  type_di_box: { ...XLR, "analog_audio:in": "6.35 mm jack" },
  type_headphones: MINI_JACK,
  type_headphone_amplifier: { "analog_audio:out": "6.35 mm jack" },
  type_media_player: MINI_JACK,
  type_soundbar: MINI_JACK,
  type_bluetooth_audio_receiver: RCA,
  type_av_receiver: { ...RCA, ...same("speaker", "Binding post"), ...DE9 },
  type_stage_monitor: SPEAKON,
  type_line_array: SPEAKON,
  type_room_pc: same("usb", "USB-A"),
  type_usb_speakerphone: same("usb", "USB-C"),
  type_power_outlet_duplex: OUTLET,
  type_power_outlet_quad: OUTLET,
  floor_box: OUTLET,
  type_table_box: OUTLET,
  type_cable_cubby: OUTLET,
};

/** What a port's name gives away, most telling first. */
const SAID: readonly [RegExp, string][] = [
  [/\bmini[- ]?(display ?port|dp)\b/i, "Mini DisplayPort"],
  [/\bmicro[- ]?usb\b/i, "Micro USB"],
  [/\busb[- ]?c\b/i, "USB-C"],
  [/\busb[- ]?a\b/i, "USB-A"],
  [/\busb[- ]?b\b/i, "USB-B"],
  [/\bethercon\b/i, "etherCON"],
  [/\brj[- ]?45\b/i, "RJ45"],
  [/\brj[- ]?11\b/i, "RJ11"],
  [/\bq?sfp\+?/i, "SFP"],
  [/\bspeakon\b/i, "speakON"],
  [/\bxlr\b/i, "XLR"],
  [/\bbnc\b/i, "BNC"],
  [/\brca\b/i, "RCA"],
  [/\btoslink\b/i, "Toslink"],
  [/\b3[.,]5 ?mm\b/i, "3.5 mm jack"],
  [/\b(6[.,]35 ?mm|1\/4)/i, "6.35 mm jack"],
  [/\b(phoenix|euroblock)\b/i, "Terminal block"],
  [/\bvga\b/i, "VGA"],
  [/\bdvi\b/i, "DVI"],
  [/\bantenna\b/i, "BNC"],
  [/\bfib(er|re)\b/i, "LC fiber"],
];

/** The connector a port's own name says it has. */
export const namedConnector = (name: string): string | undefined => SAID.find(([test]) => test.test(name))?.[1];

/** What a device type's ports of one signal and direction usually have: the team's own, else what Rigg ships. */
export const usualTypeConnector = (typeId: string | undefined, way: string, team?: TeamDeviceTypes): string | undefined =>
  (typeId && (team?.[typeId]?.connectors?.[way] ?? USUAL_BY_TYPE[typeId]?.[way as Way])) || USUAL[way as Way];

/** What a port has when nobody has set it. */
export const usualConnector = (port: PortSpec, product?: Product, team?: TeamDeviceTypes): string | undefined =>
  namedConnector(port.name) ?? usualTypeConnector(product && deviceTypeOf(product)?.id, portWay(port), team);

/** What a port has: what was set on it, else the usual. Undefined when nothing says. */
export const connectorOf = (port: PortSpec, product?: Product, team?: TeamDeviceTypes): string | undefined => port.connector ?? usualConnector(port, product, team);

/** A connector to write beside a port's name: nothing when the name says it already ("HDMI IN 1"). */
export const besideName = (name: string, connector: string | undefined): string => (connector && !name.toLowerCase().includes(connector.toLowerCase()) ? connector : "");

/** The kinds of port a device type has, for its settings. Ports named after their connector have nothing to choose. */
export function typePorts(type: DeviceType): { way: string; signal: SignalType; direction: PortDirection; names: string[] }[] {
  const out = new Map<string, { way: string; signal: SignalType; direction: PortDirection; names: string[] }>();
  for (const id of Object.keys(type.covers))
    for (const p of itemTypeOf(id)?.ports ?? []) {
      if (namedConnector(p.name)) continue;
      const way = portWay(p);
      const row = out.get(way) ?? { way, signal: p.signal, direction: p.direction, names: [] };
      const name = withoutNumber(p.name);
      if (!row.names.includes(name)) row.names.push(name);
      out.set(way, row);
    }
  return [...out.values()];
}

const withoutNumber = (name: string) => name.replace(/[\s-]+\d+$/, (n) => (/^-/.test(n) ? n : "")).trim();

/** The team's changes with one connector of a type set, or (undefined, or the same as Rigg's) back to what Rigg ships. */
export function setTypeConnector(team: TeamDeviceTypes | undefined, typeId: string, way: string, connector: string | undefined): TeamDeviceTypes {
  const { [typeId]: mine, ...others } = team ?? {};
  const { connectors: was, ...rest } = mine ?? {};
  const { [way]: _old, ...connectors } = was ?? {};
  const v = connector?.trim().slice(0, 40);
  if (v && v !== usualTypeConnector(typeId, way)) connectors[way] = v;
  const kept = Object.keys(connectors).length ? { ...rest, connectors } : rest;
  return Object.keys(kept).length ? { ...others, [typeId]: kept } : others;
}

/** Ports that go by one name with a number, and have the same connector, together: "HDMI IN 1–4". */
export interface PortGroup<P extends PortSpec> {
  label: string;
  ports: P[];
}

export function portGroups<P extends PortSpec>(ports: readonly P[]): PortGroup<P>[] {
  const groups = new Map<string, P[]>();
  for (const p of ports) {
    const key = [withoutNumber(p.name), portWay(p), p.connector ?? ""].join("|");
    groups.set(key, [...(groups.get(key) ?? []), p]);
  }
  return [...groups.values()].map((list) => {
    const first = list[0]!.name;
    const last = /\d+$/.exec(list.at(-1)!.name)?.[0];
    return { label: list.length > 1 && last && /\d$/.test(first) ? `${first}–${last}` : first, ports: list };
  });
}

/** A port with its connector set, or (undefined) back to the usual. */
export function withConnector<P extends PortSpec>(port: P, connector: string | undefined): P {
  const { connector: _was, ...rest } = port;
  const v = connector?.trim().slice(0, 40);
  return (v ? { ...rest, connector: v } : rest) as P;
}

/** Put back the connectors that were set, which an app from before them drops when it saves. */
export function keepConnectors(saved: RoomDesign, incoming: RoomDesign): RoomDesign {
  const restore = <P extends PortSpec>(was: readonly P[] | undefined, now: P[], key: (p: P) => string): P[] => {
    const had = new Map((was ?? []).filter((p) => p.connector).map((p) => [key(p), p.connector!]));
    return had.size ? now.map((p) => (p.connector || !had.has(key(p)) ? p : { ...p, connector: had.get(key(p))! })) : now;
  };
  const objects = new Map(saved.objects.map((o) => [o.id, o]));
  return {
    ...incoming,
    objects: incoming.objects.map((o): DeviceObject => {
      const was = objects.get(o.id);
      // Another product brings its own.
      return was && was.productId === o.productId ? { ...o, ports: restore(was.ports, o.ports, (p) => p.id) } : o;
    }),
    products: Object.fromEntries(Object.entries(incoming.products).map(([id, p]) => [id, { ...p, ports: restore(saved.products[id]?.ports, p.ports, (x) => x.name) }])),
  };
}
