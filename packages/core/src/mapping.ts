import type { Area, AreaKind, Connection, DeviceObject, Placement, Port, PortRef, Product, Rack, RackBay, RoomDesign } from "./model";
import { BLANK_PANEL, getObjectType, isBlankPanel } from "./objectTypes";
import { designLookup, nextName, nextRef, rackUsage, type ProductLookup, type RackSlot } from "./ops";
import { signalsCompatible } from "./validate";
import { detachComments, unpinFromArea } from "./comments";
import { isBlankProduct } from "./rackArrange";

/**
 * Editing operations for the signal flow map (desktop web app). All are pure:
 * they take a design and return a new one, so the app can keep undo history.
 */

export interface PortInfo {
  object: DeviceObject;
  port: Port;
}

export function findPort(design: RoomDesign, ref: PortRef): PortInfo | undefined {
  const object = design.objects.find((o) => o.id === ref.objectId);
  const port = object?.ports.find((p) => p.id === ref.portId);
  return object && port ? { object, port } : undefined;
}

/** Connections that use a port, at either end. */
export function connectionsAt(design: RoomDesign, ref: PortRef): Connection[] {
  return design.connections.filter(
    (c) => (c.from.objectId === ref.objectId && c.from.portId === ref.portId) || (c.to.objectId === ref.objectId && c.to.portId === ref.portId),
  );
}

/** The other end of a connection, seen from `ref`. */
export function otherEnd(c: Connection, ref: PortRef): PortRef {
  return c.from.objectId === ref.objectId && c.from.portId === ref.portId ? c.to : c.from;
}

/** Where an object lives, for grouping: an area id or a rack id. */
export function locationKey(o: DeviceObject): string {
  if (o.placement.kind === "room") return "room";
  return o.placement.kind === "area" ? o.placement.areaId : o.placement.rackId;
}

export function locationName(design: RoomDesign, o: DeviceObject): string {
  if (o.placement.kind === "area") {
    const areaId = o.placement.areaId;
    return design.areas.find((a) => a.id === areaId)?.name ?? "Area";
  }
  if (o.placement.kind === "room") return "Room (no area)";
  const rackId = o.placement.rackId;
  const rack = design.racks.find((r) => r.id === rackId);
  return rack ? `Equipment Rack · ${rack.ref}` : "Rack";
}

export interface PortCandidate {
  ref: PortRef;
  object: DeviceObject;
  port: Port;
  /** Signal types are compatible with the starting port. */
  match: boolean;
  group: string;
}

/**
 * Open ports that `from` could connect to: other objects' ports that have no
 * connection yet and whose direction fits (out → in, either way for
 * bidirectional). Compatible signals first, then by location and reference.
 */
export function candidatePorts(design: RoomDesign, from: PortRef): PortCandidate[] {
  const start = findPort(design, from);
  if (!start) return [];
  const used = new Set(design.connections.flatMap((c) => [`${c.from.objectId}/${c.from.portId}`, `${c.to.objectId}/${c.to.portId}`]));
  const dir = start.port.direction;
  const out: PortCandidate[] = [];
  for (const object of design.objects) {
    if (object.id === from.objectId) continue;
    for (const port of object.ports) {
      if (used.has(`${object.id}/${port.id}`)) continue;
      const fits =
        dir === "bidirectional" || port.direction === "bidirectional" || (dir === "out" ? port.direction === "in" : port.direction === "out");
      if (!fits) continue;
      out.push({
        ref: { objectId: object.id, portId: port.id },
        object,
        port,
        match: signalsCompatible(start.port.signal, port.signal),
        group: locationName(design, object),
      });
    }
  }
  return out.sort((a, b) => Number(b.match) - Number(a.match) || a.group.localeCompare(b.group) || a.object.ref.localeCompare(b.object.ref));
}

