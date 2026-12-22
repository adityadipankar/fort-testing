import type { AccountingOverview, Invoice, InvoiceSourceKind, InvoiceSources } from "@signal/client";
import { BOM_INVOICE_DETAILS, PAYMENT_METHODS, PAYMENT_TERMS, dueDateFor, formatMoney, type BomInvoiceDetail, invoiceTotals, lineAmount, taxLabel, type InvoiceLine, type PaymentTermsId } from "@signal/core";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { ApiError, api, newId } from "../api";
import { useTabTitle } from "../desktopTabs";
import { linkProps, navigate } from "../router";
import { AccountMenu } from "../ui/AccountMenu";
import { ContextMenu, type MenuItem } from "../ui/ContextMenu";
import { AppLoading } from "../ui/EditorLoading";
import { EditorHeader } from "../ui/EditorHeader";
import { FileName } from "../ui/FileMenu";
import { confirmDialog } from "../ui/Dialog";
import { HelpMenu } from "../ui/HelpMenu";
import { CompanyPanel } from "../ui/CompanyPanel";
import { useTeamChanged } from "../ui/SettingsDialog";
import { Icon } from "../ui/Icon";
import { PanelHandle, usePanelWidths } from "../ui/PanelResize";
import { printHtml } from "../ui/printFrame";
import { Select } from "../ui/Select";
import { toast } from "../ui/Toast";
import { InvoicePaper, StatusChip, invoiceHtml, money, moneyText, parseMoney } from "./shared";

const today = () => new Date().toISOString().slice(0, 10);
const errText = (e: unknown) => (e instanceof ApiError ? e.message : "Couldn't reach the server. Try again.");

type LineDraft = { id: string; description: string; quantity: string; unit: string };
const toDraft = (l: InvoiceLine): LineDraft => ({ id: l.id, description: l.description, quantity: String(l.quantity), unit: moneyText(l.unitAmount) });
const fromDraft = (l: LineDraft): InvoiceLine | null => {
  const quantity = Number(l.quantity);
  const unitAmount = parseMoney(l.unit);
  if (!Number.isFinite(quantity) || quantity < 0 || unitAmount === null) return null;
  return { id: l.id, description: l.description, quantity, unitAmount };
};

/**
 * One invoice: the paper as the client sees it, and beside it what to change
 * while it's a draft, then sending, payments and voiding once it's sent.
 */
