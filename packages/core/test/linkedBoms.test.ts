import { describe, expect, it } from "vitest";
import {
  BomItem, SAMPLE_PRODUCTS, addLinkedBom, bomView, defaultProposalDoc, generateBom, keepCosting, linkedBoms, nextBomName, pricedBomId, productLookup, putBomView, removeLinkedBom, renameLinkedBom, sampleDesign, withoutCosts, type RoomDesign,
} from "../src";

const lookup = productLookup(SAMPLE_PRODUCTS);
const item = (id: string, amount: number, cost?: number) => BomItem.parse({ id, name: id, unitPrice: { amount, currency: "USD" }, ...(cost !== undefined ? { unitCost: { amount: cost, currency: "USD" } } : {}) });
const base: RoomDesign = { ...sampleDesign(), bom: undefined, bomExtras: undefined, bomNotes: undefined };
const one = addLinkedBom(base, nextBomName(base, "Option A"), "bom_x");
const two = addLinkedBom(one.design, nextBomName(one.design, "Option A"), "bom_2");
const names = (d: RoomDesign) => linkedBoms(d).map((b) => b.name);

describe("several BOMs linked to one flowmap", () => {
  it("the first keeps its old place, and more are added beside it", () => {
    expect(one.id).toBeUndefined();
    expect(one.design.bom?.name).toBe("Option A BOM");
    expect(two.id).toBe("bom_2");
    expect(names(two.design)).toEqual(["Option A BOM", "Option A BOM 2"]);
  });

  it("all count the same map, and each keeps its own rows", () => {
    const view = bomView(two.design, "bom_2");
    const d = putBomView(two.design, "bom_2", { ...view, bomExtras: [item("Shipping", 5000)] });
    const [a, b] = [generateBom(d, lookup), generateBom(bomView(d, "bom_2"), lookup)];
    expect(b.lines.map((l) => l.key).filter((k) => a.lines.some((l) => l.key === k))).toHaveLength(a.lines.length);
    expect(b.lines).toHaveLength(a.lines.length + 1);
    // A change made to the map from the second BOM reaches the first.
    const fewer = putBomView(d, "bom_2", { ...bomView(d, "bom_2"), objects: d.objects.slice(1) });
    expect(fewer.objects).toHaveLength(d.objects.length - 1);
    expect(fewer.moreBoms![0]!.extras).toHaveLength(1);
    expect(fewer.bom).toEqual(d.bom);
  });

  it("rename and delete touch one BOM only", () => {
    expect(names(renameLinkedBom(two.design, "bom_2", "Audio only"))).toEqual(["Option A BOM", "Audio only"]);
    const left = removeLinkedBom({ ...two.design, bomFlags: [] , bomExtras: [item("x", 1)] });
    expect(names(left)).toEqual(["Option A BOM 2"]);
    expect(left.bomExtras).toEqual([]);
    expect(linkedBoms(removeLinkedBom(left, "bom_2"))).toEqual([]);
    expect(bomView(left, "gone").bom).toBeNull();
  });

  it("clients never see the others, and costs an older app drops are kept", () => {
    const d = putBomView(two.design, "bom_2", { ...bomView(two.design, "bom_2"), bomExtras: [item("Labor", 9000, 4000)] });
    expect(JSON.stringify(withoutCosts(d))).not.toContain("Labor");
    const dropped = { ...d, moreBoms: d.moreBoms!.map((b) => ({ ...b, extras: b.extras!.map(({ unitCost: _c, ...e }) => e) })) };
    expect(keepCosting(d, dropped).moreBoms![0]!.extras![0]!.unitCost?.amount).toBe(4000);
  });

  it("a proposal can show any of them, priced by the first shown", () => {
    let n = 0;
    const source = { rooms: [{ id: "r", hasSketch: false, flowmaps: [{ id: "o", approved: false, updatedAt: "2026-12-23", hasBom: true, moreBoms: ["bom_2"] }] }] };
    const doc = defaultProposalDoc(source, (p) => `${p}${++n}`, { sketches: [], flowmaps: [], boms: ["o/bom_2"], sheets: [], contents: false, investment: false, acceptance: false });
    expect(doc.blocks).toMatchObject([{ kind: "bom", optionId: "o", bomId: "bom_2" }]);
    expect(pricedBomId(doc, "o")).toBe("bom_2");
  });
});
