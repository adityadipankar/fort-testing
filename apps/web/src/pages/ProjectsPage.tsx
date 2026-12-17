import type { Project } from "@signal/client";
import { useEffect, useState, type FormEvent } from "react";
import { api, ApiError } from "../api";
import { linkProps, navigate } from "../router";
import { AccountMenu } from "../ui/AccountMenu";
import { Icon } from "../ui/Icon";

export function ProjectsPage() {
  const [projects, setProjects] = useState<Project[] | null>(null);
  const [error, setError] = useState(false);
  const [creating, setCreating] = useState(false);
  useEffect(() => {
    api.projects().then(setProjects, () => setError(true));
  }, []);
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
        <div className="list">
          {projects.map((p) => (
            <a key={p.id} className="list-row" {...linkProps(`/projects/${p.id}`)}>
              <span className="tile sketch">
                <Icon name="folder" size="sm" />
              </span>
              <div className="grow">
                <div className="title">{p.name}</div>
                <div className="sub">{[p.client, p.site].filter(Boolean).join(" · ")}</div>
              </div>
              <Icon name="right" />
            </a>
          ))}
        </div>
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
