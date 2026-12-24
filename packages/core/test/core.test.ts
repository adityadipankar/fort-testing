import { describe, expect, it } from "vitest";
import {
  RoomDesign,
  SAMPLE_PRODUCTS,
  assignProduct,
  bomToCsv,
  emptyDesign,
  formatMoney,
  generateBom,
  nextRef,
  productLookup,
  rackUsage,
  sampleDesign,
  validateDesign,
  type Product,
} from "../src";

const lookup = productLookup(SAMPLE_PRODUCTS);
const product = (id: string): Product => {
  const p = lookup(id);
  if (!p) throw new Error(id);
  return p;
};
let seq = 0;
const newId = () => `id_${++seq}`;

describe("model", () => {
  it("parses an empty design with defaults", () => {
    const d = emptyDesign();
    expect(d.schemaVersion).toBe(1);
    expect(d.objects).toEqual([]);
    expect(d.sketch.shapes).toEqual([]);
  });

  it("round-trips the sample design through JSON", () => {
    const d = sampleDesign();
    expect(RoomDesign.parse(JSON.parse(JSON.stringify(d)))).toEqual(d);
  });

  it("rejects unknown placement kinds", () => {
    const bad = { objects: [{ id: "x", ref: "X-01", name: "X", objectType: "dsp", placement: { kind: "shelf" } }] };
    expect(RoomDesign.safeParse(bad).success).toBe(false);
  });
});

describe("validateDesign", () => {
  it("only reports incomplete work on the sample", () => {
    const issues = validateDesign(sampleDesign(), lookup);
    expect(issues.filter((i) => i.severity === "error")).toEqual([]);
    expect(issues.map((i) => i.code).sort()).toEqual(["no_cable", "no_product", "unconnected", "unconnected"]);
  });

  it("flags direction, reuse, signal and missing references", () => {
    const d = sampleDesign();
    d.connections.push(
      // input → input
      { id: "bad1", from: { objectId: "ob_fp01", portId: "ob_fp01:HDMI 2" }, to: { objectId: "ob_fb01", portId: "ob_fb01:HDMI 1" }, cable: {}, note: "" },
      // reuses FP-01 HDMI 1 and joins speaker → hdmi
      { id: "bad2", from: { objectId: "ob_ds01", portId: "ob_ds01:OUT 2" }, to: { objectId: "ob_fp01", portId: "ob_fp01:HDMI 1" }, cable: {}, note: "" },
      { id: "bad3", from: { objectId: "ghost", portId: "p" }, to: { objectId: "ob_fp01", portId: "ob_fp01:HDMI 2" }, cable: {}, note: "" },
    );
    d.objects[0]!.placement = { kind: "area", areaId: "nowhere" };
    const codes = validateDesign(d, lookup).map((i) => i.code);
    expect(codes).toContain("direction");
    expect(codes).toContain("port_reused");
    expect(codes).toContain("signal_mismatch");
    expect(codes).toContain("missing_port");
    expect(codes).toContain("missing_area");
  });

  it("flags rack overlaps and overflow", () => {
    const d = sampleDesign();
    const mx = d.objects.find((o) => o.ref === "MX-01")!;
    mx.placement = { kind: "rack", rackId: "rk_01", startU: 16 }; // 2U at 16-17 overlaps DSP at 17
    const sw = d.objects.find((o) => o.ref === "SW-01")!;
    sw.placement = { kind: "rack", rackId: "rk_01", startU: 19 };
    const codes = validateDesign(d, lookup).map((i) => i.code);
    expect(codes).toContain("rack_overlap");
    expect(codes).toContain("rack_overflow");
  });

  it("warns when a product does not match the object type", () => {
    const d = sampleDesign();
    d.objects.find((o) => o.ref === "AP-01")!.productId = "prd_nec_p501";
    expect(validateDesign(d, lookup).map((i) => i.code)).toContain("category_mismatch");
  });
});

