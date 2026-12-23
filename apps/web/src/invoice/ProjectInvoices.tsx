import type { InvoiceList } from "@signal/client";
import { convertMoney } from "@signal/core";
import { useEffect, useMemo, useState } from "react";
import { ApiError, api } from "../api";
import { fileLinkProps, navigate, openFile } from "../router";
import { Icon } from "../ui/Icon";
import { useReloadOnReturn } from "../ui/RemoteUpdates";
import { toast } from "../ui/Toast";
import { StatusChip, money } from "./shared";

/**
 * A project's invoices on its page: what's been billed, paid and is still
 * owed, and each invoice, so a job reads from proposal to payment in one
 * place. The dashboard's Invoices view stays the team-wide list.
 */
export function ProjectInvoices({ projectId, canEdit }: { projectId: string; canEdit: boolean }) {
  const [data, setData] = useState<InvoiceList | null>(null);
  useEffect(() => {
    api.invoices({ projectId }).then(setData, () => setData(null));
  }, [projectId]);
  useReloadOnReturn(() => api.invoices({ projectId }).then(setData, () => {}));

  const figures = useMemo(() => {
    if (!data) return null;
    const team = { ...data.pricing, currency: data.pricing.base };
    const sum = (f: (i: InvoiceList["invoices"][number]) => number) =>
      data.invoices.filter((i) => i.state === "sent").reduce((n, i) => n + (convertMoney({ amount: Math.max(0, f(i)), currency: i.currency }, team)?.amount ?? 0), 0);
    return { currency: data.pricing.base, billed: sum((i) => i.total), paid: sum((i) => i.paid), owed: sum((i) => i.total - i.paid) };
  }, [data]);

  if (!data) return null;
  const locked = data.enforced && data.plan === "free";

  const create = () =>
    api.createInvoice(projectId).then(
      (inv) => navigate(`/invoices/${inv.id}`),
      (e) => toast(e instanceof ApiError ? e.message : "Couldn't make the invoice. Try again."),
    );

  return (
    <section className="room project-invoices" aria-label="Invoices">
      <div className="room-head">
        {figures && data.invoices.some((i) => i.state === "sent") && (
          <span className="muted">
            Billed {money(figures.billed, figures.currency)} · Paid {money(figures.paid, figures.currency)} · Outstanding {money(figures.owed, figures.currency)}
          </span>
        )}
        <span className="grow" />
        {canEdit && !locked && (
          <button className="btn ghost small" onClick={() => void create()}>
            <Icon name="plus" size="sm" /> Invoice
          </button>
        )}
      </div>
      {data.invoices.length === 0 ? (
        <div className="empty">
          {locked
            ? "Invoicing is on the Pro and Team plans: bill accepted proposals in stages, record payments, and export to Xero or QuickBooks."
            : canEdit
              ? "No invoices yet. Raise them from an accepted proposal (Share, then Billing and invoices), or add one with Invoice above."
              : "No invoices yet."}
        </div>
      ) : (
        <table className="admin-table inv-table">
          <thead>
            <tr>
              <th>Number</th>
              <th>Client</th>
              <th>Due</th>
              <th className="num">Amount</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {data.invoices.map((i) => (
              <tr key={i.id} className="inv-row" onClick={(e) => e.detail < 2 && openFile(`/invoices/${i.id}`)}>
                <td className="mono">
                  <a {...fileLinkProps(`/invoices/${i.id}`)}>
                    {i.number ?? "Draft"}
                  </a>
                </td>
                <td className="ellipsis" title={i.reference || undefined}>{i.billTo.name || "—"}</td>
                <td className="faint">{i.dueDate ?? "—"}</td>
                <td className="num mono" title={i.state === "sent" && i.paid > 0 && i.paid < i.total ? `${money(i.total - i.paid, i.currency)} still due` : undefined}>
                  {money(i.total, i.currency)}
                </td>
                <td>
                  <StatusChip status={i.status} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}
