import { Fragment, useEffect, useRef, useState, type FormEvent, type RefObject } from "react";
import type { FlowmapVersion, FlowmapVersionInfo } from "@signal/client";
import { RoomDesign, type Product } from "@signal/core";
import { gap } from "@signal/tokens";
import { ApiError, api } from "../api";
import { openFile } from "../router";
import { ContextMenu, type MenuItem } from "../ui/ContextMenu";
import { Icon } from "../ui/Icon";
import { ImageLayer, useImageUrls } from "../ui/canvasImages";
import { toast } from "../ui/Toast";
import { useExitAnimation } from "../ui/useExitAnimation";
import { Canvas, type CanvasControls, type Selection } from "./Canvas";
import { HistoryList } from "./HistoryPanel";

/*
 * A flowmap's version history, modelled on Figma's: a list in the right panel,
 * a click shows that version on the canvas (to look at, not to edit), and its
 * menu names it, restores it, opens it in a new tab or saves it as a copy.
 */

const noop = () => {};
/** An older version is shown as it was drawn, without today's checks on it. */
const NO_CHECKS = { level: new Map(), ports: null, focus: null };

const fmt = (iso: string) => {
  const d = new Date(iso);
  const thisYear = d.getFullYear() === new Date().getFullYear();
  return d.toLocaleString(undefined, { day: "numeric", month: "short", ...(thisYear ? {} : { year: "numeric" }), hour: "numeric", minute: "2-digit" });
};

const REASON: Partial<Record<FlowmapVersionInfo["reason"], string>> = { sent: "Sent for client approval", before_restore: "Before a restore" };

/** What a version is called: its name, why it was kept, or when it is from. */
export const versionTitle = (v: FlowmapVersionInfo) => v.name || REASON[v.reason] || fmt(v.at);
/** The line under it: when (unless that is its title) and who. */
export const versionMeta = (v: FlowmapVersionInfo) => [v.name || REASON[v.reason] ? fmt(v.at) : "", v.editedBy].filter(Boolean).join(" · ");

export const versionPath = (v: { optionId: string; id: string }) => `/options/${encodeURIComponent(v.optionId)}/versions/${encodeURIComponent(v.id)}`;

const why = (e: unknown, otherwise: string) => (e instanceof ApiError || (e instanceof Error && !(e instanceof TypeError)) ? e.message : otherwise);

export async function loadVersion(optionId: string, id: string): Promise<FlowmapVersion> {
  const v = await api.flowmapVersion(optionId, id);
  return { ...v, design: RoomDesign.parse(v.design) };
}

export interface VersionActions {
  canEdit: boolean;
  /** An approved flowmap is locked: nothing can be restored into it until it is reopened. */
  approved: boolean;
  busy: boolean;
  restore: (v: FlowmapVersionInfo) => void;
  copy: (v: FlowmapVersionInfo) => void;
  menu: (v: FlowmapVersionInfo) => MenuItem[];
}

