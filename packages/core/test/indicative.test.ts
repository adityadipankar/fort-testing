import { describe, expect, it } from "vitest";
import {
  BASE_TIER, Product, RoomDesign, addQuoteLine, dependsOnLine, editQuoteLine, generateBom, getObjectType, hasEstimates, indicativeDesign, quoteLines, rankedPicks,
  removeQuoteLine, resolvePricing, tierResults, validateDesign, type RoomType,
} from "../src";

let n = 0;
const newId = (p: string) => `${p}_${++n}`;
const pricing = resolvePricing({ currency: "USD" });

/** A surveyed room: how many of each object type, spread over a wall, a ceiling and a table. */
function survey(objects: Record<string, number>, over: Partial<RoomDesign> = {}): RoomDesign {
  const areas = [
    { id: "wall", name: "North wall", kind: "wall" },
    { id: "ceiling", name: "Ceiling", kind: "ceiling" },
    { id: "table", name: "Table", kind: "table" },
    { id: "floor", name: "Floor", kind: "floor", shapeId: "sh", notes: "Scanned: 48 m², ceiling 3.00 m." },
  ];
  const list = Object.entries(objects).flatMap(([type, count]) =>
    Array.from({ length: count }, (_, i) => {
      const t = getObjectType(type)!;
      const areaId = t.defaultMount === "rack" ? "floor" : t.defaultMount;
      return { id: `${type}${i}`, ref: `${t.refPrefix}-0${i + 1}`, name: `${t.label} ${i + 1}`, objectType: type, mount: t.defaultMount, placement: { kind: "area", areaId, position: { x: 1000 * i, y: 500 } } };
    }),
  );
  return RoomDesign.parse({ sketch: { shapes: [{ id: "sh", kind: "rectangle", closed: true, points: [{ x: 0, y: 0 }, { x: 8000, y: 6000 }] }], fixtures: [], annotations: [] }, areas, objects: list, ...over });
}
const make = (s: RoomDesign, o: { roomType?: RoomType; library?: Product[]; pricing?: typeof pricing } = {}) =>
  indicativeDesign({ survey: s, roomType: o.roomType ?? "meeting", library: o.library ?? [], pricing: o.pricing ?? pricing, newId });

const MEETING = { flat_panel_display: 2, ptz_camera: 1, ceiling_mic_array: 2, ceiling_speaker: 6, table_box: 1, control_panel: 1, wireless_ap: 1 };
const names = (d: RoomDesign) => d.objects.map((o) => o.name);
const path = (d: RoomDesign, from: string, to: string) => {
  const kind = (id: string) => d.products[d.objects.find((o) => o.id === id)!.productId!]!.id;
  return d.connections.filter((c) => kind(c.from.objectId) === from && kind(c.to.objectId) === to).length;
};
const errors = (d: RoomDesign) => validateDesign(d, () => undefined).filter((i) => i.severity === "error").map((i) => i.message);

