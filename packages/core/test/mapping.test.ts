import { describe, expect, it } from "vitest";
import {
  addAreaObject,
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
  freeRuns,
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
