import { useEffect, useRef, useState } from "react";
import type { ChoiceAnswer, ProposalChoice } from "@signal/client";
import { formatMoney, percentText, type Pricing } from "@signal/core";
import { ApiError, api } from "../api";
import { linkProps } from "../router";
import { confirmDialog } from "../ui/Dialog";
import { Icon } from "../ui/Icon";
import { toast } from "../ui/Toast";
import { useExitAnimation } from "../ui/useExitAnimation";

const fmtTime = (iso: string) => new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
const STATE_WORD: Record<ChoiceAnswer["state"], string> = { pending: "Waiting for you", replaced: "Replaced", approved: "Approved", sent_back: "Sent back" };

/** The choice waiting for the team's answer, if any. */
export const waitingChoice = (c: ProposalChoice | null) => (c?.review ? c.answers.find((a) => a.id === c.review!.answerId) : undefined);

/**
 * Letting the client choose between budget tiers: make and copy the link, send
 * new prices, and answer what comes back. Approving puts the chosen products
 * on the flowmaps; sending back returns it with a note.
 */
export function ChoiceDialog({
  proposalId,
  choice,
  pricing,
  canEdit,
  onClose,
  onChange,
  onApproved,
}: {
  proposalId: string;
  choice: ProposalChoice | null;
  pricing?: Pricing;
  canEdit: boolean;
  onClose: () => void;
  onChange: (c: ProposalChoice) => void;
  /** The flowmaps have the chosen products now. */
  onApproved: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useExitAnimation(ref);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const [note, setNote] = useState<string | null>(null);
  // As it is now: a choice may have come in since the page opened.
  useEffect(() => {
    api.proposalChoice(proposalId).then(onChange, () => setError("Couldn't load the client's choice. Check the connection and try again."));
  }, [proposalId]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && (e.preventDefault(), onClose());
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const run = async (what: string, f: () => Promise<ProposalChoice>, done?: string) => {
    setBusy(what);
    setError("");
    try {
      onChange(await f());
      if (done) toast(done);
      return true;
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Couldn't reach the server. Check the connection and try again.");
      api.proposalChoice(proposalId).then(onChange, () => undefined);
      return false;
    } finally {
      setBusy("");
    }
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
    if (await confirmDialog({ title: "Withdraw the choice link?", body: "The link stops working and comes off the proposal. Choices already sent stay here.", action: "Withdraw link", danger: true }))
      await run("revoke", () => api.revokeProposalChoice(proposalId));
  };
  const approve = async (a: ChoiceAnswer) => {
    const ok = await confirmDialog({
      title: `Approve ${a.name}'s choice?`,
      body: "The chosen products go on the flowmap, and the BOM and this proposal follow. The other budget tiers come off; the flowmap as it is now stays in its version history.",
      action: "Approve",
    });
    if (ok && (await run("approve", () => api.approveProposalChoice(proposalId, a.id), "Choice approved. The flowmap is updated."))) onApproved();
  };

  const link = choice?.link;
  const review = choice?.review;
  const waiting = waitingChoice(choice);
  const earlier = choice?.answers.filter((a) => a !== waiting) ?? [];
  const approved = earlier[0]?.state === "approved" && !waiting;
  const low = review?.marginPercent != null && pricing?.minMarginPercent !== undefined && review.marginPercent < pricing.minMarginPercent;
  const blocked = !!review && (review.missing.length > 0 || review.locked.length > 0);
  return (
    <div ref={ref} className="modal-scrim" onMouseDown={onClose}>
      <div className="modal proposal-modal" role="dialog" aria-modal="true" aria-labelledby="ch-title" onMouseDown={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <div className="grow">
            <h2 id="ch-title" className="text-h4 ellipsis">
              Client choice
            </h2>
            <span className="muted text-caption">Your client chooses a budget tier for each device and sees the total. Nothing changes until you approve it.</span>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} title="Close (Esc)" aria-label="Close">
            <Icon name="close" />
          </button>
        </div>
        {!choice ? (
          <div className="muted">{error || "Loading…"}</div>
        ) : (
          <>
            {waiting && review && (
              <section className="cl-record" aria-label="Choice to review">
                <div className="cl-record-head">
                  <strong className="grow">{waiting.name} sent a choice</strong>
                  <span className="muted text-caption">{fmtTime(waiting.at)}</span>
                </div>
                <Changes answer={waiting} />
                {waiting.note && <blockquote className="review-quote">{waiting.note}</blockquote>}
                <dl className="cl-fields">
                  <div>
                    <dt>Total they saw</dt>
                    <dd>{formatMoney(waiting.total)}</dd>
                  </div>
                  <div>
                    <dt>Total today</dt>
                    <dd>{review.total ? formatMoney(review.total) : "Not priced"}</dd>
                  </div>
                  {review.margin && (
                    <div>
                      <dt>Your margin</dt>
                      <dd>
                        {formatMoney(review.margin)}
                        {review.marginPercent != null ? ` (${percentText(review.marginPercent)})` : ""}
                      </dd>
                    </div>
                  )}
                  {waiting.email && (
                    <div>
                      <dt>Email</dt>
                      <dd>{waiting.email}</dd>
                    </div>
                  )}
                </dl>
                {low && <Warn text={`Below the team's ${percentText(pricing!.minMarginPercent!)} minimum margin.`} />}
                {!!review.uncosted && <Warn text={`${review.uncosted} ${review.uncosted === 1 ? "line has" : "lines have"} no cost, so the real margin is lower.`} />}
                {review.missing.map((m) => (
                  <Warn key={m} text={`${m} can't change as they chose: it's no longer on the flowmap, or the alternative was removed.`} />
                ))}
                {review.locked.map((o) => (
                  <div key={o.optionId} className="pp-warn" role="status">
                    <Icon name="alert" size="sm" />
                    <span className="grow">
                      {o.name} is approved, so it can't change. <a {...linkProps(`/options/${o.optionId}`)}>Open it</a> to withdraw the approval first.
                    </span>
                  </div>
                ))}
                {review.issues.map((i, n) => (
                  <Warn key={n} text={`${i.flowmap}: ${i.message}.`.replace(/\.\.$/, ".")} />
                ))}
                {canEdit &&
                  (note === null ? (
                    <div className="review-actions">
                      <button type="button" className="btn" disabled={!!busy} onClick={() => setNote("")}>
                        Send back
                      </button>
                      <button type="button" className="btn primary" disabled={!!busy || blocked} onClick={() => void approve(waiting)}>
                        <Icon name="check" size="sm" /> {busy === "approve" ? "Approving…" : "Approve"}
                      </button>
                    </div>
                  ) : (
                    <form
                      className="choice-form"
                      onSubmit={(e) => {
                        e.preventDefault();
                        if (note.trim()) void run("back", () => api.sendBackProposalChoice(proposalId, waiting.id, note.trim()), "Sent back. Let your client know to open the link again.").then((ok) => ok && setNote(null));
                      }}
                    >
                      <div className="field stacked">
                        <label htmlFor="ch-note">What should they change?</label>
                        <textarea id="ch-note" className="textarea" rows={3} autoFocus value={note} onChange={(e) => setNote(e.target.value)} maxLength={2000} />
                      </div>
                      <span className="muted text-caption">They read this on the choice page.</span>
                      <div className="review-actions">
                        <button type="button" className="btn" onClick={() => setNote(null)}>
                          Cancel
                        </button>
                        <button type="submit" className="btn primary" disabled={!!busy || !note.trim()}>
                          {busy === "back" ? "Sending…" : "Send back"}
                        </button>
                      </div>
                    </form>
                  ))}
              </section>
            )}
            {!waiting && (
              <div className="cl-status" role="status">
                <span className={`tile cl-state ${approved ? "ok" : ""}`}>
                  <Icon name={approved ? "check" : "clock"} size="sm" />
                </span>
                <span className="grow">
                  {approved
                    ? `${earlier[0]!.name}'s choice is approved and on the flowmap`
                    : link
                      ? earlier[0]?.state === "sent_back"
                        ? `Sent back to ${earlier[0].name}`
                        : "Your client hasn't chosen yet"
                      : choice.available
                        ? "No link yet"
                        : "Nothing to choose yet. Add an alternative with a price to a device on a flowmap in this proposal."}
                </span>
              </div>
            )}
            {link && !approved && link.outdated && (
              <div className="pp-warn" role="status">
                <Icon name="alert" size="sm" />
                <span className="grow">
                  {choice.available ? "Prices or alternatives have changed since your client was sent these. They still see the old ones." : "The flowmaps have no priced alternatives any more. Your client still sees the old ones."}
                </span>
                {canEdit && choice.available && !link.expired && (
                  <button type="button" className="btn" disabled={!!busy} onClick={() => void run("send", () => api.sendProposalChoice(proposalId), "New prices sent. The link is the same.")}>
                    Send new prices
                  </button>
                )}
              </div>
            )}
            {link?.expired && !approved && <Warn text="The proposal is past its valid-until date, so the page is closed. Set a later date to open it again." />}
            {link && !approved && canEdit && (
              <div className="cl-row">
                <input className="input grow" readOnly value={link.url} aria-label="Choice link" onFocus={(e) => e.currentTarget.select()} />
                <button type="button" className={`btn${waiting ? "" : " primary"}`} onClick={() => void copy(link.url)}>
                  <Icon name="copy" size="sm" /> Copy link
                </button>
              </div>
            )}
            {link && !approved && <p className="muted text-caption">The proposal's PDF carries this link and a QR code, with its totals. Prices on the page stay as sent on {fmtTime(link.sentAt)}.</p>}
            {canEdit && choice.available && (!link || approved) && (
              <div className="cl-row">
                <button
                  type="button"
                  className="btn primary"
                  disabled={!!busy}
                  onClick={() => void run("send", async () => (link && (await api.revokeProposalChoice(proposalId)), api.sendProposalChoice(proposalId)))}
                >
                  <Icon name="link" size="sm" /> {busy === "send" ? "Making…" : "Create link"}
                </button>
              </div>
            )}
            {error && (
              <div className="auth-error" role="alert">
                {error}
              </div>
            )}
            {earlier.length > 0 && (
              <div className="cl-history">
                <h3 className="text-label">Choices sent</h3>
                {earlier.map((a) => (
                  <details key={a.id} className="choice-past">
                    <summary>
                      <span className="grow">
                        {a.name}, {fmtTime(a.at)} · {formatMoney(a.total)}
                      </span>
                      <span className="muted">{STATE_WORD[a.state]}</span>
                    </summary>
                    <Changes answer={a} />
                    {a.note && <p>Their note: {a.note}</p>}
                    {a.reply && <p>Your note: {a.reply}</p>}
                    {a.answeredAt && (
                      <p className="muted">
                        {STATE_WORD[a.state]} by {a.answeredByName} on {fmtTime(a.answeredAt)}
                      </p>
                    )}
                  </details>
                ))}
              </div>
            )}
            {link && canEdit && (
              <div className="proposal-foot">
                <span className="muted text-caption grow">Made by {link.createdByName}</span>
                <button type="button" className="btn danger" disabled={!!busy} onClick={() => void revoke()}>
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

const Warn = ({ text }: { text: string }) => (
  <div className="pp-warn" role="status">
    <Icon name="alert" size="sm" />
    <span className="grow">{text}</span>
  </div>
);

function Changes({ answer }: { answer: ChoiceAnswer }) {
  if (!answer.changes.length) return <p className="muted text-caption">No changes: everything as drawn.</p>;
  return (
    <ul className="choice-changes">
      {answer.changes.map((c) => (
        <li key={c.itemId}>
          <span>
            {c.title}, {c.room}: <strong>{c.tier}</strong>
          </span>
          <span className="muted text-caption">
            {c.to} instead of {c.from}
          </span>
        </li>
      ))}
    </ul>
  );
}
