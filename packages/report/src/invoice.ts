import {
  INVOICE_STATUS_LABEL,
  formatMoney,
  lineAmount,
  paperMm,
  taxLabel,
  type BillTo,
  type CompanyDetails,
  type InvoiceLine,
  type InvoiceStatus,
  type PaperOrientation,
  type PaperSize,
} from "@signal/core";
import { fontWeight, opacity, palette, print } from "@signal/tokens";
import { paperCss, MADE_WITH_URL } from "./proposalDoc";
import { docFontCss, type DocFont } from "./docFont";
import { FONT_FACE, formatDate, iosPageCss, toPoints } from "./report";
import { esc } from "./svg";

/**
 * An invoice drawn as print-ready HTML, in the proposal's paper style: the
 * team's logo and company details, who it's to, the lines, taxes, what has
 * been paid and the balance due, and how to pay. The client sees exactly
 * this on the invoice link; "Download PDF" prints it.
 */

export interface InvoiceDocInput {
  /** Null on a draft (numbers are given when an invoice is sent). */
  number: string | null;
  status: InvoiceStatus;
  issueDate: string | null;
  dueDate: string | null;
  currency: string;
  lines: InvoiceLine[];
  subtotal: number;
  taxes: { name: string; percent: number; amount: number }[];
  total: number;
  paid: number;
  billTo: BillTo;
  company: { name: string; logo?: string; details?: CompanyDetails };
  /** The team's own typeface, when it chose one for proposals and invoices. */
  font?: DocFont | null;
  project?: { name: string; site?: string };
  /** What it bills, e.g. "Proposal “Frankfurt HQ” · Deposit (50%)". */
  reference?: string;
  terms?: string;
  paymentInstructions?: string;
  notes?: string;
  footer?: string;
  paper?: PaperSize;
  orientation?: PaperOrientation;
  locale?: string;
  units?: "css" | "points";
  preview?: boolean;
  /** Free plan footer, as on proposals. */
  madeWith?: boolean;
}

export interface InvoiceRender {
  html: string;
  head: string;
  pages: string[];
  widthMm: number;
  heightMm: number;
}

/** Rough row heights (mm) for splitting long invoices over pages. */
const ROW_MM = 9;
const FIRST_PAGE_TOP_MM = 118;
const NEXT_PAGE_TOP_MM = 30;
const TOTALS_MM = 70;

function invoiceCss(): string {
  return `
.inv { position: absolute; left: 7mm; right: 7mm; top: 7mm; bottom: 12mm; display: flex; flex-direction: column; }
.inv-top { display: flex; justify-content: space-between; align-items: flex-start; gap: ${print.space[8]}mm; }
.inv-top .logo { object-position: left top; }
.inv-title { text-align: right; }
.inv-title .no { font-size: ${print.type.subtitle}pt; margin-top: ${print.space[3]}mm; }
.inv-co { margin-top: ${print.space[8]}mm; display: grid; grid-template-columns: 1fr 1fr; column-gap: ${print.space[8]}mm; }
.inv-co p { font-size: ${print.type.caption}pt; line-height: ${print.line.body}; white-space: pre-line; }
.inv-co p.ink { color: ${palette.print.ink}; }
.inv-co .lbl, .inv-pay .lbl { font-size: ${print.type.caption}pt; text-transform: uppercase; letter-spacing: ${print.tracking.caps}; margin-bottom: ${print.space[2]}mm; padding-top: ${print.space[2]}mm; border-top: ${print.rule}pt solid ${palette.print.line}; }
.inv-meta { margin-top: ${print.space[8]}mm; }
.inv-lines { margin-top: ${print.space[8]}mm; }
.inv-lines col.q { width: 12%; }
.inv-lines col.u { width: 18%; }
.inv-lines col.a { width: 18%; }
.inv-totals { margin-top: ${print.space[6]}mm; margin-left: auto; width: 55%; }
.inv-totals td { padding: ${print.space[3]}mm 0; }
.inv-totals tr.due td { border-top: ${print.rule}pt solid ${palette.print.line}; color: ${palette.print.ink}; font-size: ${print.type.lead}pt; padding-top: ${print.space[5]}mm; }
.inv-pay { margin-top: auto; display: grid; grid-template-columns: 1fr 1fr; column-gap: ${print.space[8]}mm; }
.inv-pay p { font-size: ${print.type.caption}pt; line-height: ${print.line.body}; white-space: pre-line; color: ${palette.print.ink}; }
.inv-foot { margin-top: ${print.space[6]}mm; font-size: ${print.type.caption}pt; color: ${palette.print.grey}; white-space: pre-line; }
.inv-cont { font-size: ${print.type.caption}pt; color: ${palette.print.grey}; margin-top: ${print.space[5]}mm; }
.stamp { position: absolute; top: 46mm; right: 7mm; font-size: ${print.type["display-sm"]}pt; font-weight: ${fontWeight.semibold}; letter-spacing: ${print.tracking.caps}; color: ${palette.print.ink}; opacity: ${opacity.muted}; border: ${print.rule * 4}pt solid currentColor; padding: ${print.space[2]}mm ${print.space[5]}mm; transform: rotate(-8deg); }
`;
}

