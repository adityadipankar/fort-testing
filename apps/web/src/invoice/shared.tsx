import type { ClientInvoice, Invoice, InvoiceSync } from "@signal/client";
import { docFont } from "../ui/docFont";
import { INVOICE_STATUS_LABEL, formatMoney, type InvoiceStatus } from "@signal/core";
import { DESK_CSS, renderInvoice } from "@signal/report";
import { size, space } from "@signal/tokens";
import { useEffect, useMemo, useRef, useState } from "react";

const PX_PER_MM = 96 / 25.4;

export const money = (amount: number, currency: string) => formatMoney({ amount, currency });

/** "1,234.50" or "1234.5" → 123450 minor units; null when it isn't a number. */
export function parseMoney(s: string): number | null {
  const t = s.replace(/[\s,]/g, "");
  if (!/^-?\d*(\.\d{0,2})?$/.test(t) || t === "" || t === "-" || t === ".") return null;
  return Math.round(Number(t) * 100);
}
export const moneyText = (minor: number) => (minor / 100).toFixed(2);

export function StatusChip({ status }: { status: InvoiceStatus }) {
  return <span className={`status inv-${status}`}>{INVOICE_STATUS_LABEL[status]}</span>;
}

/** "In Xero" / "QuickBooks failed": where a sent invoice stands in the team's accounting apps. */
export function SyncChips({ accounting }: { accounting?: InvoiceSync[] }) {
  if (!accounting?.length) return null;
  return (
    <>
      {accounting.map((a) => (
        <span key={a.provider} className={`chip ${a.state === "failed" ? "warn" : ""}`} title={a.state === "failed" ? (a.error ?? "") : `${a.label} ${a.remoteNumber ?? ""}`}>
          {a.state === "failed" ? `${a.label} failed` : `In ${a.label}`}
        </span>
      ))}
    </>
  );
}

/** The invoice drawn as it prints, the same for the team and the client. */
export function invoiceHtml(inv: Invoice | ClientInvoice) {
  const p = inv.print!;
  return renderInvoice({
    number: inv.number,
    status: inv.status,
    issueDate: inv.issueDate,
    dueDate: inv.dueDate,
    currency: inv.currency,
    lines: inv.lines,
    subtotal: inv.subtotal,
    taxes: inv.taxes,
    total: inv.total,
    paid: inv.paid,
    billTo: inv.billTo,
    company: p.company,
    project: p.project,
    reference: inv.reference,
    terms: p.terms,
    paymentInstructions: p.paymentInstructions,
    notes: inv.notes,
    footer: p.footer,
    madeWith: p.madeWith,
    font: docFont(p.font),
  });
}

/** Clears the file name that floats over the top left corner in the editor. */
const HEAD_ROOM = size.topbar + space[6];

/** The invoice's pages in a frame, fitted to the width. `headRoom` starts them below the editor's floating file name; scrolling takes them under it. */
export function InvoicePaper({ inv, headRoom = false }: { inv: Invoice | ClientInvoice; headRoom?: boolean }) {
  const r = useMemo(() => invoiceHtml(inv), [inv]);
  const frame = useRef<HTMLIFrameElement>(null);
  const [width, setWidth] = useState(0);
  const [loaded, setLoaded] = useState(0);
  useEffect(() => {
    const el = frame.current?.parentElement;
    if (!el) return;
    const ro = new ResizeObserver(() => setWidth(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  useEffect(() => {
    const d = frame.current?.contentDocument;
    if (!d?.head || !width) return;
    if (!d.getElementById("desk")) {
      const st = d.createElement("style");
      st.id = "desk";
      st.textContent = DESK_CSS;
      d.head.appendChild(st);
    }
    const zoom = Math.min(1, (width - 48) / (r.widthMm * PX_PER_MM));
    d.documentElement.style.zoom = String(zoom);
    if (headRoom) d.body.style.paddingTop = `${HEAD_ROOM / zoom}px`;
  }, [width, r, loaded, headRoom]);
  return (
    <div className="client-pages">
      <iframe ref={frame} title="Invoice" className="client-pages-frame" srcDoc={r.html} onLoad={() => setLoaded((n) => n + 1)} />
    </div>
  );
}
