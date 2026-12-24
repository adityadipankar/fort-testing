import type { LayoutBox, Point, RoomDesign } from "./model";
import { nextRef } from "./ops";

/**
 * "Add from template" in the flowmap editor: a template's areas, devices,
 * racks and cables go into an existing flowmap beside what's already there,
 * with fresh ids (so the same template can be added twice), references that
 * don't clash ("FP-01" becomes "FP-02"), and one group holding everything
 * added so it moves as a block. The flowmap's sketch, comments and BOM lines
 * are left as they are.
 */
export interface AddTemplateOptions {
  /** Top left of the added block, in stored map coordinates. */
  at: Point;
  /** Width an area takes when the template doesn't say (one column of cards). */
  areaW: number;
  /** Width of a rack, and of a loose device card. */
  rackW: number;
  cardW: number;
  /** Space between the added areas and racks. */
  gap: number;
}

export function addTemplateToDesign(
  target: RoomDesign,
  source: RoomDesign,
  newId: (prefix: string) => string,
  opts: AddTemplateOptions,
): { design: RoomDesign; added: string[] } {
  // Fresh ids for everything the template brings.
  const ids = new Map<string, string>();
  const fresh = (id: string, prefix: string) => {
    if (!ids.has(id)) ids.set(id, newId(prefix));
  };
  for (const a of source.areas) fresh(a.id, "ar");
  for (const r of source.racks) fresh(r.id, "rk");
  for (const o of source.objects) {
    fresh(o.id, "obj");
    for (const p of o.ports) fresh(p.id, "prt");
  }
  for (const c of source.connections) fresh(c.id, "cn");
  const swap = <T>(v: T): T => {
    if (typeof v === "string") return (ids.get(v) ?? v) as T;
    if (Array.isArray(v)) return v.map(swap) as T;
    if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [ids.get(k) ?? k, swap(x)])) as T;
    return v;
  };
  const keep = new Set(source.objects.map((o) => o.id));
  // Areas lose their link to a sketch shape: the template's sketch isn't added.
  const areas = swap(source.areas.map(({ shapeId: _shape, ...a }) => a));
  let racks = swap(source.racks);
  let objects = swap(source.objects);
  const usedTags = new Set(target.connections.map((c) => c.cable.tag).filter(Boolean));
  const connections = swap(
    source.connections
      .filter((c) => keep.has(c.from.objectId) && keep.has(c.to.objectId))
      .map((c) => ({ ...c, via: undefined, cable: c.cable.tag && usedTags.has(c.cable.tag) ? { ...c.cable, tag: undefined } : c.cable })),
  );

  // References: renumber the ones the flowmap already uses.
  let merged: RoomDesign = { ...target, areas: [...target.areas, ...areas] };
  const prefix = (ref: string) => ref.replace(/-?\d+$/, "") || ref;
  racks = racks.map((r) => {
    const taken = merged.objects.some((o) => o.ref === r.ref) || merged.racks.some((x) => x.ref === r.ref);
    const next = taken ? { ...r, ref: nextRef(merged, prefix(r.ref)) } : r;
    merged = { ...merged, racks: [...merged.racks, next] };
    return next;
  });
  objects = objects.map((o) => {
    const taken = merged.objects.some((x) => x.ref === o.ref) || merged.racks.some((x) => x.ref === o.ref);
    const next = taken ? { ...o, ref: nextRef(merged, prefix(o.ref)) } : o;
    merged = { ...merged, objects: [...merged.objects, next] };
    return next;
  });

  // Where the block goes: the template's own arrangement moved to `at`, or a row of areas then racks.
  const L = swap(source.layout ?? {}) as Record<string, LayoutBox>;
  const layout: Record<string, LayoutBox> = {};
  const areaIds = new Set(areas.map((a) => a.id));
  const loose = objects.filter((o) => o.placement.kind === "room" || (o.placement.kind === "area" && !areaIds.has(o.placement.areaId)));
  const top = [...areas.map((a) => ({ id: a.id, w: L[a.id]?.w ?? opts.areaW })), ...loose.map((o) => ({ id: o.id, w: opts.cardW })), ...racks.map((r) => ({ id: r.id, w: L[r.id]?.w ?? opts.rackW }))];
  const stored = top.filter((t) => L[t.id]);
  const minX = Math.min(...stored.map((t) => L[t.id]!.x));
  const minY = Math.min(...stored.map((t) => L[t.id]!.y));
  let cursor = opts.at.x;
  for (const t of stored) {
    const b = L[t.id]!;
    layout[t.id] = { ...b, x: opts.at.x + b.x - minX, y: opts.at.y + b.y - minY };
    cursor = Math.max(cursor, layout[t.id]!.x + t.w + opts.gap);
  }
  for (const t of top)
    if (!L[t.id]) {
      layout[t.id] = { x: cursor, y: opts.at.y };
      cursor += t.w + opts.gap;
    }
  // Cards inside areas keep their place in the area.
  for (const o of objects) if (o.placement.kind === "area" && areaIds.has(o.placement.areaId) && L[o.id]) layout[o.id] = L[o.id]!;

  const products = { ...source.products, ...target.products };
  const added = top.map((t) => t.id);
  const groups = added.length >= 2 ? [...(target.groups ?? []), { id: newId("grp"), ids: added }] : (target.groups ?? []);
  return {
    design: {
      ...target,
      areas: merged.areas,
      racks: merged.racks,
      objects: merged.objects,
      connections: [...target.connections, ...connections],
      products,
      ...(source.tiers ? { tiers: { ...source.tiers, ...target.tiers } } : {}),
      layout: { ...target.layout, ...layout },
      groups,
    },
    added,
  };
}
