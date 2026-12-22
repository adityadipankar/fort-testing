import { describe, expect, it } from "vitest";
import { PAID_PLANS, PLANS, emptyDesign, freezeCosts, planIncludes, proposalMonth, proposalMonthEnd, type Product } from "../src";

describe("plans", () => {
  it("keeps the money features, advanced export and unlimited proposals for paid plans", () => {
    expect(PLANS.free).toMatchObject({ maxEditors: 1, maxProjects: 3, maxProposalsPerMonth: 3, madeWithMark: true });
    for (const f of ["costMargin", "priceListImport", "signedAcceptance", "invoicing", "advancedExport"] as const) {
      expect(planIncludes("free", f)).toBe(false);
      for (const p of PAID_PLANS) expect(planIncludes(p, f)).toBe(true);
    }
    for (const p of PAID_PLANS) expect(PLANS[p]).toMatchObject({ maxProposalsPerMonth: null, madeWithMark: false });
  });

  it("counts proposals by calendar month in UTC", () => {
    expect(proposalMonth(new Date("2026-12-31T23:59:59Z"))).toBe("2026-12");
    expect(proposalMonth(new Date("2027-01-01T00:00:00Z"))).toBe("2027-01");
    expect(proposalMonthEnd(new Date("2026-12-21T05:00:00Z")).toISOString()).toBe("2027-01-01T00:00:00.000Z");
    expect(proposalMonthEnd(new Date("2027-01-31T12:00:00Z")).toISOString()).toBe("2027-02-01T00:00:00.000Z");
  });

  it("freezes costs on a save from a plan without cost and margin", () => {
    const p = (id: string, cost?: number): Product =>
      ({ id, name: id, category: "display", unitPrice: { amount: 100, currency: "USD" }, priceUnit: "each", ports: [], ...(cost ? { unitCost: { amount: cost, currency: "USD" } } : {}) }) as unknown as Product;
    const stored = { ...emptyDesign(), products: { a: p("a", 60) } };
    const incoming = { ...emptyDesign(), products: { a: { ...p("a", 1), name: "renamed" }, b: p("b", 5) } };
    const out = freezeCosts(stored, incoming);
    expect(out.products.a).toMatchObject({ name: "renamed", unitCost: { amount: 60 } });
    expect(out.products.b!.unitCost).toBeUndefined();
  });
});
