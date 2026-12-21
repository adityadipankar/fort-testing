import { describe, expect, it } from "vitest";
import { assignCableIds, keepLockedIds, lockIds, nextRef, retiredIds, sampleDesign, unlockIds, type RoomDesign } from "../src";

const tagged = () => assignCableIds(sampleDesign());
const locked = () => lockIds(tagged(), "Printed cable labels", new Date("2026-12-21T10:00:00Z"));

describe("locked cable and device IDs", () => {
  it("does nothing while unlocked", () => {
    const d = tagged();
    const o = d.objects[0]!;
    const after = { ...d, objects: d.objects.map((x) => (x.id === o.id ? { ...x, ref: "ZZ-99" } : x)) };
    expect(keepLockedIds(d, after)).toBe(after);
  });

  it("puts back IDs someone retyped", () => {
    const d = locked();
    const o = d.objects[0]!;
    const c = d.connections[0]!;
    const after: RoomDesign = {
      ...d,
      objects: d.objects.map((x) => (x.id === o.id ? { ...x, ref: "ZZ-99", name: "Renamed" } : x)),
      connections: d.connections.map((x) => (x.id === c.id ? { ...x, cable: { ...x.cable, tag: "NEW-1", lengthM: 4 } } : x)),
    };
    const kept = keepLockedIds(d, after);
    expect(kept.objects.find((x) => x.id === o.id)).toMatchObject({ ref: o.ref, name: "Renamed" });
    expect(kept.connections.find((x) => x.id === c.id)!.cable).toMatchObject({ tag: c.cable.tag, lengthM: 4 });
  });

  it("retires the IDs of deleted things and never gives them again", () => {
    const d = locked();
    const gone = d.connections[d.connections.length - 1]!;
    const obj = d.objects[d.objects.length - 1]!;
    const after: RoomDesign = { ...d, connections: d.connections.filter((c) => c.id !== gone.id) };
    const kept = keepLockedIds(d, after);
    expect(retiredIds(kept).has(gone.cable.tag!)).toBe(true);

    // A new cable gets the next number, not the retired one.
    const withNew: RoomDesign = { ...kept, connections: [...kept.connections, { ...gone, id: "c-new", cable: { ...gone.cable, tag: undefined } }] };
    const renumbered = assignCableIds(withNew);
    const tag = renumbered.connections.find((c) => c.id === "c-new")!.cable.tag!;
    expect(tag).not.toBe(gone.cable.tag);

    // Deleting a device retires its reference; nextRef skips it.
    const noObj = keepLockedIds(kept, { ...kept, objects: kept.objects.filter((o) => o.id !== obj.id), connections: kept.connections.filter((c) => c.from.objectId !== obj.id && c.to.objectId !== obj.id) });
    expect(retiredIds(noObj).has(obj.ref)).toBe(true);
    expect(nextRef(noObj, obj.ref.replace(/-\d+$/, ""))).not.toBe(obj.ref);
  });

  it("takes a retired ID off a new item, but lets undo bring the same item back", () => {
    const d = locked();
    const obj = d.objects[0]!;
    const deleted = keepLockedIds(d, { ...d, objects: d.objects.filter((o) => o.id !== obj.id) });
    // Something new typed with the retired reference loses it.
    const intruder = keepLockedIds(deleted, { ...deleted, objects: [...deleted.objects, { ...obj, id: "o-new" }] });
    expect(intruder.objects.find((o) => o.id === "o-new")!.ref).not.toBe(obj.ref);
    // Undo: the same item comes back with its own reference, no longer retired.
    const undone = keepLockedIds(deleted, { ...deleted, objects: [...deleted.objects, obj] });
    expect(undone.objects.find((o) => o.id === obj.id)!.ref).toBe(obj.ref);
    expect(retiredIds(undone).has(obj.ref)).toBe(false);
  });

  it("keeps the lock when an older app drops it, and lets an unlock through", () => {
    const d = locked();
    const { idLock: _drop, ...older } = d;
    expect(keepLockedIds(d, older as RoomDesign).idLock).toMatchObject({ by: "Printed cable labels" });
    const open = unlockIds(d);
    expect(open.idLock).toBeNull();
    const o = open.objects[0]!;
    const retyped = { ...open, objects: open.objects.map((x) => (x.id === o.id ? { ...x, ref: "ZZ-99" } : x)) };
    expect(keepLockedIds(d, retyped)).toBe(retyped);
  });
});