/** Cable products suited to a signal, best first. */
export function cablesFor(products: readonly Product[], signal: Port["signal"] | undefined): Product[] {
  const cables = products.filter((p) => p.category === "cable");
  if (!signal) return cables;
  // Exact signal first, then the same family, then general-purpose ("other") cables.
  const score = (p: Product) =>
    !p.cableSignal ? 0 : p.cableSignal === signal ? 3 : p.cableSignal === "other" ? 1 : signalsCompatible(p.cableSignal, signal) ? 2 : 0;
  return [...cables].sort((a, b) => score(b) - score(a) || a.model.localeCompare(b.model));
}

/**
 * Connect two ports. The connection is stored OUT → IN whichever end the user
 * started from. When no cable is given, the first compatible cable is chosen.
 */
export function connect(
  design: RoomDesign,
  a: PortRef,
  b: PortRef,
  id: string,
  products: readonly Product[] = [],
): { design: RoomDesign; connection: Connection } | { error: string } {
  const pa = findPort(design, a);
  const pb = findPort(design, b);
  if (!pa || !pb) return { error: "Port not found" };
  if (a.objectId === b.objectId) return { error: "A device can't be connected to itself" };
  if (connectionsAt(design, a).length || connectionsAt(design, b).length) return { error: "One of these ports is already connected" };
  const reversed = pa.port.direction === "in" || pb.port.direction === "out";
  const [from, to] = reversed ? [b, a] : [a, b];
  const signal = pa.port.signal === "other" ? pb.port.signal : pa.port.signal;
  const cable = cablesFor(products, signal).find((p) => p.cableSignal && signalsCompatible(p.cableSignal, signal));
  const connection: Connection = { id, from, to, cable: cable ? { productId: cable.id } : {}, note: "" };
  return { design: { ...withProduct(design, cable), connections: [...design.connections, connection] }, connection };
}

/**
 * Unplug one end of a cable and plug it into another port. The cable keeps
 * everything set on it (ID, product, length, label, note) except a pinned
 * path, which was drawn for the old port.
 */
export function moveConnectionEnd(design: RoomDesign, id: string, end: PortRef, to: PortRef): { design: RoomDesign } | { error: string } {
  const c = design.connections.find((x) => x.id === id);
  if (!c) return { error: "Cable not found" };
  if (end.objectId === to.objectId && end.portId === to.portId) return { design };
  const fixed = otherEnd(c, end);
  const pf = findPort(design, fixed);
  const pt = findPort(design, to);
  if (!pf || !pt) return { error: "Port not found" };
  if (fixed.objectId === to.objectId) return { error: "A device can't be connected to itself" };
  if (connectionsAt(design, to).length) return { error: "That port is already connected" };
  // Signal runs OUT to IN; two-way ports keep the direction the cable had.
  const known = pf.port.direction !== "bidirectional" ? pf.port.direction : pt.port.direction === "in" ? "out" : pt.port.direction === "out" ? "in" : null;
  const fixedIsFrom = known ? known === "out" : c.from === fixed;
  return { design: updateConnection(design, id, { from: fixedIsFrom ? fixed : to, to: fixedIsFrom ? to : fixed, via: undefined }) };
}

export function updateConnection(design: RoomDesign, id: string, patch: Partial<Omit<Connection, "id">>): RoomDesign {
  return { ...design, connections: design.connections.map((c) => (c.id === id ? { ...c, ...patch } : c)) };
}

export function disconnect(design: RoomDesign, id: string): RoomDesign {
  return {
    ...design,
    connections: design.connections.filter((c) => c.id !== id),
    comments: detachComments(design.comments, (t) => t.kind === "connection" && t.connectionId === id),
  };
}

export function updateObject(design: RoomDesign, id: string, patch: Partial<Omit<DeviceObject, "id">>): RoomDesign {
  return { ...design, objects: design.objects.map((o) => (o.id === id ? { ...o, ...patch } : o)) };
}

