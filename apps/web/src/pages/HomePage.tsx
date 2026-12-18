import type { MyFile, MyFiles, Project, ProjectSummary } from "@signal/client";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { api, ApiError } from "../api";
import { linkProps, navigate, useLocation } from "../router";
import { HistoryArrows } from "../ui/HistoryArrows";
import { AccountMenu } from "../ui/AccountMenu";
import { BrandMark } from "../ui/Brand";
import { Icon, type IconName } from "../ui/Icon";
import { StarButton } from "../ui/StarButton";
import { FlowThumb, ProjectCoverThumb, SurveyThumb } from "../ui/Thumbs";
import { DashboardSearch, SearchResultsView } from "./Search";

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/** "just now", "5 min ago", "3 h ago", "2 days ago", then a date. */
export function ago(iso: string) {
  const mins = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins} min ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.round(hours / 24);
  if (days < 7) return `${plural(days, "day")} ago`;
  return new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
}

export type HomeView = "recent" | "projects" | "favorites" | "search";

const VIEWS: { view: HomeView; path: string; label: string; icon: IconName }[] = [
  { view: "recent", path: "/", label: "Recent", icon: "clock" },
  { view: "projects", path: "/projects", label: "Projects", icon: "folder" },
];
const TITLES: Record<HomeView, string> = { recent: "Recent", projects: "Projects", favorites: "Favorites", search: "Search" };

/** Where a starred file opens. */
const filePath = (f: MyFile) => (f.kind === "survey" ? `/rooms/${f.id}/survey` : `/options/${f.id}`);

/**
 * The dashboard after signing in: a left navigation with Recent (the files
 * this person opened lately, shown first), Projects and Favorites.
 */
