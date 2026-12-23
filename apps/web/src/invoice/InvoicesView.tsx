import type { InvoiceList, InvoiceSummary, ProjectSummary } from "@signal/client";
import { convertMoney, type InvoiceStatus } from "@signal/core";
import { useEffect, useMemo, useState } from "react";
import { ApiError, api } from "../api";
import { fileLinkProps, linkProps, navigate, openFile } from "../router";
import { ContextMenu } from "../ui/ContextMenu";
import { downloadFile } from "../ui/download";
import { Icon } from "../ui/Icon";
import { useReloadOnReturn } from "../ui/RemoteUpdates";
import { toast } from "../ui/Toast";
import { StatusChip, SyncChips, money } from "./shared";

type Filter = "all" | "draft" | "open" | "overdue" | "paid";
const FILTERS: { id: Filter; label: string; has: (s: InvoiceStatus) => boolean }[] = [
  { id: "all", label: "All", has: () => true },
  { id: "draft", label: "Drafts", has: (s) => s === "draft" },
  { id: "open", label: "Unpaid", has: (s) => s === "sent" || s === "part_paid" || s === "overdue" },
  { id: "overdue", label: "Overdue", has: (s) => s === "overdue" },
  { id: "paid", label: "Paid", has: (s) => s === "paid" },
];

/**
 * Dashboard › Invoices: every invoice of the team's projects this person can
 * open, what's outstanding and overdue (in the team's currency), and the
 * export to Xero or QuickBooks.
 */