describe("ops", () => {
  it("generates the next free reference", () => {
    const d = sampleDesign();
    expect(nextRef(d, "FP")).toBe("FP-02");
    expect(nextRef(d, "ZZ")).toBe("ZZ-01");
  });

  it("assigns a product, moving cables to ports that fit and dropping the rest", () => {
    const d = sampleDesign();
    // Swap the floor box for a floor core. Its OUT 1 is power, not HDMI, so it is a new port and FB-01 OUT 2 → FP-01 is dropped.
    const { design, removedConnectionIds } = assignProduct(d, "ob_fb01", product("prd_legrand_2211"), newId);
    const fb = design.objects.find((o) => o.id === "ob_fb01")!;
    expect(fb.productId).toBe("prd_legrand_2211");
    expect(fb.ports.map((p) => p.name)).toEqual(["PWR 1", "OUT 1"]);
    expect(fb.ports.find((p) => p.name === "OUT 1")!.id).not.toBe("ob_fb01:OUT 1");
    expect(removedConnectionIds).toEqual(["cn_1"]);
    expect(design.connections.find((c) => c.id === "cn_1")).toBeUndefined();
  });

  it("computes rack usage", () => {
    const u = rackUsage(sampleDesign(), "rk_01", lookup);
    expect(u.usedU).toBe(4); // DSP 1U + matrix 2U + switch 1U
    expect(u.freeU).toBe(14);
    expect(u.slots[0]!.u).toBe(18);
    expect(u.slots.find((s) => s.u === 15)!.objectId).toBe("ob_mx01");
    expect(u.overlaps).toEqual([]);
  });
});

describe("generateBom", () => {
  const bom = generateBom(sampleDesign(), lookup);

  it("groups devices by product and location", () => {
    const speakers = bom.lines.find((l) => l.productId === "prd_bosch_lb0606")!;
    expect(speakers.location).toBe("Ceiling");
    expect(speakers.quantity).toBe(4);
    expect(speakers.total.amount).toBe(4 * 9500);
    expect(speakers.refs).toEqual(["SP-01"]);
    const rack = bom.lines.find((l) => l.productId === "prd_midatl_ptrk1426")!;
    expect(rack.location).toBe("RK-01 Main Rack");
  });

  it("sums per-metre cables, rounded up to 0.5 m", () => {
    const cat6 = bom.lines.find((l) => l.productId === "prd_belden_cat6a")!;
    expect(cat6.location).toBe("Cabling");
    expect(cat6.quantity).toBe(37); // 22 + 15
    const control = bom.lines.find((l) => l.productId === "prd_belden_9536")!;
    expect(control.quantity).toBe(18.5); // 18.2 → 18.5
    expect(control.total.amount).toBe(Math.round(450 * 18.5));
  });

  it("lists gaps instead of guessing", () => {
    expect(bom.gaps.map((g) => g.kind).sort()).toEqual(["connection_without_cable", "object_without_product"]);
  });

  it("orders lines by area, then racks, then cabling, and totals them", () => {
    const locations = [...new Set(bom.lines.map((l) => l.location))];
    expect(locations).toEqual(["North Wall", "Floor", "Ceiling", "RK-01 Main Rack", "Cabling"]);
    const sum = bom.lines.reduce((s, l) => s + l.total.amount, 0);
    expect(bom.grandTotal).toEqual({ amount: sum, currency: "USD" });
    expect(formatMoney({ amount: 2998000, currency: "USD" })).toBe("$29,980.00");
  });

  it("exports CSV with a total row", () => {
    const csv = bomToCsv(bom);
    const rows = csv.trim().split("\n");
    expect(rows[0]).toMatch(/^Product,Brand,Model,Location,Qty/);
    expect(rows).toHaveLength(bom.lines.length + 2);
    expect(csv).toContain(",Biamp,"); // plain values unquoted
    expect(rows.at(-1)).toMatch(/^Grand total,/);
  });

  it("returns no grand total when currencies are mixed", () => {
    const eur = SAMPLE_PRODUCTS.map((p) =>
      p.id === "prd_nec_p501" ? { ...p, unitPrice: { amount: 1, currency: "EUR" } } : p,
    );
    const mixed = generateBom(sampleDesign(), productLookup(eur));
    expect(mixed.grandTotal).toBeNull();
    expect(mixed.currencies.sort()).toEqual(["EUR", "USD"]);
  });
});