export function HomePage({ view }: { view: HomeView }) {
  const [projects, setProjects] = useState<ProjectSummary[] | null>(null);
  const [files, setFiles] = useState<MyFiles | null>(null);
  const [error, setError] = useState(false);
  const [creating, setCreating] = useState(false);
  const [uploads, setUploads] = useState(false);
  useEffect(() => {
    api.projects().then(setProjects, () => setError(true));
    api.myFiles().then(setFiles, () => setError(true));
    api.providers().then((p) => setUploads(!!p.uploads));
  }, []);
  useEffect(() => setCreating(false), [view]);
  const replace = (next: ProjectSummary) => setProjects((ps) => ps && ps.map((p) => (p.id === next.id ? next : p)));

  // Stars change on screen at once and go back if the server says no.
  const starFile = (f: MyFile, starred: boolean) => {
    const apply = (on: boolean) =>
      setFiles((cur) => {
        if (!cur) return cur;
        const flip = (x: MyFile) => (x.kind === f.kind && x.id === f.id ? { ...x, starred: on } : x);
        const favorites = on ? [{ ...f, starred: true }, ...cur.favorites.filter((x) => !(x.kind === f.kind && x.id === f.id))] : cur.favorites.filter((x) => !(x.kind === f.kind && x.id === f.id));
        return { ...cur, recent: cur.recent.map(flip), favorites };
      });
    apply(starred);
    api.star(f.kind, f.id, starred).catch(() => apply(!starred));
  };
  const starProject = (id: string, starred: boolean) => {
    const apply = (on: boolean) =>
      setFiles((cur) => cur && { ...cur, starredProjects: on ? [id, ...cur.starredProjects.filter((x) => x !== id)] : cur.starredProjects.filter((x) => x !== id) });
    apply(starred);
    api.star("project", id, starred).catch(() => apply(!starred));
  };

  const loading = (!projects || !files) && !error;
  const noProjects = projects?.length === 0;
  const starred = new Set(files?.starredProjects ?? []);
  const { query } = useLocation();
  const q = view === "search" ? (query.get("q") ?? "") : "";
  const title = view === "search" && q.trim() ? `Results for “${q.trim()}”` : TITLES[view];
  const starredList = (files?.starredProjects ?? []).map((id) => projects?.find((p) => p.id === id)).filter((p): p is ProjectSummary => !!p);
  const showNew = view === "projects" && projects && !noProjects && !creating;

  const projectGrid = (list: ProjectSummary[]) => (
    <div className="sheets project-sheets">
      {list.map((p) => (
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
          <div className="cover-tools">
            {uploads && <CoverTools project={p} onChange={replace} />}
            <StarButton starred={starred.has(p.id)} what="project" onChange={(on) => starProject(p.id, on)} />
          </div>
        </div>
      ))}
    </div>
  );

  return (
    <div className="home">
      <aside className="side home-side">
        <div className="side-brand">
          <span className="brand-box">
            <BrandMark size={24} />
          </span>
          <span className="w-semibold grow">RiggStudio</span>
          <AccountMenu />
        </div>
        <DashboardSearch initial={q} />
        <nav className="side-nav" aria-label="Dashboard">
          {VIEWS.map((v) => (
            <a key={v.view} className={`nav-item ${view === v.view ? "on" : ""}`} aria-current={view === v.view ? "page" : undefined} {...linkProps(v.path)}>
              <Icon name={v.icon} /> <span className="grow">{v.label}</span>
              {v.view === "projects" && projects && <span className="faint">{projects.length}</span>}
            </a>
          ))}
        </nav>
        <SideFavorites projects={starredList} files={files?.favorites ?? null} on={view === "favorites"} />
      </aside>
      <main className="main">
        <div className="main-head">
          <HistoryArrows />
          <h1 className="text-h4 grow ellipsis">{title}</h1>
          {showNew && (
            <button type="button" className="btn primary" onClick={() => setCreating(true)}>
              <Icon name="plus" size="sm" />
              New project
            </button>
          )}
        </div>
        {error && <div className="gaps">Couldn't reach the server. Refresh to try again.</div>}
        {view === "search" && <SearchResultsView q={q} ago={ago} />}
        {view !== "search" && loading && <div className="empty">Loading…</div>}
        {view !== "search" && projects && files && noProjects && (
          <NewProject first onSample={(p) => navigate(`/projects/${p.id}`)} />
        )}
        {projects && files && !noProjects && view === "recent" &&
          (files.recent.length ? (
            <FileGrid files={files.recent} meta={(f) => `Opened ${ago(f.openedAt ?? f.editedAt)}`} onStar={starFile} />
          ) : (
            <div className="home-empty">
              <span className="tile lg sketch">
                <Icon name="clock" />
              </span>
              <strong>Nothing opened yet</strong>
              <p className="muted">
                Surveys and flowmaps you open show up here, newest first. Pick one from <a {...linkProps("/projects")}>Projects</a> to get started.
              </p>
            </div>
          ))}
        {projects && files && !noProjects && view === "projects" && (
          <>
            {creating && <NewProject first={false} onCancel={() => setCreating(false)} onSample={(p) => navigate(`/projects/${p.id}`)} />}
            {projectGrid(projects)}
          </>
        )}
        {projects && files && !noProjects && view === "favorites" && (
          <Favorites projects={starredList} files={files.favorites} projectGrid={projectGrid} onStar={starFile} />
        )}
      </main>
    </div>
  );
}

/**
 * Favorites in the left navigation, under a line: every starred project,
 * survey and flowmap, one click away. The heading opens the full page.
 */
function SideFavorites({ projects, files, on }: { projects: ProjectSummary[]; files: MyFile[] | null; on: boolean }) {
  return (
    <section className="side-favorites" aria-label="Favorites">
      <a className={`side-section-title eyebrow${on ? " on" : ""}`} aria-current={on ? "page" : undefined} {...linkProps("/favorites")}>
        <span className="grow">Favorites</span>
        {files && projects.length + files.length > 0 && <span>{projects.length + files.length}</span>}
      </a>
      {files && !projects.length && !files.length && <p className="side-hint faint text-caption">Star a project, survey or flowmap to keep it here.</p>}
      <div className="side-fav-list">
        {projects.map((p) => (
          <a key={p.id} className="nav-item fav-item" title={p.name} {...linkProps(`/projects/${p.id}`)}>
            <Icon name="folder" />
            <span className="ellipsis grow">{p.name}</span>
          </a>
        ))}
        {(files ?? []).map((f) => (
          <a key={`${f.kind}:${f.id}`} className="nav-item fav-item" title={`${f.projectName} · ${f.roomName} · ${f.kind === "survey" ? "Site survey" : f.name}`} {...linkProps(filePath(f))}>
            <Icon name={f.kind === "survey" ? "pencil" : "flow"} />
            <span className="ellipsis grow">{f.kind === "survey" ? f.roomName : f.name}</span>
            <span className="faint text-caption fav-sub ellipsis">{f.kind === "survey" ? "Survey" : f.roomName}</span>
          </a>
        ))}
      </div>
    </section>
  );
}

function Favorites({
  projects,
  files,
  projectGrid,
  onStar,
}: {
  projects: ProjectSummary[];
  files: MyFile[];
  projectGrid: (list: ProjectSummary[]) => ReactNode;
  onStar: (f: MyFile, starred: boolean) => void;
}) {
  if (!projects.length && !files.length)
    return (
      <div className="home-empty">
        <span className="tile lg sketch">
          <Icon name="star" />
        </span>
        <strong>No favorites yet</strong>
        <p className="muted">Star a project, survey or flowmap to keep it here. The star shows when you point at a card.</p>
      </div>
    );
  return (
    <>
      {projects.length > 0 && (
        <section className="home-section">
          <h2 className="home-section-title eyebrow">Projects</h2>
          {projectGrid(projects)}
        </section>
      )}
      {files.length > 0 && (
        <section className="home-section">
          <h2 className="home-section-title eyebrow">Files</h2>
          <FileGrid files={files} meta={(f) => `Edited ${ago(f.editedAt)}`} onStar={onStar} />
        </section>
      )}
    </>
  );
}

/** Surveys and flowmaps as drawing sheets; a click opens one. */
function FileGrid({ files, meta, onStar }: { files: MyFile[]; meta: (f: MyFile) => string; onStar: (f: MyFile, starred: boolean) => void }) {
  return (
    <div className="sheets file-sheets">
      {files.map((f) => {
        const sub = [f.roomCode, f.kind === "survey" ? "Site survey" : "Signal flow"].filter(Boolean).join(" · ");
        return (
          <div key={`${f.kind}:${f.id}`} className="project-card">
            <a className="sheet-card" {...linkProps(f.kind === "survey" ? `/rooms/${f.id}/survey` : `/options/${f.id}`)}>
              <div className="sheet">
                {f.kind === "survey" ? (
                  <SurveyThumb roomId={f.id} stamp={f.editedAt} title={f.roomName} sub={sub} sheet="SV-01" />
                ) : (
                  <FlowThumb optionId={f.id} version={f.version} title={f.roomName} sub={sub} sheet="SF" />
                )}
              </div>
              <div className="sheet-name">
                <span className="file-kind">
                  <Icon name={f.kind === "survey" ? "pencil" : "flow"} size="xs" />
                </span>
                <span className="ellipsis grow">{f.name}</span>
              </div>
              <div className="sheet-meta muted">
                {f.projectName} · {f.roomName}
              </div>
              <div className="sheet-meta faint">{meta(f)}</div>
            </a>
            <div className="cover-tools">
              <StarButton starred={f.starred} what={f.kind === "survey" ? "survey" : "flowmap"} onChange={(on) => onStar(f, on)} />
            </div>
          </div>
        );
      })}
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
    <div className={`cover-actions${busy || error ? " shown" : ""}`}>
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
