import { useEffect, useState } from "react";
import type { AuditEvent } from "@signal/client";
import { api } from "../api";
import { describeAudit } from "../pages/TeamAdmin";
import { Icon } from "../ui/Icon";

const fmt = (iso: string) => new Date(iso).toLocaleString(undefined, { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });

/**
 * What happened to a file, newest first: when it was made (and from which
 * sketch version), renamed, approved, exported, and the versions kept of its
 * sketch.
 */
export function HistoryList({ kind, id }: { kind: "survey" | "option"; id: string }) {
  const [events, setEvents] = useState<AuditEvent[] | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    (kind === "option" ? api.optionHistory(id) : api.sketchHistory(id)).then(
      (r) => setEvents(r.events),
      () => setFailed(true),
    );
  }, [kind, id]);
  if (failed) return <div className="site-body muted">Couldn't load the history. Check the connection and try again.</div>;
  if (!events) return <div className="site-body muted">Loading…</div>;
  if (events.length === 0) return <div className="site-body muted">Nothing recorded yet.</div>;
  return (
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
  );
}

/** A sketch's history in the right panel. A flowmap has its versions there too: VersionHistory. */
export function HistoryPanel({ kind, id, onClose, embedded = false }: { kind: "survey" | "option"; id: string; onClose: () => void; /** Inside another panel: no panel frame of its own. */ embedded?: boolean }) {
  return (
    <aside className={embedded ? "history-panel" : "panel right history-panel"} aria-label="Version history">
      <div className="panel-head">
        <Icon name="history" size="sm" />
        <span className="grow">Version history</span>
        <button className="icon-btn" onClick={onClose} title="Close version history" aria-label="Close version history">
          <Icon name="close" size="sm" />
        </button>
      </div>
      <HistoryList kind={kind} id={id} />
    </aside>
  );
}
