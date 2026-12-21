import { describe, expect, it } from "vitest";
import { RoomDesign, isMapLocked, mapLockOf, sampleDesign, setMapLocked } from "../src";

describe("locking on the flowmap", () => {
  const d = sampleDesign();
  const area = d.areas[0]!;
  const inArea = d.objects.find((o) => o.placement.kind === "area" && o.placement.areaId === area.id)!;
  const rack = d.racks[0]!;
  const inRack = d.objects.find((o) => o.placement.kind === "rack" && o.placement.rackId === rack.id)!;

  it("starts unlocked", () => {
    for (const id of [area.id, inArea.id, rack.id, inRack.id]) expect(mapLockOf(d, id)).toBe(false);
  });

  it("locks an object on its own", () => {
    const next = setMapLocked(d, [inArea.id], true);
    expect(mapLockOf(next, inArea.id)).toBe("self");
    expect(mapLockOf(next, area.id)).toBe(false);
  });

  it("holds what's in a locked area or rack", () => {
    const next = setMapLocked(d, [area.id, rack.id], true);
    expect(mapLockOf(next, area.id)).toBe("self");
    expect(mapLockOf(next, inArea.id)).toBe("parent");
    expect(mapLockOf(next, inRack.id)).toBe("parent");
    expect(isMapLocked(next, inRack.id)).toBe(true);
  });

  it("unlocks without leaving the flag behind, and survives a save round trip", () => {
    const locked = RoomDesign.parse(JSON.parse(JSON.stringify(setMapLocked(d, [area.id], true))));
    expect(locked.areas[0]!.mapLocked).toBe(true);
    const open = setMapLocked(locked, [area.id], false);
    expect("mapLocked" in open.areas[0]!).toBe(false);
  });

  it("returns the same design when nothing changes", () => {
    expect(setMapLocked(d, [area.id], false)).toBe(d);
  });

  it("keeps the sketch pin separate", () => {
    const next = setMapLocked(d, [inArea.id], true);
    expect(next.objects.find((o) => o.id === inArea.id)!.locked).toBe(inArea.locked);
  });
});
