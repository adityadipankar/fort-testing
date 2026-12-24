import { RoomDesign, type BomItem, type DeviceObject, type Port, type Product, type Rack } from "./model";
import { isBlankPanel } from "./objectTypes";
import { matchPorts, tiersMovedTo } from "./tiers";

export type ProductLookup = (id: string) => Product | undefined;

export function productLookup(products: readonly Product[]): ProductLookup {
  const map = new Map(products.map((p) => [p.id, p]));
  return (id) => map.get(id);
}

/**
 * Look products up in the design first (`design.products`), then in
 * `fallback`: the retired built-in catalog that older designs still point at.
 * Safe to wrap twice.
 */
export function designLookup(design: { products?: Record<string, Product> }, fallback?: ProductLookup): ProductLookup {
  const own = design.products ?? {};
  return (id) => own[id] ?? fallback?.(id);
}

/** The product an object, rack or cable uses, if any. */
export function productOf(design: RoomDesign, productId: string | undefined, fallback?: ProductLookup): Product | undefined {
  return productId ? designLookup(design, fallback)(productId) : undefined;
}

/** Put a product into the design (or replace it), keyed by its id. */
export function putProduct(design: RoomDesign, product: Product): RoomDesign {
  return { ...design, products: { ...design.products, [product.id]: product } };
}

/**
 * Change a product's fields (brand, model, price, ports…). A product the
 * design only knows through the fallback lookup is copied in first, so the
 * edit is kept in the design from then on. Every object using it changes.
 */
export function updateProduct(design: RoomDesign, productId: string, patch: Partial<Omit<Product, "id">>, fallback?: ProductLookup): RoomDesign {
  const current = productOf(design, productId, fallback);
  if (!current) throw new Error(`Unknown product ${productId}`);
  const next = { ...current, ...patch, id: productId };
  // Once someone types a price it's theirs, no longer our rough estimate.
  if (patch.unitPrice && !patch.priceBasis && current.priceBasis === "estimate" && patch.unitPrice.amount !== current.unitPrice.amount) delete next.priceBasis;
  return putProduct(design, next);
}

/**
 * Give one object its own copy of the product it shares with others, so its
 * brand, model or price can change without touching the rest.
 */
export function detachProduct(design: RoomDesign, objectId: string, newProductId: string, fallback?: ProductLookup): RoomDesign {
  const obj = design.objects.find((o) => o.id === objectId);
  const product = productOf(design, obj?.productId, fallback);
  if (!obj || !product) return design;
  // Its budget tiers go with it, but it is chosen on its own from now on.
  const alternatives = design.tiers?.[product.id]?.alternatives;
  return {
    ...putProduct(design, { ...structuredClone(product), id: newProductId }),
    ...(alternatives ? { tiers: { ...design.tiers, [newProductId]: tiersMovedTo({ alternatives: structuredClone(alternatives) }, product.id, newProductId) } } : {}),
    objects: design.objects.map((o) => (o.id === objectId ? { ...o, productId: newProductId } : o)),
  };
}

/** Move a product, and everything using it, to a new id. */
export function rekeyProduct(design: RoomDesign, from: string, to: string): RoomDesign {
  const product = design.products[from];
  if (!product || from === to) return design;
  const { [from]: _moved, ...rest } = design.products;
  return {
    ...design,
    products: { ...rest, [to]: { ...product, id: to } },
    objects: design.objects.map((o) => (o.productId === from ? { ...o, productId: to } : o)),
    racks: design.racks.map((r) => (r.productId === from ? { ...r, productId: to } : r)),
    connections: design.connections.map((c) => (c.cable.productId === from ? { ...c, cable: { ...c.cable, productId: to } } : c)),
    // Its own budget tiers, and the tiers of other products that become it.
    ...(design.tiers
      ? {
          tiers: Object.fromEntries(
            Object.entries(design.tiers).map(([id, t]) => [
              id === from ? to : id,
              { ...t, alternatives: Object.fromEntries(Object.entries(t.alternatives).map(([tier, a]) => [tier, a.productId === from ? { ...a, productId: to } : a])) },
            ]),
          ),
        }
      : {}),
  };
}