export function InvoicePage({ invoiceId }: { invoiceId: string }) {
  const [inv, setInv] = useState<Invoice | null>(null);
  const [error, setError] = useState("");
  // Which tab the lines came from, kept for this invoice across reloads.
  const sourceKey = `rigg.invoice-source.${invoiceId}`;
  const [source, setSourceState] = useState<LineSource>(() => {
    const v = sessionStorage.getItem(sourceKey);
    return v === "flowmap" || v === "bom" ? v : "manual";
  });
  const setSource = (v: LineSource) => (setSourceState(v), sessionStorage.setItem(sourceKey, v));
  // Bumped when the lines are filled from a flowmap or BOM, so the draft's fields start again from them.
  const [filled, setFilled] = useState(0);
  const panelW = usePanelWidths();
  useEffect(() => {
    api.invoice(invoiceId).then(setInv, (e) => setError(errText(e)));
  }, [invoiceId]);
  // Company details, logo or payment details saved in Settings: redraw with them, leaving the draft alone.
  useTeamChanged(() => {
    api.invoice(invoiceId).then((n) => setInv((i) => i && { ...i, print: n.print }), () => undefined);
  });
  useEffect(() => {
    if (!inv) return;
    const before = document.title;
    document.title = `${inv.number ?? "Draft invoice"} · RiggStudio`;
    return () => void (document.title = before);
  }, [inv?.number]);

  useTabTitle(inv && invoiceName(inv));

  if (!inv) return error ? <div className="empty page">{error}</div> : <AppLoading />;
  const canEdit = inv.canEdit;

  return (
    <div className="shell folded" style={{ "--right-w": `${panelW.width("doc")}px` } as CSSProperties}>
      <EditorHeader
        panes={{ left: false, right: canEdit ? panelW.width("doc") : null }}
        left={
          <>
            <FileName name={invoiceName(inv)} readOnly onRename={() => undefined} menu={() => fileMenu(inv, setInv)} label="Invoice" />
            <StatusChip status={inv.status} />
          </>
        }
        right={
          <>
            {!canEdit && (
              <span className="chip" title="You can open and read this invoice, but not change it.">
                <Icon name="eye" size="sm" /> View only
              </span>
            )}
            <AccountMenu />
            {canEdit && <SendButton inv={inv} onChange={setInv} />}
          </>
        }
      />
      <div className={`workspace no-left inv-workspace${canEdit ? "" : " no-right"}`}>
        {canEdit && <PanelHandle side="doc" width={panelW.width("doc")} other={0} onResize={(w) => panelW.set("doc", w)} />}
        <main className="stage inv-stage">
          <InvoicePaper inv={inv} headRoom />
          <HelpMenu tour="invoice" canEdit={canEdit && inv.state === "draft"} guide={{ slug: "invoice-a-proposal", label: "Invoice guide" }} />
        </main>
        {/* For people who can change the invoice. View-only people see the page alone. */}
        {canEdit && <aside className="panel right inv-inspector" aria-label="Invoice">
          {inv.state === "draft" ? (
            <>
              {inv.kind === "manual" ? (
                <div className="panel-tabs" role="tablist" aria-label="Lines from" data-tour="invoice-source">
                  {LINE_SOURCES.map((t) => (
                    <button key={t.id} type="button" role="tab" aria-selected={source === t.id} className={`panel-tab${source === t.id ? " on" : ""}`} onClick={() => setSource(t.id)}>
                      {t.label}
                    </button>
                  ))}
                </div>
              ) : (
                <div className="panel-head">
                  <span className="grow">Draft</span>
                </div>
              )}
              {inv.kind === "manual" && source !== "manual" && <SourcePicker key={source} inv={inv} from={source} onFilled={(n) => (setInv({ ...n, print: inv.print }), setFilled((k) => k + 1))} />}
              <DraftPanel key={filled} inv={inv} onChange={setInv} />
            </>
          ) : (
            <SentPanel inv={inv} canEdit={canEdit} onChange={setInv} />
          )}
        </aside>}
      </div>
    </div>
  );
}

/** What the header calls an invoice: its number (or Draft) and who it's to. */
const invoiceName = (inv: Invoice) => `${inv.number ?? "Draft invoice"}${inv.billTo.name ? ` · ${inv.billTo.name}` : ""}`;

/** The invoice's name menu, as on sketches, flowmaps and proposals. */
function fileMenu(inv: Invoice, onChange: (i: Invoice) => void): MenuItem[] {
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(inv.url);
      toast("Link copied");
    } catch {
      toast("Couldn't copy the link.");
    }
  };
  const remove = async () => {
    if (!(await confirmDialog({ title: "Delete this draft?", body: "It hasn't been sent, so it has no number yet.", action: "Delete", danger: true }))) return;
    api.deleteInvoice(inv.id).then(() => navigate("/invoices", { replace: true }), (e) => toast(errText(e)));
  };
  const voidIt = async () => {
    if (!(await confirmDialog({ title: `Void ${inv.number}?`, body: "It keeps its number and shows VOID on the client's link. Raise a new invoice to bill it again.", action: "Void", danger: true }))) return;
    api.voidInvoice(inv.id).then(onChange, (e) => toast(errText(e)));
  };
  return [
    { label: "Download PDF", onSelect: () => void printHtml(invoiceHtml(inv).html) },
    ...(inv.url ? [{ label: "Copy client link", onSelect: () => void copy() }] : []),
    "separator",
    { label: "All invoices", onSelect: () => navigate("/invoices") },
    { label: "Open project", onSelect: () => navigate(`/projects/${inv.projectId}`) },
    ...(inv.canEdit && inv.state !== "void"
      ? (["separator", inv.state === "draft" ? { label: "Delete draft", danger: true, onSelect: () => void remove() } : { label: "Void invoice", danger: true, onSelect: () => void voidIt() }] as MenuItem[])
      : []),
  ];
}

