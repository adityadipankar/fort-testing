import { describe, expect, it } from "vitest";
import { quickbooksInvoicesCsv, renderInvoice, xeroInvoicesCsv, type ExportInvoice } from "../src";

const lines = [
  { id: "l1", description: "Deposit (50%) · Frankfurt HQ Refit", quantity: 1, unitAmount: 500_000 },
  { id: "l2", description: "Extra HDMI run", quantity: 3, unitAmount: 3_333 },
];

describe("renderInvoice", () => {
  const base = {
    number: "INV-0007",
    status: "sent" as const,
    issueDate: "2026-12-21",
    dueDate: "2027-01-20",
    currency: "USD",
    lines,
    subtotal: 509_999,
    taxes: [{ name: "VAT", percent: 20, amount: 102_000 }],
    total: 611_999,
    paid: 100_000,
    billTo: { name: "Acme <Corp>", email: "ap@acme.test", address: "1 Main St\nBerlin", taxNumber: "DE123" },
    company: { name: "Studio", details: { legalName: "Studio AV GmbH", address: "Hauptstr. 2", taxNumber: "DE999" } },
    reference: "Deposit (50%)",
    paymentInstructions: "IBAN DE00 0000",
  };

  it("draws the company, client, lines, taxes and balance", () => {
    const r = renderInvoice(base);
    expect(r.pages).toHaveLength(1);
    expect(r.html).toContain("Studio AV GmbH");
    expect(r.html).toContain("Acme &lt;Corp&gt;");
    expect(r.html).toContain("INV-0007");
    expect(r.html).toContain("VAT 20%");
    expect(r.html).toContain("$5,119.99"); // balance due
    expect(r.html).toContain("IBAN DE00 0000");
    expect(r.html).not.toContain("class=\"stamp\"");
  });

  it("stamps paid and void invoices, shows Draft before a number is given", () => {
    expect(renderInvoice({ ...base, status: "paid" }).html).toContain(">PAID<");
    expect(renderInvoice({ ...base, number: null, status: "draft" }).html).toContain("Draft");
  });

  it("shows the logo in place of the name", () => {
    expect(renderInvoice({ ...base, company: { ...base.company, logo: "https://x.test/logo.png" } }).html).toContain('<img class="logo" src="https://x.test/logo.png"');
  });

  it("runs long invoices over several pages", () => {
    const many = Array.from({ length: 80 }, (_, i) => ({ id: `l${i}`, description: `Line ${i}`, quantity: 1, unitAmount: 100 }));
    const r = renderInvoice({ ...base, lines: many, subtotal: 8000 });
    expect(r.pages.length).toBeGreaterThan(1);
    expect(r.pages.join("")).toContain("Line 79");
    expect(r.pages[r.pages.length - 1]).toContain("Balance due");
  });
});

describe("accounting exports", () => {
  const inv: ExportInvoice = {
    number: "INV-0007",
    issueDate: "2026-12-21",
    dueDate: "2027-01-20",
    currency: "GBP",
    billTo: { name: "Acme, Ltd", email: "ap@acme.test", address: "1 Main St\nLondon", taxNumber: "" },
    reference: "Frankfurt · Deposit",
    terms: "Net 30",
    lines,
    taxes: [{ name: "VAT", percent: 20, amount: 102_000 }],
    subtotal: 509_999,
  };

  it("writes Xero's sales invoice template, line taxes adding up", () => {
    const csv = xeroInvoicesCsv([inv], { accountCode: "200", taxType: "20% (VAT on Income)" });
    const rows = csv.trim().split("\r\n");
    expect(csv.startsWith("\uFEFF")).toBe(true);
    expect(rows[0]).toMatch(/^\*ContactName,EmailAddress/);
    expect(rows).toHaveLength(3);
    expect(rows[1]).toContain('"Acme, Ltd"');
    expect(rows[1]).toContain(",21 Dec 2026,");
    expect(xeroInvoicesCsv([inv], { dateOrder: "MDY" })).toContain(",21 Dec 2026,");
    expect(rows[1]).toContain("20% (VAT on Income)");
    const taxCol = 22;
    const parse = (r: string) => r.replace(/"[^"]*"/g, "x").split(",");
    const sum = parse(rows[1]!)[taxCol]!;
    const sum2 = parse(rows[2]!)[taxCol]!;
    expect(Number(sum) + Number(sum2)).toBeCloseTo(1020, 2);
  });

  it("writes QuickBooks Online's invoice import", () => {
    const csv = quickbooksInvoicesCsv([inv]);
    const rows = csv.trim().split("\r\n");
    expect(rows[0]).toBe("InvoiceNo,Customer,InvoiceDate,DueDate,Terms,Memo,Item(Product/Service),ItemDescription,ItemQuantity,ItemRate,ItemAmount,Taxable,TaxRate,Currency");
    expect(rows[1]).toContain("12/21/2026");
    expect(rows[2]).toContain("3,33.33,99.99,Y,20%,GBP");
  });
});
