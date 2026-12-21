import { describe, expect, it } from "vitest";
import {
  defaultBillingSchedule,
  invoiceFromBom,
  type Bom,
  dueDateFor,
  formatInvoiceNumber,
  invoiceStatus,
  invoiceTotals,
  isInvoiceNumberPattern,
  planHasInvoicing,
  splitSchedule,
} from "../src";

const accepted = { subtotal: 1_000_001, taxes: [{ name: "CGST", percent: 9, amount: 90_000 }, { name: "SGST", percent: 9, amount: 90_000 }] };

describe("splitSchedule", () => {
  it("splits 50/40/10 and adds up to the accepted total exactly", () => {
    const { splits, problem } = splitSchedule(defaultBillingSchedule(), accepted);
    expect(problem).toBeNull();
    expect(splits.map((s) => s.subtotal)).toEqual([500_001, 400_000, 100_000]);
    expect(splits.reduce((a, s) => a + s.subtotal, 0)).toBe(accepted.subtotal);
    for (const i of [0, 1]) expect(splits.reduce((a, s) => a + s.taxes[i]!.amount, 0)).toBe(90_000);
    expect(splits.reduce((a, s) => a + s.total, 0)).toBe(1_180_001);
  });

  it("flags stages that add up to more or less than 100%", () => {
    const over = splitSchedule({ stages: [{ id: "a", label: "A", kind: "percent", value: 70 }, { id: "b", label: "B", kind: "percent", value: 40 }] }, accepted);
    expect(over.problem?.kind).toBe("over");
    const under = splitSchedule({ stages: [{ id: "a", label: "A", kind: "percent", value: 50 }, { id: "b", label: "B", kind: "percent", value: 40 }] }, accepted);
    expect(under.problem?.kind).toBe("under");
  });

  it("takes fixed amounts and gives the rest to a final percent stage", () => {
    const { splits, problem } = splitSchedule(
      { stages: [{ id: "a", label: "Deposit", kind: "amount", value: 250_000 }, { id: "b", label: "Final", kind: "percent", value: 75 }] },
      { subtotal: 1_000_000, taxes: [] },
    );
    expect(problem).toBeNull();
    expect(splits.map((s) => s.subtotal)).toEqual([250_000, 750_000]);
  });

  it("flags fixed amounts that don't reach the total", () => {
    const { problem } = splitSchedule({ stages: [{ id: "a", label: "A", kind: "amount", value: 100 }] }, { subtotal: 300, taxes: [] });
    expect(problem).toEqual({ kind: "under", by: 200 });
  });
});

describe("invoice numbers", () => {
  it("pads the number and fills in the year", () => {
    expect(formatInvoiceNumber("INV-####", 7, "2026-12-21")).toBe("INV-0007");
    expect(formatInvoiceNumber("INV-{YYYY}-###", 12, "2027-01-02")).toBe("INV-2027-012");
    expect(formatInvoiceNumber("{YY}/##", 3, "2026-05-01")).toBe("26/03");
  });
  it("checks patterns", () => {
    expect(isInvoiceNumberPattern("INV-####")).toBe(true);
    expect(isInvoiceNumberPattern("INV-{YYYY}-###")).toBe(true);
    expect(isInvoiceNumberPattern("INV")).toBe(false);
    expect(isInvoiceNumberPattern("#-#")).toBe(false);
    expect(formatInvoiceNumber("bad", 1, "2026-01-01")).toBe("INV-0001");
  });
});