function SendButton({ inv, onChange }: { inv: Invoice; onChange: (i: Invoice) => void }) {
  const [at, setAt] = useState<{ x: number; y: number } | null>(null);
  const [busy, setBusy] = useState(false);
  if (inv.state === "void") return null;
  const send = async (email: boolean) => {
    setBusy(true);
    try {
      const sent = await api.sendInvoice(inv.id, { email });
      if (email) toast(`${sent.number} emailed to ${sent.billTo.email}`);
      else {
        await navigator.clipboard?.writeText(sent.url).catch(() => undefined);
        toast(`${sent.number} sent. Link copied.`);
      }
      // The number and dates are new: draw them.
      onChange(await api.invoice(inv.id));
    } catch (e) {
      toast(errText(e));
    } finally {
      setBusy(false);
    }
  };
  const draft = inv.state === "draft";
  return (
    <>
      <button
        className={`btn ${draft ? "primary" : ""}`}
        data-tour="invoice-send"
        disabled={busy}
        aria-haspopup="menu"
        onClick={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          setAt({ x: r.right - 240, y: r.bottom + 4 });
        }}
        title={draft ? "Give it the next number and send it to your client" : "Send the client the link again"}
      >
        <Icon name="send" size="sm" /> {draft ? "Send" : "Send again"}
      </button>
      {at && (
        <ContextMenu
          at={at}
          label="Send"
          onClose={() => setAt(null)}
          items={[
            { label: inv.billTo.email ? `Email to ${inv.billTo.email}` : "Email (add the client's email first)", disabled: !inv.billTo.email, onSelect: () => void send(true) },
            // Once sent, copying the link is in the invoice's name menu.
            ...(draft ? [{ label: "Mark as sent and copy the link", onSelect: () => void send(false) }] : []),
          ]}
        />
      )}
    </>
  );
}

type LineSource = "manual" | "flowmap" | "bom";
const LINE_SOURCES: { id: LineSource; label: string }[] = [
  { id: "manual", label: "Manual" },
  { id: "flowmap", label: "From flowmap" },
  { id: "bom", label: "From BOM" },
];

/**
 * Fill a manual draft's lines from one of the project's flowmaps, a flowmap's
 * linked BOM, or a standalone BOM, at the client's prices. The lines stay
 * editable afterwards; bill-to, dates and notes are kept.
 */
