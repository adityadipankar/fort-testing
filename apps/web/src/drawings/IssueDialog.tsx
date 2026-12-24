import { useEffect, useRef, useState } from "react";
import type { DrawingPackage } from "@signal/client";
import { ISSUE_PURPOSES, nextRevision, type IssuePurpose, type packageWarnings } from "@signal/core";
import { api } from "../api";
import { Field } from "../editor/PropertiesPanel";
import { linkProps } from "../router";
import { useSession } from "../session";
import { Icon } from "../ui/Icon";
import { useExitAnimation } from "../ui/useExitAnimation";

const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

const list = new Intl.ListFormat("en-US");
const devices = (n: number) => `${n} ${n === 1 ? "device" : "devices"}`;

/** Issue a package: its revision, what it is for, and what the revision table says about it. */
export function IssueDialog({
  pkg,
  warnings,
  changed,
  onClose,
  onIssued,
}: {
  pkg: DrawingPackage;
  warnings: ReturnType<typeof packageWarnings>;
  /** Sheets that differ from the last issue. */
  changed: string[];
  onClose: () => void;
  onIssued: (p: DrawingPackage) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useExitAnimation(ref);
  const me = useSession()?.user.name ?? "";
  const [rev, setRev] = useState(() => nextRevision(pkg.issues));
  const [date, setDate] = useState(today);
  const [purpose, setPurpose] = useState<IssuePurpose>(pkg.latestIssue?.purpose ?? "review");
  const [description, setDescription] = useState(pkg.issues.length ? "" : "First issue");
  const [by, setBy] = useState(me);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const taken = pkg.issues.some((i) => i.rev === rev.trim());
  const ready = rev.trim() !== "" && !taken && /^\d{4}-\d{2}-\d{2}$/.test(date);
  const issue = async () => {
    if (!ready || busy) return;
    setBusy(true);
    setError("");
    try {
      onIssued(await api.issueDrawingPackage(pkg.id, { rev: rev.trim(), date, purpose, description: description.trim(), by: by.trim() }));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't issue the package. Try again.");
      setBusy(false);
    }
  };
  return (
    <div ref={ref} className="modal-scrim" onMouseDown={onClose}>
      <form
        className="modal dp-issue-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="dp-issue-title"
        onMouseDown={(e) => e.stopPropagation()}
        onSubmit={(e) => {
          e.preventDefault();
          void issue();
        }}
      >
        <div className="modal-head">
          <div className="grow">
            <h2 id="dp-issue-title" className="text-h4">
              Issue drawing package
            </h2>
            <span className="muted text-caption">Keeps the sheets as they are now, with this revision on each one.</span>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} title="Close (Esc)" aria-label="Close">
            <Icon name="close" />
          </button>
        </div>
        <div className="seg" role="radiogroup" aria-label="Issued">
          {ISSUE_PURPOSES.map((p) => (
            <button key={p.id} type="button" role="radio" aria-checked={purpose === p.id} className={purpose === p.id ? "on" : ""} onClick={() => setPurpose(p.id)}>
              {p.label}
            </button>
          ))}
        </div>
        <p className="muted text-caption">{ISSUE_PURPOSES.find((p) => p.id === purpose)!.hint}</p>
        <div className="dp-issue-pair">
          <Field label="Revision">
            <input className="input mono" value={rev} maxLength={12} autoFocus onChange={(e) => setRev(e.target.value)} aria-label="Revision" />
          </Field>
          <Field label="Date">
            <input className="input" type="date" value={date} onChange={(e) => setDate(e.target.value)} aria-label="Date" />
          </Field>
        </div>
        {taken && <p className="pattern-error text-caption">Revision {rev.trim()} has already been issued.</p>}
        <Field label="Description">
          <input className="input" value={description} placeholder="What changed" maxLength={300} onChange={(e) => setDescription(e.target.value)} aria-label="Description" />
        </Field>
        <Field label="By">
          <input className="input" value={by} maxLength={120} onChange={(e) => setBy(e.target.value)} aria-label="By" />
        </Field>
        {pkg.latestIssue && (
          <p className="muted text-caption">{changed.length ? `Changed since revision ${pkg.latestIssue.rev}: ${changed.join(", ")}.` : `No sheet has changed since revision ${pkg.latestIssue.rev}.`}</p>
        )}
        {warnings.length > 0 && (
          <div className="pp-warn">
            <Icon name="alert" size="sm" />
            <div className="dp-warn-list">
              {warnings.map((w) => (
                <div key={w.optionId}>
                  <a className="link-btn" {...linkProps(`/options/${w.optionId}`)}>
                    {w.roomName} · {w.name}
                  </a>{" "}
                  {list.format(
                    [
                      !w.approved && "isn't approved yet",
                      w.noPlan && "has no floor plan yet, so that sheet is left out",
                      w.toChoose > 0 && `has ${devices(w.toChoose)} with no product`,
                      w.toPlace > 0 && `has ${devices(w.toPlace)} not on the floor plan`,
                      w.toHang > 0 && `has ${devices(w.toHang)} not on the ceiling plan`,
                      w.typical > 0 && `has ${devices(w.typical)} drawn at a typical size`,
                    ].filter((x) => x !== false),
                  )}
                  .
                </div>
              ))}
            </div>
          </div>
        )}
        {error && (
          <div className="auth-error" role="alert">
            <Icon name="alert" />
            <span>{error}</span>
          </div>
        )}
        <div className="modal-actions">
          <button type="button" className="btn" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn primary" disabled={!ready || busy}>
            Issue revision {rev.trim()}
          </button>
        </div>
      </form>
    </div>
  );
}
