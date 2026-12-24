import { InvoicesView } from "../invoice/InvoicesView";
import type { MyFile, MyFiles, Project, ProjectSummary, TrashItem } from "@signal/client";
import { useCallback, useEffect, useRef, useState, type FormEvent, type MouseEvent, type ReactNode } from "react";
import { useExitAnimation } from "../ui/useExitAnimation";
import { api, ApiError } from "../api";
import { linkProps, navigate, openFile, useLocation } from "../router";
import { useSession } from "../session";
import { HelpMenu } from "../ui/HelpMenu";
import { HistoryArrows } from "../ui/HistoryArrows";
import { AccountMenu } from "../ui/AccountMenu";
import { NewUpdates, useReloadOnReturn, useRemoteUpdates } from "../ui/RemoteUpdates";
import { InboxButton } from "../ui/Inbox";
import { BrandMark, OrgName } from "../ui/Brand";
import { SelectCard, useCardSelection } from "../ui/SelectCard";
import { useCardMenu, type CardTarget } from "../ui/CardMenu";
import { ContextMenu } from "../ui/ContextMenu";
import { EditableName } from "../ui/EditableName";
import { toast } from "../ui/Toast";
import { Icon, type IconName } from "../ui/Icon";
import { CardFoot, KindTile } from "../ui/KindTile";
import { StarButton } from "../ui/StarButton";
import { FlowThumb, SurveyThumb } from "../ui/Thumbs";
import { DashboardSearch, SearchResultsView } from "./Search";
import { LibraryItemPage } from "./LibraryItemPage";
import { LibraryView, type LibrarySection } from "./LibraryView";
import { RiggCatalog } from "./RiggCatalog";
import { TemplatesView } from "./TemplatesView";
import { AgentView } from "./AgentView";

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

export type HomeView = "recent" | "projects" | "templates" | "shared" | "library" | "invoices" | "agent" | "favorites" | "search" | "trash";

const VIEWS: { view: HomeView; path: string; label: string; icon: IconName }[] = [
  { view: "recent", path: "/", label: "Recent", icon: "clock" },
  { view: "projects", path: "/projects", label: "Projects", icon: "folder" },
  { view: "templates", path: "/templates", label: "Templates", icon: "template" },
  { view: "shared", path: "/shared", label: "Shared with me", icon: "users" },
  { view: "library", path: "/library", label: "Catalog", icon: "library" },
  { view: "invoices", path: "/invoices", label: "Invoices", icon: "invoice" },
  { view: "agent", path: "/connect-agent", label: "Connect your agent", icon: "plugs" },
  { view: "trash", path: "/trash", label: "Recently Deleted", icon: "trash" },
];
const TITLES: Record<HomeView, string> = { recent: "Recent", projects: "Projects", templates: "Templates", shared: "Shared with me", library: "Catalog", invoices: "Invoices", agent: "Connect your agent", favorites: "Favorites", search: "Search", trash: "Recently Deleted" };

/** Where a starred file opens. */
const filePath = (f: MyFile) => (f.kind === "survey" ? `/rooms/${f.id}/survey` : `/options/${f.id}`);

/**
 * The dashboard after signing in: a left navigation with Recent (the files
 * this person opened lately, shown first), Projects and Favorites.
 */