function SourcePicker({ inv, from, onFilled }: { inv: Invoice; from: "flowmap" | "bom"; onFilled: (i: Invoice) => void }) {
  const [sources, setSources] = useState<InvoiceSources | null>(null);
  const [pick, setPick] = useState("");
  const [detail, setDetail] = useState<BomInvoiceDetail>("lines");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    api.invoiceSources(inv.projectId).then(setSources, () => setSources({ flowmaps: [], sheets: [] }));
  }, [inv.projectId]);

  const groups = (() => {
    if (!sources) return [];
    const total = (t: InvoiceSources["flowmaps"][number]["total"]) => (t && t.amount > 0 ? ` · ${formatMoney(t)}` : " · no prices yet");
    if (from === "flowmap") {
      const rooms = [...new Set(sources.flowmaps.map((f) => f.room))];
      return rooms.map((room) => ({ label: room, items: sources.flowmaps.filter((f) => f.room === room).map((f) => ({ value: `flowmap:${f.id}`, label: `${f.name}${total(f.total)}` })) }));
    }
    const linked = sources.flowmaps.filter((f) => f.bomName);
    return [
      { label: "Linked to a flowmap", items: linked.map((f) => ({ value: `bom:${f.id}`, label: `${f.bomName} (${f.room} · ${f.name})${total(f.total)}` })) },
      { label: "Standalone", items: sources.sheets.map((sh) => ({ value: `sheet:${sh.id}`, label: `${sh.name}${total(sh.total)}` })) },
    ].filter((g) => g.items.length);
  })();
  const first = groups[0]?.items[0]?.value ?? "";
  const chosen = pick && groups.some((g) => g.items.some((i) => i.value === pick)) ? pick : first;

  const fill = async () => {
    const [kind, id] = chosen.split(":") as [InvoiceSourceKind, string];
    const hasLines = inv.lines.some((l) => l.description || l.unitAmount);
    if (
      hasLines &&
      !(await confirmDialog({
        title: "Replace the lines?",
        body: `This draft's ${inv.lines.length === 1 ? "line is" : `${inv.lines.length} lines are`} replaced, with the taxes and currency of the ${from === "flowmap" ? "flowmap's BOM" : "BOM"}. Bill to, dates and notes stay.`,
        action: "Replace",
      }))
    )
      return;
    setBusy(true);
    try {
      const n = await api.fillInvoice(inv.id, { kind, id, detail });
      onFilled(n);
      toast(n.skipped ? `${n.lines.length} ${n.lines.length === 1 ? "line" : "lines"} added. ${n.skipped} without a price left out.` : `${n.lines.length} ${n.lines.length === 1 ? "line" : "lines"} added`);
    } catch (e) {
      toast(errText(e));
    } finally {
      setBusy(false);
    }
  };

  if (!sources) return <div className="section"><p className="hint">Loading…</p></div>;
  return (
    <div className="section">
      {groups.length === 0 ? (
        <p className="hint">
          {from === "flowmap"
            ? "This project has no flowmaps yet. Add one to a room, then bill from it here."
            : "This project has no BOMs yet. Create one from a flowmap, or add a standalone BOM on the project page."}
        </p>
      ) : (
        <>
          <div className="field">
            <label htmlFor="inv-source">{from === "flowmap" ? "Flowmap" : "BOM"}</label>
            <Select id="inv-source" value={chosen} onChange={(e) => setPick(e.target.value)}>
              {groups.map((g) => (
                <optgroup key={g.label} label={g.label}>
                  {g.items.map((i) => (
                    <option key={i.value} value={i.value}>
                      {i.label}
                    </option>
                  ))}
                </optgroup>
              ))}
            </Select>
          </div>
          <div className="field">
            <label htmlFor="inv-detail">Show</label>
            <Select id="inv-detail" value={detail} onChange={(e) => setDetail(e.target.value as BomInvoiceDetail)}>
              {BOM_INVOICE_DETAILS.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.label}
                </option>
              ))}
            </Select>
          </div>
          <button className="btn primary" disabled={busy || !chosen} onClick={() => void fill()}>
            {busy ? "Filling…" : "Fill the lines"}
          </button>
          <p className="hint">Uses the client prices from the BOM, never your costs. You can still change any line below.</p>
        </>
      )}
    </div>
  );
}

