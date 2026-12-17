import { ApiError, type OptionSummary, type ProjectTree, type Room, type RoomSummary } from "@signal/client";
import { formatMoney } from "@signal/core";
import { sketchSvg } from "@signal/report";
import { useCallback, useEffect, useMemo, useState } from "react";
import { api, newId } from "../api";
import { linkProps, navigate } from "../router";
import { AccountMenu } from "../ui/AccountMenu";
import { Icon } from "../ui/Icon";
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

  const rooms = useMemo(() => (tree?.rooms ?? []).filter((r) => !roomFilter || r.id === roomFilter), [tree, roomFilter]);
  const selRoom = tree?.rooms.find((r) => r.id === sel?.roomId) ?? null;
  const selOption = sel?.kind === "option" ? selRoom?.options.find((o) => o.id === sel.optionId) ?? null : null;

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

  if (error)
    return (
      <div className="empty" style={{ padding: 40 }}>
        {error} <a {...linkProps("/")}>All projects</a>
      </div>
    );
  if (!tree) return <div className="empty" style={{ padding: 40 }}>Loading project…</div>;

  return (
    <div className="gallery">
      <aside className="side">
        <a className="nav-item" {...linkProps("/")}>
          <Icon name="back" /> All projects
        </a>
        <div className="side-label">Project</div>
        <div style={{ padding: "0 12px" }}>
          <div style={{ fontWeight: 600 }}>{tree.name}</div>
          <div className="muted" style={{ fontSize: 12 }}>
            {[tree.client, tree.site].filter(Boolean).join(" · ")}
          </div>
        </div>
        <div className="side-label">Rooms</div>
        <button className={`nav-item ${roomFilter === null ? "on" : ""}`} style={{ border: 0, background: undefined }} onClick={() => setRoomFilter(null)}>
          <Icon name="folder" /> <span className="grow" style={{ textAlign: "left" }}>All rooms</span>
          <span className="faint">{tree.rooms.length}</span>
        </button>
        {tree.rooms.map((r) => (
          <button key={r.id} className={`nav-item ${roomFilter === r.id ? "on" : ""}`} style={{ border: 0 }} onClick={() => setRoomFilter(r.id)}>
            <Icon name="area" /> <span className="grow ellipsis" style={{ textAlign: "left" }}>{r.name}</span>
            <span className="faint">{r.options.length}</span>
          </button>
        ))}
      </aside>

      <main className="main">
        <div className="main-head">
          <h1 className="grow">{roomFilter ? tree.rooms.find((r) => r.id === roomFilter)?.name : "All rooms"}</h1>
          <button className="icon-btn" title="Refresh" onClick={() => void load()}>
            <Icon name="history" />
          </button>
          <AccountMenu />
        </div>
        {rooms.length === 0 && <div className="empty">No rooms yet. Rooms are created from the mobile survey app.</div>}
        {rooms.map((room) => (
          <section key={room.id} style={{ marginBottom: 22 }}>
            <div className="row" style={{ margin: "4px 2px 8px" }}>
              <strong className="grow">
                {room.name} {room.code && <span className="faint mono" style={{ fontWeight: 400 }}>{room.code}</span>}
              </strong>
              <button className="btn small" disabled={busy} onClick={() => void newFlowmap(room)}>
                <Icon name="plus" /> New flowmap
              </button>
            </div>
            <div className="list">
              <div className={`list-row ${sel?.kind === "survey" && sel.roomId === room.id ? "sel" : ""}`} onClick={() => setSel({ kind: "survey", roomId: room.id })}>
                <span className="tile sketch">
                  <Icon name="pencil" size={14} />
                </span>
                <div className="grow">
                  <div className="title">Site survey</div>
                  <div className="sub">
                    {room.areaCount} areas · {room.objectCount} objects{room.surveyedBy ? ` · by ${room.surveyedBy}` : ""}
                  </div>
                </div>
                <span className={`status ${room.surveyStatus}`}>{SURVEY_LABEL[room.surveyStatus]}</span>
                <span className="faint" style={{ fontSize: 12, width: 120, textAlign: "right" }}>{when(room.updatedAt)}</span>
              </div>
              {room.options.map((o) => (
                <OptionRow key={o.id} option={o} selected={sel?.kind === "option" && sel.optionId === o.id} onSelect={() => setSel({ kind: "option", roomId: room.id, optionId: o.id })} />
              ))}
              {room.options.length === 0 && (
                <div className="list-row" style={{ cursor: "default" }}>
                  <span className="muted" style={{ fontSize: 13 }}>
                    No flowmap yet. Start one to map signals for this room.
                  </span>
                </div>
              )}
            </div>
          </section>
        ))}
      </main>

      <aside className="info">
        {!selRoom && <div className="empty">Select the survey or a flowmap to see its details.</div>}
        {selRoom && sel?.kind === "survey" && <SurveyInfo room={selRoom} onNew={() => void newFlowmap(selRoom)} />}
        {selRoom && selOption && <OptionInfo room={selRoom} option={selOption} />}
      </aside>
    </div>
  );
}

