import { ApiError, type ItemKind, type MyFiles, type OptionSummary, type ProjectTree, type Room, type RoomSummary } from "@signal/client";
import { formatMoney } from "@signal/core";
import { sketchSvg } from "@signal/report";
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { api, newId } from "../api";
import { linkProps, navigate } from "../router";
import { AccountMenu } from "../ui/AccountMenu";
import { EditableName } from "../ui/EditableName";
import { HistoryArrows } from "../ui/HistoryArrows";
import { Icon } from "../ui/Icon";
import { StarButton } from "../ui/StarButton";
import { CardFoot, KindTile, type FileKind } from "../ui/KindTile";
import { Popover, type Anchor } from "../ui/Popover";
import { ago } from "./HomePage";
import { FlowThumb, SurveyThumb } from "../ui/Thumbs";
import { STATUS_LABEL } from "./OptionPage";

const SURVEY_LABEL = { surveying: "Surveying", submitted: "Survey submitted" } as const;

const when = (iso: string) => new Date(iso).toLocaleString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

type Sel = { kind: "survey"; roomId: string } | { kind: "option"; roomId: string; optionId: string } | null;

/** A project's rooms with their survey and flowmap options, like the gallery in the designs. */
export function GalleryPage({ projectId }: { projectId: string }) {
  const [tree, setTree] = useState<ProjectTree | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [roomFilter, setRoomFilter] = useState<string | null>(null);
  const [sel, setSel] = useState<Sel>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setTree(await api.project(projectId));
      setError(null);
    } catch (e) {
      setError(e instanceof ApiError && e.status === 404 ? "This project doesn't exist." : "Couldn't reach the server.");
    }
  }, [projectId]);
  useEffect(() => {
    void load();
  }, [load]);

  // This person's stars on the project and its files.
  const [stars, setStars] = useState<Set<string>>(new Set());
  useEffect(() => {
    api.myFiles().then(
      (f: MyFiles) => setStars(new Set([...f.favorites.map((x) => `${x.kind}:${x.id}`), ...f.starredProjects.map((id) => `project:${id}`)])),
      () => {},
    );
  }, [projectId]);
  const star = (kind: ItemKind, id: string) => ({
    what: kind === "option" ? "flowmap" : kind,
    starred: stars.has(`${kind}:${id}`),
    onChange: (on: boolean) => {
      const apply = (v: boolean) =>
        setStars((cur) => {
          const next = new Set(cur);
          if (v) next.add(`${kind}:${id}`);
          else next.delete(`${kind}:${id}`);
          return next;
        });
      apply(on);
      api.star(kind, id, on).catch(() => apply(!on));
    },
  });

  const rooms = useMemo(() => (tree?.rooms ?? []).filter((r) => !roomFilter || r.id === roomFilter), [tree, roomFilter]);
  const selRoom = tree?.rooms.find((r) => r.id === sel?.roomId) ?? null;
  const selOption = sel?.kind === "option" ? selRoom?.options.find((o) => o.id === sel.optionId) ?? null : null;

  const renameRoom = async (room: RoomSummary, name: string) => {
    const setName = (n: string) => setTree((t) => t && { ...t, rooms: t.rooms.map((r) => (r.id === room.id ? { ...r, name: n } : r)) });
    setName(name);
    try {
      await api.renameRoom(room.id, name);
    } catch {
      setName(room.name);
      window.alert("Couldn't rename the room. Check the connection and try again.");
    }
  };

  // New Flowmap in the header: for the room in view or selected, else pick one.
  const [pickRoom, setPickRoom] = useState<Anchor | null>(null);
  const headerFlowmap = (e: React.MouseEvent) => {
    const all = tree?.rooms ?? [];
    const room = all.find((r) => r.id === (roomFilter ?? sel?.roomId)) ?? (all.length === 1 ? all[0] : null);
    if (room) return void newFlowmap(room);
    const b = (e.currentTarget as HTMLElement).getBoundingClientRect();
    setPickRoom({ x: b.left, y: b.bottom + 4 });
  };

  const newFlowmap = async (room: RoomSummary) => {
    const name = window.prompt("Name for the new flowmap option", `Option ${String.fromCharCode(65 + room.options.length)}`);
    if (!name?.trim()) return;
    setBusy(true);
    try {
      const o = await api.createOption(room.id, { id: newId("op"), name: name.trim() });
      navigate(`/options/${o.id}`);
    } catch {
      window.alert("Couldn't create the flowmap. Check the connection and try again.");
    } finally {
      setBusy(false);
    }
  };

  /** New Room adds the room here (rename it with a double-click); New Sketch also opens its sketch to draw. */
  const newRoom = async (openSketch: boolean) => {
    const name = window.prompt("Name for the new room", `Room ${(tree?.rooms.length ?? 0) + 1}`);
    if (!name?.trim()) return;
    setBusy(true);
    try {
      const r = await api.createRoom(projectId, { id: newId("rm"), name: name.trim() });
      if (openSketch) return navigate(`/rooms/${r.id}/survey`);
      setRoomFilter(null);
      await load();
      requestAnimationFrame(() => document.getElementById(`room-${r.id}`)?.scrollIntoView({ behavior: "smooth", block: "start" }));
    } catch {
      window.alert("Couldn't create the room. Check the connection and try again.");
    } finally {
      setBusy(false);
    }
  };

  if (error)
    return (
      <div className="empty page">
        {error} <a {...linkProps("/projects")}>All projects</a>
      </div>
    );
  if (!tree) return <div className="empty page">Loading project…</div>;

  return (
    <div className="gallery">
      <aside className="side">
        <div className="side-label eyebrow side-label-first">Project</div>
        <div className="side-title">
          <div className="row gap-sm">
            <span className="w-semibold grow">{tree.name}</span>
            <StarButton {...star("project", tree.id)} />
          </div>
          <div className="muted text-caption">
            {[tree.client, tree.site].filter(Boolean).join(" · ")}
          </div>
        </div>
        <div className="side-label eyebrow">Rooms</div>
        <button className={`nav-item ${roomFilter === null ? "on" : ""}`} onClick={() => setRoomFilter(null)}>
          <Icon name="folder" /> <span className="grow">All rooms</span>
          <span className="faint">{tree.rooms.length}</span>
        </button>
        {tree.rooms.map((r) => (
          <button key={r.id} className={`nav-item ${roomFilter === r.id ? "on" : ""}`} onClick={() => setRoomFilter(r.id)}>
            <Icon name="area" /> <span className="grow ellipsis">{r.name}</span>
            <span className="faint">{r.options.length}</span>
          </button>
        ))}
      </aside>

      <main className="main">
        <div className="main-head">
          <HistoryArrows fallback="/projects" />
          <h1 className="text-h4 grow">{roomFilter ? tree.rooms.find((r) => r.id === roomFilter)?.name : "All rooms"}</h1>
          <button className="btn" disabled={busy} onClick={() => void newRoom(false)}>
            <Icon name="plus" /> New Room
          </button>
          <button className="btn" disabled={busy} onClick={() => void newRoom(true)} title="A new room, straight into drawing its sketch">
            <Icon name="pencil" /> New Sketch
          </button>
          <button className="btn" disabled={busy || !tree.rooms.length} onClick={headerFlowmap} title={tree.rooms.length ? undefined : "Add a room first"}>
            <Icon name="flow" /> New Flowmap
          </button>
          <button className="icon-btn" title="Refresh" onClick={() => void load()}>
            <Icon name="history" />
          </button>
          <AccountMenu />
        </div>
        {rooms.length === 0 && <div className="empty">No rooms yet. Add one with New Room or New Sketch, or survey it on site with the Rigg Survey app; it appears here once synced.</div>}
        {rooms.map((room) => (
          <section key={room.id} id={`room-${room.id}`} className="room">
            <div className="room-head">
              <strong className="room-name grow" title="Double-click to rename">
                <EditableName value={room.name} readOnly={false} onRename={(name) => void renameRoom(room, name)} />
                {room.code && <span className="faint mono w-regular">{room.code}</span>}
              </strong>
            </div>
            <div className="sheets">
              <SheetCard
                selected={sel?.kind === "survey" && sel.roomId === room.id}
                onSelect={() => setSel({ kind: "survey", roomId: room.id })}
                onOpen={() => navigate(`/rooms/${room.id}/survey`)}
                kind="survey"
                name="Sketch"
                star={star("survey", room.id)}
                project={tree.name}
                edited={room.updatedAt}
                detail={`${room.objectCount} objects`}
              >
                <SurveyThumb roomId={room.id} stamp={room.updatedAt} title={room.name} sub={[room.code, "Sketch"].filter(Boolean).join(" · ")} sheet="SV-01" />
              </SheetCard>
              {room.options.map((o, i) => (
                <SheetCard
                  key={o.id}
                  selected={sel?.kind === "option" && sel.optionId === o.id}
                  onSelect={() => setSel({ kind: "option", roomId: room.id, optionId: o.id })}
                  onOpen={() => navigate(`/options/${o.id}`)}
                  kind="flowmap"
                  name={o.name}
                  star={star("option", o.id)}
                  project={tree.name}
                  edited={o.updatedAt}
                  detail={`${o.connectionCount} connections${o.grandTotal ? ` · ${formatMoney(o.grandTotal)}` : ""}`}
                >
                  <FlowThumb optionId={o.id} version={o.version} title={room.name} sub={[room.code, "Signal flow"].filter(Boolean).join(" · ")} sheet={`SF-${String(i + 1).padStart(2, "0")}`} />
                </SheetCard>
              ))}
              <button type="button" className="sheet-new" disabled={busy} onClick={() => void newFlowmap(room)}>
                <span className="sheet-new-box">
                  <Icon name="plus" />
                  New flowmap
                  <span className="sheet-meta muted w-regular">{room.options.length ? "Another option from the sketch" : "Map signals for this room"}</span>
                </span>
              </button>
            </div>
          </section>
        ))}
      </main>

      {pickRoom && (
        <Popover anchor={pickRoom} onClose={() => setPickRoom(null)} width="sm">
          <div className="popover-head">
            <div className="eyebrow">New flowmap for</div>
          </div>
          <div className="popover-list">
            {tree.rooms.map((r) => (
              <button key={r.id} className="popover-item" onClick={() => (setPickRoom(null), void newFlowmap(r))}>
                <Icon name="area" size="sm" />
                <span className="grow ellipsis">{r.name}</span>
              </button>
            ))}
          </div>
        </Popover>
      )}

      <aside className="info">
        {!selRoom && <div className="empty">Select a sketch or a flowmap to see its details.</div>}
        {selRoom && sel?.kind === "survey" && <SurveyInfo room={selRoom} onNew={() => void newFlowmap(selRoom)} />}
        {selRoom && selOption && <OptionInfo room={selRoom} option={selOption} />}
      </aside>
    </div>
  );
}

