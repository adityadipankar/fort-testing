import { describe, expect, it } from "vitest";
import { BTU_PER_WATT, Product, RoomDesign, designLoads, formatLoad, productLookup, validateDesign } from "../src";

const none = productLookup([]);
const P = (id: string, extra: Partial<Product>): Product => Product.parse({ id, name: id, category: "accessory", ...extra });
const power = { name: "Power", signal: "power", direction: "in" } as const;
const lan = (i: number) => ({ id: `p${i}`, name: `LAN ${i}`, signal: "poe", direction: "bidirectional" }) as const;

function design() {
  return RoomDesign.parse({
    areas: [{ id: "a1", name: "Ceiling", kind: "ceiling" }],
    racks: [{ id: "r1", ref: "RK-01", name: "Main rack", sizeU: 12, productId: "rack" }],
    products: {
      rack: P("rack", { category: "rack", capacityU: 12, weightKg: 20 }),
      sw: P("sw", { category: "network", rackUnits: 1, powerW: 400, poeBudgetW: 30, weightKg: 4 }),
      dsp: P("dsp", { category: "dsp", rackUnits: 1, powerW: 50, weightKg: 2.5 }),
      amp: P("amp", { category: "speaker", rackUnits: 2 }),
      spk: P("spk", { category: "speaker", poeDrawW: 12.95, weightKg: 1 }),
    },
    objects: [
      { id: "sw1", ref: "NS-01", name: "Switch", objectType: "network_switch", productId: "sw", placement: { kind: "rack", rackId: "r1", startU: 1 }, ports: [lan(1), lan(2), lan(3), { id: "pw", ...power }] },
      { id: "dsp1", ref: "DSP-01", name: "DSP", objectType: "dsp", productId: "dsp", placement: { kind: "rack", rackId: "r1", startU: 2 }, ports: [{ id: "pw", ...power }] },
      { id: "amp1", ref: "AMP-01", name: "Amp", objectType: "amplifier", productId: "amp", placement: { kind: "rack", rackId: "r1", startU: 3 }, ports: [{ id: "pw", ...power }] },
      ...[1, 2, 3].map((i) => ({ id: `s${i}`, ref: `SP-0${i}`, name: "Speaker", objectType: "ceiling_speaker", productId: "spk", placement: { kind: "area", areaId: "a1" }, ports: [{ ...lan(1) }] })),
    ],
    connections: [1, 2, 3].map((i) => ({ id: `c${i}`, from: { objectId: "sw1", portId: `p${i}` }, to: { objectId: `s${i}`, portId: "p1" }, cable: {} })),
  });
}

describe("rack and room totals", () => {
  it("adds up space, power, heat, weight and PoE per rack", () => {
    const { racks } = designLoads(design(), none);
    const r = racks[0]!;
    expect(r).toMatchObject({ ref: "RK-01", usedU: 4, totalU: 12, powerW: 450, weightKg: 26.5, poeBudgetW: 30, missingPower: 1, missingWeight: 1 });
    expect(r.heatBtuH).toBeCloseTo(450 * BTU_PER_WATT);
    // The three speakers are cabled to the switch in this rack, so their PoE lands here.
    expect(r.poeDrawW).toBeCloseTo(38.85);
  });

  it("counts every device in the room, with PoE devices outside the mains total", () => {
    const { room } = designLoads(design(), none);
    expect(room).toMatchObject({ usedU: 4, totalU: 12, powerW: 450, devices: 6, poeBudgetW: 30, missingPower: 1 });
    expect(room.weightKg).toBeCloseTo(29.5);
    expect(room.poeDrawW).toBeCloseTo(38.85);
  });

  it("warns when a switch feeds more PoE than it can supply", () => {
    const { poeOverloads } = designLoads(design(), none);
    expect(poeOverloads).toEqual([{ objectId: "sw1", budgetW: 30, drawW: expect.closeTo(38.85) }]);
    expect(validateDesign(design(), none).some((i) => i.code === "poe_over_budget" && i.refs[0] === "sw1")).toBe(true);
  });

  it("formats loads", () => {
    expect(formatLoad(1240.4, "W")).toBe("1,240 W");
    expect(formatLoad(2.54, "kg")).toBe("2.5 kg");
    expect(formatLoad(1535.4, "BTU/h")).toBe("1,535 BTU/h");
  });
});
