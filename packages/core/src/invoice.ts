import { z } from "zod";
import type { Bom } from "./bom";
import { CurrencyCode, taxAmount } from "./pricing";

/**
 * Invoices.
 *
 * A team bills an accepted proposal in stages (deposit, progress, final) and
 * each accepted change order on its own. Rigg never takes money: the team
 * records payments by hand and exports the invoices to QuickBooks or Xero.
 *
 * Money is in minor units (cents). Amounts on an invoice are frozen when it
 * is raised: the accepted snapshot, not the live design, is what gets billed.
 */

// ---------------------------------------------------------------------------
// Billing schedule
// ---------------------------------------------------------------------------

/** One point the accepted total is billed at. `value` is a percent (0–100) or an amount in minor units. */
export const BillingStage = z.object({
  id: z.string().min(1).max(40),
  label: z.string().trim().min(1).max(60),
  kind: z.enum(["percent", "amount"]),
  value: z.number().nonnegative(),
});
export type BillingStage = z.infer<typeof BillingStage>;

export const BillingSchedule = z.object({
  stages: z.array(BillingStage).min(1).max(12),
});
export type BillingSchedule = z.infer<typeof BillingSchedule>;

/** Deposit 50% · Progress 40% · Final 10%: common in AV installs; editable per proposal. */
export function defaultBillingSchedule(): BillingSchedule {
  return {
    stages: [
      { id: "deposit", label: "Deposit", kind: "percent", value: 50 },
      { id: "progress", label: "Progress", kind: "percent", value: 40 },
      { id: "final", label: "Final", kind: "percent", value: 10 },
    ],
  };
}

export interface StageSplit {
  stageId: string;
  label: string;
  /** Share of the pre-tax subtotal, minor units. */
  subtotal: number;
  /** Each tax's share, in the order given; sums to the accepted tax exactly across stages. */
  taxes: { name: string; percent: number; amount: number }[];
  total: number;
}

export interface ScheduleProblem {
  /** "over" = the stages add up to more than the total; "under" = less (only when the last stage is a fixed amount). */
  kind: "over" | "under";
  /** By how much, minor units. */
  by: number;
}

/**
 * Split an accepted subtotal (and its taxes) across the stages. Percent
 * stages round to the minor unit; the last stage takes whatever is left so
 * the invoices add up to the accepted total exactly. Taxes are split the same
 * way, by cumulative share, so no cent is lost or gained.
 */
export function splitSchedule(
  schedule: BillingSchedule,
  accepted: { subtotal: number; taxes: { name: string; percent: number; amount: number }[] },
): { splits: StageSplit[]; problem: ScheduleProblem | null } {
  const total = accepted.subtotal;
  const stages = schedule.stages;
  const raw = stages.map((s) => (s.kind === "percent" ? Math.round((total * s.value) / 100) : Math.round(s.value)));
  const allButLast = raw.slice(0, -1).reduce((a, b) => a + b, 0);
  const last = stages[stages.length - 1]!;
  let problem: ScheduleProblem | null = null;
  if (last.kind === "percent") {
    raw[raw.length - 1] = total - allButLast;
    const pct = stages.reduce((a, s) => a + (s.kind === "percent" ? s.value : (s.value / Math.max(total, 1)) * 100), 0);
    if (raw[raw.length - 1]! < 0) problem = { kind: "over", by: -raw[raw.length - 1]! };
    else if (Math.abs(pct - 100) > 0.001 && stages.every((s) => s.kind === "percent")) {
      problem = pct > 100 ? { kind: "over", by: Math.round(((pct - 100) * total) / 100) } : { kind: "under", by: Math.round(((100 - pct) * total) / 100) };
    }
  } else {
    const sum = allButLast + raw[raw.length - 1]!;
    if (sum > total) problem = { kind: "over", by: sum - total };
    else if (sum < total) problem = { kind: "under", by: total - sum };
  }
  let cum = 0;
  const splits = stages.map((s, i) => {
    const sub = Math.max(0, raw[i]!);
    const before = cum;
    cum += sub;
    const taxes = accepted.taxes.map((t) => ({
      name: t.name,
      percent: t.percent,
      amount: shareOf(t.amount, cum, total) - shareOf(t.amount, before, total),
    }));
    return { stageId: s.id, label: s.label, subtotal: sub, taxes, total: sub + taxes.reduce((a, t) => a + t.amount, 0) };
  });
  return { splits, problem };
}