/** What can be done with a version, for the list's menus and the bar over the canvas. */
export function useVersionActions(p: {
  optionId: string;
  canEdit: boolean;
  approved: boolean;
  restore: (id: string) => Promise<void>;
  undo: () => void;
  name: (v: FlowmapVersionInfo) => void;
  /** The list has changed. */
  changed: () => void;
}): VersionActions {
  const [busy, setBusy] = useState(false);
  const run = (f: () => Promise<void>, otherwise: string) => {
    if (busy) return;
    setBusy(true);
    f()
      .catch((e: unknown) => toast(why(e, otherwise)))
      .finally(() => (setBusy(false), p.changed()));
  };
  const restore = (v: FlowmapVersionInfo) =>
    run(async () => {
      await p.restore(v.id);
      toast(`Restored ${v.name ? `"${v.name}"` : `the version from ${fmt(v.at)}`}`, { label: "Undo", run: p.undo });
    }, "Couldn't restore that version. Check the connection and try again.");
  const copy = (v: FlowmapVersionInfo) =>
    run(async () => {
      const made = await api.copyFlowmapVersion(p.optionId, v.id);
      toast(`Saved as "${made.name}"`, { label: "Open", run: () => openFile(`/options/${made.id}`) });
    }, "Couldn't save the copy. Check the connection and try again.");
  const clear = (v: FlowmapVersionInfo) =>
    run(async () => void (await api.labelFlowmapVersion(p.optionId, v.id, { name: "", description: "" })), "Couldn't remove the name. Check the connection and try again.");
  const link = (v: FlowmapVersionInfo) =>
    navigator.clipboard.writeText(new URL(versionPath(v), location.origin).toString()).then(
      () => toast("Link copied"),
      () => toast("Couldn't copy the link."),
    );
  const menu = (v: FlowmapVersionInfo): MenuItem[] => [
    ...(p.canEdit
      ? [
          { label: v.name ? "Edit Version Info…" : "Name This Version…", onSelect: () => p.name(v) } as MenuItem,
          ...(v.name ? [{ label: "Remove Version Info", onSelect: () => clear(v) } as MenuItem] : []),
          { label: "Restore This Version", hint: p.approved ? "Approved" : undefined, disabled: p.approved, onSelect: () => restore(v) } as MenuItem,
          "separator" as const,
        ]
      : []),
    { label: "Open in New Tab", onSelect: () => openFile(versionPath(v)) },
    ...(p.canEdit ? [{ label: "Save as Copy", onSelect: () => copy(v) } as MenuItem] : []),
    { label: "Copy Link", onSelect: () => void link(v) },
  ];
  return { canEdit: p.canEdit, approved: p.approved, busy, restore, copy, menu };
}

type Entry = { kind: "one"; v: FlowmapVersionInfo } | { kind: "autos"; id: string; list: FlowmapVersionInfo[] };

/** The list as shown: runs of unnamed automatic versions fold into one row. */
export function versionEntries(versions: FlowmapVersionInfo[]): Entry[] {
  const out: Entry[] = [];
  for (const v of versions) {
    const last = out[out.length - 1];
    if (v.name || v.reason !== "auto") out.push({ kind: "one", v });
    else if (last?.kind === "autos") last.list.push(v);
    else out.push({ kind: "autos", id: v.id, list: [v] });
  }
  return out.map((e) => (e.kind === "autos" && e.list.length === 1 ? { kind: "one", v: e.list[0]! } : e));
}

/** The list is asked for again this long after the last save, so typing doesn't ask each time. */
const REFRESH_MS = 1500;