/** Remove an object with its connections. Comments stay on the map. */
export function removeObject(design: RoomDesign, id: string): RoomDesign {
  return {
    ...design,
    objects: design.objects.filter((o) => o.id !== id),
    connections: design.connections.filter((c) => c.from.objectId !== id && c.to.objectId !== id),
    comments: detachComments(design.comments, (t) => t.kind === "object" && t.objectId === id),
  };
}

/**
 * Default name for a port added by hand: the device's reference, the
 * direction and the next free number, e.g. "MX-01-IN-1" or "MX-01-OUT-2"
 * ("IO" for a port that works both ways).
 */
export function defaultPortName(object: Pick<DeviceObject, "ref" | "ports">, direction: Port["direction"]): string {
  const dir = direction === "in" ? "IN" : direction === "out" ? "OUT" : "IO";
  const base = `${object.ref}-${dir}-`;
  const taken = new Set(object.ports.map((p) => p.name.trim().toUpperCase()));
  for (let n = 1; ; n++) if (!taken.has(`${base}${n}`.toUpperCase())) return `${base}${n}`;
}

/** Add a port by hand (e.g. a device whose product isn't in the catalog). */
export function addPort(design: RoomDesign, objectId: string, port: Port): RoomDesign {
  return { ...design, objects: design.objects.map((o) => (o.id === objectId ? { ...o, ports: [...o.ports, port] } : o)) };
}

export function addRack(
  design: RoomDesign,
  rack: Omit<Rack, "ref" | "location" | "splitUs"> & { ref?: string; location?: string; splitUs?: number[] },
): RoomDesign {
  const full: Rack = { location: "", splitUs: [], ...rack, ref: rack.ref ?? nextRef(design, "RK") };
  return { ...design, racks: [...design.racks, full] };
}

export function updateRack(design: RoomDesign, id: string, patch: Partial<Omit<Rack, "id">>): RoomDesign {
  return { ...design, racks: design.racks.map((r) => (r.id === id ? { ...r, ...patch } : r)) };
}

/** The height of a rack device in units. */
const heightU = (design: RoomDesign, o: DeviceObject, fallback: ProductLookup): number => (o.productId && designLookup(design, fallback)(o.productId)?.rackUnits) || 1;

/** The blank panels that make way for a device: the ones that aren't locked in place. */
const yielding = (design: RoomDesign): Set<string> => new Set(design.objects.flatMap((o) => (isBlankPanel(o) && !o.mapLocked ? [o.id] : [])));

/**
 * Take the blank panels away from units a device is about to cover. The units
 * it leaves behind (`left`) get them back, as far as they go.
 */
function clearUnits(design: RoomDesign, rackId: string, units: readonly number[], lookup: ProductLookup, exceptId?: string, left: readonly number[] = []): RoomDesign {
  const free = yielding(design);
  const empty = left.filter((u) => !units.includes(u));
  const covers = new Set(units);
  const objects = design.objects.flatMap((o): DeviceObject[] => {
    if (o.id === exceptId || !free.has(o.id) || o.placement.kind !== "rack" || o.placement.rackId !== rackId) return [o];
    const height = heightU(design, o, lookup);
    const at = o.placement.startU;
    if (!Array.from({ length: height }, (_, i) => at + i).some((u) => covers.has(u))) return [o];
    const to = height === 1 ? empty.shift() : undefined;
    return to === undefined ? [] : [{ ...o, placement: { kind: "rack", rackId, startU: to } }];
  });
  return objects.length === design.objects.length && objects.every((o, i) => o === design.objects[i]) ? design : { ...design, objects };
}

/** Take away the blank panels a device now sits on: it was pasted there, or its product got taller. */
export function makeWay(design: RoomDesign, objectId: string, lookup: ProductLookup): RoomDesign {
  const o = design.objects.find((x) => x.id === objectId);
  if (o?.placement.kind !== "rack" || o.placement.bay) return design;
  const { rackId, startU } = o.placement;
  return clearUnits(design, rackId, Array.from({ length: heightU(design, o, lookup) }, (_, i) => startU + i), lookup, objectId);
}