describe("survey and options", () => {
  it("strips the engineering layer for a survey", async () => {
    const { surveyOnly } = await import("../src");
    const s = surveyOnly(sampleDesign());
    expect(s.racks).toEqual([]);
    expect(s.connections).toEqual([]);
    expect(s.objects.every((o) => !o.productId && o.ports.length === 0)).toBe(true);
    expect(s.objects.some((o) => o.placement.kind === "rack")).toBe(false);
    expect(s.objects.map((o) => o.ref)).toContain("FP-01");
    expect(validateDesign(s, lookup).filter((i) => i.severity === "error")).toEqual([]);
  });

  it("starts a flowmap from the survey: devices with default ports, grouped by area, plus an empty rack", async () => {
    const { deriveOptionDesign, surveyOnly, defaultItemType, ITEM_TYPES, generateBom, productLookup } = await import("../src");
    const survey = surveyOnly(sampleDesign());
    let n = 0;
    const option = deriveOptionDesign(survey, (p) => `${p}_${++n}`);

    // Everything the survey holds is kept, by id, in the same areas.
    expect(option.sketch).toEqual(survey.sketch);
    expect(option.areas).toEqual(survey.areas);
    expect(option.objects.map((o) => [o.id, o.ref, o.placement])).toEqual(survey.objects.map((o) => [o.id, o.ref, o.placement]));

    // Each object with a known kind is now a device of its default item type, with that type's ports.
    for (const o of option.objects) {
      const type = defaultItemType(o);
      if (!type) continue;
      expect(o.productId).toBe(type.id);
      expect(option.products[type.id]).toEqual(type);
      expect(o.ports.map((p) => [p.name, p.signal, p.direction])).toEqual(type.ports.map((p) => [p.name, p.signal, p.direction]));
      expect(new Set(o.ports.map((p) => p.id)).size).toBe(o.ports.length);
    }
    expect(option.objects.filter((o) => o.ports.length > 0).length).toBeGreaterThan(0);

    // An empty rack to connect back to; nothing is connected yet.
    expect(option.racks).toHaveLength(1);
    expect(option.racks[0]).toMatchObject({ ref: "RK-01", sizeU: 24, productId: "type_rack_24u_floor" });
    expect(option.objects.some((o) => o.placement.kind === "rack")).toBe(false);
    expect(option.connections).toEqual([]);
    expect(validateDesign(option, lookup).filter((i) => i.severity === "error")).toEqual([]);
    expect(generateBom(option, productLookup(ITEM_TYPES)).lines.length).toBeGreaterThan(0);

    // An independent copy: editing the flowmap leaves the survey alone.
    option.objects[0]!.name = "Changed";
    expect(survey.objects[0]!.name).not.toBe("Changed");
  });

  it("names generic survey markers by what the surveyor called them, and keeps ports and racks already there", async () => {
    const { deriveOptionDesign, defaultItemType, RoomDesign } = await import("../src");
    expect(defaultItemType({ objectType: "wall_object", name: "Projector 2" })?.id).toBe("type_projector_5k");
    expect(defaultItemType({ objectType: "ceiling_object", name: "video bar" })?.id).toBe("type_video_bar");
    expect(defaultItemType({ objectType: "floor_object", name: "Lectern" })?.id).toBe("type_lectern");
    expect(defaultItemType({ objectType: "wall_object", name: "Speaker 3" })).toBeUndefined(); // several kinds fit: engineering picks
    expect(defaultItemType({ objectType: "wall_object", name: "Wall object 1" })).toBeUndefined();
    expect(defaultItemType({ objectType: "power_clock", name: "Clock outlet 1" })).toBeUndefined();

    const survey = RoomDesign.parse({
      areas: [{ id: "a1", name: "Wall 1", kind: "wall" }],
      objects: [
        { id: "o1", ref: "WO-01", name: "Wall object 1", objectType: "wall_object", placement: { kind: "area", areaId: "a1" } },
        { id: "o2", ref: "FP-01", name: "Display", objectType: "flat_panel_display", placement: { kind: "area", areaId: "a1" },
          ports: [{ id: "p1", name: "HDMI", signal: "hdmi", direction: "in" }] },
        { id: "o3", ref: "FP-02", name: "Display 2", objectType: "flat_panel_display", placement: { kind: "area", areaId: "a1" } },
        { id: "o4", ref: "FP-03", name: "Display 3", objectType: "flat_panel_display", placement: { kind: "area", areaId: "a1" } },
      ],
      racks: [{ id: "r1", ref: "RK-01", name: "Existing", sizeU: 12 }],
    });
    const option = deriveOptionDesign(survey);
    const [o1, o2, o3, o4] = option.objects;
    expect(o1!.ports).toEqual([]);
    expect(o1!.productId).toBeUndefined();
    expect(o2!.ports).toEqual(survey.objects[1]!.ports);
    // Same kind, one shared product; port ids are their own.
    expect(o3!.productId).toBe("type_display_65");
    expect(o4!.productId).toBe("type_display_65");
    expect(Object.keys(option.products)).toEqual(["type_display_65"]);
    expect(option.racks).toEqual(survey.racks);
  });

  it("enforces workflow transitions", async () => {
    const { canTransition, OPTION_TRANSITIONS, SURVEY_TRANSITIONS } = await import("../src");
    expect(canTransition(SURVEY_TRANSITIONS, "surveying", "submitted")).toBe(true);
    expect(canTransition(OPTION_TRANSITIONS, "mapping", "approved")).toBe(false);
    expect(canTransition(OPTION_TRANSITIONS, "bom_review", "approved")).toBe(true);
  });
});