/** Everything about a draft, saved as you type. */
function DraftPanel({ inv, onChange }: { inv: Invoice; onChange: (i: Invoice) => void }) {
  const [lines, setLines] = useState<LineDraft[]>(() => inv.lines.map(toDraft));
  const [billTo, setBillTo] = useState(inv.billTo);
  const [terms, setTerms] = useState<PaymentTermsId>(inv.terms);
  const [issueDate, setIssueDate] = useState(inv.issueDate ?? "");
  const [reference, setReference] = useState(inv.reference);
  const [notes, setNotes] = useState(inv.notes);
  const [taxes, setTaxes] = useState(inv.taxes.map((t) => ({ name: t.name, percent: t.percent })));
  const [frozenTaxes, setFrozenTaxes] = useState(inv.kind !== "manual");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const parsed = lines.map(fromDraft);
  const bad = parsed.some((l) => !l);

  const save = (patch: Parameters<typeof api.updateInvoice>[1]) => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      api.updateInvoice(inv.id, patch).then((n) => onChange({ ...n, print: inv.print }), (e) => toast(errText(e)));
    }, 500);
  };
  useEffect(() => () => void (timer.current && clearTimeout(timer.current)), []);
  const saveLines = (next: LineDraft[]) => {
    setLines(next);
    const ok = next.map(fromDraft);
    if (ok.every(Boolean)) {
      // Lines changed: stage and change-order taxes are worked out again from the new subtotal.
      setFrozenTaxes(false);
      save({ lines: ok as InvoiceLine[], taxes });
    }
  };
  const setLine = (i: number, p: Partial<LineDraft>) => saveLines(lines.map((l, j) => (j === i ? { ...l, ...p } : l)));
  const totals = invoiceTotals(parsed.filter((l): l is InvoiceLine => !!l), frozenTaxes ? inv.taxes : taxes);

  return (
    <>
      {inv.print && <CompanyPanel name={inv.print.company.name} logo={inv.print.company.logo} details={inv.print.company.details} teamId={inv.teamId} />}
      <div className="section" data-tour="invoice-details">
        <h3>Bill to</h3>
        <input className="input" placeholder="Client name" value={billTo.name} maxLength={200} aria-label="Client name" onChange={(e) => (setBillTo({ ...billTo, name: e.target.value }), save({ billTo: { ...billTo, name: e.target.value } }))} />
        <input className="input" type="email" placeholder="Email for sending" value={billTo.email} maxLength={200} aria-label="Client email" onChange={(e) => (setBillTo({ ...billTo, email: e.target.value }), save({ billTo: { ...billTo, email: e.target.value } }))} />
        <textarea className="textarea" rows={3} placeholder="Billing address" value={billTo.address} maxLength={1000} aria-label="Billing address" onChange={(e) => (setBillTo({ ...billTo, address: e.target.value }), save({ billTo: { ...billTo, address: e.target.value } }))} />
        <input className="input" placeholder="Client's tax number (optional)" value={billTo.taxNumber} maxLength={60} aria-label="Client tax number" onChange={(e) => (setBillTo({ ...billTo, taxNumber: e.target.value }), save({ billTo: { ...billTo, taxNumber: e.target.value } }))} />
      </div>
      <div className="section">
        <h3>Dates</h3>
        <div className="field">
          <label htmlFor="inv-issue">Issue date</label>
          <input id="inv-issue" className="input" type="date" value={issueDate} onChange={(e) => (setIssueDate(e.target.value), save({ issueDate: e.target.value || null }))} />
        </div>
        <div className="field">
          <label htmlFor="inv-terms">Terms</label>
          <Select id="inv-terms" value={terms} onChange={(e) => (setTerms(e.target.value as PaymentTermsId), save({ terms: e.target.value as PaymentTermsId }))}>
            {PAYMENT_TERMS.map((t) => (
              <option key={t.id} value={t.id}>
                {t.label}
              </option>
            ))}
          </Select>
        </div>
        <p className="hint">{issueDate ? `Due ${dueDateFor(issueDate, terms)}.` : `Dated the day you send it; due ${PAYMENT_TERMS.find((t) => t.id === terms)?.days ?? 30} days after.`}</p>
      </div>
      <div className="section">
        <h3>Lines</h3>
        {lines.map((l, i) => (
          <div key={l.id} className="inv-line">
            <input className="input" placeholder="Description" value={l.description} maxLength={500} aria-label="Description" onChange={(e) => setLine(i, { description: e.target.value })} />
            <div className="row">
              <input className="input mono inv-qty" inputMode="decimal" value={l.quantity} aria-label="Quantity" aria-invalid={!Number.isFinite(Number(l.quantity))} onChange={(e) => setLine(i, { quantity: e.target.value })} />
              <span className="muted">×</span>
              <input className="input mono grow" inputMode="decimal" value={l.unit} aria-label={`Unit price, ${inv.currency}`} aria-invalid={parseMoney(l.unit) === null} onChange={(e) => setLine(i, { unit: e.target.value })} />
              <span className="mono muted inv-amount">{fromDraft(l) ? money(lineAmount(fromDraft(l)!), inv.currency) : "—"}</span>
              <button className="icon-btn" title="Remove line" aria-label="Remove line" disabled={lines.length === 1} onClick={() => saveLines(lines.filter((_, j) => j !== i))}>
                <Icon name="trash" size="sm" />
              </button>
            </div>
          </div>
        ))}
        <button className="btn ghost" onClick={() => saveLines([...lines, { id: newId("ln"), description: "", quantity: "1", unit: "0.00" }])}>
          <Icon name="plus" size="sm" /> Add a line
        </button>
        {bad && <p className="hint pattern-error">Check the quantities and prices: numbers only, up to two decimals.</p>}
      </div>
      <div className="section">
        <h3>Taxes</h3>
        {taxes.length === 0 && <p className="hint">No tax on this invoice.</p>}
        {taxes.map((t, i) => (
          <div key={i} className="row">
            <input className="input grow" value={t.name} maxLength={40} aria-label="Tax name" disabled={frozenTaxes} onChange={(e) => {
              const next = taxes.map((x, j) => (j === i ? { ...x, name: e.target.value } : x));
              setTaxes(next);
              setFrozenTaxes(false);
              save({ taxes: next });
            }} />
            <input className="input mono inv-qty" type="number" min="0" max="100" step="any" value={t.percent} aria-label="Percent" disabled={frozenTaxes} onChange={(e) => {
              const next = taxes.map((x, j) => (j === i ? { ...x, percent: Number(e.target.value) || 0 } : x));
              setTaxes(next);
              setFrozenTaxes(false);
              save({ taxes: next });
            }} />
            <span className="muted">%</span>
            <button className="icon-btn" title="Remove tax" aria-label="Remove tax" onClick={() => {
              const next = taxes.filter((_, j) => j !== i);
              setTaxes(next);
              setFrozenTaxes(false);
              save({ taxes: next });
            }}>
              <Icon name="trash" size="sm" />
            </button>
          </div>
        ))}
        {frozenTaxes && <p className="hint">Tax amounts are this stage's share of the accepted tax, so the stages add up exactly. Changing a line works them out again.</p>}
        {!frozenTaxes && taxes.length < 10 && (
          <button className="btn ghost" onClick={() => setTaxes([...taxes, { name: "Tax", percent: 0 }])}>
            <Icon name="plus" size="sm" /> Add a tax
          </button>
        )}
        <div className="inv-totals">
          <span>Subtotal</span>
          <span className="mono">{money(totals.subtotal, inv.currency)}</span>
          {totals.taxes.map((t, i) => (
            <span key={i} className="contents">
              <span>{taxLabel(t)}</span>
              <span className="mono">{money(t.amount, inv.currency)}</span>
            </span>
          ))}
          <strong>Total</strong>
          <strong className="mono">{money(totals.total, inv.currency)}</strong>
        </div>
      </div>
      <div className="section">
        <h3>On the invoice</h3>
        <input className="input" placeholder="For, e.g. Deposit (50%)" value={reference} maxLength={300} aria-label="Reference" onChange={(e) => (setReference(e.target.value), save({ reference: e.target.value }))} />
        <textarea className="textarea" rows={3} placeholder="Notes for the client" value={notes} maxLength={2000} aria-label="Notes" onChange={(e) => (setNotes(e.target.value), save({ notes: e.target.value }))} />
      </div>
    </>
  );
}

