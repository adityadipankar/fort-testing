import type { Area, Connection, DeviceObject, LayoutBox, Point, Product, ProductTiers, Rack, RackBay, RoomDesign } from "./model";
import { freeRuns, makeWay } from "./mapping";
import { designLookup, nextName, nextRef, type ProductLookup } from "./ops";

/**
 * Copy, paste and duplicate on the signal flow map (web editor shortcuts).
 * A clip is a self-contained copy of one object, one area with its objects,
 * or one rack with its devices, plus the cables between the copied objects.
 */
export interface Clip {
  kind: "object" | "area" | "rack";
  area?: Area;
  rack?: Rack;
  objects: DeviceObject[];
  /** Cables whose two ends are both among `objects`. */
  connections: Connection[];
  /** Map positions of the copied things, as stored in design.layout. */
  layout: Record<string, LayoutBox>;
  /** The products the copied things use, so they paste into another flowmap intact. */
  products?: Record<string, Product>;
  /** The budget tiers of those products (the alternatives are in `products`). */
  tiers?: Record<string, ProductTiers>;
}

export type ClipTarget = { kind: "object" | "area" | "rack"; id: string };

/** Copy what's selected. Cables can't be copied on their own (null). */
export function copySelection(design: RoomDesign, sel: { kind: string; id: string }): Clip | null {
  const clip = copyRecords(design, sel);
  if (!clip) return null;
  const tiers = Object.fromEntries(clip.objects.flatMap((o) => (o.productId && design.tiers?.[o.productId] ? [[o.productId, design.tiers[o.productId]!]] : [])));
  const alternatives = Object.values(tiers).flatMap((t) => Object.values(t.alternatives).map((a) => a.productId));
  const ids = [...clip.objects.map((o) => o.productId), clip.rack?.productId, ...clip.connections.map((c) => c.cable.productId), ...alternatives];
  const products = Object.fromEntries(ids.filter((id): id is string => !!id && !!design.products?.[id]).map((id) => [id, design.products[id]!]));
  return { ...clip, products, ...(alternatives.length ? { tiers } : {}) };
}

function copyRecords(design: RoomDesign, sel: { kind: string; id: string }): Clip | null {
  const L = design.layout ?? {};
  const positions = (ids: string[]) => Object.fromEntries(ids.filter((id) => L[id]).map((id) => [id, { ...L[id]! }]));
  const between = (objs: DeviceObject[]) => {
    const ids = new Set(objs.map((o) => o.id));
    return design.connections.filter((c) => ids.has(c.from.objectId) && ids.has(c.to.objectId));
  };
  if (sel.kind === "object") {
    const o = design.objects.find((x) => x.id === sel.id);
    return o ? { kind: "object", objects: [o], connections: [], layout: positions([o.id]) } : null;
  }
  if (sel.kind === "area") {
    const area = design.areas.find((a) => a.id === sel.id);
    if (!area) return null;
    const objects = design.objects.filter((o) => o.placement.kind === "area" && o.placement.areaId === area.id);
    return { kind: "area", area, objects, connections: between(objects), layout: positions([area.id, ...objects.map((o) => o.id)]) };
  }
  if (sel.kind === "rack") {
    const rack = design.racks.find((r) => r.id === sel.id);
    if (!rack) return null;
    const objects = design.objects.filter((o) => o.placement.kind === "rack" && o.placement.rackId === rack.id);
    return { kind: "rack", rack, objects, connections: between(objects), layout: positions([rack.id]) };
  }
  return null;
}

export interface PasteOptions {
  /** A fresh id for a new record; `prefix` is the kind ("ob", "pt", "ar", "rk", "cn"). */
  newId: (prefix: string) => string;
  lookup: ProductLookup;
  /** How far (map px) the copy lands from the original, right and down. */
  offset: number | Point;
  /**
   * A copied object only: the area to paste it into (null: outside every area).
   * Left out: back where it came from, if that area is still there.
   */
  areaId?: string | null;
  /** A copied rack device only: the units (and half) it goes in, already known to be free. */
  slot?: RackSlotSpot;
}

/** Where a device sits in a rack: its lowest unit, and which half of a split one. */
export interface RackSlotSpot {
  rackId: string;
  startU: number;
  bay?: RackBay;
}

/** Which new thing stands for which copied one. */
interface PasteIds {
  objects: Map<string, string>;
  /** By the original object's id, its ports' new ids by their old ones. */
  ports: Map<string, Map<string, string>>;
}

