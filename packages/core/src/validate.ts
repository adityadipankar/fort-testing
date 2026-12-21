import type { DeviceObject, Port, ProductCategory, RoomDesign, SignalType } from "./model";
import { getObjectType } from "./objectTypes";
import { designLoads } from "./loads";
import { designLookup, rackUsage, type ProductLookup } from "./ops";

export type IssueSeverity = "error" | "warning";

/** What part of the design a check is about; the Checks panel groups by it. */
export type IssueGroup = "wiring" | "power" | "cables" | "products" | "racks" | "data";

export const ISSUE_GROUPS: { key: IssueGroup; label: string }[] = [
  { key: "wiring", label: "Connections" },
  { key: "power", label: "Power" },
  { key: "cables", label: "Cables" },
  { key: "products", label: "Products" },
  { key: "racks", label: "Racks" },
  { key: "data", label: "Design data" },
];

export interface Issue {
  severity: IssueSeverity;
  code: string;
  message: string;
  /** Ids of the objects, connections, racks or areas the issue is about. */
  refs: string[];
  group: IssueGroup;
  /** Ports the issue is about, as "objectId/portId", so the map can mark the exact port. */
  ports?: string[];
}

const GROUP_OF: Record<string, IssueGroup> = {
  bom_flag: "products",
  direction: "wiring",
  self_connection: "wiring",
  signal_mismatch: "wiring",
  port_reused: "wiring",
  missing_port: "wiring",
  unconnected: "wiring",
  no_input: "wiring",
  no_output: "wiring",
  unpowered: "power",
  poe_over_budget: "power",
  no_cable: "cables",
  cable_mismatch: "cables",
  no_length: "cables",
  no_product: "products",
  category_mismatch: "products",
  discontinued: "products",
  unknown_product: "products",
  rack_overlap: "racks",
  rack_overflow: "racks",
  rack_bay: "racks",
};

/** Signals that only run alongside a device's main signal path (control, power), not instead of it. */
const AUX_SIGNALS: SignalType[] = ["power", "control", "rs232", "ir", "cec"];
/** Network ports carry media both ways (Dante, NDI, IP video) whatever their direction says. */
const NETWORK_SIGNALS: SignalType[] = ["ethernet", "poe", "dante", "ndi"];
/** Devices that are pointless without a signal coming in. */
const SINKS: ProductCategory[] = ["display", "projector", "speaker"];
/** Devices that are pointless without their signal going somewhere. */
const SOURCES: ProductCategory[] = ["camera", "microphone"];

const portKey = (objectId: string, portId: string) => `${objectId}/${portId}`;

/** Signals that can share a cable/port family. */
const SIGNAL_FAMILIES: SignalType[][] = [["ethernet", "poe", "dante", "ndi"]];

export function signalsCompatible(a: SignalType, b: SignalType): boolean {
  if (a === b || a === "other" || b === "other") return true;
  return SIGNAL_FAMILIES.some((f) => f.includes(a) && f.includes(b));
}

function findDuplicates(values: string[]): string[] {
  const seen = new Set<string>();
  const dups = new Set<string>();
  for (const v of values) (seen.has(v) ? dups : seen).add(v);
  return [...dups];
}

/**
 * Check a design for broken references and engineering mistakes.
 * Errors make the design inconsistent; warnings flag incomplete work
 * (e.g. no product chosen yet) that would make the BOM incomplete.
 */
