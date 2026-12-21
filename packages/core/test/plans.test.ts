import { describe, expect, it } from "vitest";
import { PAID_PLANS, PLANS, planIncludes, proposalMonth, proposalMonthEnd } from "../src";

describe("plans", () => {
  it("keeps the money features and unlimited proposals for paid plans", () => {
    expect(PLANS.free).toMatchObject({ maxEditors: 1, maxProjects: 3, maxProposalsPerMonth: 3, madeWithMark: true });
    for (const f of ["costMargin", "priceListImport", "signedAcceptance", "invoicing"] as const) {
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
});