export function renderInvoice(input: InvoiceDocInput): InvoiceRender {
  const locale = input.locale ?? "en-US";
  const paper = input.paper ?? "A4";
  const orientation = input.orientation ?? "portrait";
  const { widthMm: W, heightMm: H } = paperMm(paper, orientation);
  const money = (amount: number) => formatMoney({ amount, currency: input.currency }, locale);
  const day = (iso: string | null) => (iso ? formatDate(`${iso}T12:00:00Z`, locale).date : "—");
  const d = input.company.details ?? {};
  const companyName = d.legalName || input.company.name || "RiggStudio";

  const brand = input.company.logo
    ? `<img class="logo" src="${esc(input.company.logo)}" alt="${esc(companyName)}">`
    : `<div class="wordmark">${esc(companyName)}</div>`;
  const title = `<div class="inv-title"><h2 class="big">Invoice</h2><div class="no">${esc(input.number ?? "Draft")}</div></div>`;
  const companyLines = [companyName, d.address, [d.phone, d.email].filter(Boolean).join(" · "), d.website, d.taxNumber ? `Tax no. ${d.taxNumber}` : ""].filter(Boolean) as string[];
  const b = input.billTo;
  const billLines = [b.name, b.address, b.email, b.taxNumber ? `Tax no. ${b.taxNumber}` : ""].filter(Boolean);
  const parties = `<div class="inv-co">
      <div><div class="lbl">From</div><p class="ink">${esc(companyLines.join("\n"))}</p></div>
      <div><div class="lbl">Bill to</div><p class="ink">${esc(billLines.join("\n") || "—")}</p></div>
    </div>`;
  const meta = [
    ["Invoice number", input.number ?? "Draft"],
    ["Issue date", day(input.issueDate)],
    ["Due date", day(input.dueDate)],
    ["Terms", input.terms ?? ""],
    ["Project", input.project ? [input.project.name, input.project.site].filter(Boolean).join(" · ") : ""],
    ["For", input.reference ?? ""],
  ].filter(([, v]) => v);
  const fields = `<div class="fields inv-meta">${meta.map(([k, v]) => `<div><span>${esc(k!)}</span><span>${esc(v!)}</span></div>`).join("")}</div>`;

  const row = (l: InvoiceLine) =>
    `<tr><td class="ink">${esc(l.description || "—")}</td><td class="num">${esc(String(Number(l.quantity.toFixed(3))))}</td><td class="num">${esc(money(l.unitAmount))}</td><td class="num">${esc(money(lineAmount(l)))}</td></tr>`;
  const table = (rows: InvoiceLine[]) =>
    `<table class="inv-lines"><colgroup><col><col class="q"><col class="u"><col class="a"></colgroup><thead><tr><th>Description</th><th class="num">Qty</th><th class="num">Unit price</th><th class="num">Amount</th></tr></thead><tbody>${rows.map(row).join("")}</tbody></table>`;
  const balance = input.total - input.paid;
  const totals = `<table class="inv-totals"><tbody>
      <tr><td>Subtotal</td><td class="num">${esc(money(input.subtotal))}</td></tr>
      ${input.taxes.map((t) => `<tr><td>${esc(taxLabel(t))}</td><td class="num">${esc(money(t.amount))}</td></tr>`).join("")}
      <tr><td class="ink">Total ${esc(input.currency)}</td><td class="num ink">${esc(money(input.total))}</td></tr>
      ${input.paid ? `<tr><td>Paid</td><td class="num">${esc(money(-input.paid))}</td></tr>` : ""}
      <tr class="due"><td>Balance due</td><td class="num">${esc(money(Math.max(0, balance)))}</td></tr>
    </tbody></table>`;
  const pay = `<div class="inv-pay">
      <div>${input.paymentInstructions ? `<div class="lbl">How to pay</div><p>${esc(input.paymentInstructions)}</p>` : ""}</div>
      <div>${input.notes ? `<div class="lbl">Notes</div><p>${esc(input.notes)}</p>` : ""}</div>
    </div>${input.footer ? `<div class="inv-foot">${esc(input.footer)}</div>` : ""}`;
  const stamp = input.status === "paid" || input.status === "void" ? `<div class="stamp">${esc(INVOICE_STATUS_LABEL[input.status].toUpperCase())}</div>` : "";

  // Split the lines over pages: the first page carries the header, the last the totals.
  const lines = input.lines;
  const fitFirst = Math.max(1, Math.floor((H - FIRST_PAGE_TOP_MM - 12) / ROW_MM));
  const fitNext = Math.max(1, Math.floor((H - NEXT_PAGE_TOP_MM - 12) / ROW_MM));
  const chunks: InvoiceLine[][] = [];
  let rest = lines.slice();
  let first = true;
  do {
    const room = first ? fitFirst : fitNext;
    const fitsWithTotals = rest.length * ROW_MM + TOTALS_MM <= (first ? H - FIRST_PAGE_TOP_MM - 12 : H - NEXT_PAGE_TOP_MM - 12);
    const take = fitsWithTotals ? rest.length : Math.min(room, Math.max(1, rest.length - 1));
    chunks.push(rest.slice(0, take));
    rest = rest.slice(take);
    first = false;
  } while (rest.length);
  if (lines.length && chunks[chunks.length - 1]!.length * ROW_MM + TOTALS_MM > H - NEXT_PAGE_TOP_MM - 12) chunks.push([]);

  const madeWith = input.madeWith ? `<a class="made" href="${MADE_WITH_URL}">Made with Rigg</a>` : "";
  const pages = chunks.map((rows, i) => {
    const last = i === chunks.length - 1;
    const top = i === 0 ? `<div class="inv-top">${brand}${title}</div>${parties}${fields}` : `<div class="inv-top">${brand}<div class="inv-title"><div class="no">${esc(input.number ?? "Draft")} · continued</div></div></div>`;
    const body = `${rows.length ? table(rows) : ""}${last ? `${totals}${pay}` : `<div class="inv-cont">Continued on the next page</div>`}`;
    return `<section class="page" data-page="${i + 1}" data-pages="${chunks.length}"><div class="inv">${top}${body}</div>${i === 0 ? stamp : ""}${madeWith}</section>`;
  });

  const fix = input.units === "points" ? toPoints : (s: string) => s;
  const docTitle = `${input.number ?? "Draft invoice"}${input.project ? ` - ${input.project.name}` : ""}`;
  const head = `<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(docTitle)}</title><style>${FONT_FACE}${fix(
    paperCss({ paper, orientation }, { preview: input.preview }) + invoiceCss(),
  )}${input.units === "points" ? iosPageCss(W, H) : ""}${docFontCss(input.font)}</style>`;
  const out = pages.map(fix);
  return { html: `<!DOCTYPE html><html><head>${head}</head><body>${out.join("\n")}</body></html>`, head, pages: out, widthMm: W, heightMm: H };
}