/** What's in a rack from the top down: runs of units held by the same device (or devices that share units), as their lowest and highest unit. Blank panels that make way aren't counted. */
function rackBlocks(design: RoomDesign, rackId: string, fallback: ProductLookup): { lo: number; hi: number; ids: string[] }[] {
  const lookup = designLookup(design, fallback);
  const free = yielding(design);
  const spans = design.objects.flatMap((o) =>
    !free.has(o.id) && o.placement.kind === "rack" && o.placement.rackId === rackId ? [{ lo: o.placement.startU, hi: o.placement.startU + ((o.productId && lookup(o.productId)?.rackUnits) || 1) - 1, ids: [o.id] }] : [],
  );
  const out: typeof spans = [];
  for (const s of spans.sort((a, b) => b.hi - a.hi)) {
    const last = out[out.length - 1];
    if (last && s.hi >= last.lo) {
      last.lo = Math.min(last.lo, s.lo);
      last.ids.push(...s.ids);
    } else out.push(s);
  }
  return out;
}

/** The smallest a rack can be with everything in it packed together (at least 1U). */
export function rackMinSize(design: RoomDesign, rackId: string, lookup: ProductLookup): number {
  return Math.max(1, rackBlocks(design, rackId, lookup).reduce((n, b) => n + b.hi - b.lo + 1, 0));
}

/**
 * Change how many units a rack has. Units are numbered from the bottom, so they
 * come and go at the top: growing moves nothing. Shrinking pushes a device that
 * would stick out down to the new top, and it pushes the ones below it only as
 * far as it must, so gaps fill first and the order stays. Never smaller than
 * what's in the rack (`rackMinSize`).
 */
export function resizeRack(design: RoomDesign, rackId: string, sizeU: number, lookup: ProductLookup): RoomDesign {
  const rack = design.racks.find((r) => r.id === rackId);
  if (!rack) return design;
  const size = Math.max(sizeU, rackMinSize(design, rackId, lookup));
  const down = new Map<string, number>();
  const splits = new Set(rack.splitUs ?? []);
  const kept = new Set<number>();
  let top = size;
  for (const b of rackBlocks(design, rackId, lookup)) {
    const by = Math.max(0, b.hi - top);
    if (by) for (const id of b.ids) down.set(id, by);
    // Units split into halves move with the devices in them.
    for (let u = b.lo; u <= b.hi; u++) if (splits.delete(u)) kept.add(u - by);
    top = b.lo - by - 1;
    // An empty split unit that a device now covers is whole again.
    if (by) for (let u = b.lo - by; u <= b.hi - by; u++) splits.delete(u);
  }
  const splitUs = [...splits, ...kept].filter((u) => u <= size).sort((a, b) => a - b);
  // Blank panels above the new top go, and so do the ones a device came down on.
  const covered = Array.from({ length: Math.max(0, rack.sizeU - size) }, (_, i) => size + 1 + i);
  for (const o of design.objects) {
    if (o.placement.kind !== "rack" || !down.has(o.id)) continue;
    for (let i = 0; i < heightU(design, o, lookup); i++) covered.push(o.placement.startU - down.get(o.id)! + i);
  }
  design = clearUnits(design, rackId, covered, lookup);
  return {
    ...design,
    racks: design.racks.map((r) => (r.id === rackId ? { ...r, sizeU: size, ...(r.splitUs ? { splitUs } : {}) } : r)),
    objects: down.size ? design.objects.map((o) => (down.has(o.id) && o.placement.kind === "rack" ? { ...o, placement: { ...o.placement, startU: o.placement.startU - down.get(o.id)! } } : o)) : design.objects,
  };
}

/** Remove a rack and every device mounted in it. */
export function removeRack(design: RoomDesign, id: string): RoomDesign {
  let next: RoomDesign = { ...design, racks: design.racks.filter((r) => r.id !== id) };
  for (const o of design.objects) if (o.placement.kind === "rack" && o.placement.rackId === id) next = removeObject(next, o.id);
  return next;
}