/** A drawing-sheet card: the preview, then its name and details underneath. */
function SheetCard({
  kind,
  selected,
  onSelect,
  onOpen,
  name,
  project,
  edited,
  detail,
  star,
  children,
}: {
  kind: FileKind;
  selected: boolean;
  onSelect: () => void;
  onOpen?: () => void;
  name: string;
  project: string;
  edited: string;
  /** Counts shown on hover. */
  detail: string;
  star: { what: string; starred: boolean; onChange: (on: boolean) => void };
  children: ReactNode;
}) {
  return (
    <div className="project-card">
      <div
        className={`sheet-card ${selected ? "sel" : ""}`}
        title={detail}
        role="button"
        tabIndex={0}
        aria-pressed={selected}
        onClick={onSelect}
        onDoubleClick={onOpen}
        onKeyDown={(e) => {
          if (e.key === "Enter") (onOpen ?? onSelect)();
          if (e.key === " ") (e.preventDefault(), onSelect());
        }}
      >
        <div className="sheet">{children}</div>
        <CardFoot kind={kind} name={name} sub={`${project} · Edited ${ago(edited)}`} />
      </div>
      <div className="cover-tools">
        <StarButton {...star} />
      </div>
    </div>
  );
}

function SurveyInfo({ room, onNew }: { room: RoomSummary; onNew: () => void }) {
  const [full, setFull] = useState<Room | null>(null);
  const [loadedId, setLoadedId] = useState<string | null>(null);
  if (loadedId !== room.id) {
    setLoadedId(room.id);
    setFull(null);
  }
  useEffect(() => {
    let live = true;
    api.room(room.id).then((r) => live && setFull(r), () => {});
    return () => {
      live = false;
    };
  }, [room.id]);
  const svg = useMemo(() => (full ? sketchSvg(full.survey, { width: 260, height: 170 }) : ""), [full]);
  return (
    <>
      <div className="row">
        <KindTile kind="survey" />
        <strong>Sketch</strong>
      </div>
      <div className="info-sub">{room.name}</div>
      <div className="preview" dangerouslySetInnerHTML={{ __html: svg }} />
      <div className="mt-md">
        <div className="kv"><span>Status</span><span>{SURVEY_LABEL[room.surveyStatus]}</span></div>
        <div className="kv"><span>Surveyed by</span><span>{room.surveyedBy || "—"}</span></div>
        <div className="kv"><span>Areas</span><span>{room.areaCount}</span></div>
        <div className="kv"><span>Objects</span><span>{room.objectCount}</span></div>
        <div className="kv"><span>Submitted</span><span>{room.surveySubmittedAt ? when(room.surveySubmittedAt) : "Not yet"}</span></div>
      </div>
      <div className="grow" />
      <div className="col gap-sm">
        <a className="btn primary" {...linkProps(`/rooms/${room.id}/survey`)}>
          <Icon name="pencil" /> Open sketch
        </a>
        <button className="btn" onClick={onNew}>
          <Icon name="plus" /> New flowmap from this sketch
        </button>
      </div>
    </>
  );
}

