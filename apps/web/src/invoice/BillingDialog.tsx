import { useEffect, useRef, useState } from "react";
import type { ProposalBilling } from "@signal/client";
import { api } from "../api";
import { navigate } from "../router";
import { Icon } from "../ui/Icon";
import { useExitAnimation } from "../ui/useExitAnimation";
import { money, StatusChip } from "./shared";

type Stage = ProposalBilling["schedule"]["stages"][number];

const fmtDate = (iso: string) => new Date(iso).toLocaleDateString(undefined, { dateStyle: "medium" });
const newId = () => `st_${Math.random().toString(36).slice(2, 10)}`;

/**
 * Billing for an accepted proposal: the stages it's invoiced in (deposit,
 * progress, final by default), an invoice per stage, and an invoice per change
 * order. Stages can change until their invoice is raised.
 */
export function BillingDialog({ proposalId, projectId, canEdit, onClose }: { proposalId: string; projectId: string; canEdit: boolean; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useExitAnimation(ref);
  const [billing, setBilling] = useState<ProposalBilling | null>(null);
  const [stages, setStages] = useState<Stage[]>([]);
  const [error, setError] = useState("");
  const [locked, setLocked] = useState(false);
  const [busy, setBusy] = useState(false);
  const took = (b: ProposalBilling) => (setBilling(b), setStages(b.schedule.stages));

  useEffect(() => {
    api.proposalBilling(proposalId).then(took, (e: { status?: number }) => {
      if (e?.status === 402) setLocked(true);
      else setError("Couldn't load billing. Check the connection and try again.");
    });
  }, [proposalId]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && (e.preventDefault(), onClose());
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const dirty = !!billing && JSON.stringify(stages) !== JSON.stringify(billing.schedule.stages);
  const save = () => {
    setBusy(true);
    setError("");
    api
      .setProposalBilling(proposalId, { stages })
      .then(took, () => setError("Couldn't save the stages. Check each has a name and a value."))
      .finally(() => setBusy(false));
  };
  const open = (id: string) => (onClose(), navigate(`/invoices/${id}`));
  const raise = (stageId: string) => {
    setBusy(true);
    api
      .raiseStageInvoice(proposalId, stageId)
      .then((inv) => open(inv.id), () => (setError("Couldn't raise the invoice. Check the connection and try again."), setBusy(false)));
  };
  const raiseChange = (acceptanceId: string) => {
    setBusy(true);
    api
      .createInvoice(projectId, { proposalId, acceptanceId })
      .then((inv) => open(inv.id), () => (setError("Couldn't raise the invoice. Check the connection and try again."), setBusy(false)));
  };
  const set = (i: number, patch: Partial<Stage>) => setStages((s) => s.map((x, j) => (j === i ? { ...x, ...patch } : x)));

  const accepted = billing?.accepted;
  const byId = new Map((billing?.invoices ?? []).map((i) => [i.id, i]));
  const split = new Map((billing?.splits ?? []).map((s) => [s.stageId, s]));

  return (
    <div ref={ref} className="modal-scrim" onMouseDown={onClose}>
      <div className="modal proposal-modal" role="dialog" aria-modal="true" aria-labelledby="bill-title" onMouseDown={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <div className="grow">
            <h2 id="bill-title" className="text-h4 ellipsis">
              Billing
            </h2>
            <span className="muted text-caption">Invoice the accepted proposal in stages, and each change order on its own.</span>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} title="Close (Esc)" aria-label="Close">
            <Icon name="close" />
          </button>
        </div>
        {locked ? (
          <p className="muted">Invoicing is on the Pro and Team plans. Upgrade on the Team page to raise invoices from proposals.</p>
        ) : !billing ? (
          <div className="muted">{error || "Loading…"}</div>
        ) : !accepted ? (
          <p className="muted">Once the client accepts this proposal, you can invoice it here in stages.</p>
        ) : (
          <div className="contents">
            <div className="cl-status" role="status">
              <span className="tile cl-state ok">
                <Icon name="check" size="sm" />
              </span>
              <span>
                Accepted by {accepted.name} on {fmtDate(accepted.at)} · {money(accepted.total, accepted.currency)}
              </span>
            </div>

            <h3 className="text-label">Stages</h3>
            <div className="inv-stages">
              {stages.map((s, i) => {
                const invoiceId = billing.raised[s.id];
                const inv = invoiceId ? byId.get(invoiceId) : undefined;
                const sp = split.get(s.id);
                const fixed = !!invoiceId || !canEdit;
                return (
                  <div key={s.id} className="inv-stage-row">
                    <input className="input" value={s.label} disabled={fixed} aria-label="Stage name" onChange={(e) => set(i, { label: e.target.value })} />
                    <input
                      className="input"
                      inputMode="decimal"
                      disabled={fixed}
                      aria-label={s.kind === "percent" ? "Percent" : "Amount"}
                      value={s.kind === "percent" ? String(s.value) : (s.value / 100).toFixed(2)}
                      onChange={(e) => {
                        const n = Number(e.target.value);
                        if (Number.isFinite(n) && n >= 0) set(i, { value: s.kind === "percent" ? n : Math.round(n * 100) });
                      }}
                    />
                    <select className="input" disabled={fixed} aria-label="Kind" value={s.kind} onChange={(e) => set(i, { kind: e.target.value as Stage["kind"], value: 0 })}>
                      <option value="percent">%</option>
                      <option value="amount">{accepted.currency}</option>
                    </select>
                    <span className="inv-amount">{sp && !dirty ? money(sp.total, accepted.currency) : "–"}</span>
                    {inv ? (
                      <button type="button" className="btn" onClick={() => open(inv.id)}>
                        {inv.number ?? "Draft"} <StatusChip status={inv.status} />
                      </button>
                    ) : canEdit ? (
                      <span className="row">
                        <button type="button" className="btn" disabled={busy || dirty || !!billing.problem} onClick={() => raise(s.id)}>
                          Raise invoice
                        </button>
                        <button
                          type="button"
                          className="icon-btn"
                          disabled={stages.length < 2}
                          title="Remove stage"
                          aria-label="Remove stage"
                          onClick={() => setStages((x) => x.filter((_, j) => j !== i))}
                        >
                          <Icon name="close" size="sm" />
                        </button>
                      </span>
                    ) : (
                      <span />
                    )}
                  </div>
                );
              })}
            </div>
            {billing.problem && !dirty && (
              <p className="auth-error" role="alert">
                The stages come to {money(billing.problem.by, accepted.currency)} {billing.problem.kind === "over" ? "more" : "less"} than the accepted subtotal. Adjust them before
                raising invoices.
              </p>
            )}
            {canEdit && (
              <div className="row">
                <button
                  type="button"
                  className="btn"
                  disabled={stages.length >= 12}
                  onClick={() => setStages((s) => [...s, { id: newId(), label: "Stage", kind: "percent", value: 0 }])}
                >
                  <Icon name="plus" size="sm" /> Add stage
                </button>
                <span className="grow" />
                {dirty && (
                  <>
                    <button type="button" className="btn" disabled={busy} onClick={() => setStages(billing.schedule.stages)}>
                      Undo changes
                    </button>
                    <button type="button" className="btn primary" disabled={busy} onClick={save}>
                      Save stages
                    </button>
                  </>
                )}
              </div>
            )}

            {billing.changeOrders.length > 0 && (
              <>
                <h3 className="text-label">Change orders</h3>
                <div className="inv-stages">
                  {billing.changeOrders.map((co) => {
                    const inv = co.invoiceId ? byId.get(co.invoiceId) : undefined;
                    return (
                      <div key={co.id} className="row">
                        <span className="grow">
                          Change order {co.index} · {fmtDate(co.at)}
                        </span>
                        <span className="inv-amount">{co.delta ? money(co.delta.total, accepted.currency) : "No price change"}</span>
                        {inv ? (
                          <button type="button" className="btn" onClick={() => open(inv.id)}>
                            {inv.number ?? "Draft"} <StatusChip status={inv.status} />
                          </button>
                        ) : canEdit && co.delta && co.delta.total !== 0 ? (
                          <button type="button" className="btn" disabled={busy} onClick={() => raiseChange(co.id)}>
                            Raise invoice
                          </button>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              </>
            )}
            {error && (
              <div className="auth-error" role="alert">
                {error}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