/** How many objects, racks and cables use a product. */
export function productUseCount(design: RoomDesign, productId: string): number {
  return (
    design.objects.filter((o) => o.productId === productId).length +
    design.racks.filter((r) => r.productId === productId).length +
    design.connections.filter((c) => c.cable.productId === productId).length
  );
}

/** Products the design uses that only the fallback knows: copy them in, so the design stands on its own. */
export function embedProducts(design: RoomDesign, fallback: ProductLookup): RoomDesign {
  const ids = new Set<string>();
  for (const o of design.objects) if (o.productId) ids.add(o.productId);
  for (const r of design.racks) if (r.productId) ids.add(r.productId);
  for (const c of design.connections) if (c.cable.productId) ids.add(c.cable.productId);
  const missing = [...ids].filter((id) => !design.products[id]).map(fallback).filter((p): p is Product => !!p);
  if (!missing.length) return design;
  return { ...design, products: { ...design.products, ...Object.fromEntries(missing.map((p) => [p.id, p])) } };
}

/**
 * Keep products a client left out. An app version from before products moved
 * into the design drops `design.products` when it saves; anything the saved
 * design still points at is carried over from the stored copy.
 */
export function keepProducts(stored: RoomDesign, incoming: RoomDesign): RoomDesign {
  return embedProducts(incoming, (id) => stored.products[id]);
}

/** "Wall 1", "Wall 2"…: the first numbered name not already taken (case-insensitive). */
export function nextName(base: string, taken: Iterable<string>): string {
  const used = new Set([...taken].map((t) => t.trim().toLowerCase()));
  for (let i = 1; ; i++) if (!used.has(`${base} ${i}`.toLowerCase())) return `${base} ${i}`;
}

