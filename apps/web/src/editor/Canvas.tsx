import {
  areaKindLabel,
  cableLabel,
  connectionsAt,
  freeRuns,
  rackUsage,
  type DeviceObject,
  type Port,
  type PortRef,
  type Product,
  type Rack,
  type RoomDesign,
} from "@signal/core";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type MouseEvent as RMouseEvent, type ReactNode } from "react";
import { TypeBadge } from "../ui/Badge";
import { Icon } from "../ui/Icon";
import { Logo } from "../ui/Logo";
import type { Anchor } from "../ui/Popover";

export type Selection = { kind: "object" | "connection" | "rack"; id: string } | null;

export interface CanvasActions {
  select: (s: Selection) => void;
  portClick: (ref: PortRef, at: Anchor) => void;
  addProduct: (objectId: string, at: Anchor) => void;
  addPort: (objectId: string, direction: "in" | "out", at: Anchor) => void;
  freeSlot: (rackId: string, topU: number, at: Anchor) => void;
  addObject: (areaId: string, at: Anchor) => void;
}

interface Props extends CanvasActions {
  design: RoomDesign;
  lookup: (id: string) => Product | undefined;
  selection: Selection;
  readOnly: boolean;
  picking: PortRef | null;
  issueIds: Set<string>;
  zoomRef: React.RefObject<CanvasControls | null>;
  onZoomChange: (z: number) => void;
}

export interface CanvasControls {
  zoomBy: (f: number) => void;
  fit: () => void;
  reveal: (id: string) => void;
}

const key = (r: PortRef) => `${encodeURIComponent(r.objectId)}~${encodeURIComponent(r.portId)}`;
const at = (e: RMouseEvent): Anchor => ({ x: e.clientX + 8, y: e.clientY + 8 });

interface Point {
  x: number;
  y: number;
  side: "l" | "r";
}

/**
 * The signal flow map: each area is a column of object cards, the racks sit on
 * the right, and cables are drawn between the port dots. The view pans with a
 * drag on the background or the wheel, and zooms with ctrl/⌘ + wheel.
 */
