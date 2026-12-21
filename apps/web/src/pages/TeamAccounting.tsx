import type { AccountingOptions, AccountingOverview, AccountingProvider, AccountingSettings } from "@signal/client";
import { useCallback, useEffect, useState } from "react";
import { ApiError, api } from "../api";
import { timeAgo } from "../editor/Comments";
import { navigate, useLocation } from "../router";
import { confirmDialog } from "../ui/Dialog";
import { Icon } from "../ui/Icon";
import { Select } from "../ui/Select";
import { toast } from "../ui/Toast";

const message = (e: unknown) => (e instanceof ApiError ? e.message : "Something went wrong. Try again.");

const BLURB: Record<AccountingProvider, string> = {
  quickbooks: "QuickBooks Online: each sent invoice becomes a QuickBooks invoice, with its customer, lines and tax. Payments and voids follow.",
  xero: "Xero: each sent invoice becomes an approved Xero sales invoice, with its contact, lines and tax. Payments and voids follow.",
};

/**
 * Team › Accounting: connect QuickBooks Online or Xero once, and every
 * invoice sent from Rigg goes to the books with its client, lines and tax;
 * payments recorded in Rigg and voids follow. Owners and admins connect and
 * choose the accounts; Rigg fills in a first guess on connecting.
 */
export function TeamAccounting() {
  const [data, setData] = useState<AccountingOverview | null>(null);
  const [error, setError] = useState("");
  const { query } = useLocation();
  const load = useCallback(() => api.accounting().then(setData, (e) => setError(message(e))), []);
  useEffect(() => {
    void load();
  }, [load]);
  // Back from QuickBooks / Xero: say how it went, then tidy the address.
  const done = query.get("accounting");
  const failed = query.get("accounting_error");
  useEffect(() => {
    if (!done && !failed) return;
    if (failed) toast(failed);
    else toast(`${done === "xero" ? "Xero" : "QuickBooks"} connected`);
    navigate("/team/accounting", { replace: true });
  }, [done, failed]);

  if (!data) return <div className="empty">{error || "Loading…"}</div>;
  return (
    <>
      <div className="card-block">
        <p className="muted">
          Write invoices in Rigg; your books stay in your accounting app. Connect it once and each invoice you send goes over with its client, lines and tax. Payments you record here, and voids,
          follow. An invoice number that's already there (say, from an earlier CSV import) is linked, not added twice.
        </p>
      </div>
      {data.providers.map((p) => (
        <ProviderBlock key={p.id} p={p} canManage={data.canManage} reload={load} />
      ))}
    </>
  );
}