/** Next free reference for a prefix, e.g. "FP-03" when FP-01 and FP-02 exist. */
export function nextRef(design: RoomDesign, prefix: string): string {
  // References retired while the flowmap's IDs are locked (idLock.ts) are never given again.
  const used = new Set([...design.objects.map((o) => o.ref), ...design.racks.map((r) => r.ref), ...(design.idLock?.retired ?? []).map((r) => r.id)]);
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
 * Assign a product to an object (and keep it in `design.products`). Its cables move to the new product's
 * ports that do the same job, whatever they are called. Returns a new design; a cable the product has no
 * port for is removed and reported.
 */
export function assignProduct(
  design: RoomDesign,
  objectId: string,
  product: Product,
  newId: () => string,
): { design: RoomDesign; removedConnectionIds: string[] } {
  const obj = design.objects.find((o) => o.id === objectId);
  if (!obj) throw new Error(`Unknown object ${objectId}`);
  const used = new Set(design.connections.flatMap((c) => [c.from, c.to]).flatMap((e) => (e.objectId === objectId ? [e.portId] : [])));
  const had = new Set(obj.ports.map((p) => p.id));
  const matched = product.ports.length ? matchPorts(obj.ports, product.ports, used) : { ports: [], lost: [] };
  const ports = matched.ports.flatMap((p) => (matched.lost.includes(p) ? [] : [had.has(p.id) ? p : { ...p, id: newId() }]));
  const portIds = new Set(ports.map((p) => p.id));
  // The product's standard quantity, unless someone already set another one on this device.
  const standard = (obj.productId && design.products[obj.productId]?.defaultQuantity) || 1;
  const bomQuantity = obj.productId !== product.id && obj.bomQuantity === standard ? (product.defaultQuantity ?? 1) : obj.bomQuantity;
  const updated: DeviceObject = { ...obj, productId: product.id, ports, bomQuantity };
  const removedConnectionIds: string[] = [];
  const connections = design.connections.filter((c) => {
    const broken =
      (c.from.objectId === objectId && !portIds.has(c.from.portId)) ||
      (c.to.objectId === objectId && !portIds.has(c.to.portId));
    if (broken) removedConnectionIds.push(c.id);
    return !broken;
  });
  // Changing what's on the drawing keeps the other tiers when it's the same kind of
  // device, unless another device still uses the old product or the new one has its own.
  const before = obj.productId;
  const old = before && before !== product.id ? design.tiers?.[before] : undefined;
  const moves = old && !design.tiers?.[product.id] && design.products[before!]?.category === product.category && !design.objects.some((o) => o.id !== objectId && o.productId === before);
  const { [before ?? ""]: _old, ...others } = design.tiers ?? {};
  return {
    design: {
      ...design,
      ...(moves ? { tiers: { ...others, [product.id]: tiersMovedTo(old, before!, product.id) } } : {}),
      objects: design.objects.map((o) => (o.id === objectId ? updated : o)),
      connections,
      // The design's own copy wins: it may carry edits the picked source doesn't.
      products: design.products[product.id] ? design.products : { ...design.products, [product.id]: product },
    },
    removedConnectionIds,
  };
}

export interface RackSlot {
  /** U number, 1 = bottom. */
  u: number;
  /** Full-width device on this unit. */
  objectId?: string;
  /** The unit is split into two half-width bays. */
  split: boolean;
  /** Half-width devices in the left and right bays of a split unit. */
  left?: string;
  right?: string;
}

export interface RackUsage {
  rack: Rack;
  /** Units holding at least one device (a split unit with one half filled counts as used). */
  usedU: number;
  freeU: number;
  /** Slots from top (sizeU) to bottom (1). */
  slots: RackSlot[];
  overlaps: { u: number; objectIds: string[] }[];
  outOfBounds: string[];
  /** Half-width devices on units that aren't split, or full-width devices on split units. */
  misplaced: string[];
}

/** Rack fill, using each device's product rackUnits (1U when unknown). */
export function rackUsage(design: RoomDesign, rackId: string, fallback: ProductLookup): RackUsage {
  const lookup = designLookup(design, fallback);
  const rack = design.racks.find((r) => r.id === rackId);
  if (!rack) throw new Error(`Unknown rack ${rackId}`);
  const split = new Set((rack.splitUs ?? []).filter((u) => u >= 1 && u <= rack.sizeU));
  const occ = new Map<number, { full: string[]; left: string[]; right: string[] }>();
  const outOfBounds: string[] = [];
  const misplaced = new Set<string>();
  for (const obj of design.objects) {
    if (obj.placement.kind !== "rack" || obj.placement.rackId !== rackId) continue;
    const height = (obj.productId && lookup(obj.productId)?.rackUnits) || 1;
    const start = obj.placement.startU;
    const bay = obj.placement.bay;
    if (start + height - 1 > rack.sizeU) outOfBounds.push(obj.id);
    for (let u = start; u < start + height && u <= rack.sizeU; u++) {
      const e = occ.get(u) ?? { full: [], left: [], right: [] };
      e[bay ?? "full"].push(obj.id);
      occ.set(u, e);
      if (bay ? !split.has(u) : split.has(u)) misplaced.add(obj.id);
    }
  }
  const slots: RackSlot[] = [];
  const overlaps: { u: number; objectIds: string[] }[] = [];
  for (let u = rack.sizeU; u >= 1; u--) {
    const e = occ.get(u);
    slots.push({ u, split: split.has(u), objectId: e?.full[0], left: e?.left[0], right: e?.right[0] });
    if (e && (e.full.length > 1 || e.left.length > 1 || e.right.length > 1 || (e.full.length > 0 && e.left.length + e.right.length > 0)))
      overlaps.push({ u, objectIds: [...e.full, ...e.left, ...e.right] });
  }
  // A blank panel fills a unit without using it.
  const blanks = new Set(design.objects.flatMap((o) => (isBlankPanel(o) ? [o.id] : [])));
  const usedU = slots.filter((s) => [s.objectId, s.left, s.right].some((id) => id && !blanks.has(id))).length;
  return { rack, usedU, freeU: rack.sizeU - usedU, slots, overlaps, outOfBounds, misplaced: [...misplaced] };
}

/** Human label for a cable: explicit label, else the cable product's model. */
export function cableLabel(design: RoomDesign, connectionId: string, lookup: ProductLookup): string {
  const c = design.connections.find((x) => x.id === connectionId);
  if (!c) return "";
  if (c.cable.label) return c.cable.label;
  const p = productOf(design, c.cable.productId, lookup);
  if (p) return p.model || p.name;
  return "";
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

/** "Brand Model", or the item's name while brand and model are blank. */
export function productLabel(p: Pick<Product, "brand" | "model" | "name">): string {
  return [p.brand, p.model].filter(Boolean).join(" ") || p.name;
}

const COSTING = ["unitCost", "labourHours", "labourRateId"] as const;

/**
 * Keep costs, install hours and labour rates a client left out. App builds
 * from before products had them drop the fields when they parse and save a
 * design; this app clears them as zero or "" rather than removing them, so a
 * missing field always means "this client didn't know", and the stored value
 * is kept. Applies to products and to the BOM's typed extra lines.
 */
export function keepCosting(stored: RoomDesign, incoming: RoomDesign): RoomDesign {
  const fill = <T extends Record<string, unknown>>(next: T, old: Record<string, unknown> | undefined): T => {
    if (!old) return next;
    let out = next;
    for (const k of COSTING) if (out[k] === undefined && old[k] !== undefined) out = { ...out, [k]: old[k] };
    return out;
  };
  let changed = false;
  const products: Record<string, Product> = {};
  for (const [id, p] of Object.entries(incoming.products)) {
    const kept = fill(p, stored.products[id]);
    if (kept !== p) changed = true;
    products[id] = kept;
  }
  const rows = (next: BomItem[] | undefined, old: BomItem[] | undefined) => {
    const was = new Map((old ?? []).map((e) => [e.id, e]));
    return next?.map((e) => {
      const kept = fill(e, was.get(e.id));
      if (kept !== e) changed = true;
      return kept;
    });
  };
  const bomExtras = rows(incoming.bomExtras, stored.bomExtras);
  const moreBoms = incoming.moreBoms?.map((b) => ({ ...b, extras: rows(b.extras, stored.moreBoms?.find((x) => x.id === b.id)?.extras) }));
  return changed ? { ...incoming, products, ...(bomExtras ? { bomExtras } : {}), ...(moreBoms ? { moreBoms } : {}) } : incoming;
}

/**
 * A design as a client may see it: products and typed lines without what
 * they cost the team (install hours and the rate stay, as labour is sold).
 */
export function withoutCosts(design: RoomDesign): RoomDesign {
  const products = Object.fromEntries(Object.entries(design.products ?? {}).map(([id, { unitCost: _c, ...p }]) => [id, p as Product]));
  return {
    ...design,
    products,
    // A client sees the BOM they were sent, never the team's others.
    ...(design.moreBoms ? { moreBoms: undefined } : {}),
    ...(design.bomExtras ? { bomExtras: design.bomExtras.map(({ unitCost: _c, ...e }) => e) } : {}),
    ...(design.tiers ? { tiers: mapTierExtras(design.tiers, ({ unitCost: _c, ...e }) => e) } : {}),
  };
}

type Tiers = NonNullable<RoomDesign["tiers"]>;
/** Budget tiers with every line that comes with an alternative changed by `f`. */
function mapTierExtras(tiers: Tiers, f: (e: BomItem) => BomItem): Tiers {
  return Object.fromEntries(
    Object.entries(tiers).map(([id, t]) => [
      id,
      { ...t, alternatives: Object.fromEntries(Object.entries(t.alternatives).map(([k, a]) => [k, a.extras ? { ...a, extras: a.extras.map(f) } : a])) },
    ]),
  );
}

/**
 * Costs as they were stored, whatever a save says: what a team on a plan
 * without cost and margin (Free) saves. Costs it already has stay as they
 * are; it can't add or change them. Sell prices, hours and everything else
 * come from `incoming`. Applies to products and the BOM's typed extra lines.
 */
export function freezeCosts(stored: RoomDesign, incoming: RoomDesign): RoomDesign {
  const products = Object.fromEntries(
    Object.entries(incoming.products ?? {}).map(([id, p]) => [id, withCost(p, stored.products?.[id]?.unitCost)]),
  ) as Record<string, Product>;
  const old = new Map((stored.bomExtras ?? []).map((e) => [e.id, e.unitCost]));
  const oldTier = new Map(
    Object.values(stored.tiers ?? {}).flatMap((t) => Object.values(t.alternatives).flatMap((a) => (a.extras ?? []).map((e) => [e.id, e.unitCost] as const))),
  );
  return {
    ...incoming,
    products,
    ...(incoming.bomExtras ? { bomExtras: incoming.bomExtras.map((e) => withCost(e, old.get(e.id))) } : {}),
    ...(incoming.moreBoms
      ? {
          moreBoms: incoming.moreBoms.map((b) => {
            const was = new Map((stored.moreBoms?.find((x) => x.id === b.id)?.extras ?? []).map((e) => [e.id, e.unitCost]));
            return b.extras ? { ...b, extras: b.extras.map((e) => withCost(e, was.get(e.id))) } : b;
          }),
        }
      : {}),
    ...(incoming.tiers ? { tiers: mapTierExtras(incoming.tiers, (e) => withCost(e, oldTier.get(e.id))) } : {}),
  };
}

/** `item` with its unitCost replaced by `cost` (or removed when there was none). */
export function withCost<T extends { unitCost?: Product["unitCost"] }>(item: T, cost: Product["unitCost"] | undefined): T {
  const { unitCost: _drop, ...rest } = item;
  return (cost ? { ...rest, unitCost: cost } : rest) as T;
}

/**
 * Whether an area, rack or object is locked on the flowmap: locked itself, or inside a locked
 * area or rack (as a locked Figma frame locks what's in it). "self" when its own lock is on,
 * "parent" when only its area or rack is locked, false when it can move.
 */
export function mapLockOf(design: RoomDesign, id: string): "self" | "parent" | false {
  const area = design.areas.find((a) => a.id === id);
  if (area) return area.mapLocked ? "self" : false;
  const rack = design.racks.find((r) => r.id === id);
  if (rack) return rack.mapLocked ? "self" : false;
  const o = design.objects.find((x) => x.id === id);
  if (!o) return false;
  if (o.mapLocked) return "self";
  const p = o.placement;
  if (p.kind === "area" && design.areas.find((a) => a.id === p.areaId)?.mapLocked) return "parent";
  if (p.kind === "rack" && design.racks.find((r) => r.id === p.rackId)?.mapLocked) return "parent";
  return false;
}

/** True when an area, rack or object can't be moved on the flowmap (see mapLockOf). */
export const isMapLocked = (design: RoomDesign, id: string): boolean => mapLockOf(design, id) !== false;

/** Lock or unlock areas, racks and objects on the flowmap. Unchanged design when nothing changes. */
export function setMapLocked(design: RoomDesign, ids: Iterable<string>, locked: boolean): RoomDesign {
  const set = new Set(ids);
  let changed = false;
  const flip = <T extends { id: string; mapLocked?: boolean }>(x: T): T => {
    if (!set.has(x.id) || !!x.mapLocked === locked) return x;
    changed = true;
    const { mapLocked: _, ...rest } = x;
    return (locked ? { ...rest, mapLocked: true } : rest) as T;
  };
  const next = { ...design, areas: design.areas.map(flip), racks: design.racks.map(flip), objects: design.objects.map(flip) };
  return changed ? next : design;
}
