import type { Project, ProjectSummary } from "@signal/client";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { api, ApiError } from "../api";
import { linkProps, navigate } from "../router";
import { AccountMenu } from "../ui/AccountMenu";
import { Icon } from "../ui/Icon";
import { ProjectCoverThumb } from "../ui/Thumbs";

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/** "just now", "5 min ago", "3 h ago", "2 days ago", then a date. */
function ago(iso: string) {
  const mins = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins} min ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.round(hours / 24);
  if (days < 7) return `${plural(days, "day")} ago`;
  return new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
}

export function ProjectsPage() {
  const [projects, setProjects] = useState<ProjectSummary[] | null>(null);
  const [error, setError] = useState(false);
  const [creating, setCreating] = useState(false);
  const [uploads, setUploads] = useState(false);
  useEffect(() => {
    api.projects().then(setProjects, () => setError(true));
    api.providers().then((p) => setUploads(!!p.uploads));
  }, []);
  const replace = (next: ProjectSummary) => setProjects((ps) => ps && ps.map((p) => (p.id === next.id ? next : p)));
  const empty = projects?.length === 0;
  return (
    <div className="page">
      <div className="row gap-md mb-lg">
        <span className="tile lg flow">
          <Icon name="flow" />
        </span>
        <div>
          <h1 className="text-h3">RiggStudio</h1>
          <div className="muted">Projects surveyed on site, ready for mapping and BOM.</div>
        </div>
        <span className="grow" />
        {projects && !empty && !creating && (
          <button type="button" className="btn primary" onClick={() => setCreating(true)}>
            <Icon name="plus" size="sm" />
            New project
          </button>
        )}
        <AccountMenu />
      </div>
      {error && <div className="gaps">Couldn't reach the server. Refresh to try again.</div>}
      {!projects && !error && <div className="empty">Loading projects…</div>}
      {projects && (creating || empty) && (
        <NewProject
          first={empty}
          onCancel={empty ? undefined : () => setCreating(false)}
          onSample={(p) => navigate(`/projects/${p.id}`)}
        />
      )}
      {projects && !empty && (
        <div className="sheets project-sheets">
          {projects.map((p) => (
            <div key={p.id} className="project-card">
              <a className="sheet-card" {...linkProps(`/projects/${p.id}`)}>
                <div className="sheet">
                  {p.coverImageUrl ? <img className="cover-img" src={p.coverImageUrl} alt="" /> : <ProjectCoverThumb cover={p.cover} name={p.name} />}
                </div>
                <div className="sheet-name">{p.name}</div>
                <div className="sheet-meta muted">{[p.client, p.site].filter(Boolean).join(" · ") || "No client yet"}</div>
                <div className="sheet-meta faint">
                  {plural(p.roomCount, "room")} · {plural(p.optionCount, "flowmap")} · Edited {ago(p.editedAt)}
                </div>
              </a>
              {uploads && <CoverTools project={p} onChange={replace} />}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

const COVER_TYPES = ["image/jpeg", "image/png", "image/webp"];

/**
 * Change a project's cover: upload an image (sent straight to storage with a
 * signed form), or go back to the snapshot of its latest flowmap.
 */
function CoverTools({ project, onChange }: { project: ProjectSummary; onChange: (p: ProjectSummary) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const upload = async (file: File) => {
    setError("");
    if (!COVER_TYPES.includes(file.type)) return setError("Use a JPG, PNG or WebP image.");
    setBusy(true);
    try {
      const form = await api.coverUpload(project.id, file.type);
      if (file.size > form.maxBytes) throw new Error(`Images can be up to ${Math.round(form.maxBytes / 1024 / 1024)} MB.`);
      const data = new FormData();
      for (const [k, v] of Object.entries(form.fields)) data.append(k, v);
      data.append("file", file);
      const res = await fetch(form.url, { method: "POST", body: data });
      if (!res.ok) throw new Error("The upload failed. Try again.");
      onChange(await api.setCover(project.id, form.key));
    } catch (e) {
      setError(e instanceof Error ? e.message : "The upload failed. Try again.");
    } finally {
      setBusy(false);
    }
  };
  const reset = async () => {
    setBusy(true);
    setError("");
    try {
      onChange(await api.setCover(project.id, null));
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Couldn't reach the server. Try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={`cover-tools${busy || error ? " shown" : ""}`}>
      <input
        ref={input}
        type="file"
        accept={COVER_TYPES.join(",")}
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) void upload(f);
        }}
      />
      {error && (
        <span className="cover-error" role="alert">
          {error}
        </span>
      )}
      {busy ? (
        <span className="cover-chip">Saving…</span>
      ) : (
        <>
          {project.coverImageUrl && (
            <button type="button" className="cover-chip" onClick={() => void reset()} title="Show the latest flowmap again">
              Use map
            </button>
          )}
          <button type="button" className="cover-chip" onClick={() => input.current?.click()}>
            <Icon name="pencil" size="xs" />
            {project.coverImageUrl ? "Change cover" : "Set cover"}
          </button>
        </>
      )}
    </div>
  );
}

/**
 * Create a project. For a team with no projects yet this is the whole page:
 * a short welcome, the form, and a way to look around the sample first.
 */
function NewProject({ first, onCancel, onSample }: { first: boolean; onCancel?: () => void; onSample: (p: Project) => void }) {
  const [form, setForm] = useState({ name: "", client: "", site: "" });
  const [busy, setBusy] = useState<"" | "create" | "sample">("");
  const [error, setError] = useState("");
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const fail = (err: unknown) => setError(err instanceof ApiError ? err.message : "Couldn't reach the server. Try again.");

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy("create");
    setError("");
    try {
      const p = await api.createProject({ name: form.name.trim(), client: form.client.trim() || undefined, site: form.site.trim() || undefined });
      navigate(`/projects/${p.id}`);
    } catch (err) {
      fail(err);
      setBusy("");
    }
  };
  const sample = async () => {
    setBusy("sample");
    setError("");
    try {
      onSample(await api.addSampleProject());
    } catch (err) {
      fail(err);
      setBusy("");
    }
  };

  return (
    <section className={`new-project${first ? " first" : ""}`} aria-labelledby="new-project-title">
      {first && (
        <span className="tile lg sketch new-project-icon">
          <Icon name="folder" />
        </span>
      )}
      <h2 id="new-project-title" className="text-h4">
        {first ? "Start your first project" : "New project"}
      </h2>
      {first && (
        <p className="muted new-project-sub">
          A project is one job or site. Create it here, then survey its rooms on site with the Rigg Survey app and map them in RiggStudio.
        </p>
      )}
      <form className="new-project-form" onSubmit={submit}>
        <label className="new-project-field">
          <span className="new-project-label">Project name</span>
          <input className="input" required autoFocus value={form.name} onChange={set("name")} placeholder="e.g. Frankfurt HQ Refit" maxLength={120} />
        </label>
        <div className="new-project-pair">
          <label className="new-project-field">
            <span className="new-project-label">
              Client <span className="faint">(optional)</span>
            </span>
            <input className="input" value={form.client} onChange={set("client")} placeholder="Who it's for" maxLength={120} />
          </label>
          <label className="new-project-field">
            <span className="new-project-label">
              Site <span className="faint">(optional)</span>
            </span>
            <input className="input" value={form.site} onChange={set("site")} placeholder="Building, floor or address" maxLength={160} />
          </label>
        </div>
        {error && (
          <div className="gaps" role="alert">
            {error}
          </div>
        )}
        <div className="btn-row">
          <button className="btn primary" disabled={!!busy || !form.name.trim()}>
            {busy === "create" ? "Creating…" : "Create project"}
          </button>
          {onCancel && (
            <button type="button" className="btn ghost" onClick={onCancel} disabled={!!busy}>
              Cancel
            </button>
          )}
        </div>
      </form>
      {first && (
        <p className="new-project-sample muted">
          Not ready yet?{" "}
          <button type="button" className="auth-link" onClick={sample} disabled={!!busy}>
            {busy === "sample" ? "Adding the sample…" : "Explore a sample project"}
          </button>{" "}
          with a surveyed room, a finished signal flow map and its bill of materials.
        </p>
      )}
    </section>
  );
}