export function validateDesign(design: RoomDesign, fallback: ProductLookup): Issue[] {
  const lookup = designLookup(design, fallback);
  const issues: Issue[] = [];
  const add = (severity: IssueSeverity, code: string, message: string, refs: string[], ports?: string[]) =>
    issues.push({ severity, code, message, refs, group: GROUP_OF[code] ?? "data", ...(ports?.length ? { ports } : {}) });

  const allIds = [
    ...design.areas.map((a) => a.id),
    ...design.objects.map((o) => o.id),
    ...design.racks.map((r) => r.id),
    ...design.connections.map((c) => c.id),
  ];
  for (const id of findDuplicates(allIds)) add("error", "duplicate_id", `Id ${id} is used more than once`, [id]);

  const refs = [...design.objects.map((o) => o.ref), ...design.racks.map((r) => r.ref)];
  for (const ref of findDuplicates(refs)) add("error", "duplicate_ref", `Reference ${ref} is used more than once`, []);

  const areaIds = new Set(design.areas.map((a) => a.id));
  const rackIds = new Set(design.racks.map((r) => r.id));
  const objects = new Map(design.objects.map((o) => [o.id, o]));

  for (const obj of design.objects) {
    const p = obj.placement;
    if (p.kind === "area" && !areaIds.has(p.areaId))
      add("error", "missing_area", `${obj.ref} is placed in an area that does not exist`, [obj.id]);
    if (p.kind === "rack" && !rackIds.has(p.rackId))
      add("error", "missing_rack", `${obj.ref} is placed in a rack that does not exist`, [obj.id]);

    for (const id of findDuplicates(obj.ports.map((x) => x.id)))
      add("error", "duplicate_port", `${obj.ref} has two ports with id ${id}`, [obj.id]);

    if (!obj.productId) {
      add("warning", "no_product", `${obj.ref} ${obj.name} has no product yet`, [obj.id]);
    } else {
      const product = lookup(obj.productId);
      if (!product) {
        add("error", "unknown_product", `${obj.ref} uses a product whose details are missing`, [obj.id]);
      } else {
        const type = getObjectType(obj.objectType);
        if (type && type.categories.length > 0 && !type.categories.includes(product.category))
          add(
            "warning",
            "category_mismatch",
            `${obj.ref} is a ${type.label} but ${product.brand} ${product.model} is a ${product.category}`,
            [obj.id],
          );
        if (product.discontinued)
          add("warning", "discontinued", `${obj.ref} uses ${[product.brand, product.model].filter(Boolean).join(" ") || product.name}, which is discontinued`, [obj.id]);
      }
    }
  }

  for (const rack of design.racks) {
    if (rack.productId && !lookup(rack.productId))
      add("error", "unknown_product", `${rack.ref} uses a product whose details are missing`, [rack.id]);
    const usage = rackUsage(design, rack.id, lookup);
    for (const o of usage.overlaps)
      add("error", "rack_overlap", `${rack.ref} U${o.u} is used by more than one device`, [rack.id, ...o.objectIds]);
    for (const id of usage.outOfBounds)
      add("error", "rack_overflow", `${objects.get(id)?.ref ?? id} does not fit in ${rack.ref}`, [rack.id, id]);
    for (const id of usage.misplaced)
      add("error", "rack_bay", `${objects.get(id)?.ref ?? id} doesn't match the split of its units in ${rack.ref}`, [rack.id, id]);
  }

  for (const o of designLoads(design, lookup).poeOverloads)
    add(
      "warning",
      "poe_over_budget",
      `${objects.get(o.objectId)?.ref ?? o.objectId} feeds ${Math.round(o.drawW)} W of PoE devices but can supply ${Math.round(o.budgetW)} W`,
      [o.objectId],
    );

  const usedPorts = new Map<string, string[]>();
  const resolvePort = (objectId: string, portId: string): Port | undefined =>
    objects.get(objectId)?.ports.find((p) => p.id === portId);
  const portName = (objectId: string, portId: string) => `${objects.get(objectId)?.ref ?? objectId} ${resolvePort(objectId, portId)?.name ?? portId}`;

  for (const c of design.connections) {
    const from = resolvePort(c.from.objectId, c.from.portId);
    const to = resolvePort(c.to.objectId, c.to.portId);
    if (!from || !to) {
      add("error", "missing_port", `A cable points at a port that no longer exists`, [c.id]);
      continue;
    }
    const fromKey = portKey(c.from.objectId, c.from.portId);
    const toKey = portKey(c.to.objectId, c.to.portId);
    for (const key of [fromKey, toKey]) usedPorts.set(key, [...(usedPorts.get(key) ?? []), c.id]);

    const label = `${objects.get(c.from.objectId)?.ref} ${from.name} → ${objects.get(c.to.objectId)?.ref} ${to.name}`;
    const tag = c.cable.tag ? `${c.cable.tag} (${label})` : label;
    if (fromKey === toKey) add("error", "self_connection", `${tag} connects a port to itself`, [c.id], [fromKey]);
    if (from.direction === "in") add("error", "direction", `${tag} starts at an input port`, [c.id], [fromKey]);
    if (to.direction === "out") add("error", "direction", `${tag} ends at an output port`, [c.id], [toKey]);
    if (!signalsCompatible(from.signal, to.signal))
      add("error", "signal_mismatch", `${tag} joins ${signalLabel(from.signal)} to ${signalLabel(to.signal)}`, [c.id], [fromKey, toKey]);

    if (!c.cable.productId) {
      add("warning", "no_cable", `${tag} has no cable type`, [c.id]);
    } else {
      const cable = lookup(c.cable.productId);
      if (!cable) {
        add("error", "unknown_product", `${tag} uses a cable whose details are missing`, [c.id]);
      } else {
        if (cable.cableSignal && !signalsCompatible(cable.cableSignal, from.signal))
          add("warning", "cable_mismatch", `${tag} uses a ${signalLabel(cable.cableSignal)} cable for ${signalLabel(from.signal)}`, [c.id]);
        if (cable.priceUnit === "meter" && !c.cable.lengthM)
          add("warning", "no_length", `${tag} needs a cable length for the BOM`, [c.id]);
      }
    }
  }

  for (const [key, ids] of usedPorts) {
    if (ids.length < 2) continue;
    const [objectId, portId] = key.split("/") as [string, string];
    add("error", "port_reused", `${portName(objectId, portId)} has ${ids.length} cables on one port`, [objectId, ...ids], [key]);
  }

  // Completeness of each device's connections: nothing connected, no signal in or out, no power.
  const peers = new Map<string, Port[]>(); // port key → the ports at the other end of its cables
  for (const c of design.connections) {
    const a = resolvePort(c.from.objectId, c.from.portId);
    const b = resolvePort(c.to.objectId, c.to.portId);
    if (!a || !b) continue;
    const ka = portKey(c.from.objectId, c.from.portId);
    const kb = portKey(c.to.objectId, c.to.portId);
    peers.set(ka, [...(peers.get(ka) ?? []), b]);
    peers.set(kb, [...(peers.get(kb) ?? []), a]);
  }
  const linked = (o: DeviceObject, p: Port) => peers.has(portKey(o.id, p.id));
  for (const o of design.objects) {
    if (o.ports.length === 0) continue;
    const signalPorts = o.ports.filter((p) => p.signal !== "power");
    // Outlets, PDUs and sequencers hand power out: they are the source, not something to feed.
    const distributesPower = o.ports.some((p) => p.signal === "power" && p.direction === "out");
    const any = o.ports.some((p) => linked(o, p));
    if (!any) {
      if (signalPorts.length > 0 && !distributesPower)
        add("warning", "unconnected", `${o.ref} ${o.name} has nothing connected yet`, [o.id]);
      continue;
    }

    const category = objectCategory(o, lookup);
    const main = (dir: "in" | "out") => o.ports.filter((p) => !AUX_SIGNALS.includes(p.signal) && (p.direction === dir || p.direction === "bidirectional" || NETWORK_SIGNALS.includes(p.signal)));
    if (category && SINKS.includes(category)) {
      const inputs = main("in");
      if (inputs.length > 0 && !inputs.some((p) => linked(o, p)))
        add("warning", "no_input", `${o.ref} ${o.name} has no signal coming in`, [o.id], inputs.map((p) => portKey(o.id, p.id)));
    }
    if (category && SOURCES.includes(category)) {
      const outputs = main("out");
      if (outputs.length > 0 && !outputs.some((p) => linked(o, p)))
        add("warning", "no_output", `${o.ref} ${o.name} isn't sending its signal anywhere`, [o.id], outputs.map((p) => portKey(o.id, p.id)));
    }

    if (distributesPower) continue;
    const mains = o.ports.filter((p) => p.signal === "power" && p.direction !== "out");
    const poe = o.ports.filter((p) => p.signal === "poe" && p.direction !== "out");
    const poeOnly = mains.length === 0 && poe.some((p) => p.direction === "in");
    if (mains.length === 0 && !poeOnly) continue; // can't tell how it's powered
    const fedByMains = mains.some((p) => linked(o, p));
    const fedByPoe = poe.some((p) => (peers.get(portKey(o.id, p.id)) ?? []).some((q) => q.signal === "poe" && q.direction !== "in"));
    if (!fedByMains && !fedByPoe) {
      const why = poeOnly ? "its PoE port isn't fed by a PoE switch or injector" : "its power input isn't connected";
      add("warning", "unpowered", `${o.ref} ${o.name} has no power: ${why}`, [o.id], (poeOnly ? poe : mains).map((p) => portKey(o.id, p.id)));
    }
  }

  // Edits a BOM linked back to this flowmap asked for (not blocking): until someone marks them done on the BOM.
  for (const f of design.bomFlags ?? [])
    add("warning", "bom_flag", `BOM: ${f.label}${f.todo ? `: ${f.todo}` : f.kind === "added" ? " is on the BOM but not the flowmap" : f.kind === "removed" ? " was left off the BOM but is on the flowmap" : " was changed on the BOM"}`, []);

  return issues;
}

/** The product category an object is, from its product or else an object type with only one category. */
function objectCategory(o: DeviceObject, lookup: ProductLookup): ProductCategory | undefined {
  const product = o.productId ? lookup(o.productId) : undefined;
  if (product) return product.category;
  const cats = getObjectType(o.objectType)?.categories ?? [];
  return cats.length === 1 ? cats[0] : undefined;
}

const SIGNAL_LABELS: Partial<Record<SignalType, string>> = {
  hdmi: "HDMI",
  hdbaset: "HDBaseT",
  displayport: "DisplayPort",
  sdi: "SDI",
  usb: "USB",
  ethernet: "Ethernet",
  poe: "PoE",
  dante: "Dante",
  ndi: "NDI",
  analog_audio: "analog audio",
  speaker: "speaker level",
  cec: "CEC",
  rs232: "RS-232",
  ir: "IR",
};

/** A signal type as people write it, e.g. "HDMI", "analog audio". */
export function signalLabel(s: SignalType): string {
  return SIGNAL_LABELS[s] ?? s;
}