export function HomePage({ view, riggCatalog, libraryItem, librarySection }: { view: HomeView; /** In the library view: the Rigg catalog instead of the team's own items. */ riggCatalog?: boolean; /** In the library view: one item's page instead of the list. */ libraryItem?: string; /** In the library view: which section of the catalog. */ librarySection?: LibrarySection }) {
  const [projects, setProjects] = useState<ProjectSummary[] | null>(null);
  // Projects other teams shared with this person.
  const [shared, setShared] = useState<ProjectSummary[] | null>(null);
  const [files, setFiles] = useState<MyFiles | null>(null);
  const [deletedCount, setDeletedCount] = useState<number | null>(null);
  const [error, setError] = useState(false);
  const [creating, setCreating] = useState(false);
  // One click selects a card, a double-click opens it (as on the project page).
  const [sel, setSel] = useCardSelection<string>();
  const [uploads, setUploads] = useState(false);
  // Projects and files changed elsewhere (Rigg Survey on site, a teammate): offer "New updates · Sync".
  const remote = useRemoteUpdates({
    poll: () => Promise.all([api.projects(), api.myFiles(), api.sharedProjects()]).then(([p, f, s]) => JSON.stringify([p, f.recent, f.favorites, s])),
  });
  const reload = useCallback(
    () =>
      Promise.all([
        api.projects().then(setProjects, () => setError(true)),
        api.myFiles().then(setFiles, () => setError(true)),
        api.sharedProjects().then(setShared, () => setShared([])),
        api.trash().then((t) => setDeletedCount(t.length), () => setDeletedCount(null)),
      ]).then(() => remote.rebase()),
    [remote.rebase],
  );
  useEffect(() => {
    reload();
    api.providers().then((p) => setUploads(!!p.uploads));
  }, [reload]);
  useReloadOnReturn(() => (setError(false), reload()));
  useEffect(() => setCreating(false), [view]);
  // Who may change what: a project's access decides for its sketches and flowmaps too.
  const canEdit = (projectId: string) => [...(projects ?? []), ...(shared ?? [])].find((p) => p.id === projectId)?.access?.role !== "view";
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

  // Right-click menu on the cards; Rename from it opens the name's text box on the card.
  const menu = useCardMenu(reload);
  const [renaming, setRenaming] = useState<{ key: string; n: number } | null>(null);
  const editKey = (key: string) => (renaming?.key === key ? renaming.n : 0);
  const startRename = (key: string) => setRenaming((r) => ({ key, n: (r?.n ?? 0) + 1 }));
  const renameProject = (p: ProjectSummary, name: string) => {
    const set = (n: string) => setProjects((ps) => ps && ps.map((x) => (x.id === p.id ? { ...x, name: n } : x)));
    set(name);
    api.renameProject(p.id, name).catch(() => (set(p.name), toast("Couldn't rename the project. Check the connection and try again.")));
  };
  const renameFile = (f: MyFile, name: string) => {
    const set = (n: string) =>
      setFiles((cur) => {
        if (!cur) return cur;
        const fix = (x: MyFile) => (x.kind === f.kind && x.id === f.id ? { ...x, name: n } : x);
        return { ...cur, recent: cur.recent.map(fix), favorites: cur.favorites.map(fix) };
      });
    set(name);
    (f.kind === "survey" ? api.renameSketch(f.id, name) : api.renameOption(f.id, name)).catch(() => (set(f.name), toast("Couldn't rename it. Check the connection and try again.")));
  };
  const fileCard: FileCardProps = {
    sel,
    setSel,
    editKey: (f) => editKey(`${f.kind}:${f.id}`),
    onRename: renameFile,
    canEdit: (f) => canEdit(f.projectId),
    onMenu: (e, f) =>
      menu.open(e, {
        kind: f.kind,
        id: f.id,
        name: f.name,
        path: filePath(f),
        starred: f.starred,
        onStar: (on) => starFile(f, on),
        onRename: () => startRename(`${f.kind}:${f.id}`),
        inRecent: view === "recent",
        projectId: f.projectId,
        canEdit: canEdit(f.projectId),
      }),
  };

  const loading = (!projects || !files) && !error;
  const noProjects = projects?.length === 0;
  const starred = new Set(files?.starredProjects ?? []);
  const { query } = useLocation();
  const q = view === "search" ? (query.get("q") ?? "") : "";
  const title = view === "search" && q.trim() ? `Results for “${q.trim()}”` : riggCatalog ? "Rigg catalog" : TITLES[view];
  const starredList = (files?.starredProjects ?? []).map((id) => projects?.find((p) => p.id === id)).filter((p): p is ProjectSummary => !!p);
  // A viewer seat opens and comments; making projects needs an editor seat.
  const session = useSession();
  const viewerSeat = session?.seat === "viewer";
  const showNew = view === "projects" && projects && !noProjects && !viewerSeat;

  const projectGrid = (list: ProjectSummary[]) => (
    <div className="sheets project-sheets">
      {list.map((p) => (
        <div key={p.id} className="project-card">
          {/* No drawing preview: the project's tile, then its name a size up, then client and edit time. */}
          <SelectCard
            className="project-tile-card"
            title={`${plural(p.roomCount, "room")} · ${plural(p.optionCount, "flowmap")}`}
            selected={sel === `project:${p.id}`}
            onSelect={() => setSel(`project:${p.id}`)}
            onOpen={() => navigate(`/projects/${p.id}`)}
            onMenu={(e) =>
              menu.open(e, {
                kind: "project",
                id: p.id,
                name: p.name,
                path: `/projects/${p.id}`,
                starred: starred.has(p.id),
                onStar: (on) => starProject(p.id, on),
                onRename: () => startRename(`project:${p.id}`),
                projectId: p.id,
                canEdit: p.access?.role !== "view",
              } satisfies CardTarget)
            }
          >
            <KindTile kind="project" size="lg" />
            <div className="project-tile-name ellipsis">
              <EditableName value={p.name} readOnly={p.access?.role === "view"} onRename={(n) => renameProject(p, n)} editKey={editKey(`project:${p.id}`)} />
            </div>
            <div className="card-foot-sub">{[p.client || p.site, `Edited ${ago(p.editedAt)}`].filter(Boolean).join(" · ")}</div>
          </SelectCard>
          <div className="cover-tools">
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
          <span className="brand-box" role="img" aria-label="RiggStudio" title="RiggStudio">
            <BrandMark size={28} />
          </span>
          <OrgName />
          <InboxButton />
          <AccountMenu />
        </div>
        <DashboardSearch initial={q} />
        <nav className="side-nav" aria-label="Dashboard">
          {VIEWS.map((v) => (
            <a key={v.view} data-tour={`nav-${v.view}`} className={`nav-item ${view === v.view ? "on" : ""}`} aria-current={view === v.view ? "page" : undefined} {...linkProps(v.path)}>
              <Icon name={v.icon} /> <span className="grow">{v.label}</span>
              {v.view === "projects" && projects && <span className="faint">{projects.length}</span>}
              {v.view === "shared" && shared && shared.length > 0 && <span className="faint">{shared.length}</span>}
              {v.view === "trash" && !!deletedCount && <span className="faint">{deletedCount}</span>}
            </a>
          ))}
        </nav>
        <SideFavorites projects={starredList} files={files?.favorites ?? null} on={view === "favorites"} />
      </aside>
      <main className="main">
        <div className="main-head">
          <HistoryArrows />
          <h1 className="text-h4 grow ellipsis">{title}</h1>
          <NewUpdates show={remote.updates} onSync={reload} what="your projects and files" />
          {showNew && (
            <button type="button" className="btn primary" data-tour="new-project" onClick={() => setCreating(true)}>
              <Icon name="plus" size="sm" />
              New project
            </button>
          )}
        </div>
        {error && <div className="gaps">Couldn't reach the server. Refresh to try again.</div>}
        {view === "search" && <SearchResultsView q={q} ago={ago} />}
        {view !== "search" && view !== "library" && view !== "invoices" && view !== "templates" && view !== "agent" && loading && <div className="empty">Loading…</div>}
        {view === "shared" &&
          shared &&
          (shared.length ? (
            projectGrid(shared)
          ) : (
            <div className="home-empty">
              <span className="tile lg sketch">
                <Icon name="users" />
              </span>
              <strong>Nothing shared with you yet</strong>
              <p className="muted">Projects from other teams show up here when someone invites you by email or sends you a link to one.</p>
            </div>
          ))}
        {view !== "search" && view !== "shared" && view !== "library" && view !== "invoices" && view !== "templates" && view !== "agent" && projects && files && noProjects && !viewerSeat && (
          <NewProject first onSample={(p) => navigate(`/projects/${p.id}`)} />
        )}
        {view !== "search" && view !== "shared" && view !== "library" && view !== "invoices" && view !== "templates" && view !== "agent" && projects && files && noProjects && viewerSeat && (
          <div className="home-empty">
            <span className="tile lg sketch">
              <Icon name="users" />
            </span>
            <strong>No team projects to open yet</strong>
            <p className="muted">
              You have a viewer seat, so you can open and comment on your team's projects once they make some. To make your own, <a className="link-btn" {...linkProps("/team")}>ask for an editor seat</a>.
            </p>
          </div>
        )}
        {projects && files && !noProjects && view === "recent" &&
          (files.recent.length ? (
            <FileGrid files={files.recent} onStar={starFile} card={fileCard} />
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
            {projectGrid(projects)}
            {creating && <NewProjectModal onClose={() => setCreating(false)} />}
          </>
        )}
        {projects && files && !noProjects && view === "favorites" && (
          <Favorites projects={starredList} files={files.favorites} projectGrid={projectGrid} onStar={starFile} card={fileCard} />
        )}
        {view === "trash" && <TrashView onChanged={reload} />}
        {view === "library" && (riggCatalog ? <RiggCatalog /> : libraryItem ? <LibraryItemPage itemId={libraryItem} /> : <LibraryView section={librarySection} />)}
        {view === "templates" && <TemplatesView />}
        {view === "invoices" && <InvoicesView />}
        {view === "agent" && <AgentView />}
        {menu.element}
      </main>
      {!loading && <HelpMenu fixed tour="dashboard" canEdit={!viewerSeat} guide={{ slug: "rigg-at-a-glance", label: "How Rigg fits together" }} />}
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
          <a key={`${f.kind}:${f.id}`} className="nav-item fav-item" title={`${f.projectName} · ${f.roomName} · ${f.kind === "survey" ? "Sketch" : f.name}`} {...linkProps(filePath(f))}>
            <Icon name={f.kind === "survey" ? "sketch" : "flow"} />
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
  card,
}: {
  projects: ProjectSummary[];
  files: MyFile[];
  projectGrid: (list: ProjectSummary[]) => ReactNode;
  onStar: (f: MyFile, starred: boolean) => void;
  card: FileCardProps;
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
          <FileGrid files={files} onStar={onStar} card={card} />
        </section>
      )}
    </>
  );
}

/**
 * The Trash: projects, sketches and flowmaps someone moved there, newest
 * first. Restore puts one back; after 30 days it's deleted for good.
 */
function TrashView({ onChanged }: { onChanged: () => void }) {
  const [items, setItems] = useState<TrashItem[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [menu, setMenu] = useState<{ at: { x: number; y: number }; item: TrashItem } | null>(null);
  const closeMenu = useCallback(() => setMenu(null), []);
  const load = useCallback(() => api.trash().then(setItems, () => setFailed(true)), []);
  useEffect(() => void load(), [load]);
  const restore = (t: TrashItem) =>
    api.restore(t.kind, t.id).then(
      () => {
        toast(`"${t.name}" restored`);
        void load();
        onChanged();
      },
      () => toast("Couldn't restore it. Check the connection and try again."),
    );

  if (failed) return <div className="gaps">Couldn't load Recently Deleted. Refresh to try again.</div>;
  if (!items) return <div className="empty">Loading…</div>;
  if (!items.length)
    return (
      <div className="home-empty">
        <span className="tile lg sketch">
          <Icon name="trash" />
        </span>
        <strong>Nothing recently deleted</strong>
        <p className="muted">Projects, rooms and flowmaps you delete stay here for 30 days, then they're deleted for good. Right-click a card or a room's name to delete it.</p>
      </div>
    );
  const daysLeft = (iso: string) => Math.max(0, Math.ceil((new Date(iso).getTime() - Date.now()) / 86_400_000));
  return (
    <>
      <p className="muted trash-note">Items are deleted for good 30 days after they were moved here. Restore one to put it back where it was.</p>
      <div className="trash-list" role="list">
        {items.map((t) => {
          const where =
            t.kind === "project"
              ? "Project"
              : t.kind === "survey"
                ? [t.projectName, `Room, with its sketch${t.flowmapCount ? ` and ${plural(t.flowmapCount, "flowmap")}` : ""}`].join(" · ")
                : [t.projectName, t.roomName].filter(Boolean).join(" · ");
          const left = daysLeft(t.purgeAt);
          return (
            <div
              key={`${t.kind}:${t.id}`}
              className="trash-row"
              role="listitem"
              onContextMenu={(e) => (e.preventDefault(), setMenu({ at: { x: e.clientX, y: e.clientY }, item: t }))}
            >
              <KindTile kind={t.kind === "option" ? "flowmap" : t.kind === "survey" ? "room" : t.kind} />
              <div className="trash-text">
                <div className="card-foot-name ellipsis">{t.name}</div>
                <div className="card-foot-sub">{where}</div>
              </div>
              <div className="trash-when faint text-caption">
                Deleted {ago(t.deletedAt)} · {left === 0 ? "deleted for good today" : `${plural(left, "day")} left`}
              </div>
              <button type="button" className="btn" onClick={() => void restore(t)}>
                <Icon name="undo" size="sm" /> Restore
              </button>
            </div>
          );
        })}
      </div>
      {menu && <ContextMenu at={menu.at} label="Trash actions" items={[{ label: "Restore", onSelect: () => void restore(menu.item) }]} onClose={closeMenu} />}
    </>
  );
}

/** What a file card needs from the page: the selection, renaming and the right-click menu. */
type FileCardProps = {
  sel: string | null;
  setSel: (v: string) => void;
  editKey: (f: MyFile) => number;
  onRename: (f: MyFile, name: string) => void;
  onMenu: (e: MouseEvent | { clientX: number; clientY: number }, f: MyFile) => void;
  /** False when its project is view-only for this person. */
  canEdit: (f: MyFile) => boolean;
};

/** Surveys and flowmaps as drawing sheets; a click selects one, a double-click opens it. */
function FileGrid({ files, onStar, card }: { files: MyFile[]; onStar: (f: MyFile, starred: boolean) => void; card: FileCardProps }) {
  const { sel, setSel } = card;
  return (
    <div className="sheets file-sheets">
      {files.map((f) => {
        return (
          <div key={`${f.kind}:${f.id}`} className="project-card">
            <SelectCard
              selected={sel === `${f.kind}:${f.id}`}
              onSelect={() => setSel(`${f.kind}:${f.id}`)}
              onOpen={() => openFile(filePath(f))}
              onMenu={(e) => card.onMenu(e, f)}
            >
              <div className="sheet">
                {f.kind === "survey" ? (
                  <SurveyThumb roomId={f.id} stamp={f.editedAt} title={f.roomName} />
                ) : (
                  <FlowThumb optionId={f.id} version={f.version} title={f.roomName} />
                )}
              </div>
              <CardFoot
                kind={f.kind === "survey" ? "survey" : "flowmap"}
                name={<EditableName value={f.name} readOnly={!card.canEdit(f)} onRename={(n) => card.onRename(f, n)} editKey={card.editKey(f)} />}
                sub={`${f.projectName} · ${f.roomName} · Edited ${ago(f.editedAt)}`} />
            </SelectCard>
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

/** "New project" from the page header: the same form, in a modal over the dashboard. Esc or a click outside closes it. */
function NewProjectModal({ onClose }: { onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useExitAnimation(ref);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div ref={ref} className="modal-scrim" onMouseDown={onClose}>
      <div className="modal new-project-modal" role="dialog" aria-modal="true" aria-labelledby="new-project-title" onMouseDown={(e) => e.stopPropagation()}>
        <NewProject first={false} onCancel={onClose} onSample={() => {}} />
      </div>
    </div>
  );
}

/**
 * Create a project. For a team with no projects yet this is the whole page:
 * a short welcome, the form, and a way to look around the sample first.
 * Otherwise it is the body of the New project modal.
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
    <section className={first ? "new-project first" : "new-project-body"} aria-labelledby="new-project-title">
      {first && (
        <span className="tile lg sketch new-project-icon">
          <Icon name="folder" />
        </span>
      )}
      {first ? (
        <h2 id="new-project-title" className="text-h4">
          Start your first project
        </h2>
      ) : (
        <div className="modal-head">
          <h2 id="new-project-title" className="text-h4 grow">
            New project
          </h2>
          <button type="button" className="icon-btn" onClick={onCancel} disabled={!!busy} title="Close (Esc)" aria-label="Close">
            <Icon name="close" />
          </button>
        </div>
      )}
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