function OptionInfo({ room, option: o }: { room: RoomSummary; option: OptionSummary }) {
  return (
    <>
      <div className="row">
        <KindTile kind="flowmap" />
        <strong>{o.name}</strong>
      </div>
      <div className="info-sub">{room.name}</div>
      <div className="kv"><span>Status</span><span className={`status ${o.status}`}>{STATUS_LABEL[o.status]}</span></div>
      <div className="kv"><span>Objects</span><span>{o.objectCount}</span></div>
      <div className="kv"><span>Connections</span><span>{o.connectionCount}</span></div>
      <div className="kv"><span>BOM total</span><span className="mono">{o.grandTotal ? formatMoney(o.grandTotal) : "—"}</span></div>
      <div className="kv"><span>Version</span><span>{o.version}</span></div>
      <div className="kv"><span>Updated</span><span>{when(o.updatedAt)}</span></div>
      <div className="grow" />
      <div className="col gap-sm">
        <a className="btn primary" {...linkProps(`/options/${o.id}`)}>
          <Icon name="flow" /> {o.status === "approved" ? "View flowmap" : "Open flowmap"}
        </a>
        <a className="btn" {...linkProps(`/options/${o.id}/bom`)}>
          <KindTile kind="bom" size="xs" /> Bill of materials
        </a>
      </div>
    </>
  );
}