/** A sent (or void) invoice: payments, the client link, voiding. */
function SentPanel({ inv, canEdit, onChange }: { inv: Invoice; canEdit: boolean; onChange: (i: Invoice) => void }) {
  const balance = inv.total - inv.paid;
  const [amount, setAmount] = useState(moneyText(Math.max(0, balance)));
  const [date, setDate] = useState(today());
  const [method, setMethod] = useState("bank");
  const [reference, setReference] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => setAmount(moneyText(Math.max(0, inv.total - inv.paid))), [inv.paid, inv.total]);
  const keep = (n: Invoice) => onChange({ ...n, print: inv.print });

  const record = async () => {
    const minor = parseMoney(amount);
    if (!minor || minor <= 0) return toast("Enter the amount received.");
    setBusy(true);
    try {
      const n = await api.addInvoicePayment(inv.id, { amount: minor, date, method, reference });
      keep(n);
      setReference("");
      if (n.overpaid) toast(`That's ${money(n.paid - n.total, n.currency)} more than the invoice. Check the amount, or note the credit for the client.`);
    } catch (e) {
      toast(errText(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <div className="panel-head">
        <span className="grow">{inv.number}</span>
      </div>
      <div className="section">
        <div className="inv-totals">
          <span>Total</span>
          <span className="mono">{money(inv.total, inv.currency)}</span>
          <span>Paid</span>
          <span className="mono">{money(inv.paid, inv.currency)}</span>
          <strong>Balance due</strong>
          <strong className="mono">{money(Math.max(0, balance), inv.currency)}</strong>
        </div>
        <p className="hint">
          Issued {inv.issueDate} · due {inv.dueDate}
          {inv.exportedAt ? ` · exported ${inv.exportedAt.slice(0, 10)}` : ""}
        </p>
      </div>
      {canEdit && inv.url && (
        <div className="section">
          <h3>Client link</h3>
          <div className="row">
            <input className="input mono grow" readOnly value={inv.url} aria-label="Client link" onFocus={(e) => e.currentTarget.select()} />
            <button className="icon-btn" title="Copy link" aria-label="Copy link" onClick={() => void navigator.clipboard?.writeText(inv.url).then(() => toast("Link copied"))}>
              <Icon name="copy" size="sm" />
            </button>
          </div>
          <p className="hint">Your client sees the invoice and can download it as a PDF. Payments aren't taken online.</p>
        </div>
      )}
      <div className="section">
        <h3>Payments</h3>
        {inv.payments.length === 0 && <p className="hint">No payments recorded yet.</p>}
        {inv.payments.map((p) => (
          <div key={p.id} className="inv-payment">
            <div className="grow">
              <strong className="mono">{money(p.amount, inv.currency)}</strong>
              <div className="faint text-caption">
                {p.date} · {PAYMENT_METHODS.find((m) => m.id === p.method)?.label ?? p.method}
                {p.reference ? ` · ${p.reference}` : ""} · {p.recordedByName}
              </div>
            </div>
            {canEdit && (
              <button
                className="icon-btn"
                title="Remove this payment"
                aria-label="Remove this payment"
                onClick={async () => {
                  if (!(await confirmDialog({ title: "Remove this payment?", body: "Only if it was recorded by mistake. It stays in the team's activity log.", action: "Remove", danger: true }))) return;
                  api.removeInvoicePayment(inv.id, p.id).then(keep, (e) => toast(errText(e)));
                }}
              >
                <Icon name="trash" size="sm" />
              </button>
            )}
          </div>
        ))}
      </div>
      <AccountingSection inv={inv} canEdit={canEdit} onChange={onChange} />
      {canEdit && inv.state === "sent" && (
        <div className="section">
          <h3>Record a payment</h3>
          <div className="field">
            <label htmlFor="pay-amount">Amount</label>
            <input id="pay-amount" className="input mono" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="pay-date">Date</label>
            <input id="pay-date" className="input" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="pay-method">Method</label>
            <Select id="pay-method" value={method} onChange={(e) => setMethod(e.target.value)}>
              {PAYMENT_METHODS.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label}
                </option>
              ))}
            </Select>
          </div>
          <div className="field">
            <label htmlFor="pay-ref">Reference</label>
            <input id="pay-ref" className="input" value={reference} maxLength={120} placeholder="Bank reference" onChange={(e) => setReference(e.target.value)} />
          </div>
          <button className="btn primary" disabled={busy} onClick={() => void record()}>
            <Icon name="check" size="sm" /> Record payment
          </button>
        </div>
      )}
    </>
  );
}