/** "Display 2" -> "Display 3" (the next free number), "Lobby screen" -> "Lobby screen 1". */
const nextCopyName = (name: string, taken: string[]) => nextName(name.replace(/\s+\d+$/, "") || name, taken);
const refPrefix = (ref: string) => ref.replace(/-\d+$/, "") || "EQ";
const shifted = (b: LayoutBox | undefined, d: number | Point): LayoutBox | undefined => {
  const by = typeof d === "number" ? { x: d, y: d } : d;
  return b ? { ...b, x: b.x + by.x, y: b.y + by.y } : undefined;
};
/** The copy of a cable between the copies of its two ends. */
const copyCable = (c: Connection, ids: PasteIds, newId: PasteOptions["newId"]): Connection => ({
  ...c,
  id: newId("cn"),
  // A copy is a new cable: it gets its own ID when the editor numbers it.
  cable: { ...c.cable, tag: undefined },
  // Pinned bends belong to where the original sits; the copy routes itself.
  via: undefined,
  from: { objectId: ids.objects.get(c.from.objectId)!, portId: ids.ports.get(c.from.objectId)!.get(c.from.portId)! },
  to: { objectId: ids.objects.get(c.to.objectId)!, portId: ids.ports.get(c.to.objectId)!.get(c.to.portId)! },
});

/** Paste a clip as new records (new ids, refs and names). Returns what to select, or why it can't go in. */
export function pasteClip(design: RoomDesign, clip: Clip, opts: PasteOptions): { design: RoomDesign; select: ClipTarget; ids: PasteIds } | { error: string } {
  // Products the clip brought from another flowmap; ones this design already has stay as they are.
  let next: RoomDesign = { ...design, layout: { ...(design.layout ?? {}) }, products: { ...(clip.products ?? {}), ...(design.products ?? {}) } };
  if (clip.tiers) next = { ...next, tiers: { ...clip.tiers, ...design.tiers } };
  const layout = next.layout!;
  const ids: PasteIds = { objects: new Map(), ports: new Map() };

  const clone = (o: DeviceObject, placement: DeviceObject["placement"], mount = o.mount): DeviceObject => {
    const id = opts.newId("ob");
    const ports = new Map(o.ports.map((p) => [p.id, opts.newId("pt")]));
    ids.objects.set(o.id, id);
    ids.ports.set(o.id, ports);
    const copy: DeviceObject = {
      ...o,
      id,
      ref: nextRef(next, refPrefix(o.ref)),
      name: nextCopyName(o.name, next.objects.map((x) => x.name)),
      placement,
      mount,
      // Survey photos and the sketch pin belong to the original on site.
      media: [],
      locked: undefined,
      ports: o.ports.map((p) => ({ ...p, id: ports.get(p.id)! })),
    };
    next = { ...next, objects: [...next.objects, copy] };
    return copy;
  };
  const cables = () => {
    next = { ...next, connections: [...next.connections, ...clip.connections.map((c) => copyCable(c, ids, opts.newId))] };
  };

  if (clip.kind === "area" && clip.area) {
    const id = opts.newId("ar");
    next = { ...next, areas: [...next.areas, { ...clip.area, id, name: nextCopyName(clip.area.name, next.areas.map((a) => a.name)) }] };
    const box = shifted(clip.layout[clip.area.id], opts.offset);
    if (box) layout[id] = box;
    for (const o of clip.objects) {
      const copy = clone(o, { kind: "area", areaId: id });
      // Card positions are relative to their area, so they stay as they were.
      if (clip.layout[o.id]) layout[copy.id] = { ...clip.layout[o.id]! };
    }
    cables();
    return { design: next, select: { kind: "area", id }, ids };
  }

  if (clip.kind === "rack" && clip.rack) {
    const id = opts.newId("rk");
    next = {
      ...next,
      racks: [...next.racks, { ...clip.rack, id, ref: nextRef(next, "RK"), name: nextCopyName(clip.rack.name, next.racks.map((r) => r.name)) }],
    };
    const box = shifted(clip.layout[clip.rack.id], opts.offset);
    if (box) layout[id] = box;
    for (const o of clip.objects) if (o.placement.kind === "rack") clone(o, { ...o.placement, rackId: id });
    cables();
    return { design: next, select: { kind: "rack", id }, ids };
  }

  const o = clip.objects[0];
  if (!o) return { error: "Nothing to paste" };

  if (o.placement.kind === "rack" && opts.slot) {
    const copy = clone(o, { kind: "rack", ...opts.slot });
    return { design: makeWay(next, copy.id, opts.lookup), select: { kind: "object", id: copy.id }, ids };
  }

  if (o.placement.kind === "rack") {
    // Into the same rack: the first free run below the original that fits, else any that fits.
    const { rackId, startU } = o.placement;
    const rack = next.racks.find((r) => r.id === rackId);
    if (!rack) return { error: "The rack it was copied from is gone" };
    const h = (o.productId && designLookup(next, opts.lookup)(o.productId)?.rackUnits) || 1;
    const runs = freeRuns(next, rackId, opts.lookup).filter((r) => r.size >= h);
    const run = runs.find((r) => r.topU < startU) ?? runs[0];
    if (!run) return { error: `No room left in ${rack.name}` };
    const copy = clone(o, { kind: "rack", rackId, startU: run.topU - h + 1 });
    return { design: makeWay(next, copy.id, opts.lookup), select: { kind: "object", id: copy.id }, ids };
  }

  const from = o.placement.kind === "area" && next.areas.some((a) => a.id === (o.placement as { areaId: string }).areaId) ? o.placement.areaId : null;
  const into = opts.areaId === undefined ? from : opts.areaId;
  const area = into ? next.areas.find((a) => a.id === into) : undefined;
  const copy = area ? clone(o, { kind: "area", areaId: area.id }, area.kind) : clone(o, { kind: "room" });
  // Same place as the original: just beside it. Somewhere else: let the map place it.
  const box = into === from ? shifted(clip.layout[o.id], opts.offset) : undefined;
  if (box) layout[copy.id] = box;
  return { design: next, select: { kind: "object", id: copy.id }, ids };
}

