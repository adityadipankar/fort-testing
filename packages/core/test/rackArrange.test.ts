import { describe, expect, it } from "vitest";
import { ITEM_TYPES, RoomDesign, addRackDevice, arrangeRack, clearBlanks, deviceSchedule, emptyUnits, fillRack, freeRuns, generateBom, guessItemType, isBlankPanel, moveRackDevice, rackMinSize, rackUsage, resizeRack, type Product } from "../src";

const none = () => undefined;
let n = 0;
const opts = { newId: () => `ob_new${++n}` };
const type = (key: string): Product => ITEM_TYPES.find((t) => t.id === `type_${key}`)!;

/** A rack with devices given as [ref, item type, unit, extras], bottom unit first. */
function rackOf(sizeU: number, devices: [string, string, number, Record<string, unknown>?, Partial<Product>?][], rack: Record<string, unknown> = {}) {
  const products: Record<string, Product> = {};
  const objects = devices.map(([ref, key, startU, extra = {}, product = {}]) => {
    const { bay, ...rest } = extra as { bay?: string };
    products[`p_${ref}`] = { ...type(key), ...product, id: `p_${ref}`, itemType: `type_${key}` };
    return { id: `ob_${ref}`, ref, name: ref, objectType: "dsp", placement: { kind: "rack", rackId: "rk", startU, ...(bay ? { bay } : {}) }, mount: "rack", productId: `p_${ref}`, ports: [], ...rest };
  });
  return RoomDesign.parse({ racks: [{ id: "rk", ref: "RK-01", name: "Main", sizeU, ...rack }], objects, products, areas: [], connections: [] });
}
const at = (d: RoomDesign) => Object.fromEntries(d.objects.filter((o) => !isBlankPanel(o)).map((o) => [o.ref, o.placement.kind === "rack" ? o.placement.startU : 0]));
const blanks = (d: RoomDesign) => d.objects.filter(isBlankPanel).map((o) => (o.placement.kind === "rack" ? o.placement.startU : 0)).sort((a, b) => a - b);

describe("arranging a rack", () => {
  const messy = rackOf(12, [
    ["SW", "poe_switch_24", 1],
    ["AM1", "amplifier_4ch", 11],
    ["DS", "dsp_small", 3],
    ["PDU", "pdu_basic", 7],
    ["AM2", "amplifier_2ch", 5],
    ["PP", "patch_panel_24", 2],
    ["UPS", "ups_1500", 9],
  ]);

  it("puts power at the bottom, amplifiers low, network at the top, and a blank between hot devices", () => {
    const d = arrangeRack(messy, "rk", none, opts)!;
    expect(at(d)).toEqual({ UPS: 1, PDU: 3, AM2: 4, AM1: 6, DS: 7, SW: 11, PP: 12 });
    expect(blanks(d)).toEqual([5]);
    // Doing it again changes nothing.
    expect(arrangeRack(d, "rk", none, opts)).toBe(d);
  });

  it("puts the heavier of two alike lower, and goes by a product's own power for heat", () => {
    const d = arrangeRack(
      rackOf(8, [
        ["A", "amplifier_2ch", 8, {}, { weightKg: 4, powerW: 40 }],
        ["B", "amplifier_2ch", 7, {}, { weightKg: 9, powerW: 40 }],
      ]),
      "rk",
      none,
      opts,
    )!;
    expect(at(d)).toEqual({ B: 1, A: 2 });
    expect(blanks(d)).toEqual([]);
  });

  it("gives up blanks, not devices, when there is no room", () => {
    const d = arrangeRack(rackOf(4, [["A", "amplifier_2ch", 1], ["B", "amplifier_2ch", 2], ["C", "amplifier_2ch", 4]]), "rk", none, opts)!;
    expect(at(d)).toEqual({ A: 1, B: 3, C: 4 });
    expect(blanks(d)).toEqual([2]);
    expect(arrangeRack(rackOf(1, [["A", "amplifier_2ch", 1], ["B", "amplifier_2ch", 1, { bay: "left" }], ["C", "ups_1500", 1]]), "rk", none, opts)).toBeNull();
  });

  it("leaves a locked device and a locked rack alone", () => {
    const d = arrangeRack(rackOf(6, [["SW", "poe_switch_24", 1, { mapLocked: true }], ["PDU", "pdu_basic", 6]]), "rk", none, opts)!;
    expect(at(d)).toEqual({ SW: 1, PDU: 2 });
    const locked = rackOf(6, [["SW", "poe_switch_24", 1]], { mapLocked: true });
    expect(arrangeRack(locked, "rk", none, opts)).toBe(locked);
  });

  it("moves devices that share a split unit together", () => {
    const d = arrangeRack(rackOf(6, [["A", "dsp_small", 5, { bay: "left" }], ["B", "dsp_small", 5, { bay: "right" }], ["PDU", "pdu_basic", 6]], { splitUs: [5, 3] }), "rk", none, opts)!;
    expect(at(d)).toEqual({ PDU: 1, A: 2, B: 2 });
    expect(d.racks[0]!.splitUs).toEqual([2]);
  });

  it("uses the blanks already there first, and keeps the rest", () => {
    const full = fillRack(messy, "rk", none, opts);
    expect(emptyUnits(full, "rk", none)).toEqual([]);
    const d = arrangeRack(full, "rk", none, opts)!;
    expect(blanks(d)).toEqual([5, 8, 9, 10]);
    expect(d.objects.length).toBe(full.objects.length);
  });
});

