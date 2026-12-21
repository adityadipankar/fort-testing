import { useCallback, useEffect, useRef, useState } from "react";
import type { ProjectSummary } from "@signal/client";
import { api } from "../api";
import { Icon } from "./Icon";
import { toast } from "./Toast";
import { useExitAnimation } from "./useExitAnimation";

type Request = { roomId: string; fromProjectId: string; noun: "sketch" | "flowmap" | "room"; onMoved?: () => void };
let open: ((r: Request) => void) | null = null;

/** Pick another project of the team and move a room there, with its sketch and flowmaps. */
export function moveToProject(r: Request) {
  open?.(r);
}

/** Mount once (in App): renders the dialog when something asks for it. */
export function MoveHost() {
  const [req, setReq] = useState<Request | null>(null);
  useEffect(() => {
    open = setReq;
    return () => void (open = null);
  }, []);
  const close = useCallback(() => setReq(null), []);
  return req ? <MoveDialog {...req} onClose={close} /> : null;
}

function MoveDialog({ roomId, fromProjectId, noun, onMoved, onClose }: Request & { onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useExitAnimation(ref);
  const [projects, setProjects] = useState<ProjectSummary[] | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    api.projects().then(
      (ps) => setProjects(ps.filter((p) => p.id !== fromProjectId && (p.access?.role ?? "edit") === "edit")),
      () => setError("Couldn't load your projects. Check the connection and try again."),
    );
  }, [fromProjectId]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && (e.preventDefault(), onClose());
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const move = (p: ProjectSummary) => {
    setBusy(true);
    api.moveRoom(roomId, p.id).then(
      () => {
        toast(`Moved to ${p.name}`);
        onClose();
        onMoved?.();
      },
      () => (setBusy(false), setError("Couldn't move it. Check the connection and try again.")),
    );
  };

  return (
    <div ref={ref} className="modal-scrim" onMouseDown={onClose}>
      <div className="modal proposal-modal" role="dialog" aria-modal="true" aria-labelledby="move-title" onMouseDown={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <div className="grow">
            <h2 id="move-title" className="text-h4 ellipsis">
              Move to project
            </h2>
            <span className="muted text-caption">
              {noun === "flowmap" ? "The flowmap moves with the sketch it was made from and that sketch's other flowmaps." : noun === "room" ? "The room moves with its sketch and flowmaps." : "The sketch moves with its flowmaps."}
            </span>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} title="Close (Esc)" aria-label="Close">
            <Icon name="close" />
          </button>
        </div>
        {!projects ? (
          <div className="muted">{error || "Loading…"}</div>
        ) : projects.length === 0 ? (
          <div className="muted">There's no other project you can edit. Create one on the dashboard first.</div>
        ) : (
          <ul className="move-list" role="listbox" aria-label="Projects">
            {projects.map((p) => (
              <li key={p.id}>
                <button type="button" className="ctx-item" disabled={busy} onClick={() => move(p)}>
                  <Icon name="folder" size="sm" />
                  <span className="grow ellipsis">{p.name}</span>
                  {p.client && <span className="muted text-caption ellipsis">{p.client}</span>}
                </button>
              </li>
            ))}
          </ul>
        )}
        {error && projects && (
          <div className="auth-error" role="alert">
            {error}
          </div>
        )}
      </div>
    </div>
  );
}
