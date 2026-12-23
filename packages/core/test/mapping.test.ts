import { describe, expect, it } from "vitest";
import {
  addAreaObject,
  defaultPortName,
  addMapArea,
  moveObjectToArea,
  removeArea,
  generateBom,
  locationName,
  SAMPLE_PRODUCTS,
  addRack,
  addRackDevice,
  candidatePorts,
  connect,
  disconnect,
  moveConnectionEnd,
  freeRuns,
  moveRackDevice,
  mergeRackUnit,
  rackFreeBelow,
  rackUsage,
  splitRackUnit,
  rackSpanFree,
  productLookup,
  productsFor,
  removeObject,
  removeRack,
  sampleDesign,
  validateDesign,
} from "../src";

const lookup = productLookup(SAMPLE_PRODUCTS);
let n = 0;
const newId = () => `id_${++n}`;

describe("signal flow mapping ops", () => {
  it("lists open, direction-compatible ports with signal matches first", () => {
    const d = sampleDesign();
    const c = candidatePorts(d, { objectId: "ob_fp01", portId: "ob_fp01:HDMI 2" });
    expect(c.length).toBeGreaterThan(0);
    expect(c[0]!.match).toBe(true);
    expect(c.every((x) => x.object.id !== "ob_fp01")).toBe(true);
    expect(c.every((x) => x.port.direction !== "in")).toBe(true);
    // FB-01 OUT 2 is already used by cn_1
    expect(c.some((x) => x.ref.portId === "ob_fb01:OUT 2")).toBe(false);
  });

  it("connects OUT → IN whichever end was picked first, with a matching cable", () => {
    const d = sampleDesign();
    const r = connect(d, { objectId: "ob_fp01", portId: "ob_fp01:HDMI 2" }, { objectId: "ob_mx01", portId: "ob_mx01:OUT 1" }, "cn_new", SAMPLE_PRODUCTS);
    if ("error" in r) throw new Error(r.error);
    expect(r.connection.from.objectId).toBe("ob_mx01");
    expect(r.connection.to.objectId).toBe("ob_fp01");
    expect(r.connection.cable.productId).toBe("prd_extron_hdmipro12");
    expect(validateDesign(r.design, lookup).filter((i) => i.refs.includes("cn_new") && i.severity === "error")).toEqual([]);
    expect(disconnect(r.design, "cn_new").connections).toHaveLength(d.connections.length);
  });

  it("refuses ports that are already connected", () => {
    const d = sampleDesign();
    const r = connect(d, { objectId: "ob_fb01", portId: "ob_fb01:OUT 2" }, { objectId: "ob_fp01", portId: "ob_fp01:HDMI 2" }, "x", SAMPLE_PRODUCTS);
    expect("error" in r).toBe(true);
  });

  it("moves one end of a cable to another port, keeping the cable", () => {
    const d = sampleDesign();
    const c = d.connections.find((x) => x.id === "cn_1")!;
    const pinned = { ...d, connections: d.connections.map((x) => (x.id === c.id ? { ...x, note: "keep", via: [{ x: 1, y: 1 }], cable: { ...x.cable, lengthM: 7 } } : x)) };
    const to = { objectId: "ob_fp01", portId: "ob_fp01:HDMI 2" };
    const r = moveConnectionEnd(pinned, c.id, c.to, to);
    if ("error" in r) throw new Error(r.error);
    const after = r.design.connections.find((x) => x.id === c.id)!;
    expect(after).toMatchObject({ from: c.from, to, note: "keep", cable: { ...c.cable, lengthM: 7 } });
    expect(after.via).toBeUndefined();
    expect(r.design.connections).toHaveLength(d.connections.length);
    // Dropped back where it was: nothing changes, not even a pinned path.
    expect(moveConnectionEnd(pinned, c.id, c.to, c.to)).toEqual({ design: pinned });
  });

  it("won't move a cable end to a used port or to the device at its other end", () => {
    const d = sampleDesign();
    const [a, b] = d.connections;
    expect("error" in moveConnectionEnd(d, a!.id, a!.to, b!.to)).toBe(true);
    expect("error" in moveConnectionEnd(d, a!.id, a!.to, a!.from)).toBe(true);
  });

  it("finds free rack runs and mounts a device in one", () => {
    const d = sampleDesign();
    const runs = freeRuns(d, "rk_01", lookup);
    expect(runs.reduce((s, r) => s + r.size, 0)).toBe(18 - 4);
    const amp = SAMPLE_PRODUCTS.find((p) => p.id === "prd_qsc_spa4100")!;
    const top = runs[runs.length - 1]!.topU;
    const { design, object } = addRackDevice(d, "rk_01", top, "amplifier", "ob_am01", amp, newId);
    expect(object.ref).toBe("AM-01");
    expect(object.ports).toHaveLength(6);
    expect(validateDesign(design, lookup).filter((i) => i.code.startsWith("rack_"))).toEqual([]);
    expect(freeRuns(design, "rk_01", lookup).reduce((s, r) => s + r.size, 0)).toBe(18 - 5);
  });

  it("moves a rack device to any span of free units, in the same rack or another", () => {
    const d = sampleDesign();
    const dev = d.objects.find((o) => o.placement.kind === "rack" && (lookup(o.productId ?? "")?.rackUnits ?? 1) === 2)!;
    const height = 2;
    const at = (x: typeof d) => x.objects.find((o) => o.id === dev.id)!.placement;
    // Down to the bottom of the rack: top at U2 puts it on U1-2.
    const moved = moveRackDevice(d, dev.id, "rk_01", 2, lookup);
    expect(at(moved)).toEqual({ kind: "rack", rackId: "rk_01", startU: 1 });
    expect(validateDesign(moved, lookup).filter((i) => i.code.startsWith("rack_"))).toEqual([]);
    // Not over another device, not past either end of the rack.
    const taken = d.objects.find((o) => o.id !== dev.id && o.placement.kind === "rack")!;
    const takenTop = (taken.placement as { startU: number }).startU;
    expect(moveRackDevice(d, dev.id, "rk_01", takenTop, lookup)).toBe(d);
    expect(moveRackDevice(d, dev.id, "rk_01", 1, lookup)).toBe(d);
    expect(moveRackDevice(d, dev.id, "rk_01", 19, lookup)).toBe(d);
    // Overlapping its own current units is fine: shift up or down by one.
    const start = (dev.placement as { startU: number }).startU;
    expect(rackSpanFree(d, "rk_01", start + height - 1, height, lookup, dev.id)).toBe(true);
    // Into another rack.
    const two = addRack(d, { id: "rk_02", name: "Credenza", sizeU: 6 });
    expect(at(moveRackDevice(two, dev.id, "rk_02", 6, lookup))).toEqual({ kind: "rack", rackId: "rk_02", startU: 5 });
    // A new 1U device fits on any single free unit.
    expect(rackSpanFree(d, "rk_01", 1, 1, lookup)).toBe(true);
    expect(rackSpanFree(d, "rk_01", takenTop, 1, lookup)).toBe(false);
  });

  it("splits a free unit into two bays that each take a half-width device", () => {
    const d = sampleDesign();
    const free = freeRuns(d, "rk_01", lookup).at(-1)!.bottomU; // a free unit low in the rack
    const split = splitRackUnit(d, "rk_01", free, lookup);
    expect(split.racks[0]!.splitUs).toEqual([free]);
    expect(freeRuns(split, "rk_01", lookup).some((r) => r.topU >= free && r.bottomU <= free)).toBe(false);
    // A unit that holds a device can't be split.
    const taken = (d.objects.find((o) => o.placement.kind === "rack")!.placement as { startU: number }).startU;
    expect(splitRackUnit(d, "rk_01", taken, lookup)).toBe(d);
    // One device per bay; full width doesn't fit on a split unit.
    expect(rackFreeBelow(split, "rk_01", free, lookup, "left")).toBe(1);
    expect(rackSpanFree(split, "rk_01", free, 1, lookup)).toBe(false);
    const a = addRackDevice(split, "rk_01", free, "network_switch", "ob_l", undefined, newId, "left");
    const b = addRackDevice(a.design, "rk_01", free, "network_switch", "ob_r", undefined, newId, "right");
    const slot = rackUsage(b.design, "rk_01", lookup).slots.find((s) => s.u === free)!;
    expect(slot).toMatchObject({ split: true, left: "ob_l", right: "ob_r" });
    expect(validateDesign(b.design, lookup).filter((i) => i.code.startsWith("rack_"))).toEqual([]);
    expect(rackSpanFree(b.design, "rk_01", free, 1, lookup, null, "left")).toBe(false);
    // Can't merge while a half is used; can once both are empty.
    expect(mergeRackUnit(b.design, "rk_01", free, lookup)).toBe(b.design);
    expect(mergeRackUnit(split, "rk_01", free, lookup).racks[0]!.splitUs).toEqual([]);
    // A half device moves to the other bay, or out to a whole unit (becoming full width).
    const one = a.design;
    expect(moveRackDevice(one, "ob_l", "rk_01", free, lookup, "right").objects.find((o) => o.id === "ob_l")!.placement).toEqual({ kind: "rack", rackId: "rk_01", startU: free, bay: "right" });
    const out = moveRackDevice(one, "ob_l", "rk_01", 18, lookup);
    expect(out.objects.find((o) => o.id === "ob_l")!.placement).toEqual({ kind: "rack", rackId: "rk_01", startU: 18 });
    // A half device on a whole unit is flagged.
    const bad = { ...one, racks: one.racks.map((r) => ({ ...r, splitUs: [] })) };
    expect(validateDesign(bad, lookup).some((i) => i.code === "rack_bay")).toBe(true);
  });

  it("removes objects and racks with their connections", () => {
    const d = sampleDesign();
    const noFp = removeObject(d, "ob_fp01");
    expect(noFp.connections.some((c) => c.from.objectId === "ob_fp01" || c.to.objectId === "ob_fp01")).toBe(false);
    const withRack = addRack(d, { id: "rk_02", name: "Credenza", sizeU: 6 });
    expect(withRack.racks.at(-1)!.ref).toBe("RK-02");
    const noRack = removeRack(d, "rk_01");
    expect(noRack.objects.some((o) => o.placement.kind === "rack")).toBe(false);
  });

  it("offers products in the object's categories first", () => {
    const { matches, others } = productsFor(SAMPLE_PRODUCTS, "flat_panel_display");
    expect(matches.map((p) => p.category)).toEqual(matches.map(() => "display"));
    expect(matches.length).toBeGreaterThanOrEqual(4);
    expect(others.some((p) => p.category === "cable")).toBe(false);
  });

  it("adds an object to an area with the next reference and the product's ports", () => {
    const d = sampleDesign();
    const area = d.areas[0]!;
    const display = SAMPLE_PRODUCTS.find((p) => p.category === "display")!;
    let n = 0;
    const { design, object } = addAreaObject(d, area.id, "flat_panel_display", "ob_new", display, () => `pt_${n++}`);
    expect(object.ref).toBe("FP-02");
    expect(object.placement).toEqual({ kind: "area", areaId: area.id });
    expect(object.mount).toBe("wall");
    expect(object.ports.length).toBe(display.ports.length);
    expect(design.objects).toHaveLength(d.objects.length + 1);
    expect(addAreaObject(d, area.id, "ptz_camera", "ob_x").object.ports).toEqual([]);
    const floor = d.areas.find((a) => a.kind === "floor")!;
    expect(addAreaObject(d, floor.id, "power_duplex", "ob_y").object.mount).toBe("floor");
  });

  it("drops new objects and areas with numbered default names", () => {
    const d = sampleDesign();
    const area = d.areas[0]!;
    const one = addAreaObject(d, area.id, "ptz_camera", "ob_a");
    const two = addAreaObject(one.design, area.id, "ptz_camera", "ob_b");
    expect(two.object.name).toMatch(/^PTZ camera \d+$/i);
    expect(two.object.name).not.toBe(one.object.name);
    const added = addMapArea(d, "wall", "ar_new");
    expect(added.area).toMatchObject({ id: "ar_new", kind: "wall", notes: "" });
    expect(added.area.name).toMatch(/^Wall \d+$/);
    expect(d.areas.map((a) => a.name.toLowerCase())).not.toContain(added.area.name.toLowerCase());
    expect(added.design.areas).toHaveLength(d.areas.length + 1);
  });

  it("names hand-added ports <ref>-<direction>-<n>", () => {
    const ports = [
      { id: "p1", name: "MX-01-IN-1", signal: "hdmi" as const, direction: "in" as const },
      { id: "p2", name: "HDMI Out", signal: "hdmi" as const, direction: "out" as const },
    ];
    expect(defaultPortName({ ref: "MX-01", ports }, "in")).toBe("MX-01-IN-2");
    expect(defaultPortName({ ref: "MX-01", ports }, "out")).toBe("MX-01-OUT-1");
    expect(defaultPortName({ ref: "MX-01", ports: [] }, "bidirectional")).toBe("MX-01-IO-1");
  });

  it("moves objects out of an area into the room and back", () => {
    const d = sampleDesign();
    const cam = d.objects.find((o) => o.ref === "CA-01")!;
    const out = moveObjectToArea(d, cam.id, null);
    const moved = out.objects.find((o) => o.id === cam.id)!;
    expect(moved.placement.kind).toBe("room");
    expect(locationName(out, moved)).toBe("Room (no area)");
    expect(validateDesign(out, productLookup(SAMPLE_PRODUCTS)).filter((i) => i.severity === "error")).toEqual([]);
    expect(generateBom(out, productLookup(SAMPLE_PRODUCTS)).lines.some((l) => l.location === "Room (no area)")).toBe(true);
    const floor = d.areas.find((a) => a.kind === "floor")!;
    const back = moveObjectToArea(out, cam.id, floor.id).objects.find((o) => o.id === cam.id)!;
    expect(back.placement).toMatchObject({ kind: "area", areaId: floor.id });
    expect(back.mount).toBe("floor");
    // Rack devices are left alone.
    const rackDev = d.objects.find((o) => o.placement.kind === "rack")!;
    expect(moveObjectToArea(d, rackDev.id, null)).toEqual(d);
  });

  it("removes an area and keeps its objects in the room", () => {
    const d = sampleDesign();
    const area = d.areas[0]!;
    const inside = d.objects.filter((o) => o.placement.kind === "area" && o.placement.areaId === area.id);
    const out = removeArea({ ...d, layout: { [area.id]: { x: 100, y: 200, w: 300, h: 200 }, [inside[0]!.id]: { x: 10, y: 40 } } }, area.id);
    expect(out.areas.some((a) => a.id === area.id)).toBe(false);
    expect(out.layout[area.id]).toBeUndefined();
    expect(out.layout[inside[0]!.id]).toEqual({ x: 110, y: 240 });
    for (const o of inside) expect(out.objects.find((x) => x.id === o.id)!.placement.kind).toBe("room");
  });
});
