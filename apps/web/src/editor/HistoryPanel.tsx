import { useEffect, useState } from "react";
import type { AuditEvent } from "@signal/client";
import { api } from "../api";
import { describeAudit } from "../pages/TeamAdmin";
import { Icon } from "../ui/Icon";

const fmt = (iso: string) => new Date(iso).toLocaleString(undefined, { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });

/**
 * A file's version history in the right panel: when it was made (and from
 * which sketch version), renamed, approved, exported, and the versions kept of
 * its sketch, newest first.
 */
export function HistoryPanel({ kind, id, onClose, embedded = false }: { kind: "survey" | "option"; id: string; onClose: () => void; /** Inside another panel: no panel frame of its own. */ embedded?: boolean }) {
  const [events, setEvents] = useState<AuditEvent[] | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    (kind === "option" ? api.optionHistory(id) : api.sketchHistory(id)).then(
      (r) => setEvents(r.events),
      () => setFailed(true),
    );
  }, [kind, id]);
  return (
    <aside className={embedded ? "history-panel" : "panel right history-panel"} aria-label="Version history">
      <div className="panel-head">
        <Icon name="history" size="sm" />
        <span className="grow">Version history</span>
        <button className="icon-btn" onClick={onClose} title="Close version history" aria-label="Close version history">
          <Icon name="close" size="sm" />
        </button>
      </div>
      {failed ? (
        <div className="site-body muted">Couldn't load the history. Check the connection and try again.</div>
      ) : !events ? (
        <div className="site-body muted">Loading…</div>
      ) : events.length === 0 ? (
        <div className="site-body muted">Nothing recorded yet.</div>
      ) : (
        <ol className="history-list">
          {events.map((e) => {
            const d = describeAudit(e);
            return (
              <li key={e.id}>
                <span>
                  <strong>{e.actor.name || e.actor.email || "Rigg"}</strong> {d.verb} {d.target}
                  {d.rest}
                </span>
                <span className="muted text-caption">{fmt(e.at)}</span>
              </li>
            );
          })}
        </ol>
      )}
    </aside>
  );
}
