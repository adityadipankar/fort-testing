import type { IdLock, RoomDesign } from "./model";
import { nextRef } from "./ops";

/**
 * Locked cable and device IDs.
 *
 * Once a flowmap's IDs are issued (cable labels printed, or a revision sent
 * out with the IDs locked), the IDs on the labels and drawings must keep
 * meaning the same thing: nobody can retype them, and when a cable or device
 * is deleted its ID is retired rather than handed to the next new one. Cable
 * IDs (`cable.tag`), device references (`object.ref`) and rack references
 * (`rack.ref`) are covered. Unlocking is allowed, on purpose, by someone who
 * can edit the flowmap.
 */

export const idsLocked = (d: Pick<RoomDesign, "idLock">): boolean => !!d.idLock;

/** IDs that may never be given again: those retired while locked. */
export function retiredIds(d: Pick<RoomDesign, "idLock">): ReadonlySet<string> {
  return new Set((d.idLock?.retired ?? []).map((r) => r.id));
}

/** Lock the design's IDs. Already locked: unchanged. */
export function lockIds(d: RoomDesign, by: string, now: Date = new Date()): RoomDesign {
  if (d.idLock) return d;
  return { ...d, idLock: { at: now.toISOString(), by: by.slice(0, 200), retired: [] } };
}

/** Unlock the design's IDs (null, not absent, so an older app's save can't bring the lock back). */
export function unlockIds(d: RoomDesign): RoomDesign {
  return d.idLock ? { ...d, idLock: null } : d;
}

/** Every ID in use, with the id of the thing that has it. */
function idsOf(d: RoomDesign): Map<string, string> {
  const ids = new Map<string, string>();
  for (const o of d.objects) if (o.ref) ids.set(o.ref, o.id);
  for (const r of d.racks) if (r.ref) ids.set(r.ref, r.id);
  for (const c of d.connections) if (c.cable.tag) ids.set(c.cable.tag, c.id);
  return ids;
}

/**
 * Hold a locked design to its lock, comparing what was (`before`) with what
 * someone wants to save (`after`):
 *
 * - `after` unlocks (idLock null): allowed, returned as it is.
 * - `after` doesn't know the lock (absent, an older app): the lock is kept.
 * - IDs of cables, devices and racks that are in both are put back as they were.
 * - IDs that were in use and are gone are retired. A new item may not take a
 *   retired ID (cables lose it and get a fresh one from assignCableIds,
 *   devices and racks get the next free reference), except the very item that
 *   had it, coming back by undo.
 *
 * Returns `after` itself when nothing needed changing.
 */
export function keepLockedIds(before: RoomDesign, after: RoomDesign): RoomDesign {
  if (after.idLock === null) return after;
  const lock: IdLock | undefined = after.idLock ?? before.idLock ?? undefined;
  if (!lock) return after;

  // Retired IDs: from both sides, by ID.
  const retired = new Map<string, string>();
  for (const r of [...(before.idLock?.retired ?? []), ...lock.retired]) retired.set(r.id, r.item);
  let changed = after.idLock !== lock;

  const oldObj = new Map(before.objects.map((o) => [o.id, o.ref]));
  const oldRack = new Map(before.racks.map((r) => [r.id, r.ref]));
  const oldTag = new Map(before.connections.map((c) => [c.id, c.cable.tag]));

  // Existing items keep their IDs.
  const keep = <T extends { id: string }>(items: T[], old: Map<string, string | undefined>, get: (x: T) => string | undefined, put: (x: T, id: string | undefined) => T) =>
    items.map((x) => {
      if (!old.has(x.id)) return x;
      const was = old.get(x.id);
      if (was === get(x)) return x;
      changed = true;
      return put(x, was);
    });
  let objects = keep(after.objects, oldObj, (o) => o.ref, (o, ref) => ({ ...o, ref: ref ?? o.ref }));
  let racks = keep(after.racks, oldRack, (r) => r.ref, (r, ref) => ({ ...r, ref: ref ?? r.ref }));
  let connections = keep(after.connections, oldTag, (c) => c.cable.tag, (c, tag) => ({ ...c, cable: { ...c.cable, tag } }));

  // An item coming back with its own retired ID (undo) takes it back.
  for (const [id, item] of [...retired]) {
    const back = objects.some((o) => o.id === item && o.ref === id) || racks.some((r) => r.id === item && r.ref === id) || connections.some((c) => c.id === item && c.cable.tag === id);
    if (back) (retired.delete(id), (changed = true));
  }
  // IDs that went away are retired.
  const now = idsOf({ ...after, objects, racks, connections });
  for (const [id, item] of idsOf(before)) if (!now.has(id) && !retired.has(id)) (retired.set(id, item), (changed = true));

  // New items may not take a retired ID.
  const taken = (id: string | undefined, item: string) => !!id && retired.has(id) && retired.get(id) !== item;
  let draft: RoomDesign = { ...after, objects, racks, connections, idLock: { ...lock, retired: [...retired].map(([id, item]) => ({ id, item })) } };
  const prefixOf = (ref: string) => ref.replace(/-\d+$/, "") || "OB";
  for (const o of draft.objects) {
    if (oldObj.has(o.id) || !taken(o.ref, o.id)) continue;
    const ref = nextRef(draft, prefixOf(o.ref));
    objects = draft.objects.map((x) => (x.id === o.id ? { ...x, ref } : x));
    draft = { ...draft, objects };
    changed = true;
  }
  for (const r of draft.racks) {
    if (oldRack.has(r.id) || !taken(r.ref, r.id)) continue;
    const ref = nextRef(draft, prefixOf(r.ref));
    racks = draft.racks.map((x) => (x.id === r.id ? { ...x, ref } : x));
    draft = { ...draft, racks };
    changed = true;
  }
  if (draft.connections.some((c) => !oldTag.has(c.id) && taken(c.cable.tag, c.id))) {
    // Cleared here, numbered again by assignCableIds (which skips retired IDs).
    connections = draft.connections.map((c) => (!oldTag.has(c.id) && taken(c.cable.tag, c.id) ? { ...c, cable: { ...c.cable, tag: undefined } } : c));
    draft = { ...draft, connections };
    changed = true;
  }
  return changed ? draft : after;
}