function ProviderBlock({ p, canManage, reload }: { p: AccountingOverview["providers"][number]; canManage: boolean; reload: () => Promise<unknown> }) {
  const [busy, setBusy] = useState(false);
  const conn = p.connection;
  const connect = async () => {
    setBusy(true);
    try {
      const { url } = await api.connectAccounting(p.id);
      window.location.assign(url);
    } catch (e) {
      toast(message(e));
      setBusy(false);
    }
  };
  const disconnect = async () => {
    if (!(await confirmDialog({ title: `Disconnect ${p.label}?`, body: `Invoices already in ${conn?.tenantName} stay there. New ones won't go over until you connect again.`, action: "Disconnect", danger: true })))
      return;
    try {
      await api.disconnectAccounting(p.id);
      await reload();
    } catch (e) {
      toast(message(e));
    }
  };
  const pushAll = async () => {
    try {
      const { queued } = await api.pushAllToAccounting(p.id);
      toast(queued ? `Sending ${queued} ${queued === 1 ? "invoice" : "invoices"} to ${p.label}` : `Every sent invoice is already in ${p.label}`);
    } catch (e) {
      toast(message(e));
    }
  };

  return (
    <div className="card-block acct-provider">
      <div className="row">
        <h3 className="grow">{p.label}</h3>
        {conn && <span className={`chip ${conn.broken ? "warn" : ""}`}>{conn.broken ? "Needs reconnecting" : conn.sandbox ? "Connected · sandbox" : "Connected"}</span>}
      </div>
      {!conn && (
        <>
          <p className="muted text-caption">{BLURB[p.id]}</p>
          {!p.available ? (
            <p className="hint">{p.label} isn't set up on this server yet.</p>
          ) : canManage ? (
            <button className="btn primary" disabled={busy} onClick={() => void connect()}>
              <Icon name="link" size="sm" /> Connect {p.label}
            </button>
          ) : (
            <p className="hint">Ask a team owner or admin to connect {p.label}.</p>
          )}
        </>
      )}
      {conn && (
        <>
          <p className="muted text-caption">
            {conn.tenantName}
            {conn.homeCurrency ? ` · ${conn.homeCurrency}` : ""} · connected by {conn.connectedByName || "a team admin"} {timeAgo(conn.connectedAt)}
          </p>
          {conn.broken && <p className="hint pattern-error">{p.label} stopped accepting Rigg's sign-in (it lasts about 100 days unused, or someone disconnected Rigg there). Reconnect to carry on.</p>}
          {canManage && <ConnectionSettings provider={p.id} label={p.label} settings={conn.settings} broken={conn.broken} reload={reload} />}
          {canManage && (
            <div className="row mt-sm">
              {conn.broken ? (
                <button className="btn primary" disabled={busy} onClick={() => void connect()}>
                  <Icon name="link" size="sm" /> Reconnect
                </button>
              ) : (
                <button className="btn" onClick={() => void pushAll()} title={`Send every sent invoice that isn't in ${p.label} yet`}>
                  <Icon name="sync" size="sm" /> Push sent invoices
                </button>
              )}
              <span className="grow" />
              <button className="btn ghost" onClick={() => void disconnect()}>
                Disconnect
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}

/** The accounts and tax codes invoices are booked to, picked from the company's own lists. */
function ConnectionSettings({
  provider,
  label,
  settings,
  broken,
  reload,
}: {
  provider: AccountingProvider;
  label: string;
  settings: AccountingSettings & { autoPush: boolean };
  broken: boolean;
  reload: () => Promise<unknown>;
}) {
  const [options, setOptions] = useState<AccountingOptions | null>(null);
  const [problem, setProblem] = useState("");
  useEffect(() => {
    if (broken) return;
    api.accountingOptions(provider).then(setOptions, (e) => setProblem(message(e)));
  }, [provider, broken]);
  const save = async (patch: Parameters<typeof api.updateAccounting>[1]) => {
    try {
      await api.updateAccounting(provider, patch);
      await reload();
    } catch (e) {
      toast(message(e));
    }
  };
  const picker = (key: "accountCode" | "itemId" | "taxCode" | "noTaxCode" | "paymentAccount", list: { id: string; name: string }[], none: string, aria: string) => (
    <Select aria-label={aria} value={settings[key] ?? ""} onChange={(e) => void save({ [key]: e.target.value })}>
      <option value="">{none}</option>
      {list.map((o) => (
        <option key={o.id} value={o.id}>
          {o.name}
        </option>
      ))}
      {settings[key] && !list.some((o) => o.id === settings[key]) && <option value={settings[key]}>{settings[key]}</option>}
    </Select>
  );

  return (
    <div className="pricing-grid mt-sm">
      <span className="pricing-label">Send automatically</span>
      <label className="row">
        <input type="checkbox" checked={settings.autoPush} onChange={(e) => void save({ autoPush: e.target.checked })} />
        <span className="text-caption muted">Each invoice when it's sent, then its payments and a void</span>
      </label>
      {problem && <p className="hint pattern-error">{problem}</p>}
      {options && provider === "xero" && (
        <>
          <span className="pricing-label">Sales account</span>
          {picker("accountCode", options.sales, "Choose an account", "Xero sales account")}
          <span className="pricing-label">Tax rate</span>
          {picker("taxCode", options.taxes, "Match the invoice's tax %", "Xero tax rate for taxed invoices")}
          <span className="pricing-label">No tax</span>
          {picker("noTaxCode", options.taxes, "Match 0%", "Xero tax rate for untaxed invoices")}
          <span className="pricing-label">Payments into</span>
          {picker("paymentAccount", options.payments, "Choose a bank account", "Xero bank account for payments")}
        </>
      )}
      {options && provider === "quickbooks" && (
        <>
          <span className="pricing-label">Product/service</span>
          {picker("itemId", options.sales, "Rigg services (made for you)", "QuickBooks product or service")}
          <span className="pricing-label">Tax code</span>
          {picker("taxCode", options.taxes, "Match the invoice's tax %", "QuickBooks tax code")}
          <span className="pricing-label">No tax code</span>
          {picker("noTaxCode", options.taxes, "Match 0%", "QuickBooks tax code for untaxed invoices")}
          <span className="pricing-label">Deposit to</span>
          {picker("paymentAccount", options.payments, "Undeposited Funds", "QuickBooks deposit account")}
        </>
      )}
      {!options && !problem && !broken && <p className="hint">Loading {label}'s accounts…</p>}
    </div>
  );
}