describe("an indicative flowmap from a sketch", () => {
  it("wires a meeting room back to a rack it adds", () => {
    const s = survey(MEETING);
    const { design: d, drawn } = make(s);
    expect(drawn).toBe(true);
    expect(errors(d)).toEqual([]);
    expect(names(d).filter((x) => x.endsWith("(assumed)"))).toEqual([
      "Video conferencing PC (assumed)", "Audio processor (assumed)", "Network switch (assumed)", "Rack power strip (assumed)",
    ]);
    // Each screen has its own output, the table's laptop input goes into the call, and the camera and sound go in by USB.
    expect(path(d, "type_video_conference_codec", "type_display_65")).toBe(2);
    expect(path(d, "type_table_box", "type_video_conference_codec")).toBe(1);
    expect(path(d, "type_ptz_camera_hdmi", "type_video_conference_codec")).toBe(1);
    expect(path(d, "type_dsp_amp", "type_video_conference_codec")).toBe(1);
    // Six speakers on one channel, one after the other.
    expect(path(d, "type_dsp_amp", "type_ceiling_speaker_6")).toBe(1);
    expect(path(d, "type_ceiling_speaker_6", "type_ceiling_speaker_6")).toBe(5);
    // Every assumed device has a slot in a rack.
    expect(d.objects.filter((o) => o.name.endsWith("(assumed)")).every((o) => o.placement.kind === "rack")).toBe(true);
    // Every cable has a product and a length, and the survey itself is untouched.
    expect(d.connections.every((c) => c.cable.productId && c.cable.lengthM! > 0)).toBe(true);
    expect(s.connections).toEqual([]);
  });

  it("uses what was surveyed before adding anything", () => {
    const { design: d } = make(survey({ flat_panel_display: 1, ceiling_speaker: 4, ceiling_mic_array: 1, dsp: 1, amplifier: 1, network_switch: 1 }));
    expect(names(d).filter((x) => x.endsWith("(assumed)"))).toEqual(["Video conferencing PC (assumed)", "Rack power strip (assumed)"]);
    expect(path(d, "type_dsp_small", "type_amplifier_4ch")).toBe(1);
    expect(path(d, "type_amplifier_4ch", "type_ceiling_speaker_6")).toBe(1);
    expect(errors(d)).toEqual([]);
  });

  it("copes with any mix of devices", () => {
    const types = Object.keys({ ...MEETING, projector: 1, projection_screen: 1, floor_box: 1, floor_core: 1, wall_plate: 1, table_mic: 1, power_quad: 1, power_clock: 1, wall_object: 1, matrix_switcher: 1, control_processor: 1, network_switch: 1, amplifier: 1, dsp: 1 });
    let seed = 7;
    const rnd = (k: number) => (seed = (seed * 1103515245 + 12345) % 2147483648) % k;
    for (let i = 0; i < 150; i++) {
      const mix = Object.fromEntries(types.filter(() => rnd(3) === 0).map((t) => [t, 1 + rnd(9)]));
      for (const roomType of ["meeting", "auditorium"] as const) {
        const { design } = make(survey(mix), { roomType });
        expect({ mix, errors: errors(design) }).toEqual({ mix, errors: [] });
        const ends = design.connections.flatMap((c) => [c.from.portId, c.to.portId]);
        expect(new Set(ends).size).toBe(ends.length);
      }
    }
  });

  it("says nothing about an empty sketch", () => {
    const { design: d } = make(survey({}));
    expect([d.objects, d.racks, d.connections]).toEqual([[], [], []]);
    expect(d.bomExtras ?? []).toEqual([]);
  });

  it("lists the cables instead of drawing them for other rooms", () => {
    const { design: d, drawn } = make(survey(MEETING), { roomType: "auditorium" });
    expect(drawn).toBe(false);
    expect(d.connections).toEqual([]);
    expect(d.bomExtras!.filter((x) => x.category === "cable").length).toBeGreaterThan(2);
    expect(d.bomExtras!.every((x) => x.notes === "Estimate")).toBe(true);
  });
});

describe("its prices", () => {
  it("fills in rough prices, marked as estimates, in the team's currency", () => {
    const usd = make(survey({ flat_panel_display: 1 })).design;
    expect(usd.products.type_display_65).toMatchObject({ unitPrice: { amount: 170000, currency: "USD" }, priceBasis: "estimate", brand: "" });
    expect(hasEstimates(usd)).toBe(true);
    // No rate entered: our rough one. With a rate: the team's.
    const inr = make(survey(MEETING), { pricing: resolvePricing({ currency: "INR" }) }).design;
    const bom = generateBom(inr, () => undefined, resolvePricing({ currency: "INR" }));
    expect(bom.currencies).toEqual(["INR"]);
    expect(bom.gaps).toEqual([]);
    expect(make(survey({ flat_panel_display: 1 }), { pricing: resolvePricing({ currency: "EUR", exchangeRates: { USD: 0.5 } }) }).design.products.type_display_65!.unitPrice).toEqual({ amount: 85000, currency: "EUR" });
  });

  it("asks for a price for a marker nobody named", () => {
    const { design: d } = make(survey({ wall_object: 2 }));
    const line = quoteLines(d, BASE_TIER, pricing).lines[0]!;
    expect(line).toMatchObject({ name: "Wall object", quantity: 2, unpriced: true, estimated: false });
  });

  it("adds installation as a share until the team has a labour rate and hours", () => {
    const { design: d } = make(survey({ flat_panel_display: 1 }));
    // 40% of a 1,700 screen; the cables and nothing else.
    expect(d.bomExtras).toMatchObject([{ id: "est_install", name: "Installation", unitPrice: { amount: 68000 } }]);
    const rated = resolvePricing({ currency: "USD", labourRates: [{ id: "i", name: "Installation", rate: 9500 }] });
    const tv = item("tv", { labourHours: 2 });
    const r = make(survey({ flat_panel_display: 1 }), { library: [tv], pricing: rated }).design;
    expect(r.bomExtras ?? []).toEqual([]);
    expect(quoteLines(r, BASE_TIER, rated).lines.find((l) => l.kind === "labour")).toMatchObject({ quantity: 2, total: { amount: 19000 } });
    // Without a rate the hours can't be charged, so the share covers it.
    expect(quoteLines(make(survey({ flat_panel_display: 1 }), { library: [tv] }).design, BASE_TIER, pricing).lines.map((l) => l.kind)).toEqual(["device", "extra"]);
  });
});

