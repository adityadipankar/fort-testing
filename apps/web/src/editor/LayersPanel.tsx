import { inset, space } from "@signal/tokens";
import { connectionsAt, freeRuns, getObjectType, isBlankPanel, mapLockOf, otherEnd, type DeviceObject, type Port, type PortRef, type Product, type RoomDesign } from "@signal/core";
import { useEffect, useState, type MouseEvent as RMouseEvent, type ReactNode } from "react";
import { ConnectionGlyph } from "../ui/Glyph";
import { EditableName } from "../ui/EditableName";
import { Icon, type IconName } from "../ui/Icon";
import { Logo } from "../ui/Logo";
import type { Anchor } from "../ui/Popover";
import type { Selection } from "./Canvas";
import { ObjectIcon } from "../ui/ObjectIcon";

/**
 * Left panel: site areas and racks as a tree, with each object's product and
 * ports (Figma "Layers Panel", 8888:10611, built from "Layer Row" 7850:15671
 * and "Tree Add Row" 8638:4961). Default rows are 29px on the 12px tier
 * (areas, objects, racks); compact rows are 24px on the 10px mono tier
 * (product, connections and port rows).
 */

/** Each tree level steps in 16px, so a child's caret lines up under its parent's icon. */
const indent = (depth: number) => ({ paddingLeft: inset.lg + depth * space[5] });
const at = (e: RMouseEvent): Anchor => ({ x: e.clientX + 12, y: e.clientY - 20 });

/** One tree row: disclosure, type icon, label and right-hand meta. */
function Row({
  depth,
  compact,
  sel,
  dim,
  caret,
  onCaret,
  icon,
  children,
  meta,
  title,
  onClick,
  onMenu,
  onHover,
}: {
  depth: number;
  compact?: boolean;
  sel?: boolean;
  dim?: boolean;
  /** undefined: no disclosure (an empty slot keeps the column). */
  caret?: "open" | "closed";
  onCaret?: () => void;
  icon?: ReactNode;
  children: ReactNode;
  meta?: ReactNode;
  title?: string;
  onClick?: (e: RMouseEvent) => void;
  /** Right-click: the same menu the thing gets on the canvas. */
  onMenu?: (e: RMouseEvent) => void;
  /** Called with true / false as the pointer enters and leaves the row. */
  onHover?: (on: boolean) => void;
}) {
  return (
    <div
      className={`tree-row ${compact ? "compact" : ""} ${sel ? "sel" : ""} ${dim ? "dim" : ""}`}
      style={indent(depth)}
      title={title}
      onClick={onClick}
      onContextMenu={
        onMenu &&
        ((e) => {
          e.preventDefault();
          e.stopPropagation();
          onMenu(e);
        })
      }
      onMouseEnter={onHover && (() => onHover(true))}
      onMouseLeave={onHover && (() => onHover(false))}
    >
      <span
        className="disclosure"
        onClick={
          onCaret
            ? (e) => {
                e.stopPropagation();
                onCaret();
              }
            : undefined
        }
      >
        {caret && <Icon name={caret === "open" ? "chevron" : "right"} size="3xs" />}
      </span>
      {icon && <span className="type-icon">{icon}</span>}
      <span className="label">{children}</span>
      <span className="meta">{meta}</span>
    </div>
  );
}

