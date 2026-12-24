import { RoomDesign } from "@signal/core";

/**
 * Three-way merge of a design edited offline (`local`) with the server copy
 * (`remote`), using the last copy both sides agreed on (`base`).
 * Works per item id in every collection:
 *  - changed only on one side → that side's version
 *  - changed on both sides → local wins (the person on site saw it last)
 *  - added on either side → kept
 *  - deleted locally and untouched remotely → deleted; deleted remotely and
 *    untouched locally → deleted; deleted on one side but edited on the
 *    other → the edit is kept
 */

type WithId = { id: string };

/** Keys in one order: the database gives an object's keys back in its own order. */
const sortKeys = (_: string, v: unknown) =>
  v && typeof v === "object" && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1))) : v;

const same = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b) || JSON.stringify(a, sortKeys) === JSON.stringify(b, sortKeys);

export function mergeById<T extends WithId>(base: T[], local: T[], remote: T[]): T[] {
  const b = new Map(base.map((x) => [x.id, x]));
  const l = new Map(local.map((x) => [x.id, x]));
  const r = new Map(remote.map((x) => [x.id, x]));
  const order = [...local.map((x) => x.id), ...remote.map((x) => x.id).filter((id) => !l.has(id))];
  const out: T[] = [];
  for (const id of order) {
    const bi = b.get(id);
    const li = l.get(id);
    const ri = r.get(id);
    if (li && ri) {
      if (!bi) out.push(li);
      else if (same(li, bi)) out.push(ri);
      else out.push(li);
    } else if (li && !ri) {
      // Remote deleted it, or local added it.
      if (!bi || !same(li, bi)) out.push(li);
    } else if (!li && ri) {
      // Local deleted it, or remote added it.
      if (!bi || !same(ri, bi)) out.push(ri);
    }
  }
  return out;
}

/** Same rules as mergeById, per key of a record. */
export function mergeRecord<T>(base: Record<string, T> = {}, local: Record<string, T> = {}, remote: Record<string, T> = {}): Record<string, T> {
  const ids = (r: Record<string, T>) => Object.entries(r).map(([id, v]) => ({ id, v }));
  return Object.fromEntries(mergeById(ids(base), ids(local), ids(remote)).map((x) => [x.id, x.v]));
}

/** An optional list (absent on designs from before it existed): merged by id, still absent when no side has it. */
const optionalById = <T extends WithId>(base?: T[], local?: T[], remote?: T[]): T[] | undefined =>
  base || local || remote ? mergeById(base ?? [], local ?? [], remote ?? []) : undefined;

/** A flowmap's other linked BOMs: by id, and inside one that both sides have, its rows and notes by id too. */
function mergeBoms(base: RoomDesign["moreBoms"], local: RoomDesign["moreBoms"], remote: RoomDesign["moreBoms"]): RoomDesign["moreBoms"] {
  return optionalById(base, local, remote)?.map((m) => {
    const [b, l, r] = [base, local, remote].map((side) => side?.find((x) => x.id === m.id));
    if (!l || !r) return m;
    return {
      ...m,
      name: b && l.name === b.name ? r.name : l.name,
      extras: optionalById(b?.extras, l.extras, r.extras),
      notes: optionalById(b?.notes, l.notes, r.notes),
    };
  });
}

export function mergeDesigns(base: RoomDesign, local: RoomDesign, remote: RoomDesign): RoomDesign {
  return RoomDesign.parse({
    schemaVersion: local.schemaVersion,
    sketch: {
      shapes: mergeById(base.sketch.shapes, local.sketch.shapes, remote.sketch.shapes),
      fixtures: mergeById(base.sketch.fixtures, local.sketch.fixtures, remote.sketch.fixtures),
      annotations: mergeById(base.sketch.annotations, local.sketch.annotations, remote.sketch.annotations),
      // One plan per sketch: changed here wins, else theirs.
      background: same(local.sketch.background, base.sketch.background) ? remote.sketch.background : local.sketch.background,
      unit: same(local.sketch.unit, base.sketch.unit) ? remote.sketch.unit : local.sketch.unit,
      ceilingHeightMm: same(local.sketch.ceilingHeightMm, base.sketch.ceilingHeightMm) ? remote.sketch.ceilingHeightMm : local.sketch.ceilingHeightMm,
      wallLengthsMm: same(local.sketch.wallLengthsMm, base.sketch.wallLengthsMm) ? remote.sketch.wallLengthsMm : local.sketch.wallLengthsMm,
      guides:
        local.sketch.guides || remote.sketch.guides || base.sketch.guides
          ? mergeById(base.sketch.guides ?? [], local.sketch.guides ?? [], remote.sketch.guides ?? [])
          : undefined,
      images: optionalById(base.sketch.images, local.sketch.images, remote.sketch.images),
    },
    areas: mergeById(base.areas, local.areas, remote.areas),
    objects: mergeById(base.objects, local.objects, remote.objects),
    racks: mergeById(base.racks, local.racks, remote.racks),
    connections: mergeById(base.connections, local.connections, remote.connections),
    comments: mergeById(base.comments, local.comments, remote.comments),
    layout: mergeRecord(base.layout, local.layout, remote.layout),
    groups: mergeById(base.groups ?? [], local.groups ?? [], remote.groups ?? []),
    products: mergeRecord(base.products, local.products, remote.products),
    mapImages: optionalById(base.mapImages, local.mapImages, remote.mapImages),
    bom: same(local.bom, base.bom) ? remote.bom : local.bom,
    bomExtras: optionalById(base.bomExtras, local.bomExtras, remote.bomExtras),
    bomFlags: optionalById(base.bomFlags, local.bomFlags, remote.bomFlags),
    bomNotes: optionalById(base.bomNotes, local.bomNotes, remote.bomNotes),
    moreBoms: mergeBoms(base.moreBoms, local.moreBoms, remote.moreBoms),
    tiers: base.tiers || local.tiers || remote.tiers ? mergeRecord(base.tiers, local.tiers, remote.tiers) : undefined,
    budgetLock: same(local.budgetLock, base.budgetLock) ? remote.budgetLock : local.budgetLock,
    // Locked or unlocked here wins, else theirs.
    idLock: same(local.idLock, base.idLock) ? remote.idLock : local.idLock,
    revisions: optionalById(base.revisions, local.revisions, remote.revisions),
  });
}
