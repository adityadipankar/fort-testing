import type { Port, RoomDesign, SignalType } from "./model";
import { getObjectType } from "./objectTypes";
import { designLoads } from "./loads";
import { designLookup, rackUsage, type ProductLookup } from "./ops";

export type IssueSeverity = "error" | "warning";

export interface Issue {
  severity: IssueSeverity;
  code: string;
  message: string;
  /** Ids of the objects, connections, racks or areas the issue is about. */
  refs: string[];
}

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
  const add = (severity: IssueSeverity, code: string, message: string, refs: string[]) =>
    issues.push({ severity, code, message, refs });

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

  for (const c of design.connections) {
    const from = resolvePort(c.from.objectId, c.from.portId);
    const to = resolvePort(c.to.objectId, c.to.portId);
    if (!from || !to) {
      add("error", "missing_port", `Connection ${c.id} points at a port that does not exist`, [c.id]);
      continue;
    }
    for (const key of [`${c.from.objectId}/${c.from.portId}`, `${c.to.objectId}/${c.to.portId}`])
      usedPorts.set(key, [...(usedPorts.get(key) ?? []), c.id]);

    const label = `${objects.get(c.from.objectId)?.ref} ${from.name} → ${objects.get(c.to.objectId)?.ref} ${to.name}`;
    if (c.from.objectId === c.to.objectId && c.from.portId === c.to.portId)
      add("error", "self_connection", `${label} connects a port to itself`, [c.id]);
    if (from.direction === "in")
      add("error", "direction", `${label} starts at an input port`, [c.id]);
    if (to.direction === "out")
      add("error", "direction", `${label} ends at an output port`, [c.id]);
    if (!signalsCompatible(from.signal, to.signal))
      add("warning", "signal_mismatch", `${label} joins ${from.signal} to ${to.signal}`, [c.id]);

    if (!c.cable.productId) {
      add("warning", "no_cable", `${label} has no cable selected`, [c.id]);
    } else {
      const cable = lookup(c.cable.productId);
      if (!cable) {
        add("error", "unknown_product", `${label} uses a cable whose details are missing`, [c.id]);
      } else {
        if (cable.cableSignal && !signalsCompatible(cable.cableSignal, from.signal))
          add("warning", "cable_mismatch", `${label} uses a ${cable.cableSignal} cable for ${from.signal}`, [c.id]);
        if (cable.priceUnit === "meter" && !c.cable.lengthM)
          add("warning", "no_length", `${label} needs a cable length for the BOM`, [c.id]);
      }
    }
  }

  for (const [key, ids] of usedPorts)
    if (ids.length > 1) add("error", "port_reused", `Port ${key} has ${ids.length} cables`, ids);

  return issues;
}