/** The part of `amount` that `upTo` of `of` is, rounded; exact at the ends. */
function shareOf(amount: number, upTo: number, of: number): number {
  if (of <= 0) return 0;
  if (upTo >= of) return amount;
  return Math.round((amount * upTo) / of);
}

// ---------------------------------------------------------------------------
// Invoice content
// ---------------------------------------------------------------------------

/** A line on an invoice. `unitAmount` may be negative (a credit). */
export const InvoiceLine = z.object({
  id: z.string().min(1).max(40),
  description: z.string().trim().max(500),
  quantity: z.number().min(0).max(1_000_000),
  unitAmount: z.number().int(),
});
export type InvoiceLine = z.infer<typeof InvoiceLine>;

export const InvoiceTax = z.object({
  name: z.string().trim().min(1).max(40),
  percent: z.number().min(0).max(100),
  /** Frozen amount, minor units. Missing = worked out from the subtotal. */
  amount: z.number().int().optional(),
});
export type InvoiceTax = z.infer<typeof InvoiceTax>;

/** Who the invoice is to, as printed. */
export const BillTo = z.object({
  name: z.string().trim().max(200).default(""),
  email: z.string().trim().max(200).default(""),
  address: z.string().trim().max(1000).default(""),
  taxNumber: z.string().trim().max(60).default(""),
});
export type BillTo = z.infer<typeof BillTo>;

export const PAYMENT_TERMS = [
  { id: "receipt", label: "Due on receipt", days: 0 },
  { id: "net7", label: "Net 7", days: 7 },
  { id: "net14", label: "Net 14", days: 14 },
  { id: "net30", label: "Net 30", days: 30 },
  { id: "net45", label: "Net 45", days: 45 },
  { id: "net60", label: "Net 60", days: 60 },
] as const;
export type PaymentTermsId = (typeof PAYMENT_TERMS)[number]["id"];
export const PaymentTerms = z.enum(["receipt", "net7", "net14", "net30", "net45", "net60"]);
export const DEFAULT_PAYMENT_TERMS: PaymentTermsId = "net30";

