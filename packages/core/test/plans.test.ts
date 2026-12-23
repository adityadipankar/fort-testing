import { describe, expect, it } from "vitest";
import { PAID_PLANS, PLANS, billingNotice, emptyDesign, freezeCosts, planIncludes, proposalMonth, proposalMonthEnd, type Product } from "../src";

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

describe("billing notice", () => {
  const now = new Date(2026, 11, 22, 12);
  const inDays = (n: number) => new Date(now.getTime() + n * 86_400_000).toISOString();
  const free = { plan: "free", effective: "free", status: null, trialing: false, trialEndsAt: null, cancelAt: null, endedAt: null } as const;
  const trial = (n: number) => ({ ...free, effective: "pro", trialing: true, trialEndsAt: inDays(n) }) as const;
  const pro = { ...free, plan: "pro", effective: "pro", status: "active" } as const;

  it("counts down the last 3 days of a trial, then says it ended for 14", () => {
    expect(billingNotice(trial(3.1), now)).toBeNull();
    expect(billingNotice(trial(3), now)).toEqual({ kind: "trial-ending", plan: "pro", days: 3 });
    expect(billingNotice(trial(0.9), now)).toMatchObject({ days: 1 });
    expect(billingNotice(trial(0.1), now)).toMatchObject({ days: 0 });
    expect(billingNotice({ ...free, trialEndsAt: inDays(-1) }, now)).toEqual({ kind: "trial-ended" });
    // Fetched before the trial ended, read after.
    expect(billingNotice(trial(-0.1), now)).toEqual({ kind: "trial-ended" });
    expect(billingNotice({ ...free, trialEndsAt: inDays(-15) }, now)).toBeNull();
    expect(billingNotice(free, now)).toBeNull();
  });

  it("puts a failed payment or a pause first, whatever the trial says", () => {
    expect(billingNotice(pro, now)).toBeNull();
    expect(billingNotice({ ...pro, trialEndsAt: inDays(-1) }, now)).toBeNull();
    expect(billingNotice({ ...pro, status: "past_due", cancelAt: inDays(1) }, now)).toEqual({ kind: "payment-failed", plan: "pro" });
    expect(billingNotice({ ...trial(2), plan: "team", status: "paused" }, now)).toEqual({ kind: "paused", plan: "team" });
  });

  it("warns before a cancelled plan ends, and says so after", () => {
    expect(billingNotice({ ...pro, cancelAt: inDays(10) }, now)).toBeNull();
    expect(billingNotice({ ...pro, cancelAt: inDays(2) }, now)).toEqual({ kind: "plan-ending", plan: "pro", days: 2 });
    expect(billingNotice({ ...free, status: "canceled", endedAt: inDays(-2), trialEndsAt: inDays(-5) }, now)).toEqual({ kind: "plan-ended" });
    expect(billingNotice({ ...free, status: "canceled", endedAt: inDays(-20) }, now)).toBeNull();
  });
});
