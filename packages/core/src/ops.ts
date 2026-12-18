import { RoomDesign, type DeviceObject, type Port, type Product, type Rack } from "./model";

export type ProductLookup = (id: string) => Product | undefined;

export function productLookup(products: readonly Product[]): ProductLookup {
  const map = new Map(products.map((p) => [p.id, p]));
  return (id) => map.get(id);
}

/** "Wall 1", "Wall 2"…: the first numbered name not already taken (case-insensitive). */
export function nextName(base: string, taken: Iterable<string>): string {
  const used = new Set([...taken].map((t) => t.trim().toLowerCase()));
  for (let i = 1; ; i++) if (!used.has(`${base} ${i}`.toLowerCase())) return `${base} ${i}`;
}

/** Next free reference for a prefix, e.g. "FP-03" when FP-01 and FP-02 exist. */
export function nextRef(design: RoomDesign, prefix: string): string {
  const used = new Set([...design.objects.map((o) => o.ref), ...design.racks.map((r) => r.ref)]);
  for (let n = 1; ; n++) {
    const ref = `${prefix}-${String(n).padStart(2, "0")}`;
    if (!used.has(ref)) return ref;
  }
}

/**
 * Build the ports for an object from a product's port list. Ports that
 * already exist with the same name keep their id, so connections survive a
 * product swap whenever the new product has a port of the same name.
 */
export function portsFromProduct(
  product: Product,
  existing: readonly Port[] = [],
  newId: () => string,
): Port[] {
  const byName = new Map(existing.map((p) => [p.name, p]));
  return product.ports.map((spec) => ({ ...spec, id: byName.get(spec.name)?.id ?? newId() }));
}

/**
 * Assign a catalog product to an object. Returns a new design; connections to
 * ports that no longer exist are removed and reported.
 */
export function assignProduct(
  design: RoomDesign,
  objectId: string,
  product: Product,
  newId: () => string,
): { design: RoomDesign; removedConnectionIds: string[] } {
  const obj = design.objects.find((o) => o.id === objectId);
  if (!obj) throw new Error(`Unknown object ${objectId}`);
  const ports = portsFromProduct(product, obj.ports, newId);
  const portIds = new Set(ports.map((p) => p.id));
  const updated: DeviceObject = { ...obj, productId: product.id, ports };
  const removedConnectionIds: string[] = [];
  const connections = design.connections.filter((c) => {
    const broken =
      (c.from.objectId === objectId && !portIds.has(c.from.portId)) ||
      (c.to.objectId === objectId && !portIds.has(c.to.portId));
    if (broken) removedConnectionIds.push(c.id);
    return !broken;
  });
  return {
    design: {
      ...design,
      objects: design.objects.map((o) => (o.id === objectId ? updated : o)),
      connections,
    },
    removedConnectionIds,
  };
}

export interface RackSlot {
  /** U number, 1 = bottom. */
  u: number;
  objectId?: string;
}

export interface RackUsage {
  rack: Rack;
  usedU: number;
  freeU: number;
  /** Slots from top (sizeU) to bottom (1). */
  slots: RackSlot[];
  overlaps: { u: number; objectIds: string[] }[];
  outOfBounds: string[];
}

/** Rack fill, using each device's product rackUnits (1U when unknown). */
export function rackUsage(design: RoomDesign, rackId: string, lookup: ProductLookup): RackUsage {
  const rack = design.racks.find((r) => r.id === rackId);
  if (!rack) throw new Error(`Unknown rack ${rackId}`);
  const occupants = new Map<number, string[]>();
  const outOfBounds: string[] = [];
  for (const obj of design.objects) {
    if (obj.placement.kind !== "rack" || obj.placement.rackId !== rackId) continue;
    const height = (obj.productId && lookup(obj.productId)?.rackUnits) || 1;
    const start = obj.placement.startU;
    if (start + height - 1 > rack.sizeU) outOfBounds.push(obj.id);
    for (let u = start; u < start + height && u <= rack.sizeU; u++) {
      occupants.set(u, [...(occupants.get(u) ?? []), obj.id]);
    }
  }
  const slots: RackSlot[] = [];
  for (let u = rack.sizeU; u >= 1; u--) slots.push({ u, objectId: occupants.get(u)?.[0] });
  const usedU = slots.filter((s) => s.objectId).length;
  const overlaps = [...occupants.entries()]
    .filter(([, ids]) => ids.length > 1)
    .map(([u, objectIds]) => ({ u, objectIds }));
  return { rack, usedU, freeU: rack.sizeU - usedU, slots, overlaps, outOfBounds };
}

/** Human label for a cable: explicit label, else the cable product's model. */
export function cableLabel(design: RoomDesign, connectionId: string, lookup: ProductLookup): string {
  const c = design.connections.find((x) => x.id === connectionId);
  if (!c) return "";
  if (c.cable.label) return c.cable.label;
  if (c.cable.productId) return lookup(c.cable.productId)?.model ?? "";
  return "";
}

/**
 * Start an option's design from a room survey: copies the sketch, areas,
 * objects (with their ids, media and any products already chosen), racks,
 * connections and comments, so the flowmap begins exactly where the survey ended.
 */
export function deriveOptionDesign(survey: RoomDesign): RoomDesign {
  return RoomDesign.parse(structuredClone(survey));
}

/**
 * Strip the engineering layer from a design, leaving what a survey holds:
 * no products, ports, racks, rack-mounted devices or connections.
 */
export function surveyOnly(design: RoomDesign): RoomDesign {
  const objects = design.objects
    .filter((o) => o.placement.kind !== "rack")
    .map(({ productId: _p, ...o }) => ({ ...o, ports: [] }));
  const kept = new Set(objects.map((o) => o.id));
  return RoomDesign.parse({
    sketch: design.sketch,
    areas: design.areas,
    objects,
    comments: design.comments.filter((c) => c.target.kind !== "object" || kept.has(c.target.objectId)),
  });
}