function OptionRow({ option: o, selected, onSelect }: { option: OptionSummary; selected: boolean; onSelect: () => void }) {
  return (
    <div className={`list-row ${selected ? "sel" : ""}`} onClick={onSelect} onDoubleClick={() => navigate(`/options/${o.id}`)}>
      <span className="tile flow">
        <Icon name="flow" size={14} />
      </span>
      <div className="grow">
        <div className="title">{o.name}</div>
        <div className="sub">
          {o.objectCount} objects · {o.connectionCount} connections{o.grandTotal ? ` · ${formatMoney(o.grandTotal)}` : ""}
        </div>
      </div>
      <span className={`status ${o.status}`}>{STATUS_LABEL[o.status]}</span>
      <span className="faint" style={{ fontSize: 12, width: 120, textAlign: "right" }}>{when(o.updatedAt)}</span>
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
      <div className="row" style={{ gap: 8 }}>
        <span className="tile sketch">
          <Icon name="pencil" size={14} />
        </span>
        <strong>Site survey</strong>
      </div>
      <div className="muted" style={{ fontSize: 12, margin: "4px 0 14px" }}>{room.name}</div>
      <div style={{ background: "#fafbfa", border: "1px solid var(--border)", borderRadius: 8, minHeight: 170 }} dangerouslySetInnerHTML={{ __html: svg }} />
      <div style={{ marginTop: 14 }}>
        <div className="kv"><span>Status</span><span>{SURVEY_LABEL[room.surveyStatus]}</span></div>
        <div className="kv"><span>Surveyed by</span><span>{room.surveyedBy || "—"}</span></div>
        <div className="kv"><span>Areas</span><span>{room.areaCount}</span></div>
        <div className="kv"><span>Objects</span><span>{room.objectCount}</span></div>
        <div className="kv"><span>Submitted</span><span>{room.surveySubmittedAt ? when(room.surveySubmittedAt) : "Not yet"}</span></div>
      </div>
      <div className="grow" />
      <button className="btn primary" onClick={onNew}>
        <Icon name="plus" /> New flowmap from this survey
      </button>
    </>
  );
}

function OptionInfo({ room, option: o }: { room: RoomSummary; option: OptionSummary }) {
  return (
    <>
      <div className="row" style={{ gap: 8 }}>
        <span className="tile flow">
          <Icon name="flow" size={14} />
        </span>
        <strong>{o.name}</strong>
      </div>
      <div className="muted" style={{ fontSize: 12, margin: "4px 0 14px" }}>{room.name}</div>
      <div className="kv"><span>Status</span><span className={`status ${o.status}`}>{STATUS_LABEL[o.status]}</span></div>
      <div className="kv"><span>Objects</span><span>{o.objectCount}</span></div>
      <div className="kv"><span>Connections</span><span>{o.connectionCount}</span></div>
      <div className="kv"><span>BOM total</span><span className="mono">{o.grandTotal ? formatMoney(o.grandTotal) : "—"}</span></div>
      <div className="kv"><span>Version</span><span>{o.version}</span></div>
      <div className="kv"><span>Updated</span><span>{when(o.updatedAt)}</span></div>
      <div className="grow" />
      <div className="col" style={{ gap: 8 }}>
        <a className="btn primary" style={{ justifyContent: "center" }} {...linkProps(`/options/${o.id}`)}>
          <Icon name="flow" /> {o.status === "approved" ? "View flowmap" : "Open flowmap"}
        </a>
        <a className="btn" style={{ justifyContent: "center" }} {...linkProps(`/options/${o.id}/bom`)}>
          <Icon name="bom" /> Bill of materials
        </a>
      </div>
    </>
  );
}
