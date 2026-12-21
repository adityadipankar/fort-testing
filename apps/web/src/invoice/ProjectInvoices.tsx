import type { InvoiceList } from "@signal/client";
import { convertMoney } from "@signal/core";
import { useEffect, useMemo, useState } from "react";
import { ApiError, api } from "../api";
import { linkProps, navigate } from "../router";
import { Icon } from "../ui/Icon";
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

  const figures = useMemo(() => {
    if (!data) return null;
    const team = { ...data.pricing, currency: data.pricing.base };
    const sum = (f: (i: InvoiceList["invoices"][number]) => number) =>
      data.invoices.filter((i) => i.state === "sent").reduce((n, i) => n + (convertMoney({ amount: Math.max(0, f(i)), currency: i.currency }, team)?.amount ?? 0), 0);
    return { currency: data.pricing.base, billed: sum((i) => i.total), paid: sum((i) => i.paid), owed: sum((i) => i.total - i.paid) };
  }, [data]);

  // Nothing to show: no invoices yet and either no plan for them or no right to make one.
  if (!data || (!data.invoices.length && (!canEdit || (data.enforced && data.plan === "free")))) return null;

  const create = () =>
    api.createInvoice(projectId).then(
      (inv) => navigate(`/invoices/${inv.id}`),
      (e) => toast(e instanceof ApiError ? e.message : "Couldn't make the invoice. Try again."),
    );

  return (
    <section className="room" aria-label="Invoices">
      <div className="room-head">
        <strong className="room-name grow">Invoices</strong>
        {figures && data.invoices.some((i) => i.state === "sent") && (
          <span className="faint text-caption">
            Billed {money(figures.billed, figures.currency)} · Paid {money(figures.paid, figures.currency)} · Outstanding {money(figures.owed, figures.currency)}
          </span>
        )}
        {canEdit && !(data.enforced && data.plan === "free") && (
          <button className="btn ghost small" onClick={() => void create()}>
            <Icon name="plus" size="sm" /> Invoice
          </button>
        )}
      </div>
      {data.invoices.length === 0 ? (
        <p className="faint text-caption">No invoices yet. Raise them from an accepted proposal's Billing, or add one here.</p>
      ) : (
        <table className="admin-table inv-table">
          <thead>
            <tr>
              <th>Number</th>
              <th>Client</th>
              <th>For</th>
              <th>Due</th>
              <th className="num">Total</th>
              <th className="num">Balance</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {data.invoices.map((i) => (
              <tr key={i.id} className="inv-row" onClick={() => navigate(`/invoices/${i.id}`)}>
                <td className="mono">
                  <a {...linkProps(`/invoices/${i.id}`)} onClick={(e) => e.stopPropagation()}>
                    {i.number ?? "Draft"}
                  </a>
                </td>
                <td className="ellipsis">{i.billTo.name || "—"}</td>
                <td className="ellipsis faint">{i.reference}</td>
                <td className="faint">{i.dueDate ?? "—"}</td>
                <td className="num mono">{money(i.total, i.currency)}</td>
                <td className="num mono">{i.state === "sent" ? money(Math.max(0, i.total - i.paid), i.currency) : "—"}</td>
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
