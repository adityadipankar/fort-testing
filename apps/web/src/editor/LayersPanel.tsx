import { indent as indentStep, inset } from "@signal/tokens";
import { connectionsAt, getObjectType, otherEnd, type DeviceObject, type Product, type RoomDesign } from "@signal/core";
import { useState, type ReactNode } from "react";
import { Icon } from "../ui/Icon";
import { Logo } from "../ui/Logo";
import type { Selection } from "./Canvas";
import { ObjectIcon } from "../ui/ObjectIcon";

/** Left panel: site areas and racks as a tree, with each object's product and connections. */

/** Each tree level steps in by one indent (a caret plus its gap), so a child lines up under its parent's icon. */
const indent = (depth: number) => ({ paddingLeft: inset.md + depth * indentStep });

export function LayersPanel({
  design,
  lookup,
  selection,
  onSelect,
  readOnly,
  onAddRack,
  onAddObject,
}: {
  design: RoomDesign;
  lookup: (id: string) => Product | undefined;
  selection: Selection;
  onSelect: (s: Selection) => void;
  readOnly: boolean;
  onAddRack: () => void;
  onAddObject: (areaId: string, at: { x: number; y: number }) => void;
}) {
  const [closed, setClosed] = useState<Set<string>>(new Set());
  const [q, setQ] = useState("");
  const [searching, setSearching] = useState(false);
  const toggle = (id: string) => setClosed((s) => (s.has(id) ? new Set([...s].filter((x) => x !== id)) : new Set([...s, id])));
  const open = (id: string) => !closed.has(id) || !!q;
  const hit = (o: DeviceObject) => {
    if (!q) return true;
    const p = o.productId ? lookup(o.productId) : undefined;
    return `${o.name} ${o.ref} ${p?.brand ?? ""} ${p?.model ?? ""}`.toLowerCase().includes(q.toLowerCase());
  };

  const objectRows = (o: DeviceObject, depth: number): ReactNode => {
    const p = o.productId ? lookup(o.productId) : undefined;
    const sel = selection?.kind === "object" && selection.id === o.id;
    const conns = o.ports.flatMap((port) => connectionsAt(design, { objectId: o.id, portId: port.id }).map((c) => ({ port, c })));
    const expanded = sel || (q && hit(o));
    return (
      <div key={o.id}>
        <div className={`tree-row ${sel ? "sel" : ""}`} style={indent(depth)} onClick={() => onSelect({ kind: "object", id: o.id })}>
          <span className={`caret ${expanded ? "open" : ""}`}><Icon name="right" size="xs" /></span>
          <span className="obj-icon-wrap" title={getObjectType(o.objectType)?.label ?? o.objectType}>
            <ObjectIcon object={o} size="md" />
          </span>
          <span className="ellipsis">{o.name}</span>
          <span className="ref">{o.ref}</span>
          {!p && !readOnly && <span className="chip warn ml-auto">no product</span>}
        </div>
        {expanded && (
          <>
            {p && (
              <div className="tree-row" style={indent(depth + 1)}>
                <Logo brand={p.brand} size="xs" />
                <span className="text-mono-xs">
                  {p.sku}
                </span>
              </div>
            )}
            <div className="tree-row sub muted" style={indent(depth + 1)}>
              <Icon name="link" size="xs" /> {conns.length} connection{conns.length === 1 ? "" : "s"}
            </div>
            {conns.map(({ port, c }) => {
              const other = otherEnd(c, { objectId: o.id, portId: port.id });
              const oo = design.objects.find((x) => x.id === other.objectId);
              const op = oo?.ports.find((x) => x.id === other.portId);
              const csel = selection?.kind === "connection" && selection.id === c.id;
              return (
                <div
                  key={c.id + port.id}
                  className={`tree-row text-mono-xs ${csel ? "sel" : ""}`}
                  style={indent(depth + 2)}
                  onClick={(e) => {
                    e.stopPropagation();
                    onSelect({ kind: "connection", id: c.id });
                  }}
                >
                  <span>{port.name}</span>
                  <span className="dot on" />
                  <span className="rule" />
                  <span className="muted">
                    {oo?.ref} · {op?.name}
                  </span>
                </div>
              );
            })}
          </>
        )}
      </div>
    );
  };

  const areaObjects = (areaId: string) => design.objects.filter((o) => o.placement.kind === "area" && o.placement.areaId === areaId && hit(o));
  const areaIds = new Set(design.areas.map((a) => a.id));
  const loose = design.objects.filter((o) => (o.placement.kind === "room" || (o.placement.kind === "area" && !areaIds.has(o.placement.areaId))) && hit(o));
  const rackObjects = (rackId: string) =>
    design.objects
      .filter((o) => o.placement.kind === "rack" && o.placement.rackId === rackId && hit(o))
      .sort((a, b) => (b.placement.kind === "rack" ? b.placement.startU : 0) - (a.placement.kind === "rack" ? a.placement.startU : 0));

  return (
    <aside className="panel left">
      <div className="panel-head">
        Layers
        <span className="grow" />
        <button className="icon-btn" title="Search layers" onClick={() => (setSearching((s) => !s), setQ(""))}>
          <Icon name="search" />
        </button>
      </div>
      {searching && (
        <div className="panel-search">
          <input autoFocus className="input" placeholder="Filter objects…" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
      )}
      <div className="tree">
        <div className="tree-group">Site</div>
        {design.areas.map((a) => {
          const objs = areaObjects(a.id);
          if (q && objs.length === 0) return null;
          const sel = selection?.kind === "area" && selection.id === a.id;
          return (
            <div key={a.id}>
              <div className={`tree-row ${sel ? "sel" : ""}`} onClick={() => (onSelect({ kind: "area", id: a.id }), open(a.id) || toggle(a.id))}>
                <span className={`caret ${open(a.id) ? "open" : ""}`} onClick={(e) => (e.stopPropagation(), toggle(a.id))}>
                  <Icon name="right" size="xs" />
                </span>
                <Icon name="area" size="xs" />
                <span>{a.name}</span>
                <span className="grow" />
                {!readOnly && (
                  <button
                    className="icon-btn small area-add"
                    title={`Add object to ${a.name}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      onAddObject(a.id, { x: e.clientX + 12, y: e.clientY - 20 });
                    }}
                  >
                    <Icon name="plus" size="xs" />
                  </button>
                )}
                <span className="count">{objs.length}</span>
              </div>
              {open(a.id) && objs.map((o) => objectRows(o, 1))}
            </div>
          );
        })}
        {loose.length > 0 && (
          <div>
            <div className="tree-row" title="Objects in the room but in no area. Drag one into an area on the map to place it there." onClick={() => toggle("_room")}>
              <span className={`caret ${open("_room") ? "open" : ""}`}><Icon name="right" size="xs" /></span>
              <Icon name="area" size="xs" />
              <span className="muted">Room (no area)</span>
              <span className="grow" />
              <span className="count">{loose.length}</span>
            </div>
            {open("_room") && loose.map((o) => objectRows(o, 1))}
          </div>
        )}
        <div className="tree-group">
          Equipment Racks
          <span className="grow" />
          {!readOnly && (
            <button className="icon-btn" title="Add rack" onClick={onAddRack}>
              <Icon name="plus" />
            </button>
          )}
        </div>
        {design.racks.length === 0 && <div className="tree-empty">No rack yet.</div>}
        {design.racks.map((r) => {
          const objs = rackObjects(r.id);
          const sel = selection?.kind === "rack" && selection.id === r.id;
          return (
            <div key={r.id}>
              <div className={`tree-row ${sel ? "sel" : ""}`} onClick={() => (onSelect({ kind: "rack", id: r.id }), toggle(r.id))}>
                <span className={`caret ${open(r.id) ? "open" : ""}`}><Icon name="right" size="xs" /></span>
                <Icon name="rack" size="xs" />
                <span>
                  {r.ref} · {r.name}
                </span>
                <span className="count">{r.sizeU}U</span>
              </div>
              {open(r.id) && objs.map((o) => objectRows(o, 1))}
            </div>
          );
        })}
      </div>
      <div className="tree-foot">
        {design.areas.length} areas · {design.objects.length} objects · {design.racks.length} rack{design.racks.length === 1 ? "" : "s"} · {design.connections.length} connections
      </div>
    </aside>
  );
}