describe("status and totals", () => {
  const sent = { state: "sent" as const, total: 1000, paid: 0, dueDate: "2026-12-20" };
  it("derives overdue, part-paid and paid", () => {
    expect(invoiceStatus(sent, "2026-12-21")).toBe("overdue");
    expect(invoiceStatus({ ...sent, dueDate: "2026-12-30", paid: 400 }, "2026-12-21")).toBe("part_paid");
    expect(invoiceStatus({ ...sent, paid: 1000 }, "2026-12-21")).toBe("paid");
    expect(invoiceStatus({ ...sent, state: "void" }, "2026-12-21")).toBe("void");
    expect(invoiceStatus({ ...sent, state: "draft" }, "2026-12-21")).toBe("draft");
  });
  it("keeps frozen tax amounts and works out others", () => {
    const t = invoiceTotals([{ quantity: 2, unitAmount: 1050 }, { quantity: 1, unitAmount: -100 }], [{ name: "VAT", percent: 20 }, { name: "Levy", percent: 1, amount: 5 }]);
    expect(t).toEqual({ subtotal: 2000, taxes: [{ name: "VAT", percent: 20, amount: 400 }, { name: "Levy", percent: 1, amount: 5 }], total: 2405 });
  });
  it("works out due dates from terms", () => {
    expect(dueDateFor("2026-12-21", "net30")).toBe("2027-01-20");
    expect(dueDateFor("2026-12-21", "receipt")).toBe("2026-12-21");
  });
  it("is on Pro and Team only", () => {
    expect(planHasInvoicing("free")).toBe(false);
    expect(planHasInvoicing("pro")).toBe(true);
    expect(planHasInvoicing("team")).toBe(true);
  });
});

describe("invoiceFromBom", () => {
  const line = (location: string, quantity: number, unit: number, total = Math.round(quantity * unit)) =>
    ({ key: `${location}${unit}`, productId: "p", brand: "", model: "", name: "Thing", category: "accessory", location, quantity, priceUnit: "each", unitPrice: { amount: unit, currency: "EUR" }, total: { amount: total, currency: "EUR" }, refs: [], sourceIds: [] }) as Bom["lines"][number];
  const bom = (lines: Bom["lines"], over: Partial<Bom> = {}): Bom => ({
    lines,
    gaps: [],
    subtotal: { amount: lines.reduce((a, l) => a + l.total.amount, 0), currency: "EUR" },
    taxes: [{ id: "vat", name: "VAT", percent: 19, amount: { amount: 0, currency: "EUR" } }],
    grandTotal: null,
    currencies: ["EUR"],
    missingRates: [],
    cost: null,
    margin: null,
    marginPercent: null,
    uncosted: 0,
    labourHours: 0,
    ...over,
  });

  it("bills every priced line, per area, or as one total", () => {
    const b = bom([line("Room", 2, 1000), line("Room", 1, 0), line("Rack", 3, 500)]);
    const all = invoiceFromBom(b, "Boardroom", "lines");
    expect(all).toMatchObject({ ok: true, currency: "EUR", skipped: 1, taxes: [{ name: "VAT", percent: 19 }] });
    if (!all.ok) throw new Error();
    expect(all.lines.map((l) => [l.description, l.quantity, l.unitAmount])).toEqual([["Thing · Room", 2, 1000], ["Thing · Rack", 3, 500]]);
    const areas = invoiceFromBom(b, "Boardroom", "areas");
    expect(areas.ok && areas.lines.map((l) => [l.description, l.unitAmount])).toEqual([["Boardroom · Room", 2000], ["Boardroom · Rack", 1500]]);
    const total = invoiceFromBom(b, "Boardroom", "total");
    expect(total.ok && total.lines).toEqual([{ id: "l1", description: "Boardroom", quantity: 1, unitAmount: 3500 }]);
  });

  it("keeps the BOM's total when quantity × price wouldn't round to it", () => {
    const r = invoiceFromBom(bom([line("Cabling", 12.345, 333, 4329)]), "X", "lines");
    expect(r.ok && r.lines[0]).toMatchObject({ quantity: 1, unitAmount: 4329 });
  });

  it("refuses BOMs it can't total, or with nothing priced", () => {
    expect(invoiceFromBom(bom([line("Room", 1, 100)], { subtotal: null, currencies: ["EUR", "USD"] }), "X", "lines").ok).toBe(false);
    expect(invoiceFromBom(bom([line("Room", 1, 0)]), "X", "lines").ok).toBe(false);
  });
});
