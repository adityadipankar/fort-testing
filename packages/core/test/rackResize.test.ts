import { describe, expect, it } from "vitest";
import { RoomDesign, rackMinSize, rackUsage, resizeRack, sampleDesign } from "../src";

const HEIGHT: Record<string, number> = { one: 1, two: 2 };
const lookup = (id: string) => (HEIGHT[id] ? ({ id, rackUnits: HEIGHT[id] } as never) : undefined);

/** A rack holding [id, product, startU, bay?]. */
function rackOf(sizeU: number, devices: [string, "one" | "two", number, ("left" | "right")?][], splitUs: number[] = []): RoomDesign {
  const base = sampleDesign();
  const model = base.objects.find((o) => o.placement.kind === "rack")!;
  return {
    ...base,
    connections: [],
    racks: [{ ...base.racks[0]!, id: "rk", sizeU, splitUs }],
    objects: devices.map(([id, productId, startU, bay]) => ({ ...model, id, productId, placement: { kind: "rack" as const, rackId: "rk", startU, ...(bay ? { bay } : {}) } })),
  };
}
const spots = (d: RoomDesign) => Object.fromEntries(d.objects.map((o) => [o.id, o.placement.kind === "rack" ? o.placement.startU : null]));

describe("resizing a rack", () => {
  it("moves nothing when it grows", () => {
    const d = resizeRack(rackOf(18, [["a", "one", 18], ["b", "two", 3]]), "rk", 24, lookup);
    expect(d.racks[0]!.sizeU).toBe(24);
    expect(spots(d)).toEqual({ a: 18, b: 3 });
  });

  it("pushes a device in the top unit down to the new top", () => {
    expect(spots(resizeRack(rackOf(18, [["a", "one", 18], ["b", "two", 3]]), "rk", 16, lookup))).toEqual({ a: 16, b: 3 });
  });

  it("pushes the ones below only as far as needed, in the same order", () => {
    const d = resizeRack(rackOf(10, [["a", "one", 10], ["b", "two", 7], ["c", "one", 6], ["d", "one", 2]]), "rk", 6, lookup);
    expect(spots(d)).toEqual({ a: 6, b: 4, c: 3, d: 2 });
    const u = rackUsage(d, "rk", lookup);
    expect([u.overlaps, u.outOfBounds]).toEqual([[], []]);
  });

  it("stops at the space its devices take", () => {
    const d = rackOf(10, [["a", "one", 10], ["b", "two", 5]]);
    expect(rackMinSize(d, "rk", lookup)).toBe(3);
    const small = resizeRack(d, "rk", 1, lookup);
    expect(small.racks[0]!.sizeU).toBe(3);
    expect(spots(small)).toEqual({ a: 3, b: 1 });
    expect(rackMinSize(rackOf(10, []), "rk", lookup)).toBe(1);
  });

  it("keeps half-width devices side by side in their split unit", () => {
    const d = resizeRack(rackOf(8, [["l", "one", 8, "left"], ["r", "one", 8, "right"], ["b", "one", 2]], [8, 5, 2 + 4]), "rk", 6, lookup);
    expect(spots(d)).toEqual({ l: 6, r: 6, b: 2 });
    expect(d.racks[0]!.splitUs).toEqual([5, 6]);
    expect(rackUsage(d, "rk", lookup).misplaced).toEqual([]);
  });

  it("makes an empty split unit whole when a full-width device lands on it", () => {
    const d = resizeRack(rackOf(8, [["a", "one", 8]], [5]), "rk", 5, lookup);
    expect(d.racks[0]!.splitUs).toEqual([]);
    expect(rackUsage(d, "rk", lookup).misplaced).toEqual([]);
  });
});