export function Canvas(p: Props) {
  const { design, lookup, selection, readOnly } = p;
  const viewport = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const [view, setView] = useState({ x: 0, y: 0, z: 1 });
  const [points, setPoints] = useState<Record<string, Point>>({});
  const [size, setSize] = useState({ w: 0, h: 0 });
  const drag = useRef<{ x: number; y: number; vx: number; vy: number; moved: boolean } | null>(null);
  const fitted = useRef(false);

  const { onZoomChange } = p;
  useEffect(() => onZoomChange(view.z), [view.z, onZoomChange]);

  // Measure port dots after every layout change, in unscaled content coordinates.
  const measure = useCallback(() => {
    const c = content.current;
    if (!c) return;
    const base = c.getBoundingClientRect();
    const z = base.width / (c.offsetWidth || 1) || 1;
    const next: Record<string, Point> = {};
    c.querySelectorAll<HTMLElement>("[data-ports]").forEach((el) => {
      const r = el.getBoundingClientRect();
      const side = (el.dataset.side as "l" | "r") ?? "r";
      const pt = { x: (r.left + r.width / 2 - base.left) / z, y: (r.top + r.height / 2 - base.top) / z, side };
      for (const k of el.dataset.ports!.split("|")) if (!next[k]) next[k] = pt;
    });
    setPoints((prev) => (JSON.stringify(prev) === JSON.stringify(next) ? prev : next));
    setSize((prev) => (prev.w === c.offsetWidth && prev.h === c.offsetHeight ? prev : { w: c.offsetWidth, h: c.offsetHeight }));
  }, []);

  useLayoutEffect(() => {
    measure();
  });
  useEffect(() => {
    const ro = new ResizeObserver(() => measure());
    if (content.current) ro.observe(content.current);
    return () => ro.disconnect();
  }, [measure]);

  const fit = useCallback(() => {
    const v = viewport.current;
    const c = content.current;
    if (!v || !c) return;
    const z = Math.min(1.1, Math.max(0.6, Math.min((v.clientWidth - 40) / c.offsetWidth, (v.clientHeight - 80) / c.offsetHeight)));
    setView({ z, x: Math.max(20, (v.clientWidth - c.offsetWidth * z) / 2), y: Math.max(10, (v.clientHeight - 60 - c.offsetHeight * z) / 2) });
  }, []);

  useLayoutEffect(() => {
    if (!fitted.current && size.w > 0) {
      fitted.current = true;
      fit();
    }
  }, [size.w, fit]);

  const zoomAt = useCallback((f: number, cx?: number, cy?: number) => {
    setView((v) => {
      const el = viewport.current;
      const px = cx ?? (el?.clientWidth ?? 0) / 2;
      const py = cy ?? (el?.clientHeight ?? 0) / 2;
      const z = Math.min(2.5, Math.max(0.25, v.z * f));
      return { z, x: px - ((px - v.x) * z) / v.z, y: py - ((py - v.y) * z) / v.z };
    });
  }, []);

  const reveal = useCallback((id: string) => {
    const el = content.current?.querySelector<HTMLElement>(`[data-id="${CSS.escape(id)}"]`);
    const v = viewport.current;
    if (!el || !v) return;
    const r = el.getBoundingClientRect();
    const vr = v.getBoundingClientRect();
    if (r.left >= vr.left && r.right <= vr.right && r.top >= vr.top && r.bottom <= vr.bottom - 60) return;
    setView((cur) => ({ ...cur, x: cur.x + (vr.left + vr.width / 2 - (r.left + r.width / 2)), y: cur.y + (vr.top + vr.height / 2 - (r.top + r.height / 2)) }));
  }, []);

  useEffect(() => {
    p.zoomRef.current = { zoomBy: (f) => zoomAt(f), fit, reveal };
  });

  // Wheel: pan, or zoom with ctrl/⌘ (also trackpad pinch). Non-passive so we can preventDefault.
  useEffect(() => {
    const el = viewport.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      if (e.ctrlKey || e.metaKey) zoomAt(Math.exp(-e.deltaY * 0.01), e.clientX - r.left, e.clientY - r.top);
      else setView((v) => ({ ...v, x: v.x - e.deltaX, y: v.y - e.deltaY }));
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [zoomAt]);

  const onDown = (e: RMouseEvent) => {
    if (e.button !== 0 && e.button !== 1) return;
    drag.current = { x: e.clientX, y: e.clientY, vx: view.x, vy: view.y, moved: false };
  };
  const onMove = (e: RMouseEvent) => {
    const d = drag.current;
    if (!d) return;
    if (Math.abs(e.clientX - d.x) + Math.abs(e.clientY - d.y) > 3) d.moved = true;
    if (d.moved) setView((v) => ({ ...v, x: d.vx + e.clientX - d.x, y: d.vy + e.clientY - d.y }));
  };
  const onUp = (e: RMouseEvent) => {
    const d = drag.current;
    drag.current = null;
    if (d && !d.moved && (e.target as HTMLElement).closest("[data-hit]") === null) p.select(null);
  };

  const areas = useMemo(() => {
    const known = new Set(design.areas.map((a) => a.id));
    const cols = design.areas.map((a) => ({
      id: a.id,
      label: a.name,
      kind: areaKindLabel(a.kind),
      objects: design.objects.filter((o) => o.placement.kind === "area" && o.placement.areaId === a.id),
    }));
    const orphans = design.objects.filter((o) => o.placement.kind === "area" && !known.has(o.placement.areaId));
    if (orphans.length) cols.push({ id: "_none", label: "Unassigned", kind: "", objects: orphans });
    return cols;
  }, [design]);

  const connected = useMemo(() => new Set(design.connections.flatMap((c) => [key(c.from), key(c.to)])), [design.connections]);
  const commentCount = useMemo(() => {
    const m = new Map<string, number>();
    for (const c of design.comments) if (!c.resolved && c.target.kind === "object") m.set(c.target.objectId, (m.get(c.target.objectId) ?? 0) + 1);
    return m;
  }, [design.comments]);

  const cardProps = { design, lookup, connected, selection, readOnly, picking: p.picking, actions: p as CanvasActions, issueIds: p.issueIds, commentCount };

  return (
    <div ref={viewport} className="canvas" style={{ position: "absolute", inset: 0 }} onMouseDown={onDown} onMouseMove={onMove} onMouseUp={onUp} onMouseLeave={() => (drag.current = null)}>
      <div ref={content} className="canvas-content" style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.z})` }}>
        {areas.map((a) => (
          <div key={a.id} className="area">
            <span className="area-label">
              <Icon name="area" size={11} />
              {a.label}
              {a.kind && a.kind.toLowerCase() !== a.label.toLowerCase() ? <span className="faint">· {a.kind}</span> : null}
            </span>
            {a.objects.map((o) => (
              <ObjectCard key={o.id} object={o} {...cardProps} />
            ))}
            {a.objects.length === 0 && <div className="faint" style={{ fontSize: 11, padding: "8px 4px" }}>No objects surveyed here.</div>}
            {!readOnly && a.id !== "_none" && (
              <button className="dashed-btn add-object" data-hit onMouseDown={(e) => e.stopPropagation()} onClick={(e) => (e.stopPropagation(), p.addObject(a.id, at(e)))}>
                + Add object
              </button>
            )}
          </div>
        ))}
        {design.racks.map((r) => (
          <RackView key={r.id} rack={r} {...cardProps} />
        ))}
        <Cables design={design} lookup={lookup} points={points} size={size} selection={selection} onSelect={p.select} />
      </div>
    </div>
  );
}

interface CardProps {
  design: RoomDesign;
  lookup: (id: string) => Product | undefined;
  connected: Set<string>;
  selection: Selection;
  readOnly: boolean;
  picking: PortRef | null;
  actions: CanvasActions;
  issueIds: Set<string>;
  commentCount: Map<string, number>;
}

function PortRow({ object, port, side, c }: { object: DeviceObject; port: Port; side: "l" | "r"; c: CardProps }) {
  const ref = { objectId: object.id, portId: port.id };
  const k = key(ref);
  const on = c.connected.has(k);
  const picking = c.picking?.objectId === object.id && c.picking.portId === port.id;
  const dot = <span className={`dot ${on ? "on" : ""}`} data-ports={k} data-side={side} />;
  return (
    <div
      className={`port ${side === "r" ? "out" : ""} ${picking ? "picking" : ""}`}
      data-hit
      title={`${port.name} · ${port.signal}${on ? "" : " · open"}`}
      onMouseDown={(e) => e.stopPropagation()}
      onClick={(e) => {
        e.stopPropagation();
        c.actions.portClick(ref, at(e));
      }}
    >
      {side === "l" ? dot : null}
      <span className="ellipsis">{port.name}</span>
      {side === "r" ? dot : null}
    </div>
  );
}

function Ports({ object, c, compact }: { object: DeviceObject; c: CardProps; compact?: boolean }) {
  const ins = object.ports.filter((p) => p.direction !== "out");
  const outs = object.ports.filter((p) => p.direction === "out");
  if (compact) {
    const inKeys = ins.map((p) => key({ objectId: object.id, portId: p.id })).join("|");
    const outKeys = outs.map((p) => key({ objectId: object.id, portId: p.id })).join("|");
    const anyIn = ins.some((p) => c.connected.has(key({ objectId: object.id, portId: p.id })));
    const anyOut = outs.some((p) => c.connected.has(key({ objectId: object.id, portId: p.id })));
    return (
      <div className="row mono" style={{ fontSize: 10.5, background: "var(--subtle)", borderRadius: 5, padding: "2px 6px" }}>
        <span className={`dot ${anyIn ? "on" : ""}`} data-ports={inKeys || undefined} data-side="l" />
        IN · {ins.length}
        <span className="grow" />
        {outs.length} · OUT
        <span className={`dot ${anyOut ? "on" : ""}`} data-ports={outKeys || undefined} data-side="r" />
      </div>
    );
  }
  const rows = Math.max(ins.length, outs.length);
  return (
    <>
      <div className="ports">
        <div className="colhead">IN</div>
        <div className="colhead out">OUT</div>
        {Array.from({ length: rows }, (_, i) => (
          <PortCells key={i} object={object} a={ins[i]} b={outs[i]} c={c} />
        ))}
      </div>
      {!c.readOnly && (
        <div className="port-add" onMouseDown={(e) => e.stopPropagation()}>
          <button className="plus" data-hit title="Add input port" onClick={(e) => (e.stopPropagation(), c.actions.addPort(object.id, "in", at(e)))}>
            +
          </button>
          <button className="plus" data-hit title="Add output port" onClick={(e) => (e.stopPropagation(), c.actions.addPort(object.id, "out", at(e)))}>
            +
          </button>
        </div>
      )}
    </>
  );
}

function PortCells({ object, a, b, c }: { object: DeviceObject; a?: Port; b?: Port; c: CardProps }) {
  return (
    <>
      {a ? <PortRow object={object} port={a} side="l" c={c} /> : <span />}
      {b ? <PortRow object={object} port={b} side="r" c={c} /> : <span />}
    </>
  );
}

function ProductBlock({ object, c }: { object: DeviceObject; c: CardProps }) {
  const product = object.productId ? c.lookup(object.productId) : undefined;
  if (product)
    return (
      <div className="card-product">
        <Logo brand={product.brand} />
        <div style={{ minWidth: 0 }}>
          <div className="model ellipsis">{product.sku}</div>
          <div className="desc ellipsis">
            {product.brand} · {product.name}
          </div>
        </div>
      </div>
    );
  return (
    <div className="add-product">
      {c.readOnly ? (
        <span className="faint" style={{ fontSize: 11 }}>
          No product yet
        </span>
      ) : (
        <button className="dashed-btn" data-hit onMouseDown={(e) => e.stopPropagation()} onClick={(e) => (e.stopPropagation(), c.actions.addProduct(object.id, at(e)))}>
          + Add product
        </button>
      )}
    </div>
  );
}

function ObjectCard({ object, ...c }: { object: DeviceObject } & CardProps) {
  const sel = c.selection?.kind === "object" && c.selection.id === object.id;
  const comments = c.commentCount.get(object.id) ?? 0;
  return (
    <div
      className={`card ${sel ? "sel" : ""} ${c.issueIds.has(object.id) && !sel ? "issue" : ""}`}
      data-id={object.id}
      data-hit
      onClick={(e) => {
        e.stopPropagation();
        c.actions.select({ kind: "object", id: object.id });
      }}
    >
      <div className="card-head">
        <TypeBadge objectType={object.objectType} />
        <span className="ellipsis">{object.name}</span>
        {comments > 0 && (
          <span className="chip warn" title={`${comments} open comment${comments > 1 ? "s" : ""}`}>
            <Icon name="comment" size={10} /> {comments}
          </span>
        )}
        <span className="ref">{object.ref}</span>
      </div>
      <ProductBlock object={object} c={c} />
      <Ports object={object} c={c} />
    </div>
  );
}

function RackView({ rack, ...c }: { rack: Rack } & CardProps) {
  const usage = rackUsage(c.design, rack.id, c.lookup);
  const runs = freeRuns(c.design, rack.id, c.lookup);
  const product = rack.productId ? c.lookup(rack.productId) : undefined;
  const sel = c.selection?.kind === "rack" && c.selection.id === rack.id;
  const rows: ReactNode[] = [];
  let u = rack.sizeU;
  while (u >= 1) {
    const slot = usage.slots.find((s) => s.u === u)!;
    if (slot.objectId) {
      const obj = c.design.objects.find((o) => o.id === slot.objectId)!;
      const prod = obj.productId ? c.lookup(obj.productId) : undefined;
      const h = Math.min(prod?.rackUnits ?? 1, u);
      const devSel = c.selection?.kind === "object" && c.selection.id === obj.id;
      rows.push(
        <div key={u} className="u-row" style={{ minHeight: 28 * h }}>
          {Array.from({ length: h }, (_, i) => (
            <span key={i} className="u-num" style={{ top: 2 + i * 28 }}>
              {u - i}
            </span>
          ))}
          <div
            className={`rack-dev ${devSel ? "sel" : ""}`}
            data-id={obj.id}
            data-hit
            onClick={(e) => {
              e.stopPropagation();
              c.actions.select({ kind: "object", id: obj.id });
            }}
          >
            <div className="name">
              <span className="ellipsis">{obj.name}</span>
              <span className="ref">{obj.ref}</span>
            </div>
            {prod ? (
              <div className="model ellipsis">
                {prod.brand} {prod.model}
              </div>
            ) : (
              <div style={{ margin: "2px 0 4px" }}>
                {c.readOnly ? (
                  <span className="faint" style={{ fontSize: 11 }}>No product yet</span>
                ) : (
                  <button className="dashed-btn" data-hit onMouseDown={(e) => e.stopPropagation()} onClick={(e) => (e.stopPropagation(), c.actions.addProduct(obj.id, at(e)))}>
                    + Add product
                  </button>
                )}
              </div>
            )}
            {devSel ? <Ports object={obj} c={c} /> : <Ports object={obj} c={c} compact />}
          </div>
        </div>,
      );
      u -= h;
    } else {
      const run = runs.find((r) => r.topU === u);
      const size = run?.size ?? 1;
      const top = u; // `u` keeps changing in this loop; the click handler needs this row's value
      rows.push(
        <div key={u} className="u-row" style={{ minHeight: 28 * size }}>
          {Array.from({ length: size }, (_, i) => (
            <span key={i} className="u-num" style={{ top: 2 + i * 28 }}>
              {u - i}
            </span>
          ))}
          {c.readOnly ? (
            <span className="faint" style={{ fontSize: 11 }}>{size}U free</span>
          ) : (
            <button className="free-chip" data-hit onMouseDown={(e) => e.stopPropagation()} onClick={(e) => (e.stopPropagation(), c.actions.freeSlot(rack.id, top, at(e)))}>
              {size}U free +
            </button>
          )}
        </div>,
      );
      u -= size;
    }
  }
  return (
    <div className={`rack ${sel ? "sel" : ""}`} data-id={rack.id} data-hit onClick={(e) => (e.stopPropagation(), c.actions.select({ kind: "rack", id: rack.id }))}>
      <div className="rack-head">
        <div className="rack-title">
          <Icon name="rack" size={14} />
          {rack.ref} · {rack.name}
          <span className="size">{rack.sizeU}U</span>
        </div>
        <div className="mono muted" style={{ fontSize: 11, marginTop: 3 }}>
          {product ? `${product.brand} ${product.model}` : "No rack product"}
        </div>
        <div className="row" style={{ fontSize: 11, marginTop: 6 }}>
          <span>{usage.usedU}U used</span>
          <span className="grow" />
          <span className="muted">{usage.freeU}U free</span>
        </div>
        <div className="usage">
          {usage.slots
            .slice()
            .reverse()
            .map((s) => (
              <i key={s.u} className={s.objectId ? "used" : ""} />
            ))}
        </div>
      </div>
      <div className="rack-body">{rows}</div>
    </div>
  );
}

function Cables({
  design,
  lookup,
  points,
  size,
  selection,
  onSelect,
}: {
  design: RoomDesign;
  lookup: (id: string) => Product | undefined;
  points: Record<string, Point>;
  size: { w: number; h: number };
  selection: Selection;
  onSelect: (s: Selection) => void;
}) {
  const routes = design.connections.flatMap((c, i) => {
    const a = points[key(c.from)];
    const b = points[key(c.to)];
    if (!a || !b) return [];
    const sa = a.side === "r" ? 1 : -1;
    const sb = b.side === "r" ? 1 : -1;
    const stub = 14 + (i % 6) * 4;
    let d: string;
    let label: { x: number; y: number };
    if (sa === 1 && sb === -1 && b.x - a.x > 2 * stub) {
      const mx = (a.x + b.x) / 2 + ((i % 5) - 2) * 6;
      d = `M${a.x},${a.y} H${mx} V${b.y} H${b.x}`;
      label = { x: mx, y: (a.y + b.y) / 2 };
    } else if (sa === -1 && sb === 1 && a.x - b.x > 2 * stub) {
      const mx = (a.x + b.x) / 2 + ((i % 5) - 2) * 6;
      d = `M${a.x},${a.y} H${mx} V${b.y} H${b.x}`;
      label = { x: mx, y: (a.y + b.y) / 2 };
    } else {
      // Route underneath everything, in its own lane.
      const yc = size.h - 20 + (i % 8) * 7;
      const ax = a.x + sa * stub;
      const bx = b.x + sb * stub;
      d = `M${a.x},${a.y} H${ax} V${yc} H${bx} V${b.y} H${b.x}`;
      label = { x: (ax + bx) / 2, y: yc };
    }
    const text = c.cable.productId ? cableLabel(design, c.id, lookup) + (c.cable.lengthM ? ` ${c.cable.lengthM}` : "") : "no cable";
    return [{ c, d, label, text }];
  });
  return (
    <svg className="cables" width={size.w} height={size.h + 80}>
      {routes.map(({ c, d, label, text }) => {
        const sel = selection?.kind === "connection" && selection.id === c.id;
        const select = (e: RMouseEvent) => {
          e.stopPropagation();
          onSelect({ kind: "connection", id: c.id });
        };
        const w = text.length * 5.3 + 10;
        return (
          <g key={c.id} data-hit onMouseDown={(e) => e.stopPropagation()} onClick={select} style={{ pointerEvents: "auto", cursor: "pointer" }}>
            <path d={d} className="hit" />
            <path d={d} className={`${sel ? "sel" : ""} ${c.cable.productId ? "" : "nocable"}`} />
            <rect className="cable-label-bg" x={label.x - w / 2} y={label.y - 6} width={w} height={12} rx={6} style={sel ? { stroke: "var(--select)" } : undefined} />
            <text className="cable-label" x={label.x} y={label.y + 3} textAnchor="middle">
              {text.toUpperCase()}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

/** Ports of an object that have a connection, for the properties panel. */
export function portConnections(design: RoomDesign, object: DeviceObject) {
  return object.ports.map((port) => ({ port, connections: connectionsAt(design, { objectId: object.id, portId: port.id }) }));
}