/** One thing to duplicate, and where its copy goes (left out: beside the original by the offset). */
export interface CopySpot {
  item: ClipTarget;
  /** Stored map position of the copy (relative to its area for a card in one). */
  at?: Point;
  /** A card only: the area the copy lands in, or null for outside every area. */
  areaId?: string | null;
  /** A rack device only: the units the copy goes in. */
  slot?: RackSlotSpot;
}

/**
 * Duplicate several things in one go (⌘D, or ⌥/Alt while dragging): areas and
 * racks with what's in them, and cards. Cables between any two copied devices
 * are copied too, and a group copied whole gives a group of copies.
 */
export function duplicateItems(design: RoomDesign, spots: CopySpot[], opts: Pick<PasteOptions, "newId" | "lookup"> & { offset?: number | Point }): { design: RoomDesign; select: ClipTarget[] } | { error: string } {
  const picked = new Set(spots.map((s) => s.item.id));
  let next = design;
  const select: ClipTarget[] = [];
  const all: PasteIds = { objects: new Map(), ports: new Map() };
  const copyOf = new Map<string, string>();
  const done = new Set<string>();
  for (const s of spots) {
    // What sits in an area or rack that is copied too comes along with it.
    const at = design.objects.find((o) => o.id === s.item.id)?.placement;
    if (at && ((at.kind === "area" && picked.has(at.areaId)) || (at.kind === "rack" && picked.has(at.rackId)))) continue;
    const clip = copySelection(design, s.item);
    if (!clip) continue;
    const r = pasteClip(next, clip, { newId: opts.newId, lookup: opts.lookup, offset: opts.offset ?? 0, areaId: s.areaId, slot: s.slot });
    if ("error" in r) return r;
    next = s.at ? { ...r.design, layout: { ...r.design.layout, [r.select.id]: { ...r.design.layout[r.select.id], x: s.at.x, y: s.at.y } } } : r.design;
    select.push(r.select);
    copyOf.set(s.item.id, r.select.id);
    for (const [k, v] of r.ids.objects) all.objects.set(k, v);
    for (const [k, v] of r.ids.ports) all.ports.set(k, v);
    for (const c of clip.connections) done.add(c.id);
  }
  if (!select.length) return { error: "Nothing to duplicate" };
  const between = design.connections.filter((c) => !done.has(c.id) && all.objects.has(c.from.objectId) && all.objects.has(c.to.objectId));
  const groups = (design.groups ?? []).filter((g) => g.ids.length > 1 && g.ids.every((id) => copyOf.has(id)));
  return {
    design: {
      ...next,
      connections: [...next.connections, ...between.map((c) => copyCable(c, all, opts.newId))],
      ...(groups.length ? { groups: [...(next.groups ?? []), ...groups.map((g) => ({ id: opts.newId("gr"), ids: g.ids.map((id) => copyOf.get(id)!) }))] } : {}),
    },
    select,
  };
}
