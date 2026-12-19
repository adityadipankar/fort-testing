import { candidatePorts, findPort, getObjectType, type PortRef, type Product, type RoomDesign } from "@signal/core";
import { useMemo, useState } from "react";
import { FilterChip } from "../ui/FilterChip";
import { ConnectionGlyph } from "../ui/Glyph";
import { Icon } from "../ui/Icon";
import { Popover, type Anchor } from "../ui/Popover";

const SIGNAL_LABEL: Record<string, string> = { analog_audio: "AUDIO", poe: "POE", hdbaset: "HDBASET" };
const signalLabel = (s: string) => (SIGNAL_LABEL[s] ?? s).toUpperCase();

/**
 * "Add connection" dropdown (Figma "Dropdown — Add Connection", 8278:19792):
 * open ports that fit, grouped by area or rack, with search and Type /
 * Brand / Area filter chips. Rows are Figma "Port Row" (8278:19711): open
 * glyph, full "REF · PORT" address, product, and a Signal Type Chip that
 * turns success-green when the signal is compatible with the source port.
 */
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
  const [type, setType] = useState("");
  const [brand, setBrand] = useState("");
  const [area, setArea] = useState("");
  const start = findPort(design, from);
  const candidates = useMemo(() => candidatePorts(design, from), [design, from]);
  const brandOf = (c: (typeof candidates)[number]) => (c.object.productId ? lookup(c.object.productId)?.brand : undefined);
  const types = useMemo(
    () => [...new Map(candidates.map((c) => [c.object.objectType, getObjectType(c.object.objectType)?.label ?? c.object.objectType])).entries()].sort((a, b) => a[1].localeCompare(b[1])),
    [candidates],
  );
  const brands = useMemo(
    () => [...new Set(candidates.map((c) => (c.object.productId ? lookup(c.object.productId)?.brand : undefined)).filter((b): b is string => !!b))].sort(),
    [candidates, lookup],
  );
  const areas = useMemo(() => [...new Set(candidates.map((c) => c.group))], [candidates]);
  const groups = useMemo(() => {
    const all = candidates.filter((c) => {
      const p = c.object.productId ? lookup(c.object.productId) : undefined;
      if (type && c.object.objectType !== type) return false;
      if (brand && p?.brand !== brand) return false;
      if (area && c.group !== area) return false;
      if (!q) return true;
      return `${c.object.ref} ${c.object.name} ${c.port.name} ${c.port.signal} ${p?.brand ?? ""} ${p?.model ?? ""}`.toLowerCase().includes(q.toLowerCase());
    });
    const map = new Map<string, typeof all>();
    for (const c of all) map.set(c.group, [...(map.get(c.group) ?? []), c]);
    return [...map.entries()];
  }, [candidates, q, type, brand, area, lookup]);
  const total = groups.reduce((s, [, l]) => s + l.length, 0);
  if (!start) return null;
  return (
    <Popover anchor={anchor} onClose={onClose}>
      <div className="popover-head">
        <div className="eyebrow">Add connection</div>
        <div className="title row gap-xs">
          {start.object.ref} · {start.port.name}
          <ConnectionGlyph state="open" />
        </div>
      </div>
      <div className="popover-tools">
        <div className="search">
          <span className="search-icon">
            <Icon name="search" />
          </span>
          <input autoFocus className="input" placeholder="Search ports, objects, brands…" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <div className="filters">
          <FilterChip label="Type" value={type} onChange={setType} options={types.map(([value, label]) => ({ value, label }))} />
          {brands.length > 0 && <FilterChip label="Brand" value={brand} onChange={setBrand} options={brands.map((b) => ({ value: b, label: b }))} />}
          {areas.length > 1 && <FilterChip label="Area" value={area} onChange={setArea} options={areas.map((a) => ({ value: a, label: a }))} />}
        </div>
      </div>
      <div className="popover-list">
        {groups.map(([group, list]) => (
          <div key={group}>
            <div className="popover-group">
              <span>{group}</span>
              <span className="count">{list.length}</span>
            </div>
            {list.map((c) => {
              const p = c.object.productId ? lookup(c.object.productId) : undefined;
              return (
                <button key={c.ref.objectId + c.ref.portId} className="popover-item port-row" onClick={() => onPick(c.ref)}>
                  <ConnectionGlyph state="open" />
                  <span className="addr">
                    {c.object.ref} · {c.port.name}
                  </span>
                  <span className="sub ellipsis grow">{p ? [p.brand, p.model].filter(Boolean).join(" ") || p.name : c.object.name}</span>
                  <span className={`signal-chip ${c.match ? "match" : ""}`}>{signalLabel(c.port.signal)}</span>
                </button>
              );
            })}
          </div>
        ))}
        {total === 0 && <div className="empty">{candidates.length ? "No open ports match these filters." : "No open ports fit. Add a product with free ports first."}</div>}
      </div>
      <div className="popover-foot">
        <span>
          {total} open port{total === 1 ? "" : "s"}
        </span>
        <span>
          <kbd>esc</kbd> to close
        </span>
      </div>
    </Popover>
  );
}