/** YYYY-MM-DD plus whole days. */
export function addDays(isoDate: string, days: number): string {
  const d = new Date(`${isoDate}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function dueDateFor(issueDate: string, terms: PaymentTermsId): string {
  return addDays(issueDate, PAYMENT_TERMS.find((t) => t.id === terms)?.days ?? 30);
}

export interface InvoiceTotals {
  subtotal: number;
  taxes: { name: string; percent: number; amount: number }[];
  total: number;
}

/** Line total, rounded to the minor unit. */
export function lineAmount(l: Pick<InvoiceLine, "quantity" | "unitAmount">): number {
  return Math.round(l.quantity * l.unitAmount);
}

/** Subtotal, each tax (frozen amounts kept, others worked out) and total. */
export function invoiceTotals(lines: Pick<InvoiceLine, "quantity" | "unitAmount">[], taxes: InvoiceTax[]): InvoiceTotals {
  const subtotal = lines.reduce((a, l) => a + lineAmount(l), 0);
  const t = taxes.map((x) => ({ name: x.name, percent: x.percent, amount: x.amount ?? taxAmount(subtotal, x.percent) }));
  return { subtotal, taxes: t, total: subtotal + t.reduce((a, x) => a + x.amount, 0) };
}

// ---------------------------------------------------------------------------
// Invoice from a BOM
// ---------------------------------------------------------------------------

/** How much of a BOM shows on the invoice: every line, one line per area/section, or one line for the lot. */
export const BomInvoiceDetail = z.enum(["lines", "areas", "total"]);
export type BomInvoiceDetail = z.infer<typeof BomInvoiceDetail>;
export const BOM_INVOICE_DETAILS: { id: BomInvoiceDetail; label: string }[] = [
  { id: "lines", label: "Every line" },
  { id: "areas", label: "One line per area" },
  { id: "total", label: "One line for the total" },
];

export type BomInvoice = { ok: true; currency: string; lines: InvoiceLine[]; taxes: InvoiceTax[]; skipped: number } | { ok: false; problem: string };

const clip = (s: string) => (s.length > 500 ? `${s.slice(0, 499)}…` : s);

/**
 * Invoice lines and taxes from a flowmap's BOM or a standalone BOM, at the
 * client's prices (never costs). Lines with no price are left out and counted.
 */
export function invoiceFromBom(bom: Bom, title: string, detail: BomInvoiceDetail): BomInvoice {
  if (bom.subtotal === null || bom.currencies.length > 1 || bom.missingRates.length)
    return { ok: false, problem: "This BOM mixes currencies without an exchange rate, so it can't be totalled. Add the rate in Settings, then try again." };
  const priced = bom.lines.filter((l) => l.total.amount > 0);
  if (!priced.length) return { ok: false, problem: "This BOM has no priced lines yet. Add prices to its products first." };
  const currency = bom.subtotal.currency;
  const skipped = bom.lines.length - priced.length;
  const taxes = bom.taxes.map(({ name, percent }) => ({ name, percent }));
  if (detail === "total") return { ok: true, currency, taxes, skipped, lines: [{ id: "l1", description: clip(title), quantity: 1, unitAmount: bom.subtotal.amount }] };
  if (detail === "areas") {
    const by = new Map<string, number>();
    for (const l of priced) by.set(l.location, (by.get(l.location) ?? 0) + l.total.amount);
    return { ok: true, currency, taxes, skipped, lines: [...by].map(([loc, amount], i) => ({ id: `l${i + 1}`, description: clip(`${title} · ${loc}`), quantity: 1, unitAmount: amount })) };
  }
  const lines = priced.slice(0, 500).map((l, i) => {
    const what = [l.brand, l.model].filter(Boolean).join(" ");
    const name = what && what !== l.name ? `${l.name} (${what})` : l.name || what || "Item";
    const unit = l.priceUnit === "meter" ? ", per metre" : l.priceUnit === "hour" ? ", per hour" : "";
    // A line whose rounded quantity × price wouldn't match the BOM's total is billed as one lot.
    const exact = Math.round(l.quantity * l.unitPrice.amount) === l.total.amount;
    return {
      id: `l${i + 1}`,
      description: clip(`${name} · ${l.location}${exact ? unit : ` · ${l.quantity}${l.priceUnit === "meter" ? " m" : ""}`}`),
      quantity: exact ? l.quantity : 1,
      unitAmount: exact ? l.unitPrice.amount : l.total.amount,
    };
  });
  return { ok: true, currency, taxes, skipped, lines };
}

// ---------------------------------------------------------------------------
// Status
// ---------------------------------------------------------------------------

/** What an invoice bills: a stage of an accepted proposal, an accepted change order, or anything (manual). */
export type InvoiceKindId = "stage" | "change_order" | "manual";

/** What is stored. Part-paid, paid and overdue follow from payments and dates. */
export type InvoiceState = "draft" | "sent" | "void";
export type InvoiceStatus = "draft" | "sent" | "part_paid" | "paid" | "overdue" | "void";

export const INVOICE_STATUS_LABEL: Record<InvoiceStatus, string> = {
  draft: "Draft",
  sent: "Sent",
  part_paid: "Part-paid",
  paid: "Paid",
  overdue: "Overdue",
  void: "Void",
};

/**
 * The status shown. A sent invoice whose payments cover it is paid (a credit
 * invoice, total ≤ 0, is paid when sent); otherwise it is overdue past its
 * due date, else part-paid or sent.
 */
export function invoiceStatus(inv: { state: InvoiceState; total: number; paid: number; dueDate: string | null }, today: string): InvoiceStatus {
  if (inv.state !== "sent") return inv.state;
  if (inv.paid >= inv.total) return "paid";
  if (inv.dueDate && inv.dueDate < today) return "overdue";
  return inv.paid > 0 ? "part_paid" : "sent";
}

// ---------------------------------------------------------------------------
// Payments
// ---------------------------------------------------------------------------

export const PAYMENT_METHODS = [
  { id: "bank", label: "Bank transfer" },
  { id: "card", label: "Card" },
  { id: "cheque", label: "Cheque" },
  { id: "cash", label: "Cash" },
  { id: "other", label: "Other" },
] as const;
export const PaymentMethod = z.enum(["bank", "card", "cheque", "cash", "other"]);
export type PaymentMethod = z.infer<typeof PaymentMethod>;

export const IsoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use a date like 2026-12-21");

export const PaymentInput = z.object({
  amount: z.number().int().positive(),
  date: IsoDate,
  method: PaymentMethod.default("bank"),
  reference: z.string().trim().max(120).default(""),
  note: z.string().trim().max(500).default(""),
});
export type PaymentInput = z.infer<typeof PaymentInput>;

// ---------------------------------------------------------------------------
// Numbering
// ---------------------------------------------------------------------------

/**
 * Invoice numbers follow a team pattern: `#` marks the number and how many
 * digits it is padded to, `{YYYY}` / `{YY}` put in the year of issue.
 * "INV-####" → INV-0001; "INV-{YYYY}-###" → INV-2026-001. Numbers are given
 * when an invoice is sent, so the sequence has no gaps.
 */
export const DEFAULT_INVOICE_NUMBER_PATTERN = "INV-####";
export const INVOICE_NUMBER_PATTERN_MAX = 30;

export function isInvoiceNumberPattern(pattern: string): boolean {
  const p = pattern.trim();
  return p.length > 0 && p.length <= INVOICE_NUMBER_PATTERN_MAX && (p.replace(/\{YYYY\}|\{YY\}/g, "").match(/#+/g) ?? []).length === 1;
}

export function formatInvoiceNumber(pattern: string, n: number, issueDate: string): string {
  const p = isInvoiceNumberPattern(pattern) ? pattern.trim() : DEFAULT_INVOICE_NUMBER_PATTERN;
  const year = issueDate.slice(0, 4);
  return p
    .replace(/\{YYYY\}/g, year)
    .replace(/\{YY\}/g, year.slice(2))
    .replace(/#+/, (h) => String(n).padStart(h.length, "0"));
}

// ---------------------------------------------------------------------------
// Team settings
// ---------------------------------------------------------------------------

/** The company block on proposals and invoices, beside the team logo. */
export const CompanyDetails = z.object({
  legalName: z.string().trim().max(200).optional(),
  address: z.string().trim().max(1000).optional(),
  phone: z.string().trim().max(60).optional(),
  email: z.string().trim().max(200).optional(),
  website: z.string().trim().max(200).optional(),
  /** VAT / GST / EIN number, printed on invoices. */
  taxNumber: z.string().trim().max(60).optional(),
});
export type CompanyDetails = z.infer<typeof CompanyDetails>;

/** How a team invoices. Every field optional; missing ones use the defaults above. */
export const InvoiceSettings = z.object({
  numberPattern: z.string().trim().max(INVOICE_NUMBER_PATTERN_MAX).refine(isInvoiceNumberPattern, "Put one run of # where the number goes, e.g. INV-####").optional(),
  terms: PaymentTerms.optional(),
  /** Bank details and how to pay, printed on every invoice. */
  paymentInstructions: z.string().trim().max(1000).optional(),
  footer: z.string().trim().max(500).optional(),
  /** Accounting export: the income account and tax type lines are coded to. */
  xeroAccountCode: z.string().trim().max(20).optional(),
  xeroTaxType: z.string().trim().max(60).optional(),
  quickbooksItem: z.string().trim().max(100).optional(),
});
export type InvoiceSettings = z.infer<typeof InvoiceSettings>;

export { CurrencyCode as InvoiceCurrency };