const PORTS = [{ name: "HDMI 1", signal: "hdmi", direction: "in" }, { name: "HDMI 2", signal: "hdmi", direction: "in" }, { name: "LAN", signal: "ethernet", direction: "bidirectional" }, { name: "Power", signal: "power", direction: "in" }];
function item(id: string, over: Record<string, unknown> = {}): Product {
  return Product.parse({ id, brand: "Sony", model: id.toUpperCase(), name: '65" display', category: "display", itemType: "type_display_65", unitPrice: { amount: 200000, currency: "USD" }, ports: PORTS, ...over });
}

describe("products from the library", () => {
  it("follows the team's order in each tier, then the cheapest", () => {
    const lib = [
      item("a", { tierIds: ["standard"], unitPrice: { amount: 100, currency: "USD" } }),
      item("b", { tierIds: ["standard"], tierRanks: { ["standard"]: 1 } }),
      item("c", { tierIds: ["standard"], tierRanks: { ["standard"]: 0 } }),
      item("gone", { tierIds: ["standard"], tierRanks: { ["standard"]: 0 }, discontinued: true }),
      item("free", { tierIds: ["standard"], tierRanks: { ["standard"]: 0 }, unitPrice: { amount: 0, currency: "USD" } }),
      item("d", { tierIds: ["standard"], unitPrice: { amount: 50, currency: "USD" } }),
    ];
    expect(rankedPicks(lib, "standard").map((p) => p.id)).toEqual(["c", "b", "d", "a"]);
    const { design: d } = make(survey(MEETING), { library: lib });
    expect(new Set(d.objects.filter((o) => o.objectType === "flat_panel_display").map((o) => o.productId))).toEqual(new Set(["c"]));
    expect(d.products.c).not.toHaveProperty("tierRanks");
    expect(d.products.c).not.toHaveProperty("tierIds");
    expect(errors(d)).toEqual([]);
  });

  it("moves on when the first choice lacks a connection the room needs", () => {
    const lib = [item("no-hdmi", { tierIds: ["standard"], tierRanks: { ["standard"]: 0 }, ports: [PORTS[2], PORTS[3]] }), item("ok", { tierIds: ["standard"], tierRanks: { ["standard"]: 1 } })];
    expect(make(survey(MEETING), { library: lib }).design.products).toHaveProperty("ok");
    // The only one there is still beats a guess.
    expect(make(survey(MEETING), { library: [lib[0]!] }).design.products).toHaveProperty("no-hdmi");
  });

  it("prices every tier the library has a pick for, and leaves one that doesn't fit out", () => {
    const lib = [item("std", { tierIds: ["standard"] }), item("lux", { tierIds: ["premium"], unitPrice: { amount: 500000, currency: "USD" } }), item("cheap", { tierIds: ["essential"], ports: [PORTS[3]] })];
    const { design: d } = make(survey(MEETING), { library: lib });
    const results = tierResults(d, () => undefined, pricing);
    expect(results.map((r) => r.tier.id)).toEqual(["standard", "premium"]);
    expect(results[1]!.bom.subtotal!.amount - results[0]!.bom.subtotal!.amount).toBe(600000);
    expect(results.flatMap((r) => r.problems)).toEqual([]);
  });

  it("has one total and no brands without a library", () => {
    const { design: d } = make(survey(MEETING));
    expect(tierResults(d, () => undefined, pricing)).toHaveLength(1);
    expect(Object.values(d.products).every((p) => !p.brand && !p.model)).toBe(true);
  });
});