/** A run of free rack units, top to bottom. A blank panel makes way for a device, so its unit is free. */
export interface FreeRun {
  topU: number;
  bottomU: number;
  size: number;
}

export function freeRuns(design: RoomDesign, rackId: string, lookup: ProductLookup): FreeRun[] {
  const { slots } = rackUsage(design, rackId, lookup);
  const blanks = yielding(design);
  const runs: FreeRun[] = [];
  let cur: FreeRun | null = null;
  for (const s of slots) {
    if ((s.objectId && !blanks.has(s.objectId)) || s.split) {
      cur = null;
      continue;
    }
    if (cur && cur.bottomU === s.u + 1) {
      cur.bottomU = s.u;
      cur.size++;
    } else {
      cur = { topU: s.u, bottomU: s.u, size: 1 };
      runs.push(cur);
    }
  }
  return runs;
}

/** Whether unit `s` can take `objectId` (or a new device) full width, or in `bay` of a split unit. A blank panel (`blanks`) makes way. */
function unitTakes(s: RackSlot, objectId: string | null, blanks: ReadonlySet<string>, bay?: RackBay): boolean {
  const mine = (id?: string) => !id || id === objectId || blanks.has(id);
  if (bay) return s.split && mine(s[bay]);
  return !s.split && mine(s.objectId);
}

/**
 * Whether `objectId` (or a new device `height` U tall when objectId is null) fits
 * in `rackId` with its top at `topU`: inside the rack and over free units only
 * (the units the device itself already holds count as free). With `bay`, every
 * unit must be split and that half free; without, every unit must be whole.
 */
export function rackSpanFree(
  design: RoomDesign,
  rackId: string,
  topU: number,
  height: number,
  lookup: ProductLookup,
  objectId: string | null = null,
  bay?: RackBay,
): boolean {
  const rack = design.racks.find((r) => r.id === rackId);
  if (!rack || topU > rack.sizeU || topU - height + 1 < 1) return false;
  const { slots } = rackUsage(design, rackId, lookup);
  const blanks = yielding(design);
  return slots.every((s) => s.u > topU || s.u < topU - height + 1 || unitTakes(s, objectId, blanks, bay));
}

/** How many units, from `topU` down, could take a new device (full width, or in `bay`). */
export function rackFreeBelow(design: RoomDesign, rackId: string, topU: number, lookup: ProductLookup, bay?: RackBay): number {
  const { slots } = rackUsage(design, rackId, lookup);
  const blanks = yielding(design);
  let n = 0;
  for (const s of slots) {
    if (s.u > topU) continue;
    if (!unitTakes(s, null, blanks, bay)) break;
    n++;
  }
  return n;
}

/**
 * Move a rack-mounted device so its top sits at `topU` of `rackId` (the same
 * rack or another), full width or in `bay` of split units. Returns the design
 * unchanged when it doesn't fit there.
 */
export function moveRackDevice(design: RoomDesign, objectId: string, rackId: string, topU: number, lookup: ProductLookup, bay?: RackBay): RoomDesign {
  const o = design.objects.find((x) => x.id === objectId);
  if (!o || o.placement.kind !== "rack") return design;
  const height = (o.productId && designLookup(design, lookup)(o.productId)?.rackUnits) || 1;
  if (!rackSpanFree(design, rackId, topU, height, lookup, objectId, bay)) return design;
  const startU = topU - height + 1;
  if (o.placement.rackId === rackId && o.placement.startU === startU && o.placement.bay === bay) return design;
  const placement: Placement = bay ? { kind: "rack", rackId, startU, bay } : { kind: "rack", rackId, startU };
  const units = (from: number) => Array.from({ length: height }, (_, i) => from + i);
  const left = o.placement.rackId === rackId && !o.placement.bay ? units(o.placement.startU) : [];
  const cleared = bay ? design : clearUnits(design, rackId, units(startU), lookup, objectId, left);
  return { ...cleared, objects: cleared.objects.map((x) => (x.id === objectId ? { ...x, placement } : x)) };
}

