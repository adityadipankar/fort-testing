import { useEffect, useRef, useState, type ReactNode } from "react";
import type { ProposalAcceptanceRecord, ProposalClientLinkStatus } from "@signal/client";
import { formatMoney } from "@signal/core";
import { api } from "../api";
import { linkProps, navigate } from "../router";
import { confirmDialog } from "../ui/Dialog";
import { Icon } from "../ui/Icon";
import { toast } from "../ui/Toast";
import { useExitAnimation } from "../ui/useExitAnimation";

const fmtDate = (iso: string) => new Date(iso).toLocaleDateString(undefined, { dateStyle: "medium" });
const fmtTime = (iso: string) => new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
const who = (a: { name: string; initials?: string }) => `${a.name}${a.initials ? ` (${a.initials})` : ""}`;

/**
 * A proposal's client link: one link a client opens without an account to read
 * the proposal (always the latest) and accept it. Make it, copy it, see whether
 * it's been accepted, or withdraw it.
 */
export function ClientLinkDialog({
  proposalId,
  canEdit,
  onClose,
  onChange,
}: {
  proposalId: string;
  canEdit: boolean;
  onClose: () => void;
  onChange: (s: ProposalClientLinkStatus) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useExitAnimation(ref);
  const [status, setStatus] = useState<ProposalClientLinkStatus | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [record, setRecord] = useState<ProposalAcceptanceRecord | null>(null);
  const took = (s: ProposalClientLinkStatus) => (setStatus(s), onChange(s));
  useEffect(() => {
    api.proposalClientLink(proposalId).then(took, () => setError("Couldn't load the link. Check the connection and try again."));
  }, [proposalId]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && (e.preventDefault(), onClose());
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const run = (f: () => Promise<ProposalClientLinkStatus>, fail: string) => {
    setBusy(true);
    setError("");
    f().then(took, () => setError(fail)).finally(() => setBusy(false));
  };
  const copy = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      toast("Link copied");
    } catch {
      toast("Couldn't copy. Select the link and copy it instead.");
    }
  };
  const revoke = async () => {
    if (!(await confirmDialog({ title: "Withdraw the client link?", body: "The link stops working. A new link will have a new address.", action: "Withdraw link", danger: true }))) return;
    run(() => api.revokeProposalClientLink(proposalId), "Couldn't withdraw the link. Check the connection and try again.");
  };

  const link = status?.link;
  const accepted = link?.accepted ?? status?.accepted ?? null;
  const history = status?.acceptances ?? [];
  return (
    <div ref={ref} className="modal-scrim" onMouseDown={onClose}>
      <div className="modal proposal-modal" role="dialog" aria-modal="true" aria-labelledby="cl-title" onMouseDown={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <div className="grow">
            <h2 id="cl-title" className="text-h4 ellipsis">
              Client link
            </h2>
            <span className="muted text-caption">Your client reads the proposal and accepts it, without an account. They always see the latest version.</span>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} title="Close (Esc)" aria-label="Close">
            <Icon name="close" />
          </button>
        </div>
        {!status ? (
          <div className="muted">{error || "Loading…"}</div>
        ) : (
          <>
            <div className="cl-status" role="status">
              <span className={`tile cl-state ${accepted ? "ok" : ""}`}>
                <Icon name={accepted ? "check" : "clock"} size="sm" />
              </span>
              <span className="grow">{accepted ? `Accepted by ${who(status.accepted ?? accepted)} on ${fmtDate(accepted.at)}` : link ? "Not accepted yet" : "No link yet"}</span>
              {history[0] && (
                <button type="button" className="btn ghost" onClick={() => setRecord(history[0]!)}>
                  View record
                </button>
              )}
            </div>
            {status.signOff === false && !accepted && (
              <p className="muted text-caption">
                On the Free plan your client can read the proposal by its link, and accepts it with you directly. Online sign-off, with their name, time and IP on record, is on Pro and Team.{" "}
                <a className="link-btn" {...linkProps("/billing")} onClick={(e) => (e.preventDefault(), onClose(), navigate("/billing"))}>
                  See plans
                </a>
              </p>
            )}
            {(status.bomWarnings ?? []).map((w) => (
              <div key={w.optionId} className="pp-warn" role="status">
                <Icon name="alert" size="sm" />
                <span className="grow">
                  The BOM for {w.name} has {w.count} unresolved {w.count === 1 ? "difference" : "differences"} from its flowmap.{" "}
                  <a {...linkProps(`/options/${w.optionId}/bom`)}>Open it</a>
                </span>
              </div>
            ))}
            {record && <AcceptanceRecord record={record} latest={record.id === history[0]?.id} onClose={() => setRecord(null)} />}
            {history.length > 1 && !record && (
              <div className="cl-history">
                <h3 className="text-label">Earlier acceptances</h3>
                {history.slice(1).map((a) => (
                  <div key={a.id} className="cl-row">
                    <span className="grow muted text-caption">
                      {who(a)} on {fmtDate(a.at)}
                      {a.snapshot.total ? ` · ${formatMoney(a.snapshot.total)}` : ""}
                    </span>
                    <button type="button" className="btn ghost" onClick={() => setRecord(a)}>
                      View record
                    </button>
                  </div>
                ))}
              </div>
            )}
            {link ? (
              canEdit ? (
                <div className="cl-row">
                  <input className="input grow" readOnly value={link.url} aria-label="Client link" onFocus={(e) => e.currentTarget.select()} />
                  <button type="button" className="btn primary" onClick={() => void copy(link.url)}>
                    <Icon name="copy" size="sm" /> Copy link
                  </button>
                </div>
              ) : (
                <p className="muted text-caption">There's a client link. Only people who can edit the project can copy it.</p>
              )
            ) : canEdit ? (
              <div className="cl-row">
                <button type="button" className="btn primary" disabled={busy} onClick={() => run(() => api.createProposalClientLink(proposalId), "Couldn't make the link. Check the connection and try again.")}>
                  <Icon name="link" size="sm" /> {busy ? "Making…" : "Create link"}
                </button>
              </div>
            ) : (
              <p className="muted text-caption">Only people who can edit the project can make a client link.</p>
            )}
            {error && (
              <div className="auth-error" role="alert">
                {error}
              </div>
            )}
            {link && canEdit && (
              <div className="proposal-foot">
                <span className="muted text-caption grow">Made by {link.createdByName} on {fmtDate(link.createdAt)}</span>
                <button type="button" className="btn danger" disabled={busy} onClick={() => void revoke()}>
                  Withdraw link
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}

/** One signed acceptance in full: who signed, what they accepted, from where and when. */
function AcceptanceRecord({ record: a, latest, onClose }: { record: ProposalAcceptanceRecord; latest: boolean; onClose: () => void }) {
  const rows: [string, ReactNode][] = [
    ["Name", a.name],
    ["Initials", a.initials || "—"],
    ["Email", a.email || "—"],
    ["Signature", <span className="cl-sig">{a.signature || a.name}</span>],
    ["Signed", fmtTime(a.at)],
    ["Valid until", a.validUntil ? new Date(`${a.validUntil}T12:00:00Z`).toLocaleDateString(undefined, { dateStyle: "medium" }) : "No expiry"],
    ["Accepted total", a.snapshot.total ? formatMoney(a.snapshot.total) : "Not priced"],
    ["IP address", a.ip || "—"],
    ["Browser", a.userAgent || "—"],
    ["Proposal hash", <code className="cl-hash" title={a.htmlHash}>{a.htmlHash.slice(0, 16)}…</code>],
  ];
  return (
    <div className="cl-record" role="region" aria-label="Acceptance record">
      <div className="cl-record-head">
        <strong className="grow">{latest ? "Acceptance record · current baseline" : "Acceptance record"}</strong>
        <button type="button" className="icon-btn" onClick={onClose} title="Close record" aria-label="Close record">
          <Icon name="close" size="sm" />
        </button>
      </div>
      <dl className="cl-fields">
        {rows.map(([k, v]) => (
          <div key={k}>
            <dt>{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>
      <div className="cl-terms">
        <span className="text-label muted">Terms accepted</span>
        <p>{a.terms || "—"}</p>
      </div>
    </div>
  );
}
