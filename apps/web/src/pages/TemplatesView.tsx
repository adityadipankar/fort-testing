import { useEffect, useRef, useState } from "react";
import type { ProjectSummary, RoomTemplate } from "@signal/client";
import { api, ApiError } from "../api";
import { navigate } from "../router";
import { useSession } from "../session";
import { confirmDialog } from "../ui/Dialog";
import { Icon } from "../ui/Icon";
import { TemplateGallery, type TemplatePick } from "../ui/Templates";
import { toast } from "../ui/Toast";
import { useExitAnimation } from "../ui/useExitAnimation";

type Picked = Exclude<TemplatePick, { kind: "blank" }>;

/**
 * The dashboard's Templates page: every built-in and team template. A
 * template always lands inside a project (Aditya), so picking one asks which
 * project (or a new one) and what to call the room it makes.
 */
export function TemplatesView() {
  const session = useSession();
  const viewerSeat = session?.seat === "viewer";
  const [picked, setPicked] = useState<Picked | null>(null);
  const canDelete = (t: RoomTemplate) => t.createdById === session?.user.id || (session?.role ?? "member") !== "member";
  const deleteTemplate = async (t: RoomTemplate) => {
    if (
      !(await confirmDialog({
        title: `Delete the template "${t.name}"?`,
        body: "Rooms already made from it keep everything.",
        action: "Delete template",
        danger: true,
      }))
    )
      return false;
    try {
      await api.deleteTemplate(t.id);
      toast(`Deleted the template "${t.name}"`);
      return true;
    } catch {
      toast("Couldn't delete the template. Check the connection and try again.");
      return false;
    }
  };
  return (
    <div className="templates-page">
      <p className="muted">
        {viewerSeat
          ? "Built-in flowmaps and your team's saved rooms. An editor seat is needed to start a room from one."
          : "Built-in flowmaps and your team's saved rooms. Pick one to add it as a room, with its sketch and flowmap, to a project."}
      </p>
      <TemplateGallery disabled={viewerSeat} canDeleteTeam={canDelete} onDeleteTeam={deleteTemplate} onPick={(p) => p.kind !== "blank" && setPicked(p)} />
      {picked && <UseTemplateDialog template={picked} onClose={() => setPicked(null)} />}
    </div>
  );
}

/** Where a picked template goes: a project the person can edit, or a new one, and the room's name. */
function UseTemplateDialog({ template, onClose }: { template: Picked; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useExitAnimation(ref);
  const [projects, setProjects] = useState<ProjectSummary[] | null>(null);
  const [room, setRoom] = useState(template.name);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    api.projects().then(
      (ps) => setProjects(ps.filter((p) => (p.access?.role ?? "edit") === "edit")),
      () => setError("Couldn't load your projects. Check the connection and try again."),
    );
  }, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && (e.preventDefault(), onClose());
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const name = room.trim();
  const add = async (project: ProjectSummary | "new") => {
    if (!name || busy) return;
    setBusy(true);
    setError("");
    try {
      const projectId = project === "new" ? (await api.createProject({ name: template.name })).id : project.id;
      await api.roomFromTemplate(projectId, template.id, name);
      toast(`Added "${name}" from the template`);
      navigate(`/projects/${projectId}`);
    } catch (e) {
      setBusy(false);
      setError(e instanceof ApiError && e.status !== 0 ? e.message : "Couldn't add the room. Check the connection and try again.");
    }
  };

  return (
    <div ref={ref} className="modal-scrim" onMouseDown={onClose}>
      <div className="modal proposal-modal" role="dialog" aria-modal="true" aria-labelledby="use-template-title" onMouseDown={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <div className="grow">
            <h2 id="use-template-title" className="text-h4 ellipsis">
              Add “{template.name}” to a project
            </h2>
            <span className="muted text-caption">It becomes a room with the template's sketch and flowmap.</span>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} title="Close (Esc)" aria-label="Close">
            <Icon name="close" />
          </button>
        </div>
        <label className="templates-name">
          <span className="muted text-caption">Room name</span>
          <input className="input" value={room} maxLength={200} autoFocus onFocus={(e) => e.currentTarget.select()} onChange={(e) => setRoom(e.target.value)} />
        </label>
        <ul className="move-list" role="listbox" aria-label="Projects">
          <li>
            <button type="button" className="ctx-item" disabled={busy || !name} onClick={() => void add("new")}>
              <Icon name="plus" size="sm" />
              <span className="grow ellipsis">New project “{template.name}”</span>
            </button>
          </li>
          {projects?.map((p) => (
            <li key={p.id}>
              <button type="button" className="ctx-item" disabled={busy || !name} onClick={() => void add(p)}>
                <Icon name="folder" size="sm" />
                <span className="grow ellipsis">{p.name}</span>
                {p.client && <span className="muted text-caption ellipsis">{p.client}</span>}
              </button>
            </li>
          ))}
          {!projects && !error && <li className="muted text-caption">Loading projects…</li>}
        </ul>
        {error && (
          <div className="auth-error" role="alert">
            {error}
          </div>
        )}
      </div>
    </div>
  );
}