/** Split a free, whole unit into two half-width bays. Unchanged when the unit holds a device. */
export function splitRackUnit(design: RoomDesign, rackId: string, u: number, lookup: ProductLookup): RoomDesign {
  const rack = design.racks.find((r) => r.id === rackId);
  if (!rack || u < 1 || u > rack.sizeU) return design;
  const slot = rackUsage(design, rackId, lookup).slots.find((s) => s.u === u);
  if (!slot || slot.split || slot.objectId) return design;
  return { ...design, racks: design.racks.map((r) => (r.id === rackId ? { ...r, splitUs: [...(r.splitUs ?? []), u].sort((a, b) => b - a) } : r)) };
}

/** Join a split unit back into one whole unit. Unchanged while either half holds a device. */
export function mergeRackUnit(design: RoomDesign, rackId: string, u: number, lookup: ProductLookup): RoomDesign {
  const slot = design.racks.some((r) => r.id === rackId) ? rackUsage(design, rackId, lookup).slots.find((s) => s.u === u) : undefined;
  if (!slot?.split || slot.left || slot.right) return design;
  return { ...design, racks: design.racks.map((r) => (r.id === rackId ? { ...r, splitUs: (r.splitUs ?? []).filter((x) => x !== u) } : r)) };
}

/** The design with `product` kept in `design.products` (unchanged when it is already there). */
function withProduct(design: RoomDesign, product: Product | undefined): RoomDesign {
  if (!product || design.products?.[product.id]) return design;
  return { ...design, products: { ...design.products, [product.id]: product } };
}

/** Mount a new device of `objectType` in a rack with its top at `topU`, full width or in `bay` of split units. */
export function addRackDevice(
  design: RoomDesign,
  rackId: string,
  topU: number,
  objectType: string,
  id: string,
  product?: Product,
  newId?: () => string,
  bay?: RackBay,
): { design: RoomDesign; object: DeviceObject } {
  const t = getObjectType(objectType);
  const height = product?.rackUnits ?? 1;
  const startU = Math.max(1, topU - height + 1);
  const object: DeviceObject = {
    id,
    ref: nextRef(design, t?.refPrefix ?? "EQ"),
    name: t?.label ?? "Device",
    objectType,
    placement: bay ? { kind: "rack", rackId, startU, bay } : { kind: "rack", rackId, startU },
    mount: "rack",
    notes: "",
    media: [],
    productId: product?.id,
    bomQuantity: 1,
    ports: product && newId ? product.ports.map((p) => ({ ...p, id: newId() })) : [],
  };
  const next = { ...withProduct(design, product), objects: [...design.objects, object] };
  return { design: makeWay(next, id, (x) => next.products[x]), object };
}

/** The base of a new area's default name, by kind ("Wall 2", "Ceiling 1"). */
export const AREA_NAME: Record<AreaKind, string> = { wall: "Wall", floor: "Floor", ceiling: "Ceiling", table: "Table", other: "Area" };

/** A free default name for a new area of `kind`, e.g. "Wall 2". */
export function defaultAreaName(d: RoomDesign, kind: AreaKind, exceptId?: string): string {
  return nextName(AREA_NAME[kind], d.areas.filter((a) => a.id !== exceptId).map((a) => a.name));
}

/** Add an area with a default name (renamed later on the map). */
export function addMapArea(design: RoomDesign, kind: AreaKind, id: string): { design: RoomDesign; area: Area } {
  const area: Area = { id, name: defaultAreaName(design, kind), kind, notes: "" };
  return { design: { ...design, areas: [...design.areas, area] }, area };
}