describe("blank panels", () => {
  const d = rackOf(4, [["DS", "dsp_small", 2]], { splitUs: [4] });

  it("covers the empty whole units, counts them on the BOM, and leaves them out of the device schedule", () => {
    const full = fillRack(d, "rk", none, opts);
    expect(blanks(full)).toEqual([1, 3]);
    expect(full.objects.filter(isBlankPanel).map((o) => o.ref)).toEqual(["BP-01", "BP-02"]);
    expect(generateBom(full, none).lines.find((l) => l.name === "Rack blank panel, 1U")?.quantity).toBe(2);
    expect(deviceSchedule(full, none).map((r) => r.ref)).toEqual(["DS"]);
    expect(clearBlanks(full, "rk").objects).toEqual(d.objects);
  });

  it("make way for devices, and don't count as used space", () => {
    const full = fillRack(rackOf(6, [["DS", "dsp_small", 2], ["UPS", "ups_1500", 5]]), "rk", none, opts);
    expect(blanks(full)).toEqual([1, 3, 4]);
    expect(rackUsage(full, "rk", none)).toMatchObject({ usedU: 3, freeU: 3, overlaps: [] });
    expect(freeRuns(full, "rk", none).map((r) => [r.topU, r.size])).toEqual([[4, 2], [1, 1]]);
    // A device dropped on a blank swaps places with it.
    const moved = moveRackDevice(full, "ob_DS", "rk", 4, none);
    expect(at(moved).DS).toBe(4);
    expect(blanks(moved)).toEqual([1, 2, 3]);
    const added = addRackDevice(full, "rk", 4, "dsp", "ob_X", { ...type("ups_1500"), id: "p_X" }).design;
    expect(blanks(added)).toEqual([1]);
    expect(rackUsage(added, "rk", none).overlaps).toEqual([]);
    // A rack can shrink to its devices.
    expect(rackMinSize(full, "rk", none)).toBe(3);
    const small = resizeRack(full, "rk", 4, none);
    expect(at(small)).toEqual({ DS: 2, UPS: 3 });
    expect(blanks(small)).toEqual([1]);
    expect(rackUsage(small, "rk", none)).toMatchObject({ overlaps: [], outOfBounds: [] });
  });

  it("stay put when locked", () => {
    const full = fillRack(d, "rk", none, opts);
    const locked = { ...full, objects: full.objects.map((o) => (isBlankPanel(o) ? { ...o, mapLocked: true } : o)) };
    expect(moveRackDevice(locked, "ob_DS", "rk", 3, none)).toBe(locked);
    expect(clearBlanks(locked, "rk")).toBe(locked);
  });

  it("uses the team's own blank panel", () => {
    const own: Product = { ...type("rack_blank_1u"), id: "lib_eb1", brand: "Middle Atlantic", model: "EB1", name: "Blanking panel, 1U", itemType: undefined };
    expect(guessItemType(own)).toBe("type_rack_blank_1u");
    const full = fillRack(d, "rk", none, { ...opts, library: [own] });
    expect(new Set(full.objects.filter(isBlankPanel).map((o) => o.productId))).toEqual(new Set(["lib_eb1"]));
  });
});
