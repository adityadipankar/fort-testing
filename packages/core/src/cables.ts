import type { Connection, DeviceObject, RoomDesign, SignalType } from "./model";
import { connectorOf } from "./connectors";
import type { TeamDeviceTypes } from "./deviceSpecs";
import { findPort } from "./mapping";
import type { ProductLookup } from "./ops";

/**
 * Cable IDs and the cable schedule.
 *
 * Every connection gets a short cable ID (e.g. "C-012") printed on both ends
 * of the cable and on the drawings. IDs are stored on the connection
 * (`cable.tag`) so they never move once given: deleting a cable leaves a gap
 * instead of renumbering the rest. A team sets the pattern; `#` marks the
 * number and how many digits it is padded to ("C-###" → C-001, C-012, C-1234).
 */

export const DEFAULT_CABLE_ID_PATTERN = "C-###";
export const CABLE_ID_PATTERN_MAX = 24;

/** A pattern is valid when it has exactly one run of `#` and fits on a label. */
export function isCableIdPattern(pattern: string): boolean {
  const p = pattern.trim();
  return p.length > 0 && p.length <= CABLE_ID_PATTERN_MAX && (p.match(/#+/g) ?? []).length === 1;
}

function parts(pattern: string): { prefix: string; digits: number; suffix: string } {
  const p = isCableIdPattern(pattern) ? pattern.trim() : DEFAULT_CABLE_ID_PATTERN;
  const m = /^(.*?)(#+)(.*)$/.exec(p)!;
  return { prefix: m[1]!, digits: m[2]!.length, suffix: m[3]! };
}

/** The `n`th cable ID of a pattern: formatCableId("C-###", 12) = "C-012". */
export function formatCableId(pattern: string, n: number): string {
  const { prefix, digits, suffix } = parts(pattern);
  return `${prefix}${String(n).padStart(digits, "0")}${suffix}`;
}

/** The number in an ID made from `pattern`, or null when the ID doesn't follow it (typed by hand). */
export function cableIdNumber(pattern: string, id: string): number | null {
  const { prefix, suffix } = parts(pattern);
  if (!id.startsWith(prefix) || !id.endsWith(suffix)) return null;
  const mid = id.slice(prefix.length, id.length - suffix.length);
  return /^\d+$/.test(mid) ? Number(mid) : null;
}

/**
 * Give every connection without a cable ID the next free number of the
 * pattern, in the order the connections were made. IDs already given are
 * kept, and numbers continue after the highest one in use. Returns the same
 * design object when nothing was missing, so callers can skip a save.
 */
export function assignCableIds(design: RoomDesign, pattern: string = DEFAULT_CABLE_ID_PATTERN): RoomDesign {
  if (design.connections.every((c) => c.cable.tag)) return design;
  // IDs retired while the IDs are locked (idLock.ts) count as used: never given again.
  const retired = (design.idLock?.retired ?? []).map((r) => r.id);
  let next = 1;
  for (const tag of [...design.connections.map((c) => c.cable.tag), ...retired]) {
    const n = tag ? cableIdNumber(pattern, tag) : null;
    if (n !== null && n >= next) next = n + 1;
  }
  const taken = new Set([...design.connections.map((c) => c.cable.tag).filter(Boolean), ...retired]);
  const connections = design.connections.map((c): Connection => {
    if (c.cable.tag) return c;
    let tag = formatCableId(pattern, next++);
    while (taken.has(tag)) tag = formatCableId(pattern, next++);
    taken.add(tag);
    return { ...c, cable: { ...c.cable, tag } };
  });
  return { ...design, connections };
}

/** Cable IDs used by more than one connection (two people adding cables at the same moment, or typed by hand). */
export function duplicateCableIds(design: RoomDesign): Set<string> {
  const seen = new Set<string>();
  const dup = new Set<string>();
  for (const c of design.connections) {
    const t = c.cable.tag?.trim();
    if (!t) continue;
    if (seen.has(t)) dup.add(t);
    seen.add(t);
  }
  return dup;
}

/** Sort cable IDs the way people read them: C-2 before C-10. */
export function compareCableIds(a: string, b: string): number {
  return a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" });
}

// ---------------------------------------------------------------------------
// Cable schedule
// ---------------------------------------------------------------------------

export interface CableEnd {
  objectId: string;
  /** Device reference, e.g. "FP-01". */
  ref: string;
  /** Device name, e.g. "Flat Panel Display". */
  device: string;
  port: string;
  /** What to terminate the cable for, e.g. "RJ45". "" when nothing says. */
  connector: string;
  /** Where the device is: area name, "RK-01 Main Rack U12", or "Room". */
  location: string;
}

export interface CableRow {
  connectionId: string;
  /** Cable ID, e.g. "C-012". */
  id: string;
  from: CableEnd;
  to: CableEnd;
  signal: SignalType;
  /** The cable product: "Extron HDMI Pro" style, or "" when none is chosen. */
  cableType: string;
  productId?: string;
  lengthM?: number;
  label: string;
  note: string;
}

const SIGNAL_NAMES: Partial<Record<SignalType, string>> = {
  hdmi: "HDMI",
  hdbaset: "HDBaseT",
  displayport: "DisplayPort",
  sdi: "SDI",
  usb: "USB",
  ethernet: "Ethernet",
  poe: "PoE",
  dante: "Dante",
  ndi: "NDI",
  analog_audio: "Analog audio",
  speaker: "Speaker",
  cec: "CEC",
  rs232: "RS-232",
  ir: "IR",
  control: "Control",
  power: "Power",
  other: "Other",
};
export const signalName = (s: SignalType): string => SIGNAL_NAMES[s] ?? s;

/** Where a device sits, in words: its area, or its rack and unit ("RK-01 Main AV rack U23"). */
export function placementText(design: RoomDesign, o: DeviceObject): string {
  const p = o.placement;
  if (p.kind === "area") return design.areas.find((a) => a.id === p.areaId)?.name ?? "";
  if (p.kind === "rack") {
    const r = design.racks.find((x) => x.id === p.rackId);
    return r ? `${r.ref} ${r.name} U${p.startU}${p.bay ? (p.bay === "left" ? "L" : "R") : ""}` : "";
  }
  return "Room";
}

function end(design: RoomDesign, ref: Connection["from"], lookup: ProductLookup, team?: TeamDeviceTypes): CableEnd {
  const info = findPort(design, ref);
  if (!info) return { objectId: ref.objectId, ref: "?", device: "Missing device", port: "", connector: "", location: "" };
  return { objectId: info.object.id, ref: info.object.ref, device: info.object.name, port: info.port.name, connector: connectorOf(info.port, info.object.productId ? lookup(info.object.productId) : undefined, team) ?? "", location: placementText(design, info.object) };
}

/**
 * The cable schedule: one row per connection, sorted by cable ID. Connections
 * that have no ID yet are shown with the one `assignCableIds` would give them.
 */
export function cableSchedule(design: RoomDesign, lookup: ProductLookup, pattern: string = DEFAULT_CABLE_ID_PATTERN, team?: TeamDeviceTypes): CableRow[] {
  const d = assignCableIds(design, pattern);
  const rows = d.connections.map((c): CableRow => {
    const from = findPort(d, c.from);
    const to = findPort(d, c.to);
    const signal = (from?.port.signal === "other" ? to?.port.signal : from?.port.signal) ?? "other";
    const product = c.cable.productId ? lookup(c.cable.productId) : undefined;
    return {
      connectionId: c.id,
      id: c.cable.tag ?? "",
      from: end(d, c.from, lookup, team),
      to: end(d, c.to, lookup, team),
      signal,
      cableType: product ? [product.brand, product.model].filter(Boolean).join(" ") || product.name : "",
      productId: c.cable.productId,
      lengthM: c.cable.lengthM,
      label: c.cable.label ?? "",
      note: c.note,
    };
  });
  return rows.sort((a, b) => compareCableIds(a.id, b.id));
}

/** The systems a large room's flow drawing is split into, in the order they are drawn. */
export const SIGNAL_SYSTEMS = ["Video", "Audio", "Network", "Control", "Power", "Other"] as const;
export type SignalSystem = (typeof SIGNAL_SYSTEMS)[number];

const SYSTEM_OF: Record<SignalType, SignalSystem> = {
  hdmi: "Video",
  hdbaset: "Video",
  displayport: "Video",
  sdi: "Video",
  usb: "Video",
  ndi: "Video",
  dante: "Audio",
  analog_audio: "Audio",
  speaker: "Audio",
  ethernet: "Network",
  poe: "Network",
  cec: "Control",
  rs232: "Control",
  ir: "Control",
  control: "Control",
  power: "Power",
  other: "Other",
};
export const signalSystem = (s: SignalType): SignalSystem => SYSTEM_OF[s];

/** End text for a label or a table cell: "FP-01 Flat Panel Display · HDMI 1". */
export function cableEndText(e: CableEnd): string {
  return `${e.ref} ${e.device}${e.port ? ` · ${e.port}` : ""}`;
}

/** The cable schedule as a plain table, ready for CSV or XLSX (see packages/report/src/sheet.ts). */
export function cableScheduleTable(rows: readonly CableRow[]): { header: string[]; rows: (string | number | null)[][] } {
  return {
    header: [
      "Cable ID",
      "From device",
      "From port",
      "From connector",
      "From location",
      "To device",
      "To port",
      "To connector",
      "To location",
      "Signal",
      "Cable type",
      "Length (m)",
      "Label",
      "Note",
    ],
    rows: rows.map((r) => [
      r.id,
      `${r.from.ref} ${r.from.device}`,
      r.from.port,
      r.from.connector,
      r.from.location,
      `${r.to.ref} ${r.to.device}`,
      r.to.port,
      r.to.connector,
      r.to.location,
      signalName(r.signal),
      r.cableType,
      r.lengthM ?? null,
      r.label,
      r.note,
    ]),
  };
}
