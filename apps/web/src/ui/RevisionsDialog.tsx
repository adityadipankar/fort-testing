import { nextRevision, revisionRows, type Revision } from "@signal/core";
import { useCallback, useEffect, useRef, useState } from "react";
import { newId } from "../api";
import { useSession } from "../session";
import { Icon } from "./Icon";
import { useExitAnimation } from "./useExitAnimation";

/*
 * Revisions…: the revision table of a drawing (printed above the title block
 * of its PDF sheet) or a proposal (on its contents page). Add a row when a
 * version goes out; a flowmap's IDs can be locked in the same step, since the
 * drawings now carry them.
 */

interface RevisionsRequest {
  what: "Flowmap" | "Sketch" | "Proposal";
  revisions: Revision[];
  readOnly?: boolean;
  /** Flowmaps: whether the cable and device IDs are locked already (core idLock.ts). Absent: not offered. */
  idsLocked?: boolean;
  onSave: (revisions: Revision[], lockIds: boolean) => void;
}

let openRevisions: ((req: RevisionsRequest) => void) | null = null;

/** Open the Revisions dialog. */
export function revisionsDialog(req: RevisionsRequest) {
  openRevisions?.(req);
}

/** Mount once (in App). */
export function RevisionsHost() {
  const [req, setReq] = useState<RevisionsRequest | null>(null);
  useEffect(() => {
    openRevisions = setReq;
    return () => {
      openRevisions = null;
    };
  }, []);
  const close = useCallback(() => setReq(null), []);
  return req ? <RevisionsDialog req={req} onClose={close} /> : null;
}

const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

function RevisionsDialog({ req, onClose }: { req: RevisionsRequest; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useExitAnimation(ref);
  const me = useSession()?.user.name ?? "";
  const [rows, setRows] = useState<Revision[]>(req.revisions);
  const [rev, setRev] = useState(() => nextRevision(req.revisions));
  const [date, setDate] = useState(today);
  const [description, setDescription] = useState(req.revisions.length ? "" : "Issued");
  const [by, setBy] = useState(me);
  const [lock, setLock] = useState(req.idsLocked === false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const canAdd = !req.readOnly && rev.trim() !== "" && /^\d{4}-\d{2}-\d{2}$/.test(date);
  const add = () => {
    if (!canAdd) return;
    const next = [...rows, { id: newId("rev"), rev: rev.trim().slice(0, 12), date, description: description.trim().slice(0, 300), by: by.trim().slice(0, 120) }];
    setRows(next);
    setRev(nextRevision(next));
    setDescription("");
  };
  const changed = JSON.stringify(rows) !== JSON.stringify(req.revisions);
  const save = () => {
    // A row typed but not added yet counts: that's what people expect from Save.
    const typed = canAdd && description.trim() !== "" ? [...rows, { id: newId("rev"), rev: rev.trim().slice(0, 12), date, description: description.trim().slice(0, 300), by: by.trim().slice(0, 120) }] : rows;
    req.onSave(typed, lock && typed.length > req.revisions.length);
    onClose();
  };

  const shown = revisionRows(rows, rows.length);
  return (
    <div ref={ref} className="modal-scrim" onMouseDown={onClose}>
      <div className="modal rev-modal" role="dialog" aria-modal="true" aria-labelledby="rev-title" onMouseDown={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <div className="grow">
            <h2 id="rev-title" className="text-h4">
              Revisions
            </h2>
            <span className="muted text-caption">
              {req.what === "Proposal" ? "Printed on the Contents & Summary page, newest first." : "Printed above the title block of the PDF sheet, newest first. The newest is the drawing's revision."}
            </span>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} title="Close (Esc)" aria-label="Close">
            <Icon name="close" />
          </button>
        </div>
        <div className="admin-table-wrap">
          <table className="admin-table rev-table">
            <thead>
              <tr>
                <th className="rev-col">Rev</th>
                <th className="date-col">Date</th>
                <th>Description</th>
                <th className="by-col">By</th>
                {!req.readOnly && <th aria-label="Actions" />}
              </tr>
            </thead>
            <tbody>
              {shown.map((r) => (
                <tr key={r.id}>
                  <td className="mono">{r.rev}</td>
                  <td className="muted">{new Date(`${r.date}T12:00:00`).toLocaleDateString()}</td>
                  <td className="ellipsis">{r.description || "–"}</td>
                  <td className="muted ellipsis">{r.by || "–"}</td>
                  {!req.readOnly && (
                    <td className="lib-actions">
                      <button type="button" className="icon-btn" title="Remove this row" aria-label={`Remove revision ${r.rev}`} onClick={() => setRows((cur) => cur.filter((x) => x.id !== r.id))}>
                        <Icon name="trash" size="sm" />
                      </button>
                    </td>
                  )}
                </tr>
              ))}
              {!req.readOnly && (
                <tr className="rev-new">
                  <td>
                    <input className="input mono" value={rev} onChange={(e) => setRev(e.target.value)} aria-label="Revision" maxLength={12} />
                  </td>
                  <td>
                    <input className="input" type="date" value={date} onChange={(e) => setDate(e.target.value)} aria-label="Date" />
                  </td>
                  <td>
                    <input className="input" value={description} placeholder="What changed" onChange={(e) => setDescription(e.target.value)} onKeyDown={(e) => e.key === "Enter" && add()} aria-label="Description" maxLength={300} />
                  </td>
                  <td>
                    <input className="input" value={by} onChange={(e) => setBy(e.target.value)} aria-label="By" maxLength={120} />
                  </td>
                  <td className="lib-actions">
                    <button type="button" className="icon-btn" title="Add this row" aria-label="Add revision" disabled={!canAdd} onClick={add}>
                      <Icon name="plus" size="sm" />
                    </button>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
          {req.readOnly && !rows.length && <div className="empty">No revisions yet.</div>}
        </div>
        {!req.readOnly && req.idsLocked === false && (
          <label className="check-label">
            <input type="checkbox" checked={lock} onChange={(e) => setLock(e.target.checked)} />
            Lock cable and device IDs with this revision
          </label>
        )}
        <div className="modal-actions">
          <button type="button" className="btn" onClick={onClose}>
            {req.readOnly ? "Close" : "Cancel"}
          </button>
          {!req.readOnly && (
            <button type="button" className="btn primary" onClick={save} disabled={!changed && !(canAdd && description.trim())}>
              Save
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
