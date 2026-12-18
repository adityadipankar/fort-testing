import { describe, expect, it } from "vitest";
import { SAMPLE_PRODUCTS, bomByProduct, generateBom, productLookup, sampleDesign } from "../src";

describe("bomByProduct", () => {
  const bom = generateBom(sampleDesign(), productLookup(SAMPLE_PRODUCTS));

  it("puts each product on one line with the same grand total", () => {
    const groups = bomByProduct(bom.lines);
    const lines = groups.flatMap((g) => g.lines);
    expect(new Set(lines.map((l) => l.productId)).size).toBe(lines.length);
    expect(lines.reduce((s, l) => s + l.total.amount, 0)).toBe(bom.lines.reduce((s, l) => s + l.total.amount, 0));
    expect(lines.flatMap((l) => l.refs).sort()).toEqual(bom.lines.flatMap((l) => l.refs).sort());
  });

  it("adds up a product used in two places", () => {
    const [a] = bom.lines;
    const twice = bomByProduct([a!, { ...a!, key: "x", location: "Elsewhere", quantity: 2, total: { ...a!.total, amount: a!.total.amount * 2 }, refs: ["ZZ-01"] }]);
    expect(twice).toHaveLength(1);
    expect(twice[0]!.lines[0]).toMatchObject({ quantity: a!.quantity + 2, total: { amount: a!.total.amount * 3 } });
    expect(twice[0]!.lines[0]!.refs).toContain("ZZ-01");
  });
});