/** Add a new object of `objectType` to an area (no sketch position: it was added on the map, not on site). */
export function addAreaObject(
  design: RoomDesign,
  areaId: string,
  objectType: string,
  id: string,
  product?: Product,
  newId?: () => string,
): { design: RoomDesign; object: DeviceObject } {
  const t = getObjectType(objectType);
  // Mounted where the area is (a duplex outlet on a floor area is a floor outlet).
  const area = design.areas.find((a) => a.id === areaId);
  const object: DeviceObject = {
    id,
    ref: nextRef(design, t?.refPrefix ?? "EQ"),
    // A default name ("Display 2") that can be renamed later on the map.
    name: nextName(t?.label ?? "Object", design.objects.map((o) => o.name)),
    objectType,
    placement: { kind: "area", areaId },
    mount: area?.kind ?? t?.defaultMount,
    notes: "",
    media: [],
    productId: product?.id,
    bomQuantity: 1,
    ports: product && newId ? product.ports.map((p) => ({ ...p, id: newId() })) : [],
  };
  return { design: { ...withProduct(design, product), objects: [...design.objects, object] }, object };
}

/** Products that suit an object's type (any product when the type has no categories). */
export function productsFor(products: readonly Product[], objectType: string): { matches: Product[]; others: Product[] } {
  const cats = getObjectType(objectType)?.categories ?? [];
  const pool = products.filter((p) => p.category !== "cable" && p.category !== "rack");
  if (objectType === BLANK_PANEL) return { matches: pool.filter(isBlankProduct), others: pool.filter((p) => !isBlankProduct(p)) };
  if (cats.length === 0) return { matches: pool, others: [] };
  return {
    matches: pool.filter((p) => cats.includes(p.category)),
    others: pool.filter((p) => !cats.includes(p.category)),
  };
}

/**
 * Move an object into an area (or out of every area with `null`). Its mount
 * follows the area (a box dragged onto the floor becomes floor-mounted), and
 * any sketch position it had is kept.
 */
export function moveObjectToArea(design: RoomDesign, objectId: string, areaId: string | null): RoomDesign {
  const area = areaId ? design.areas.find((a) => a.id === areaId) : undefined;
  if (areaId && !area) return design;
  return {
    ...design,
    objects: design.objects.map((o) => {
      if (o.id !== objectId || o.placement.kind === "rack") return o;
      const position = o.placement.position;
      if (!area) return { ...o, placement: { kind: "room", position } };
      if (o.placement.kind === "area" && o.placement.areaId === area.id) return { ...o, mount: area.kind };
      // On another wall now: the one it was on, and how far along it, no longer hold.
      const { wall: _wall, alongWallMm: _along, moreUnits: _more, ...rest } = o;
      return { ...rest, placement: { kind: "area", areaId: area.id, position }, mount: area.kind };
    }),
  };
}

export function updateArea(design: RoomDesign, id: string, patch: Partial<Omit<Area, "id">>): RoomDesign {
  return { ...design, areas: design.areas.map((a) => (a.id === id ? { ...a, ...patch } : a)) };
}

/**
 * Remove an area. Its objects stay in the room, outside any area, and keep
 * their spot on the map; so do pins dropped on it.
 */
export function removeArea(design: RoomDesign, id: string): RoomDesign {
  const { [id]: box, ...layout } = design.layout ?? {};
  const inArea = (o: DeviceObject) => o.placement.kind === "area" && o.placement.areaId === id;
  for (const o of design.objects) {
    if (!inArea(o) || !layout[o.id]) continue;
    // Map positions inside an area are relative to it; make them absolute (or let the map place them).
    if (box) layout[o.id] = { x: box.x + layout[o.id]!.x, y: box.y + layout[o.id]!.y };
    else delete layout[o.id];
  }
  return {
    ...design,
    areas: design.areas.filter((a) => a.id !== id),
    objects: design.objects.map((o) => (inArea(o) ? { ...o, placement: { kind: "room", position: (o.placement as { position?: { x: number; y: number } }).position } } : o)),
    comments: unpinFromArea(
      detachComments(design.comments, (t) => t.kind === "area" && t.areaId === id),
      id,
      box,
    ),
    layout,
  };
}