export function VersionHistory({
  optionId,
  saveCount,
  refresh,
  shownId,
  onShow,
  actions,
  onSaveCurrent,
  onClose,
}: {
  optionId: string;
  /** Goes up with every save, here or by a teammate. */
  saveCount: number;
  /** Changes when a version was named, restored or copied here. */
  refresh: number;
  shownId: string | null;
  onShow: (v: FlowmapVersion | null) => void;
  actions: VersionActions;
  /** Unset for people who can only view. */
  onSaveCurrent?: () => void;
  onClose: () => void;
}) {
  const [tab, setTab] = useState<"versions" | "activity">("versions");
  const [data, setData] = useState<Awaited<ReturnType<typeof api.flowmapVersions>> | null>(null);
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  const [loading, setLoading] = useState<string | null>(null);
  const [menu, setMenu] = useState<{ at: { x: number; y: number }; v: FlowmapVersionInfo } | null>(null);
  const first = useRef(true);
  const wanted = useRef<string | null>(null);

  const load = useRef(noop);
  load.current = () =>
    void api.flowmapVersions(optionId).then(
      (r) => (setData(r), setFailed(false)),
      () => setFailed(true),
    );
  useEffect(() => load.current(), [optionId, refresh]);
  useEffect(() => {
    if (first.current) return void (first.current = false);
    const t = setTimeout(() => load.current(), REFRESH_MS);
    return () => clearTimeout(t);
  }, [saveCount]);

  const show = async (v: FlowmapVersionInfo | null) => {
    wanted.current = v?.id ?? null;
    if (!v) return onShow(null);
    setLoading(v.id);
    try {
      const full = await loadVersion(optionId, v.id);
      // Another one may have been picked meanwhile.
      if (wanted.current === v.id) onShow(full);
    } catch {
      toast("Couldn't open that version. Check the connection and try again.");
    } finally {
      setLoading((cur) => (cur === v.id ? null : cur));
    }
  };

  const row = (v: FlowmapVersionInfo, nested = false) => {
    const meta = versionMeta(v);
    return (
      <li key={v.id} className={`ver-row${shownId === v.id ? " on" : ""}${nested ? " nested" : ""}${v.name ? " named" : ""}`}>
        <button type="button" className="ver-pick" aria-current={shownId === v.id} aria-busy={loading === v.id} onClick={() => void show(v)}>
          <span className="ver-title">{versionTitle(v)}</span>
          {v.description && <span className="ver-desc">{v.description}</span>}
          {meta && <span className="ver-meta">{meta}</span>}
        </button>
        <button
          type="button"
          className="icon-btn small"
          title="Version options"
          aria-label={`Options for ${versionTitle(v)}`}
          aria-haspopup="menu"
          onClick={(e) => {
            const r = e.currentTarget.getBoundingClientRect();
            setMenu({ v, at: { x: r.left, y: r.bottom + gap.xs } });
          }}
        >
          <Icon name="more" size="sm" />
        </button>
      </li>
    );
  };

  return (
    <aside className="panel right history-panel" aria-label="Version history">
      <div className="panel-head">
        <span className="grow">Version history</span>
        {onSaveCurrent && (
          <button className="icon-btn" onClick={onSaveCurrent} title="Save the current version with a name" aria-label="Save the current version with a name">
            <Icon name="plus" size="sm" />
          </button>
        )}
        <button className="icon-btn" onClick={onClose} title="Close version history" aria-label="Close version history">
          <Icon name="close" size="sm" />
        </button>
      </div>
      <div className="panel-tabs" role="tablist" aria-label="Version history">
        {(["versions", "activity"] as const).map((t) => (
          <button key={t} type="button" role="tab" aria-selected={tab === t} className={`panel-tab${tab === t ? " on" : ""}`} onClick={() => setTab(t)}>
            {t === "versions" ? "Versions" : "Activity"}
          </button>
        ))}
      </div>
      {tab === "activity" ? (
        <div className="ver-activity">
          <HistoryList key={refresh} kind="option" id={optionId} />
        </div>
      ) : failed && !data ? (
        <div className="site-body muted">Couldn't load the history. Check the connection and try again.</div>
      ) : !data ? (
        <div className="site-body muted">Loading…</div>
      ) : (
        <>
          <ol className="ver-list">
            <li className={`ver-row current${shownId ? "" : " on"}`}>
              <button type="button" className="ver-pick" aria-current={!shownId} onClick={() => void show(null)}>
                <span className="ver-title">Current version</span>
                <span className="ver-meta">{[fmt(data.current.at), data.current.editedBy].filter(Boolean).join(" · ")}</span>
              </button>
            </li>
            {versionEntries(data.versions).map((e) =>
              e.kind === "one" ? (
                row(e.v)
              ) : (
                <Fragment key={e.id}>
                  <li className="ver-row">
                    <button
                      type="button"
                      className="ver-pick ver-fold"
                      aria-expanded={open.has(e.id)}
                      onClick={() =>
                        setOpen((cur) => {
                          const next = new Set(cur);
                          if (!next.delete(e.id)) next.add(e.id);
                          return next;
                        })
                      }
                    >
                      <Icon name={open.has(e.id) ? "chevron" : "right"} size="xs" />
                      {e.list.length} autosaved versions
                    </button>
                  </li>
                  {open.has(e.id) && e.list.map((v) => row(v, true))}
                </Fragment>
              ),
            )}
          </ol>
          <p className="ver-note">Rigg saves a version about every 30 minutes while you work, and before every restore.</p>
        </>
      )}
      {menu && <ContextMenu at={menu.at} items={actions.menu(menu.v)} label="Version options" onClose={() => setMenu(null)} />}
    </aside>
  );
}

