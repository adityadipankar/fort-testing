import { describe, expect, it } from "vitest";
import {
  defaultBillingSchedule,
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
