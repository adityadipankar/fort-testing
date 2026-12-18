import { describe, expect, it } from "vitest";
import { SAMPLE_PRODUCTS, copySelection, pasteClip, productLookup, sampleDesign, validateDesign, type RoomDesign } from "../src";

const lookup = productLookup(SAMPLE_PRODUCTS);
let n = 0;
const newId = (p: string) => `${p}_new${++n}`;
const ok = (r: ReturnType<typeof pasteClip>) => {
  if ("error" in r) throw new Error(r.error);
  return r;
};

describe("copy and paste on the map", () => {
  const design = sampleDesign();

  it("duplicates an area object next to the original with fresh ids, ref and name", () => {
    const o = design.objects.find((x) => x.placement.kind === "area" && x.ports.length > 0)!;
    const d: RoomDesign = { ...design, layout: { ...design.layout, [o.id]: { x: 20, y: 40 } } };
    const { design: next, select } = ok(pasteClip(d, copySelection(d, { kind: "object", id: o.id })!, { newId, lookup, offset: 24 }));
    const copy = next.objects.find((x) => x.id === select.id)!;
    expect(copy.placement).toEqual({ kind: "area", areaId: (o.placement as { areaId: string }).areaId });
    expect(copy.ref).not.toBe(o.ref);
    expect(copy.name).not.toBe(o.name);
    expect(copy.ports.map((p) => p.name)).toEqual(o.ports.map((p) => p.name));
    expect(copy.ports.some((p) => o.ports.some((q) => q.id === p.id))).toBe(false);
    expect(next.layout[copy.id]).toEqual({ x: 44, y: 64 });
    expect(next.objects).toHaveLength(design.objects.length + 1);
  });

  it("pastes an object into another area, letting the map place it", () => {
    const o = design.objects.find((x) => x.placement.kind === "area")!;
    const other = design.areas.find((a) => a.id !== (o.placement as { areaId: string }).areaId)!;
    const { design: next, select } = ok(pasteClip(design, copySelection(design, { kind: "object", id: o.id })!, { newId, lookup, offset: 24, areaId: other.id }));
    const copy = next.objects.find((x) => x.id === select.id)!;
    expect(copy.placement).toEqual({ kind: "area", areaId: other.id });
    expect(copy.mount).toBe(other.kind);
    expect(next.layout[copy.id]).toBeUndefined();
  });

  it("duplicates an area with its objects and the cables between them", () => {
    const d: RoomDesign = { ...design, connections: [...design.connections] };
    const area = d.areas.find((a) => d.objects.filter((o) => o.placement.kind === "area" && o.placement.areaId === a.id).length > 0)!;
    const inside = d.objects.filter((o) => o.placement.kind === "area" && o.placement.areaId === area.id);
    const clip = copySelection(d, { kind: "area", id: area.id })!;
    const { design: next, select } = ok(pasteClip(d, clip, { newId, lookup, offset: 24 }));
    expect(next.areas).toHaveLength(d.areas.length + 1);
    const copies = next.objects.filter((o) => o.placement.kind === "area" && o.placement.areaId === select.id);
    expect(copies).toHaveLength(inside.length);
    expect(next.connections).toHaveLength(d.connections.length + clip.connections.length);
    expect(validateDesign(next, lookup).filter((i) => i.severity === "error")).toEqual(validateDesign(d, lookup).filter((i) => i.severity === "error"));
  });

  it("duplicates a rack with its devices and internal cables", () => {
    const rack = design.racks[0]!;
    const devices = design.objects.filter((o) => o.placement.kind === "rack" && o.placement.rackId === rack.id);
    const clip = copySelection(design, { kind: "rack", id: rack.id })!;
    const { design: next, select } = ok(pasteClip(design, clip, { newId, lookup, offset: 24 }));
    const copy = next.racks.find((r) => r.id === select.id)!;
    expect(copy.ref).toBe("RK-02");
    expect(next.objects.filter((o) => o.placement.kind === "rack" && o.placement.rackId === copy.id)).toHaveLength(devices.length);
    for (const c of next.connections.slice(design.connections.length)) {
      expect(next.objects.find((o) => o.id === c.from.objectId)?.ports.some((p) => p.id === c.from.portId)).toBe(true);
      expect(next.objects.find((o) => o.id === c.to.objectId)?.ports.some((p) => p.id === c.to.portId)).toBe(true);
    }
  });

  it("puts a duplicated rack device in a free slot, or says the rack is full", () => {
    const dev = design.objects.find((o) => o.placement.kind === "rack")!;
    const { design: next, select } = ok(pasteClip(design, copySelection(design, { kind: "object", id: dev.id })!, { newId, lookup, offset: 24 }));
    expect(validateDesign(next, lookup).filter((i) => i.code === "rack_overlap")).toHaveLength(0);
    expect(next.objects.find((o) => o.id === select.id)!.placement.kind).toBe("rack");
    const tiny: RoomDesign = { ...design, racks: design.racks.map((r) => ({ ...r, sizeU: 1 })), objects: [{ ...dev, placement: { kind: "rack", rackId: design.racks[0]!.id, startU: 1 }, productId: undefined }] };
    const r = pasteClip(tiny, copySelection(tiny, { kind: "object", id: dev.id })!, { newId, lookup, offset: 24 });
    expect("error" in r && r.error).toMatch(/No room/);
  });

  it("can't copy a cable on its own", () => {
    expect(copySelection(design, { kind: "connection", id: design.connections[0]!.id })).toBeNull();
  });
});