/** An older version on the canvas: pan and zoom, nothing else. */
export function VersionCanvas({
  version,
  lookup,
  kinds,
  selection = null,
  hoverId = null,
  zoomRef,
}: {
  version: FlowmapVersion;
  lookup: (id: string) => Product | undefined;
  /** `lookup` gives kinds of device rather than products. */
  kinds?: boolean;
  selection?: Selection;
  hoverId?: string | null;
  zoomRef: RefObject<CanvasControls | null>;
}) {
  const { design } = version;
  const images = design.mapImages ?? [];
  const links = useImageUrls("options", version.optionId, images.map((i) => i.key), (key) => api.flowmapVersionImage(version.optionId, version.id, key));
  return (
    <div className="version-canvas">
      <Canvas
        design={design}
        lookup={lookup}
        kinds={kinds}
        selection={selection}
        hoverId={hoverId}
        readOnly
        picking={null}
        checks={NO_CHECKS}
        zoomRef={zoomRef}
        tool="hand"
        images={(origin, zoom, controls) => (
          <ImageLayer controlsIn={controls} images={images} frame={{ tx: origin.x, ty: origin.y, scale: 1 }} zoom={zoom} urls={links.urls} interactive={false} selectedId={null} onSelect={noop} onChange={noop} onUrlError={links.refresh} />
        )}
        select={noop}
        portClick={noop}
        connectPorts={noop}
        moveCableEnd={noop}
        addProduct={noop}
        addPort={noop}
        freeSlot={noop}
        rename={noop}
        onLayout={noop}
      />
    </div>
  );
}

/** Over the canvas while an older version is shown: which one, and what to do with it. */
export function VersionBar({ version, actions, onClose }: { version: FlowmapVersionInfo; actions: VersionActions; onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !e.defaultPrevented) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div className="version-bar" role="status">
      <span className="version-bar-text">
        <span className="ver-title">{versionTitle(version)}</span>
        <span className="ver-meta">{versionMeta(version) || "View only"}</span>
      </span>
      {actions.canEdit && (
        <>
          <button type="button" className="btn" disabled={actions.busy} onClick={() => actions.copy(version)}>
            Save as copy
          </button>
          {!actions.approved && (
            <button type="button" className="btn primary" disabled={actions.busy} onClick={() => actions.restore(version)}>
              Restore
            </button>
          )}
        </>
      )}
      <button type="button" className="icon-btn" title="Back to the current version (Esc)" aria-label="Back to the current version" onClick={onClose}>
        <Icon name="close" size="sm" />
      </button>
    </div>
  );
}

/** Name the current version or an older one, with an optional description. */
export function VersionDialog({ title, name: was, description: wasDescription, most = 2000, onSave, onClose }: { title: string; name: string; description: string; /** How long the description may be. */ most?: number; onSave: (label: { name: string; description: string }) => Promise<void>; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useExitAnimation(ref);
  const [name, setName] = useState(was);
  const [description, setDescription] = useState(wasDescription);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") (e.preventDefault(), e.stopPropagation(), onClose());
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [onClose]);
  const save = async (e?: FormEvent) => {
    e?.preventDefault();
    if (!name.trim() || busy) return;
    setBusy(true);
    setError("");
    try {
      await onSave({ name: name.trim(), description: description.trim() });
    } catch (err) {
      setError(why(err, "Couldn't save it. Check the connection and try again."));
      setBusy(false);
    }
  };
  return (
    <div ref={ref} className="modal-scrim" onMouseDown={onClose}>
      <form className="modal dialog-modal narrow" role="dialog" aria-modal="true" aria-labelledby="version-title" onMouseDown={(e) => e.stopPropagation()} onSubmit={(e) => void save(e)}>
        <div className="modal-head">
          <h2 id="version-title" className="text-h4 grow">
            {title}
          </h2>
          <button type="button" className="icon-btn" onClick={onClose} title="Close (Esc)" aria-label="Close">
            <Icon name="close" />
          </button>
        </div>
        <div className="col gap-md">
          <label className="col gap-xs text-caption">
            <span className="muted">Name</span>
            <input className="input" value={name} autoFocus onFocus={(e) => e.currentTarget.select()} onChange={(e) => setName(e.target.value)} placeholder="Before client review" maxLength={120} />
          </label>
          <label className="col gap-xs text-caption">
            <span className="muted">Description (optional)</span>
            <textarea className="textarea multi" value={description} onChange={(e) => setDescription(e.target.value)} placeholder="What changed" maxLength={most} />
          </label>
          {error && (
            <div className="auth-error" role="alert">
              {error}
            </div>
          )}
          <div className="modal-actions">
            <button type="button" className="btn" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="btn primary" disabled={busy || !name.trim()}>
              Save
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
