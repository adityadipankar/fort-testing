import { candidatePorts, findPort, type PortRef, type Product, type RoomDesign } from "@signal/core";
import { useMemo, useState } from "react";
import { Icon } from "../ui/Icon";
import { Popover, type Anchor } from "../ui/Popover";

const SIGNAL_LABEL: Record<string, string> = { analog_audio: "AUDIO", poe: "POE", hdbaset: "HDBASET" };

/** "Add connection" dropdown: open ports that fit, grouped by area or rack, compatible signals marked. */
export function PortPicker({
  design,
  from,
  lookup,
  anchor,
  onPick,
  onClose,
}: {
  design: RoomDesign;
  from: PortRef;
  lookup: (id: string) => Product | undefined;
  anchor: Anchor;
  onPick: (to: PortRef) => void;
  onClose: () => void;
}) {
  const [q, setQ] = useState("");
  const start = findPort(design, from);
  const groups = useMemo(() => {
    const all = candidatePorts(design, from).filter((c) => {
      if (!q) return true;
      const p = c.object.productId ? lookup(c.object.productId) : undefined;
      return `${c.object.ref} ${c.object.name} ${c.port.name} ${c.port.signal} ${p?.brand ?? ""} ${p?.model ?? ""}`.toLowerCase().includes(q.toLowerCase());
    });
    const map = new Map<string, typeof all>();
    for (const c of all) map.set(c.group, [...(map.get(c.group) ?? []), c]);
    return [...map.entries()];
  }, [design, from, q, lookup]);
  const total = groups.reduce((s, [, l]) => s + l.length, 0);
  if (!start) return null;
  return (
    <Popover anchor={anchor} onClose={onClose}>
      <div className="popover-head">
        <div className="eyebrow">Add connection</div>
        <div className="title row" style={{ gap: 6 }}>
          {start.object.ref} · {start.port.name} <span className="chip">{(SIGNAL_LABEL[start.port.signal] ?? start.port.signal).toUpperCase()}</span>
        </div>
        <div className="row" style={{ marginTop: 10, position: "relative" }}>
          <span style={{ position: "absolute", left: 10, top: 8, color: "var(--faint)" }}>
            <Icon name="search" />
          </span>
          <input autoFocus className="input" style={{ paddingLeft: 32 }} placeholder="Search ports, objects, brands…" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
      </div>
      <div className="popover-list">
        {groups.map(([group, list]) => (
          <div key={group}>
            <div className="popover-group">
              <span>{group}</span>
              <span>{list.length}</span>
            </div>
            {list.map((c) => {
              const p = c.object.productId ? lookup(c.object.productId) : undefined;
              return (
                <button key={c.ref.objectId + c.ref.portId} className="popover-item" onClick={() => onPick(c.ref)}>
                  <span className="dot" />
                  <span className="mono" style={{ whiteSpace: "nowrap" }}>
                    {c.object.ref} · {c.port.name}
                  </span>
                  <span className="muted ellipsis grow" style={{ fontSize: 12 }}>
                    {p ? `${p.brand} ${p.model}` : c.object.name}
                  </span>
                  <span className={`chip ${c.match ? "match" : ""}`}>{(SIGNAL_LABEL[c.port.signal] ?? c.port.signal).toUpperCase()}</span>
                </button>
              );
            })}
          </div>
        ))}
        {total === 0 && <div className="empty">No open ports fit. Add a product with free ports first.</div>}
      </div>
      <div className="popover-foot">
        <span>{total} open ports</span>
        <span>
          <kbd>esc</kbd> to close
        </span>
      </div>
    </Popover>
  );
}
