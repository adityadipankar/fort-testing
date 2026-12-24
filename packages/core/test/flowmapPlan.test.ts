import { describe, expect, it } from "vitest";
import { FlowmapPlan, ITEM_TYPES, Product, RoomDesign, cableTypeList, deviceTypeList, emptyDesign, flowmapFromPlan, starterTemplateContent, surveyOnly, validateDesign, type RoomDesign as Design } from "../src";

let n = 0;
const newId = (p: string) => `${p}_${++n}`;
type Input = Parameters<typeof FlowmapPlan.parse>[0];
const build = (plan: unknown, survey: Design = emptyDesign(), library: Product[] = []) => flowmapFromPlan(FlowmapPlan.parse(plan as Input), { survey, library, newId });
const made = (...a: Parameters<typeof build>) => {
  const r = build(...a);
  if (!r.ok) throw new Error(r.problems.join("\n"));
  return r.flowmap;
};
const problems = (...a: Parameters<typeof build>) => {
  const r = build(...a);
  return r.ok ? [] : r.problems;
};

const ROOM = {
  areas: [{ name: "Front wall", kind: "wall" }, { name: "Ceiling", kind: "ceiling" }, { name: "Table", kind: "table" }],
  racks: [{ name: "Main rack", location: "Closet" }],
  devices: [
    { key: "display", type: "display_85", brand: "Samsung", model: "QM85C", area: "front wall" },
    { key: "mic", type: "ceiling_mic_array", area: "Ceiling" },
    { key: "codec", type: "room_pc", rack: "Main rack", name: "Room PC" },
    { key: "switch", type: "poe_switch_24", rack: "Main rack" },
    { key: "panel", type: "touch_panel_10", area: "Table" },
  ],
  cables: [
    { from_device: "display", from_port: "HDMI IN", to_device: "codec", to_port: "HDMI OUT", length_m: 12 },
    { from_device: "panel", from_port: "PoE", to_device: "switch", to_port: "Port", length_m: 15 },
    { from_device: "codec", from_port: "LAN", to_device: "switch", to_port: "Port" },
  ],
};
const has85 = ITEM_TYPES.some((t) => t.id === "type_display_85");
const plan = (over: object = {}) => ({ ...ROOM, devices: ROOM.devices.map((d) => (d.type === "display_85" && !has85 ? { ...d, type: "display_86" } : d)), ...over });