export function InvoicesView() {
  const [data, setData] = useState<InvoiceList | null>(null);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [exportAt, setExportAt] = useState<{ x: number; y: number } | null>(null);
  const [newAt, setNewAt] = useState<{ x: number; y: number } | null>(null);
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  useEffect(() => {
    api.invoices().then(setData, (e) => setError(e instanceof ApiError ? e.message : "Couldn't reach the server. Refresh to try again."));
  }, []);
  useReloadOnReturn(() => api.invoices().then(setData, () => {}));

  const figures = useMemo(() => {
    if (!data) return null;
    const p = data.pricing;
    const team = { ...p, currency: p.base };
    const inTeam = (amount: number, currency: string) => convertMoney({ amount: Math.max(0, amount), currency }, team);
    const month = new Date().toISOString().slice(0, 7);
    let outstanding = 0;
    let overdue = 0;
    let paidMonth = 0;
    let missing = false;
    for (const i of data.invoices) {
      if (i.state !== "sent") continue;
      const due = inTeam(i.total - i.paid, i.currency);
      if (!due) missing = true;
      else {
        outstanding += due.amount;
        if (i.status === "overdue") overdue += due.amount;
      }
      if (i.status === "paid" && (i.updatedAt ?? "").startsWith(month)) paidMonth += inTeam(i.total, i.currency)?.amount ?? 0;
    }
    return { currency: p.base, outstanding, overdue, paidMonth, missing };
  }, [data]);

  if (!data) return <div className="empty">{error || "Loading…"}</div>;
  const locked = data.enforced && data.plan === "free";
  const shown = data.invoices.filter((i) => FILTERS.find((f) => f.id === filter)!.has(i.status));
  const sent = data.invoices.filter((i) => i.state === "sent");
  const notExported = sent.filter((i) => !i.exportedAt);

  const exportAs = async (format: "xero" | "quickbooks", which: InvoiceSummary[]) => {
    try {
      const csv = await api.invoiceExport(format, which.map((i) => i.id));
      downloadFile(`invoices-${format}-${new Date().toISOString().slice(0, 10)}.csv`, csv, "text/csv;charset=utf-8");
      setData(await api.invoices());
      toast(`${which.length} ${which.length === 1 ? "invoice" : "invoices"} exported for ${format === "xero" ? "Xero" : "QuickBooks"}`);
    } catch (e) {
      toast(e instanceof ApiError ? e.message : "Couldn't export. Try again.");
    }
  };

  return (
    <div className="inv-list">
      {locked && (
        <div className="card-block">
          <h3>Invoicing is on the Pro and Team plans</h3>
          <p className="muted text-caption">Bill accepted proposals in stages, record payments, and send invoices to Xero or QuickBooks.</p>
          <button className="btn primary" onClick={() => navigate("/billing")}>
            See plans
          </button>
        </div>
      )}
      {figures && (
        <div className="inv-figures">
          <div>
            <span className="faint text-caption">Outstanding</span>
            <strong>{money(figures.outstanding, figures.currency)}</strong>
          </div>
          <div>
            <span className="faint text-caption">Overdue</span>
            <strong className={figures.overdue ? "tone-error" : ""}>{money(figures.overdue, figures.currency)}</strong>
          </div>
          <div>
            <span className="faint text-caption">Paid this month</span>
            <strong>{money(figures.paidMonth, figures.currency)}</strong>
          </div>
        </div>
      )}
      {figures?.missing && <p className="hint">Some invoices are in a currency the team has no exchange rate for, so they aren't in these figures. Add the rate on the Team page.</p>}
      <div className="row inv-toolbar">
        <div className="seg" role="group" aria-label="Show">
          {FILTERS.map((f) => (
            <button key={f.id} className={filter === f.id ? "on" : ""} aria-pressed={filter === f.id} onClick={() => setFilter(f.id)}>
              {f.label}
            </button>
          ))}
        </div>
        <span className="grow" />
        <button
          className="btn"
          disabled={!sent.length}
          aria-haspopup="menu"
          title="Download a file to import into your accounting tool"
          onClick={(e) => {
            const r = e.currentTarget.getBoundingClientRect();
            setExportAt({ x: r.right - 280, y: r.bottom + 4 });
          }}
        >
          <Icon name="download" size="sm" /> Export
        </button>
        <button
          className="btn primary"
          aria-haspopup="menu"
          title="A new invoice that isn't tied to a proposal stage"
          onClick={(e) => {
            const r = e.currentTarget.getBoundingClientRect();
            const at = { x: r.right - 280, y: r.bottom + 4 };
            api.projects().then(
              (p) => (setProjects(p.filter((x) => x.access?.role !== "view")), setNewAt(at)),
              () => toast("Couldn't load your projects. Check the connection and try again."),
            );
          }}
        >
          <Icon name="plus" size="sm" /> New invoice
        </button>
        {newAt && (
          <ContextMenu
            at={newAt}
            label="New invoice for"
            onClose={() => setNewAt(null)}
            items={
              projects.length
                ? projects.map((p) => ({
                    label: p.name,
                    onSelect: () =>
                      void api.createInvoice(p.id).then(
                        (inv) => navigate(`/invoices/${inv.id}`),
                        () => toast("Couldn't make the invoice. Check the connection and try again."),
                      ),
                  }))
                : [{ label: "No projects you can edit", disabled: true, onSelect: () => undefined }]
            }
          />
        )}
        {exportAt && (
          <ContextMenu
            at={exportAt}
            label="Export"
            onClose={() => setExportAt(null)}
            items={[
              { label: `Xero: ${notExported.length} not exported yet`, disabled: !notExported.length, onSelect: () => void exportAs("xero", notExported) },
              { label: `QuickBooks: ${notExported.length} not exported yet`, disabled: !notExported.length, onSelect: () => void exportAs("quickbooks", notExported) },
              "separator",
              { label: `Xero: all ${sent.length} sent`, onSelect: () => void exportAs("xero", sent) },
              { label: `QuickBooks: all ${sent.length} sent`, onSelect: () => void exportAs("quickbooks", sent) },
            ]}
          />
        )}
      </div>
      {shown.length === 0 ? (
        <div className="home-empty">
          <span className="tile lg sketch">
            <Icon name="invoice" />
          </span>
          <strong>{data.invoices.length ? "Nothing here" : "No invoices yet"}</strong>
          <p className="muted">
            {data.invoices.length
              ? "No invoices match this filter."
              : "Open an accepted proposal and choose Billing to invoice its deposit, progress and final stages, or choose New invoice for one of your own."}
          </p>
        </div>
      ) : (
        <div className="admin-table-wrap">
          <table className="admin-table inv-table">
            <thead>
              <tr>
                <th>Number</th>
                <th>Client</th>
                <th>Project</th>
                <th>For</th>
                <th>Due</th>
                <th className="num">Total</th>
                <th className="num">Balance</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((i) => (
                <tr key={i.id} className="inv-row" onClick={(e) => e.detail < 2 && openFile(`/invoices/${i.id}`)}>
                  <td className="mono">
                    <a {...fileLinkProps(`/invoices/${i.id}`)}>
                      {i.number ?? "Draft"}
                    </a>
                  </td>
                  <td className="ellipsis">{i.billTo.name || "—"}</td>
                  <td className="ellipsis">{i.projectName}</td>
                  <td className="ellipsis faint">{i.reference}</td>
                  <td className="faint">{i.dueDate ?? "—"}</td>
                  <td className="num mono">{money(i.total, i.currency)}</td>
                  <td className="num mono">{i.state === "sent" ? money(Math.max(0, i.total - i.paid), i.currency) : "—"}</td>
                  <td>
                    <span className="row inv-status-cell">
                      <StatusChip status={i.status} />
                      <SyncChips accounting={i.accounting} />
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