export function LayersPanel({
  design,
  lookup,
  selection,
  onSelect,
  readOnly,
  onAddRack,
  onAddObject,
  onAddConnection,
  onFreeSlot,
  onHover,
  onRename,
  onMenu,
  onLock,
}: {
  design: RoomDesign;
  lookup: (id: string) => Product | undefined;
  selection: Selection;
  onSelect: (s: Selection) => void;
  readOnly: boolean;
  onAddRack: () => void;
  onAddObject: (areaId: string, at: Anchor) => void;
  /** Open the Add connection picker for an open port. */
  onAddConnection?: (ref: PortRef, at: Anchor) => void;
  /** Open the Add device picker for a rack's free space. */
  onFreeSlot?: (rackId: string, topU: number, at: Anchor) => void;
  /** The area, rack or object under the pointer (null when it leaves), to outline it on the canvas. */
  onHover?: (id: string | null) => void;
  /** Rename an area, rack or object (double-click its name). */
  onRename?: (kind: "area" | "rack" | "object", id: string, name: string) => void;
  /** Right-click on a row: the same menu as right-clicking that thing on the canvas. */
  onMenu?: (target: Selection, at: Anchor) => void;
  /** Lock or unlock an area, rack or object on the map. */
  onLock?: (id: string, locked: boolean) => void;
}) {
  const nameOf = (kind: "area" | "rack" | "object", id: string, value: string) => (
    <EditableName value={value} readOnly={readOnly || !onRename} className="name ellipsis" onRename={(name) => onRename?.(kind, id, name)} />
  );
  // A selected object's row opens to show its ports. When the selection moves on, the old row stays open for a
  // double-click's length, so the rows below don't jump between the two clicks of a rename.
  const selObject = selection?.kind === "object" ? selection.id : null;
  const [prevObject, setPrevObject] = useState(selObject);
  const [held, setHeld] = useState<string | null>(null);
  if (prevObject !== selObject) {
    setPrevObject(selObject);
    setHeld(prevObject);
  }
  useEffect(() => {
    if (!held) return;
    const t = setTimeout(() => setHeld(null), 500);
    return () => clearTimeout(t);
  }, [held]);
  const menuOf = (target: NonNullable<Selection>) => onMenu && ((e: RMouseEvent) => onMenu(target, { x: e.clientX, y: e.clientY }));
  /** Figma's layer lock: shows on hover, stays while locked, faint when the area or rack it's in is locked. */
  const lockBtn = (id: string, name: string) => {
    const lock = mapLockOf(design, id);
    if (!onLock || (readOnly && !lock)) return null;
    const title = lock === "parent" ? "Locked with the area or rack it's in" : lock ? `Unlock ${name}` : `Lock ${name}`;
    return (
      <button
        className={`icon-btn small lock-btn ${lock === "self" ? "on" : lock ? "inherited" : ""}`}
        title={title}
        aria-label={title}
        aria-pressed={!!lock}
        disabled={readOnly || lock === "parent"}
        onClick={(e) => (e.stopPropagation(), onLock(id, !lock))}
      >
        <Icon name={lock ? "lock" : "unlock"} size="xs" />
      </button>
    );
  };
  const hoverOf = (id: string) => onHover && ((on: boolean) => onHover(on ? id : null));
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

  /** A port's rows: one per connection (glyph, wire, far end), or one open row with an add point on hover. */
  const portRows = (o: DeviceObject, port: Port, depth: number): ReactNode => {
    const ref = { objectId: o.id, portId: port.id };
    const conns = connectionsAt(design, ref);
    const dir = port.direction === "out" ? "out" : "in";
    if (conns.length === 0)
      return (
        <Row
          key={port.id}
          depth={depth}
          compact
          children={
            <>
              <span className="port-name">{port.name}</span>
              <ConnectionGlyph state="open" />
            </>
          }
          meta={
            !readOnly &&
            onAddConnection && (
              <button className="add-cta solid" title={`Connect ${port.name}`} onClick={(e) => (e.stopPropagation(), onAddConnection(ref, at(e)))}>
                <Icon name="plus" size="3xs" />
              </button>
            )
          }
        />
      );
    return conns.map((c) => {
      const other = otherEnd(c, ref);
      const oo = design.objects.find((x) => x.id === other.objectId);
      const op = oo?.ports.find((x) => x.id === other.portId);
      const csel = selection?.kind === "connection" && selection.id === c.id;
      return (
        <Row
          key={c.id + port.id}
          depth={depth}
          compact
          sel={csel}
          onClick={(e) => (e.stopPropagation(), onSelect({ kind: "connection", id: c.id }))}
          onMenu={menuOf({ kind: "connection", id: c.id })}
          children={
            <>
              <span className="port-name">{port.name}</span>
              <ConnectionGlyph state="made" direction={dir} />
            </>
          }
          meta={
            <span className="route">
              <span className="wire" />
              <span className="far">
                {oo?.ref} · {op?.name}
              </span>
            </span>
          }
        />
      );
    });
  };

  const objectRows = (o: DeviceObject, depth: number, inRack: boolean): ReactNode => {
    const p = o.productId ? lookup(o.productId) : undefined;
    const sel = selection?.kind === "object" && selection.id === o.id;
    const expanded = sel || o.id === held || (!!q && hit(o));
    const portsKey = `${o.id}:ports`;
    const made = o.ports.filter((port) => connectionsAt(design, { objectId: o.id, portId: port.id }).length > 0);
    const madeIn = made.filter((x) => x.direction !== "out").length;
    const madeOut = made.length - madeIn;
    const linked = o.ports.reduce((n, port) => n + connectionsAt(design, { objectId: o.id, portId: port.id }).length, 0);
    return (
      <div key={o.id} onMouseEnter={onHover && (() => onHover(o.id))} onMouseLeave={onHover && (() => onHover(null))}>
        <Row
          depth={depth}
          sel={sel}
          caret={expanded ? "open" : "closed"}
          onCaret={() => onSelect(sel ? null : { kind: "object", id: o.id })}
          icon={inRack ? <Icon name="device" size="sm" /> : <ObjectIcon object={o} size="sm" />}
          title={getObjectType(o.objectType)?.label ?? o.objectType}
          onClick={() => onSelect({ kind: "object", id: o.id })}
          onMenu={menuOf({ kind: "object", id: o.id })}
          children={
            <>
              {nameOf("object", o.id, o.name)}
              <span className="ref">{o.ref}</span>
            </>
          }
          meta={
            <>
              {!p && !readOnly && <span className="chip warn">no device</span>}
              {inRack && p?.rackUnits ? <span className="size">{p.rackUnits}U</span> : null}
              {lockBtn(o.id, o.name)}
            </>
          }
        />
        {expanded && (
          <>
            {p && (
              <Row depth={depth + 1} compact icon={<Logo brand={p.brand} name={p.name} size="xs" />} children={<span className="mono">{p.model || p.sku || p.name}</span>} />
            )}
            <Row
              depth={depth + 1}
              compact
              caret={open(portsKey) ? "open" : "closed"}
              onCaret={() => toggle(portsKey)}
              onClick={() => toggle(portsKey)}
              icon={<Icon name="plugs" size="sm" />}
              children={<span className="group-label">{inRack ? "Connections" : `${linked} Connection${linked === 1 ? "" : "s"}`}</span>}
              meta={
                inRack && (
                  <span className="io-summary">
                    <span>
                      <Icon name="arrowRight" size="2xs" />
                      {madeIn}
                    </span>
                    <span>
                      <Icon name="arrowLeft" size="2xs" />
                      {madeOut}
                    </span>
                  </span>
                )
              }
            />
            {open(portsKey) && o.ports.map((port) => portRows(o, port, depth + 2))}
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

  const section = (label: string, add?: { title: string; onClick: (e: RMouseEvent) => void; icon?: IconName }) => (
    <div className="tree-group">
      {label}
      <span className="grow" />
      {add && !readOnly && (
        <button className="icon-btn" title={add.title} onClick={add.onClick}>
          <Icon name={add.icon ?? "plus"} />
        </button>
      )}
    </div>
  );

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
        {section("Site")}
        {design.areas.map((a) => {
          const objs = areaObjects(a.id);
          if (q && objs.length === 0) return null;
          const sel = selection?.kind === "area" && selection.id === a.id;
          return (
            <div key={a.id}>
              <Row
                depth={0}
                sel={sel}
                caret={open(a.id) ? "open" : "closed"}
                onCaret={() => toggle(a.id)}
                onClick={() => (onSelect({ kind: "area", id: a.id }), open(a.id) || toggle(a.id))}
                onMenu={menuOf({ kind: "area", id: a.id })}
                onHover={hoverOf(a.id)}
                icon={<Icon name="area" size="sm" />}
                children={nameOf("area", a.id, a.name)}
                meta={
                  <>
                    {lockBtn(a.id, a.name)}
                    {!readOnly && (
                      <button className="icon-btn small area-add" title={`Add object to ${a.name}`} onClick={(e) => (e.stopPropagation(), onAddObject(a.id, at(e)))}>
                        <Icon name="plus" size="xs" />
                      </button>
                    )}
                    <span className="count">{objs.length}</span>
                  </>
                }
              />
              {open(a.id) && objs.map((o) => objectRows(o, 1, false))}
            </div>
          );
        })}
        {loose.length > 0 && (
          <div>
            <Row
              depth={0}
              caret={open("_room") ? "open" : "closed"}
              onCaret={() => toggle("_room")}
              onClick={() => toggle("_room")}
              title="Objects in the room but in no area. Drag one into an area on the map to place it there."
              icon={<Icon name="area" size="sm" />}
              children={<span className="name muted">Room (no area)</span>}
              meta={<span className="count">{loose.length}</span>}
            />
            {open("_room") && loose.map((o) => objectRows(o, 1, false))}
          </div>
        )}
        {section("Equipment Racks", { title: "Add rack", onClick: onAddRack })}
        {design.racks.length === 0 && <div className="tree-empty">No rack yet.</div>}
        {design.racks.map((r) => {
          const objs = rackObjects(r.id);
          const blanks = objs.filter(isBlankPanel).length;
          const sel = selection?.kind === "rack" && selection.id === r.id;
          const runs = freeRuns(design, r.id, lookup);
          const free = runs.reduce((n, run) => n + run.size, 0);
          const top = runs[0];
          return (
            <div key={r.id}>
              <Row
                depth={0}
                sel={sel}
                caret={open(r.id) ? "open" : "closed"}
                onCaret={() => toggle(r.id)}
                onClick={() => onSelect({ kind: "rack", id: r.id })}
                onMenu={menuOf({ kind: "rack", id: r.id })}
                onHover={hoverOf(r.id)}
                icon={<Icon name="rack" size="sm" />}
                children={
                  <>
                    <span className="name">{r.ref} -</span>
                    {nameOf("rack", r.id, r.name)}
                  </>
                }
                meta={
                  <>
                    {lockBtn(r.id, r.name)}
                    <span className="size">{r.sizeU}U</span>
                  </>
                }
              />
              {open(r.id) && objs.filter((o) => q || !isBlankPanel(o)).map((o) => objectRows(o, 1, true))}
              {open(r.id) && !q && blanks > 0 && (
                <Row depth={1} dim icon={<Icon name="rack" size="sm" />} children={<span className="name">Blank panels</span>} meta={<span className="size">{blanks}</span>} />
              )}
              {open(r.id) && !readOnly && !q && top && onFreeSlot && (
                <button className="tree-add" style={{ paddingLeft: inset.lg + 2 * space[5] + space[2] }} onClick={(e) => onFreeSlot(r.id, top.topU, at(e))}>
                  <Icon name="plus" size="xs" />
                  <span className="grow">Add device</span>
                  <span className="mono">{free}U free</span>
                </button>
              )}
            </div>
          );
        })}
      </div>
      <div className="tree-foot">
        {design.areas.length} area{design.areas.length === 1 ? "" : "s"} · {design.objects.filter((o) => !isBlankPanel(o)).length} objects · {design.racks.length} rack{design.racks.length === 1 ? "" : "s"} ·{" "}
        {design.connections.length} connections
      </div>
    </aside>
  );
}