describe("a flowmap from a plan", () => {
  it("places devices, runs cables output to input, feeds power and fills the rack", () => {
    const { design: d, refs, addedForPower } = made(plan());
    expect(RoomDesign.parse(d)).toEqual(d);
    expect(refs.map((r) => r.key)).toEqual(ROOM.devices.map((x) => x.key));
    const by = (key: string) => d.objects.find((o) => o.ref === refs.find((r) => r.key === key)!.ref)!;
    expect(by("display").ref).toBe("FP-01");
    expect(d.products[by("display").productId!]).toMatchObject({ brand: "Samsung", model: "QM85C", itemType: expect.stringMatching(/^type_display_8/) });

    const hdmi = d.connections[0]!;
    expect(hdmi.from.objectId).toBe(by("codec").id);
    expect(hdmi.to.objectId).toBe(by("display").id);
    expect(hdmi.cable).toEqual({ productId: "type_cbl_hdmi_aoc", lengthM: 12 });
    // Two "Port" cables landed on two ports.
    expect(new Set(d.connections.flatMap((c) => [c.from.portId, c.to.portId])).size).toBe(d.connections.length * 2);

    expect(d.racks).toMatchObject([{ name: "Main rack", sizeU: 6, location: "Closet" }]);
    expect(addedForPower).toHaveLength(2);
    const issues = validateDesign(d, () => undefined);
    expect(issues.filter((i) => i.severity === "error")).toEqual([]);
    expect(issues.filter((i) => i.code === "unpowered")).toEqual([]);
    expect(made(plan({ add_power: false })).addedForPower).toEqual([]);
  });

  it("lists every problem at once, and what would work instead", () => {
    const text = problems(plan({ devices: [...plan().devices, { key: "x", type: "hologram" }, { key: "mic", type: "display_65" }, { key: "y", type: "display_65", area: "Balcony" }, { key: "z", type: "display_65", rack: "Side rack" }] })).join("\n");
    expect(text).toContain('no device type or catalog item "hologram"');
    expect(text).toContain('Device "mic": the key is used by more than one device');
    expect(text).toMatch(/no area "Balcony".*Front wall, Ceiling, Table/);
    expect(text).toMatch(/no rack "Side rack".*Main rack/);

    const cables = (list: object[]) => problems(plan({ cables: list }));
    const c = (from_device: string, from_port: string, to_device: string, to_port: string, more = {}) => ({ from_device, from_port, to_device, to_port, ...more });
    expect(cables([c("ghost", "LAN", "switch", "Port")])[0]).toContain('no device "ghost"');
    expect(cables([c("display", "SCART", "codec", "HDMI OUT")])[0]).toMatch(/no port "SCART".*Free ports: HDMI IN 1-/);
    expect(cables([c("display", "HDMI IN 1", "codec", "HDMI OUT 1"), c("display", "HDMI IN 1", "codec", "HDMI OUT 2")])[0]).toContain('no free port "HDMI IN 1"');
    expect(cables([c("codec", "HDMI OUT", "switch", "Port")])[0]).toContain("can't connect");
    expect(cables([c("codec", "HDMI OUT 1", "codec", "HDMI OUT 2")])[0]).toContain("both ports are outputs");
    expect(cables([c("codec", "LAN", "switch", "Port", { cable_type: "string" })])[0]).toMatch(/no cable type "string".*hdmi/);
  });

  it("adds no rack unless the plan or the sketch has one", () => {
    const { design: d } = made({ devices: [{ key: "tv", type: "display_65" }] });
    expect(d.racks).toEqual([]);
    expect(Object.values(d.products).filter((p) => p.category === "rack")).toEqual([]);
    expect(problems({ devices: [{ key: "sw", type: "poe_switch_24", rack: "Rack 1" }] })[0]).toContain('no rack "Rack 1"');
    const survey = RoomDesign.parse({ ...emptyDesign(), racks: [{ id: "rk_s", ref: "RK-01", name: "Closet rack", sizeU: 12, location: "", splitUs: [] }] });
    expect(made({ devices: [{ key: "tv", type: "display_65" }] }, survey).design.racks).toMatchObject([{ id: "rk_s", name: "Closet rack" }]);
  });

  it("names a type with its own ports without the detail those ports replace", () => {
    const ports = [{ name: "MIC LINK", signal: "poe", direction: "in" }];
    const names = (devices: object[]) => made({ devices, add_power: false }).design;
    const nameOf = (d: Design) => d.products[d.objects[0]!.productId!]!.name;
    expect(nameOf(names([{ key: "m", type: "table_mic_array", ports }]))).toBe("Table microphone array");
    expect(nameOf(names([{ key: "m", type: "table_mic_array" }]))).toBe("Table microphone array, Dante");
    expect(nameOf(names([{ key: "b", type: "video_bar", ports }]))).toBe("All-in-one video bar (camera, mics, speakers)");
  });

  it("keeps rack units it was given, and says when something doesn't fit", () => {
    const rack = (devices: object[], size_u?: number) => ({ racks: [{ name: "R", size_u }], devices, add_power: false });
    const two = made(rack([{ key: "a", type: "amplifier_8ch", rack: "R", rack_unit: 3 }, { key: "b", type: "poe_switch_24", rack: "R" }], 12)).design;
    expect(two.objects.map((o) => (o.placement as { startU: number }).startU)).toEqual([3, 12]);
    expect(problems(rack([{ key: "a", type: "amplifier_8ch", rack: "R", rack_unit: 3 }, { key: "b", type: "poe_switch_24", rack: "R", rack_unit: 4 }], 12))[0]).toMatch(/doesn't fit at U4.*is there/);
    expect(problems(rack([{ key: "a", type: "amplifier_8ch", rack: "R" }, { key: "b", type: "amplifier_8ch", rack: "R" }], 3))[0]).toContain("are full");
  });

  it("starts from the sketch: keeps what was surveyed, and adds to it by reference", () => {
    const survey = surveyOnly(RoomDesign.parse(starterTemplateContent("starter:huddle-room", newId)?.flowmaps[0]!.design ?? emptyDesign()));
    expect(survey.objects.length).toBeGreaterThan(1);
    const [first, second] = survey.objects;
    const area = survey.areas[0]!;
    const { design: d, refs } = made({ areas: [{ name: area.name.toUpperCase(), kind: area.kind }], devices: [{ key: "one", sketch_ref: first!.ref, brand: "Acme", model: "One" }] }, survey);
    expect(d.sketch).toEqual(survey.sketch);
    expect(d.areas.length).toBe(survey.areas.length);
    expect(survey.objects.every((o) => d.objects.some((x) => x.id === o.id && x.ref === o.ref))).toBe(true);
    expect(refs).toEqual([{ key: "one", ref: first!.ref }]);
    const one = d.objects.find((o) => o.id === first!.id)!;
    expect(one.placement).toEqual(first!.placement);
    expect(d.products[one.productId!]).toMatchObject({ brand: "Acme", model: "One" });
    expect(problems({ devices: [{ key: "a", sketch_ref: "ZZ-99" }] }, survey)[0]).toContain(second!.ref);
    expect(problems({ devices: [{ key: first!.ref, type: "display_65" }] }, survey)[0]).toContain("Set sketch_ref");
  });

  it("uses the team's own products and cables, and a device's own ports", () => {
    const lib = [
      Product.parse({ id: "lib_1", name: "Bar", brand: "Neat", model: "Bar Pro", category: "camera", ports: [{ name: "HDMI OUT", signal: "hdmi", direction: "out" }], unitPrice: { amount: 100, currency: "USD" } }),
      Product.parse({ id: "lib_c", name: "Our HDMI", category: "cable", cableSignal: "hdmi" }),
    ];
    const { design: d } = made(
      {
        devices: [{ key: "bar", type: "lib_1" }, { key: "tv", type: "display_65", ports: [{ name: "ARC", signal: "hdmi", direction: "in" }] }],
        cables: [{ from_device: "bar", from_port: "HDMI OUT", to_device: "tv", to_port: "ARC", cable_type: "lib_c" }],
      },
      emptyDesign(),
      lib,
    );
    expect(d.products[d.objects[0]!.productId!]).toMatchObject({ brand: "Neat", unitPrice: { amount: 100 } });
    expect(d.products[d.connections[0]!.cable.productId!]!.name).toBe("Our HDMI");
    expect(d.products.lib_1).toBeUndefined();
    expect(d.objects[1]!.ports.map((p) => p.name)).toEqual(["ARC"]);
    expect(problems({ devices: [{ key: "c", type: "lib_c" }] }, emptyDesign(), lib)[0]).toContain("not a device");
  });
});

it("lists types with folded port names, all of which a plan accepts", () => {
  const all = deviceTypeList();
  expect(all.length).toBe(ITEM_TYPES.filter((t) => t.category !== "rack").length);
  expect(deviceTypeList("poe switch 24")).toMatchObject([{ type: "poe_switch_24", ports: expect.arrayContaining(["Port 1-24 (PoE both ways)"]) }]);
  expect(deviceTypeList("", "projector").every((t) => t.category === "projector")).toBe(true);
  expect(cableTypeList().map((c) => c.cable_type)).toContain("bulk_cat6a");
  for (const t of all) expect(problems({ devices: [{ key: "a", type: t.type }] }), t.type).toEqual([]);
});