/**
 * Where a sent invoice stands in the team's QuickBooks / Xero. Pushes happen
 * on their own after a send, payment or void; this shows how they went and
 * pushes again on request.
 */
function AccountingSection({ inv, canEdit, onChange }: { inv: Invoice; canEdit: boolean; onChange: (i: Invoice) => void }) {
  const [books, setBooks] = useState<AccountingOverview | null>(null);
  const [busy, setBusy] = useState("");
  useEffect(() => {
    api.accounting().then(setBooks, () => setBooks(null));
  }, []);
  // A push runs in the background after each change: look again shortly after.
  const latest = useRef(inv);
  latest.current = inv;
  useEffect(() => {
    const t = setTimeout(() => {
      api.invoice(inv.id).then((n) => onChange({ ...latest.current, accounting: n.accounting }), () => undefined);
    }, 2500);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inv.id, inv.state, inv.paid, inv.payments.length]);

  const connected = (books?.providers ?? []).filter((p) => p.connection);
  if (!books || (!connected.length && !books.canManage)) return null;
  const push = async (provider: "quickbooks" | "xero") => {
    setBusy(provider);
    try {
      const r = await api.pushInvoice(inv.id, provider);
      onChange({ ...inv, accounting: [...(inv.accounting ?? []).filter((a) => a.provider !== provider), ...r.accounting] });
      const a = r.accounting[0];
      toast(a?.state === "synced" ? `In ${a.label}` : (a?.error ?? "Couldn't push it."));
    } catch (e) {
      toast(errText(e));
    } finally {
      setBusy("");
    }
  };
  return (
    <div className="section">
      <h3>Accounting</h3>
      {!connected.length && (
        <p className="hint">
          Connect QuickBooks or Xero in <a {...linkProps("/team/accounting")}>Team › Accounting</a> and sent invoices go to your books on their own.
        </p>
      )}
      {connected.map((p) => {
        const a = inv.accounting?.find((x) => x.provider === p.id);
        return (
          <div key={p.id} className="inv-sync">
            <div className="row">
              <strong className="grow">{p.label}</strong>
              {a?.url && (
                <a className="btn small" href={a.url} target="_blank" rel="noreferrer">
                  Open
                </a>
              )}
              {canEdit && inv.state !== "draft" && (!a || a.state === "failed") && !p.connection!.broken && (
                <button className="btn small" disabled={!!busy} onClick={() => void push(p.id)}>
                  <Icon name="sync" size="sm" /> {a ? "Push again" : "Push now"}
                </button>
              )}
            </div>
            <p className={`hint ${a?.state === "failed" ? "pattern-error" : ""}`}>
              {p.connection!.broken
                ? `${p.label} needs reconnecting in Team › Accounting.`
                : !a
                  ? inv.state === "void"
                    ? "Voided before it went over, so it isn't there."
                    : "Not there yet."
                  : a.state === "failed"
                    ? a.error
                    : `${a.voided ? "Voided" : "In"} ${p.connection!.tenantName} as ${a.remoteNumber ?? inv.number}${a.payments ? ` · ${a.payments} ${a.payments === 1 ? "payment" : "payments"}` : ""}.`}
            </p>
            {a?.totalDiffers && <p className="hint">{p.label} worked out a different total (usually its tax). Check the tax code in Team › Accounting.</p>}
          </div>
        );
      })}
    </div>
  );
}
