import type { ClientInvoice } from "@signal/client";
import { useEffect, useState } from "react";
import { nameFileTab } from "../analytics";
import { ApiError, api } from "../api";
import { BrandMark } from "../ui/Brand";
import { Icon } from "../ui/Icon";
import { printHtml } from "../ui/printFrame";
import { InvoicePaper, StatusChip, invoiceHtml, money } from "./shared";

/**
 * The page a client opens from an invoice's link (/i/<token>), without an
 * account: the invoice as it prints, what's due, how to pay, and a PDF.
 * Rigg takes no payments; the team records them.
 */
export function ClientInvoicePage({ token }: { token: string }) {
  const [inv, setInv] = useState<ClientInvoice | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    api.clientInvoice(token).then(setInv, (e) => setError(e instanceof ApiError ? e.message : "Couldn't reach the server. Check the connection and reload the page."));
  }, [token]);
  useEffect(() => {
    if (inv) nameFileTab(`Invoice ${inv.number}`, inv.print.company.name);
  }, [inv]);
  const balance = inv ? Math.max(0, inv.total - inv.paid) : 0;

  return (
    <div className="review-shell">
      <header className="topbar review-top">
        <BrandMark size={28} neutral />
        <strong className="ellipsis">{inv?.print.company.details.legalName || inv?.print.company.name || "Invoice"}</strong>
        <div className="grow" />
        <span className="muted text-caption">Invoice · no account needed</span>
      </header>
      {!inv ? (
        <div className="empty page">{error || "Loading…"}</div>
      ) : (
        <main className="review-main">
          <section className="review-content">
            <div className="review-title">
              <div className="grow">
                <span className="muted text-caption">{[inv.print.project.name, inv.reference].filter(Boolean).join(" · ")}</span>
                <h1 className="text-h3">Invoice {inv.number}</h1>
              </div>
              <button className="btn" onClick={() => void printHtml(invoiceHtml(inv).html)} title="Save the invoice as a PDF, or print it">
                <Icon name="pdf" /> Download PDF
              </button>
            </div>
            <InvoicePaper inv={inv} />
          </section>
          <aside className="review-side">
            <div className="review-panel">
              <StatusChip status={inv.status} />
              {inv.status === "void" ? (
                <p className="muted">This invoice was canceled. There's nothing to pay on it.</p>
              ) : (
                <>
                  <div className="inv-totals">
                    <span>Total</span>
                    <span className="mono">{money(inv.total, inv.currency)}</span>
                    {inv.paid > 0 && (
                      <>
                        <span>Paid</span>
                        <span className="mono">{money(inv.paid, inv.currency)}</span>
                      </>
                    )}
                    <strong>Balance due</strong>
                    <strong className="mono">{money(balance, inv.currency)}</strong>
                  </div>
                  {balance > 0 && <p className="muted text-caption">Due {inv.dueDate}.</p>}
                  {balance > 0 && inv.print.paymentInstructions && (
                    <div>
                      <h2 className="text-h4">How to pay</h2>
                      <p className="inv-pre">{inv.print.paymentInstructions}</p>
                    </div>
                  )}
                  {balance === 0 && <p className="muted">Paid in full. Thank you.</p>}
                </>
              )}
              <p className="faint text-caption">Questions about this invoice? Reply to the email it came with, or contact {inv.print.company.details.email || inv.print.company.name}.</p>
            </div>
          </aside>
        </main>
      )}
    </div>
  );
}
