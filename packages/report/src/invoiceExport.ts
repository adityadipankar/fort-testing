import { lineAmount, type BillTo, type InvoiceLine } from "@signal/core";
import { toCsv, type Cell } from "./sheet";

/**
 * Invoices as files QuickBooks Online and Xero import, so the books stay in
 * the team's accounting tool. One row per invoice line; the invoice's own
 * fields repeat on each of its rows, as both importers expect.
 *
 * Xero: Business › Invoices › Import, its sales invoice template columns.
 * QuickBooks Online: Settings › Import data › Invoices.
 */

export interface ExportInvoice {
  number: string;
  issueDate: string;
  dueDate: string;
  currency: string;
  billTo: BillTo;
  /** Shown as the reference (Xero) or memo (QuickBooks), e.g. the project and stage. */
  reference: string;
  terms?: string;
  lines: InvoiceLine[];
  taxes: { name: string; percent: number; amount: number }[];
  subtotal: number;
}

/** Day-month-year or month-day-year: both tools read dates in the company's regional format. */
export type DateOrder = "DMY" | "MDY";

const major = (minor: number) => (minor / 100).toFixed(2);
function dateText(iso: string, order: DateOrder): string {
  const [y, m, d] = iso.split("-");
  return order === "MDY" ? `${m}/${d}/${y}` : `${d}/${m}/${y}`;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/**
 * "21 Dec 2026": the one date form Xero reads the same in every region. A
 * numeric date is read in the organisation's own format, so 12/21/2026 fails
 * (or swaps day and month) in a non-US organisation.
 */
function xeroDate(iso: string): string {
  const [y, m, d] = iso.split("-");
  return `${Number(d)} ${MONTHS[Number(m) - 1]} ${y}`;
}

/** Each line's share of the invoice's tax, adding up to it exactly. */
function lineTaxes(inv: ExportInvoice): number[] {
  const tax = inv.taxes.reduce((a, t) => a + t.amount, 0);
  let cum = 0;
  let given = 0;
  return inv.lines.map((l) => {
    cum += lineAmount(l);
    const upTo = inv.subtotal ? Math.round((tax * cum) / inv.subtotal) : 0;
    const share = upTo - given;
    given = upTo;
    return share;
  });
}

const addressLines = (a: string) => {
  const parts = a.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
  return [0, 1, 2, 3].map((i) => (i < 3 ? parts[i] ?? "" : parts.slice(3).join(", ")));
};

export const XERO_HEADER = [
  "*ContactName", "EmailAddress", "POAddressLine1", "POAddressLine2", "POAddressLine3", "POAddressLine4",
  "POCity", "PORegion", "POPostalCode", "POCountry", "*InvoiceNumber", "Reference", "*InvoiceDate", "*DueDate",
  "Total", "InventoryItemCode", "*Description", "*Quantity", "*UnitAmount", "Discount", "*AccountCode", "*TaxType",
  "TaxAmount", "TrackingName1", "TrackingOption1", "TrackingName2", "TrackingOption2", "Currency", "BrandingTheme",
];

/**
 * Xero's sales invoice import file. `accountCode` and `taxType` must match the
 * team's Xero chart and tax rates. Dates are written as "21 Dec 2026" whatever
 * `dateOrder` says, and the file starts with a byte-order mark so Xero reads it
 * as UTF-8 ("Müller", "·") rather than Windows-1252.
 */
export function xeroInvoicesCsv(invoices: ExportInvoice[], opts: { accountCode?: string; taxType?: string; dateOrder?: DateOrder } = {}): string {
  const rows: Cell[][] = invoices.flatMap((inv) => {
    const taxes = lineTaxes(inv);
    const addr = addressLines(inv.billTo.address);
    const total = inv.subtotal + inv.taxes.reduce((a, t) => a + t.amount, 0);
    return inv.lines.map((l, i) => [
      inv.billTo.name || "Client", inv.billTo.email, addr[0], addr[1], addr[2], addr[3],
      "", "", "", "", inv.number, inv.reference, xeroDate(inv.issueDate), xeroDate(inv.dueDate),
      major(total), "", l.description || "—", Number(l.quantity.toFixed(4)), major(l.unitAmount), "",
      opts.accountCode ?? "200", opts.taxType ?? (inv.taxes.length ? "Tax on Sales" : "Tax Exempt"),
      major(taxes[i]!), "", "", "", "", inv.currency, "",
    ]);
  });
  return toCsv({ header: XERO_HEADER, rows }, { bom: true });
}

export const QUICKBOOKS_HEADER = [
  "InvoiceNo", "Customer", "InvoiceDate", "DueDate", "Terms", "Memo",
  "Item(Product/Service)", "ItemDescription", "ItemQuantity", "ItemRate", "ItemAmount", "Taxable", "TaxRate", "Currency",
];

/** QuickBooks Online's invoice import file. Lines are coded to one product/service (default "Services"). */
export function quickbooksInvoicesCsv(invoices: ExportInvoice[], opts: { item?: string; dateOrder?: DateOrder } = {}): string {
  const order = opts.dateOrder ?? "MDY";
  const rows: Cell[][] = invoices.flatMap((inv) => {
    const rate = inv.taxes.reduce((a, t) => a + t.percent, 0);
    return inv.lines.map((l) => [
      inv.number, inv.billTo.name || "Client", dateText(inv.issueDate, order), dateText(inv.dueDate, order), inv.terms ?? "", inv.reference,
      opts.item ?? "Services", l.description || "—", Number(l.quantity.toFixed(4)), major(l.unitAmount), major(lineAmount(l)),
      inv.taxes.length ? "Y" : "N", inv.taxes.length ? `${Number(rate.toFixed(3))}%` : "", inv.currency,
    ]);
  });
  return toCsv({ header: QUICKBOOKS_HEADER, rows }, { bom: false });
}
