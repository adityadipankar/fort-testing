import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import type { ApprovalLink, ApprovalState } from "@signal/client";
import { ApiError, api } from "../api";
import { Icon } from "./Icon";
import { toast } from "./Toast";
import { useExitAnimation } from "./useExitAnimation";

export interface ApprovalTarget {
  optionId: string;
  name: string;
  version: number;
  /** Can make and withdraw links (edit access). */
  canEdit: boolean;
}

let openApproval: ((t: ApprovalTarget) => void) | null = null;
/** Open the Client approval dialog for a flowmap. */
export function clientApproval(t: ApprovalTarget) {
  openApproval?.(t);
}

/** Mount once (in App). */
export function ApprovalHost() {
  const [target, setTarget] = useState<ApprovalTarget | null>(null);
  useEffect(() => {
    openApproval = setTarget;
    return () => {
      openApproval = null;
    };
  }, []);
  const close = useCallback(() => setTarget(null), []);
  return target ? <ApprovalDialog target={target} onClose={close} /> : null;
}

const STATE_LABEL: Record<ApprovalState, string> = {
  open: "Waiting for client",
  approved: "Approved",
  changes_requested: "Changes requested",
  superseded: "Out of date",
  revoked: "Withdrawn",
};
const linkUrl = (token: string) => `${location.origin}/review/${token}`;
const fmt = (iso: string) => new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });

/**
 * Send a flowmap to the client for approval: a link they open without an
 * account, showing this version, the proposal PDF and Approve / Request
 * changes. Lists the links already made and what each client decided.
 */
function ApprovalDialog({ target, onClose }: { target: ApprovalTarget; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useExitAnimation(ref);
  const [links, setLinks] = useState<ApprovalLink[] | null>(null);
  const [canEmail, setCanEmail] = useState(false);
  const [clientName, setClientName] = useState("");
  const [clientEmail, setClientEmail] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const fail = (e: unknown) => setError(e instanceof ApiError ? e.message : "Couldn't reach the server. Try again.");
  const load = useCallback(() => api.approvalLinks(target.optionId).then(setLinks, fail), [target.optionId]);
  useEffect(() => {
    void load();
    api.providers().then((p) => setCanEmail(!!p.passwordReset));
  }, [load]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const copy = async (token: string, what = "Link copied") => {
    try {
      await navigator.clipboard.writeText(linkUrl(token));
      toast(`${what}. Anyone with it can review and approve this version.`);
    } catch {
      toast("Couldn't copy the link. Try again.");
    }
  };
  const create = async (send: boolean) => {
    setError("");
    const email = clientEmail.trim();
    if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return setError(`"${email}" isn't an email address.`);
    if (send && !email) return setError("Enter the client's email to send them the link.");
    setBusy(true);
    try {
      const made = await api.createApprovalLink(target.optionId, { clientName: clientName.trim(), clientEmail: email, send, message: message.trim() || undefined });
      if (made.sent) toast(`Sent to ${email}`);
      else await copy(made.token, "Link created and copied");
      setMessage("");
      await load();
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    void create(canEmail && !!clientEmail.trim());
  };
  const revoke = async (l: ApprovalLink) => {
    setError("");
    try {
      await api.revokeApprovalLink(target.optionId, l.id);
      toast("Link withdrawn");
      await load();
    } catch (e) {
      fail(e);
    }
  };

  return (
    <div ref={ref} className="modal-scrim" onMouseDown={onClose}>
      <div className="modal share-modal" role="dialog" aria-modal="true" aria-labelledby="approval-title" onMouseDown={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <div className="grow share-title">
            <h2 id="approval-title" className="text-h4 ellipsis">
              Client approval
            </h2>
            <span className="muted text-caption">
              Send version {target.version} of {target.name} to your client. They review the flowmap, the BOM and the proposal PDF, and approve it or ask for
              changes, without an account. Approving locks the flowmap.
            </span>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} title="Close (Esc)" aria-label="Close">
            <Icon name="close" />
          </button>
        </div>

        {target.canEdit ? (
          <form className="approval-form" onSubmit={submit}>
            <div className="approval-pair">
              <input className="input" value={clientName} onChange={(e) => setClientName(e.target.value)} placeholder="Client name" aria-label="Client name" maxLength={100} />
              <input
                className="input"
                type="email"
                value={clientEmail}
                onChange={(e) => setClientEmail(e.target.value)}
                placeholder="Client email"
                aria-label="Client email"
                maxLength={254}
              />
            </div>
            {canEmail && clientEmail.trim() && (
              <textarea className="textarea" value={message} onChange={(e) => setMessage(e.target.value)} placeholder="A note for the email (optional)" aria-label="Note" maxLength={1000} />
            )}
            <div className="modal-actions">
              {canEmail && clientEmail.trim() && (
                <button type="button" className="btn" disabled={busy} onClick={() => void create(false)}>
                  <Icon name="link" size="sm" /> Just copy link
                </button>
              )}
              <button type="submit" className="btn primary" disabled={busy}>
                {canEmail && clientEmail.trim() ? (
                  <>
                    <Icon name="send" size="sm" /> Email link
                  </>
                ) : (
                  <>
                    <Icon name="link" size="sm" /> Create and copy link
                  </>
                )}
              </button>
            </div>
          </form>
        ) : (
          <p className="muted share-note">You can view this flowmap. Ask someone who can edit it to send it for approval.</p>
        )}
        {error && (
          <div className="auth-error share-error" role="alert">
            {error}
          </div>
        )}

        <div className="share-section-label">Links sent</div>
        {!links ? (
          <div className="muted">Loading…</div>
        ) : !links.length ? (
          <p className="muted share-note">No links yet.</p>
        ) : (
          <ul className="share-people approval-links">
            {links.map((l) => (
              <li key={l.id} className="approval-link">
                <div className="share-who">
                  <span className="ellipsis">
                    {l.clientName || l.clientEmail || "Client link"} <span className="faint">· v{l.version}</span>
                  </span>
                  <span className="faint text-caption">
                    {l.decision
                      ? `${l.decidedName} (${l.decidedEmail}) · ${fmt(l.decidedAt!)}`
                      : `Sent by ${l.createdByName} · ${fmt(l.createdAt)}`}
                  </span>
                  {l.comment && <span className="text-caption approval-comment">"{l.comment}"</span>}
                </div>
                <span className={`approval-state ${l.state}`}>{STATE_LABEL[l.state]}</span>
                {l.state === "open" && l.token && (
                  <>
                    <button type="button" className="icon-btn" onClick={() => void copy(l.token)} title="Copy link" aria-label="Copy link">
                      <Icon name="copy" />
                    </button>
                    {target.canEdit && (
                      <button type="button" className="icon-btn" onClick={() => void revoke(l)} title="Withdraw link" aria-label="Withdraw link">
                        <Icon name="trash" />
                      </button>
                    )}
                  </>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
