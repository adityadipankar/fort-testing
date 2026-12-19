import type { Area, Connection, DeviceObject, LayoutBox, Product, Rack, RoomDesign } from "./model";
import { freeRuns } from "./mapping";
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
}

export type ClipTarget = { kind: "object" | "area" | "rack"; id: string };

/** Copy what's selected. Cables can't be copied on their own (null). */
export function copySelection(design: RoomDesign, sel: { kind: string; id: string }): Clip | null {
  const clip = copyRecords(design, sel);
  if (!clip) return null;
  const ids = [...clip.objects.map((o) => o.productId), clip.rack?.productId, ...clip.connections.map((c) => c.cable.productId)];
  const products = Object.fromEntries(ids.filter((id): id is string => !!id && !!design.products?.[id]).map((id) => [id, design.products[id]!]));
  return { ...clip, products };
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
  offset: number;
  /**
   * A copied object only: the area to paste it into (null: outside every area).
   * Left out: back where it came from, if that area is still there.
   */
  areaId?: string | null;
}

/** "Display 2" -> "Display 3" (the next free number), "Lobby screen" -> "Lobby screen 1". */
const nextCopyName = (name: string, taken: string[]) => nextName(name.replace(/\s+\d+$/, "") || name, taken);
const refPrefix = (ref: string) => ref.replace(/-\d+$/, "") || "EQ";
const shifted = (b: LayoutBox | undefined, d: number): LayoutBox | undefined => (b ? { ...b, x: b.x + d, y: b.y + d } : undefined);

/** Paste a clip as new records (new ids, refs and names). Returns what to select, or why it can't go in. */
export function pasteClip(design: RoomDesign, clip: Clip, opts: PasteOptions): { design: RoomDesign; select: ClipTarget } | { error: string } {
  // Products the clip brought from another flowmap; ones this design already has stay as they are.
  let next: RoomDesign = { ...design, layout: { ...(design.layout ?? {}) }, products: { ...(clip.products ?? {}), ...(design.products ?? {}) } };
  const layout = next.layout!;
  const portIds = new Map<string, Map<string, string>>();
  const objectIds = new Map<string, string>();

  const clone = (o: DeviceObject, placement: DeviceObject["placement"], mount = o.mount): DeviceObject => {
    const id = opts.newId("ob");
    const ports = new Map(o.ports.map((p) => [p.id, opts.newId("pt")]));
    objectIds.set(o.id, id);
    portIds.set(o.id, ports);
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
    const copies = clip.connections.map((c) => ({
      ...c,
      id: opts.newId("cn"),
      // A copy is a new cable: it gets its own ID when the editor numbers it.
      cable: { ...c.cable, tag: undefined },
      // Pinned bends belong to where the original sits; the copy routes itself.
      via: undefined,
      from: { objectId: objectIds.get(c.from.objectId)!, portId: portIds.get(c.from.objectId)!.get(c.from.portId)! },
      to: { objectId: objectIds.get(c.to.objectId)!, portId: portIds.get(c.to.objectId)!.get(c.to.portId)! },
    }));
    next = { ...next, connections: [...next.connections, ...copies] };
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
    return { design: next, select: { kind: "area", id } };
  }

  if (clip.kind === "rack" && clip.rack) {
    const id = opts.newId("rk");
    next = {
      ...next,
      racks: [...next.racks, { ...clip.rack, id, ref: nextRef(next, "RK"), name: nextCopyName(clip.rack.name, next.racks.map((r) => r.name)) }],
    };
    const box = shifted(clip.layout[clip.rack.id], opts.offset);
    if (box) layout[id] = box;
    for (const o of clip.objects) if (o.placement.kind === "rack") clone(o, { kind: "rack", rackId: id, startU: o.placement.startU });
    cables();
    return { design: next, select: { kind: "rack", id } };
  }

  const o = clip.objects[0];
  if (!o) return { error: "Nothing to paste" };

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
    return { design: next, select: { kind: "object", id: copy.id } };
  }

  const from = o.placement.kind === "area" && next.areas.some((a) => a.id === (o.placement as { areaId: string }).areaId) ? o.placement.areaId : null;
  const into = opts.areaId === undefined ? from : opts.areaId;
  const area = into ? next.areas.find((a) => a.id === into) : undefined;
  const copy = area ? clone(o, { kind: "area", areaId: area.id }, area.kind) : clone(o, { kind: "room" });
  // Same place as the original: just beside it. Somewhere else: let the map place it.
  const box = into === from ? shifted(clip.layout[o.id], opts.offset) : undefined;
  if (box) layout[copy.id] = box;
  return { design: next, select: { kind: "object", id: copy.id } };
}