describe("the list checked before sending", () => {
  const list = (d: RoomDesign, tier = BASE_TIER) => quoteLines(d, tier, pricing);
  const line = (d: RoomDesign, name: RegExp, tier?: string) => list(d, tier).lines.find((l) => name.test(l.name))!;

  it("keeps a typed price and drops the estimate mark", () => {
    const d = make(survey(MEETING)).design;
    const before = line(d, /65"/);
    expect(before).toMatchObject({ quantity: 2, estimated: true });
    const next = editQuoteLine(d, before, { brand: "Samsung", model: "QM65", unitPrice: { amount: 150000, currency: "USD" } }, pricing);
    expect(line(next, /65"/)).toMatchObject({ brand: "Samsung", model: "QM65", estimated: false, total: { amount: 300000 } });
    // Installation follows the equipment until someone types over it.
    expect(line(next, /Installation/).total.amount).toBeLessThan(line(d, /Installation/).total.amount);
    const own = editQuoteLine(next, line(next, /Installation/), { unitPrice: { amount: 123400, currency: "USD" } }, pricing);
    expect(line(removeQuoteLine(own, line(own, /65"/), pricing), /Installation/)).toMatchObject({ estimated: false, total: { amount: 123400 } });
  });

  it("changes how many there are, on the flowmap too", () => {
    const d = make(survey(MEETING)).design;
    const fewer = editQuoteLine(d, line(d, /ceiling speaker/i), { quantity: 4 }, pricing);
    expect(line(fewer, /ceiling speaker/i).quantity).toBe(4);
    expect(fewer.objects.filter((o) => o.objectType === "ceiling_speaker")).toHaveLength(4);
    expect(errors(fewer)).toEqual([]);
    const more = editQuoteLine(fewer, line(fewer, /ceiling speaker/i), { quantity: 9 }, pricing);
    expect(line(more, /ceiling speaker/i).quantity).toBe(9);
    const cable = list(d).lines.find((l) => l.kind === "cable" && l.canCount)!;
    expect(list(editQuoteLine(d, cable, { quantity: 100 }, pricing)).lines.find((l) => l.key === cable.key)!.quantity).toBe(100);
  });

  it("says what depends on a line before it goes", () => {
    const d = make(survey(MEETING)).design;
    expect(dependsOnLine(d, line(d, /DSP/)).join()).toMatch(/6 × .*ceiling speaker/i);
    expect(dependsOnLine(d, line(d, /65"/))).toEqual([]);
    const without = removeQuoteLine(d, line(d, /DSP/), pricing);
    expect(line(without, /DSP/)).toBeUndefined();
    expect(errors(without)).toEqual([]);
  });

  it("takes off any line, and adds one", () => {
    const d = make(survey(MEETING)).design;
    for (const l of list(d).lines) expect(list(removeQuoteLine(d, l, pricing)).lines.some((x) => x.key === l.key)).toBe(false);
    const plus = addQuoteLine(d, { id: "x1", name: "Shipping", quantity: 1, unitPrice: { amount: 25000, currency: "USD" } });
    expect(list(plus).total!.amount - list(d).total!.amount).toBe(25000);
  });

  it("edits one tier's product without touching the others", () => {
    const lib = [item("std", { tierIds: ["standard"] }), item("lux", { tierIds: ["premium"] })];
    const d = make(survey(MEETING), { library: lib }).design;
    const next = editQuoteLine(d, line(d, /65"/, "premium"), { unitPrice: { amount: 1, currency: "USD" } }, pricing);
    expect(line(next, /65"/, "premium").unitPrice.amount).toBe(1);
    expect(line(next, /65"/).unitPrice.amount).toBe(200000);
    const two = editQuoteLine(d, line(d, /65"/, "premium"), { quantity: 1 }, pricing);
    expect(line(two, /65"/).quantity).toBe(1);
  });
});

describe("what we worked out", () => {
  it("says so on its line until someone edits it", () => {
    const d = make(survey(MEETING)).design;
    const list = quoteLines(d, BASE_TIER, pricing).lines;
    expect(list.filter((l) => l.assumed).map((l) => l.name)).toContain("DSP with built-in 4-channel amplifier");
    expect(list.filter((l) => l.kind === "cable").every((l) => l.estimated)).toBe(true);
    const dsp = list.find((l) => /DSP/.test(l.name))!;
    const next = editQuoteLine(d, dsp, { brand: "Biamp", model: "TesiraFORTÉ" }, pricing);
    expect(quoteLines(next, BASE_TIER, pricing).lines.find((l) => l.brand === "Biamp")).toMatchObject({ assumed: false });
    expect(next.objects.find((o) => o.id === dsp.sourceIds[0])!.name).toBe("Audio processor");
  });
});
