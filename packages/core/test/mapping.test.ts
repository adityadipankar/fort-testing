import { describe, expect, it } from "vitest";
import {
  addAreaObject,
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
});
