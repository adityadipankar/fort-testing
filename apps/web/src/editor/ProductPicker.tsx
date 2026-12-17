import { formatMoney, getObjectType, productsFor, type DeviceObject, type Product } from "@signal/core";
import { useMemo, useState } from "react";
import { Icon } from "../ui/Icon";
import { Logo } from "../ui/Logo";
import { Popover, type Anchor } from "../ui/Popover";

/** "Add product" dropdown: products matching the object's type first, then the rest. */
export function ProductPicker({
  object,
  catalog,
  anchor,
  onPick,
  onClose,
}: {
  object: DeviceObject;
  catalog: Product[];
  anchor: Anchor;
  onPick: (p: Product) => void;
  onClose: () => void;
}) {
  const [q, setQ] = useState("");
  const { matches, others } = useMemo(() => {
    const { matches, others } = productsFor(catalog, object.objectType);
    const f = (p: Product) => !q || `${p.brand} ${p.model} ${p.name} ${p.sku}`.toLowerCase().includes(q.toLowerCase());
    return { matches: matches.filter(f), others: others.filter(f) };
  }, [catalog, object.objectType, q]);
  const typeLabel = getObjectType(object.objectType)?.label ?? object.name;
  const row = (p: Product) => (
    <button key={p.id} className={`popover-item ${p.id === object.productId ? "active" : ""}`} onClick={() => onPick(p)}>
      <Logo brand={p.brand} size={30} />
      <span className="grow" style={{ minWidth: 0 }}>
        <div className="mono" style={{ fontWeight: 600 }}>{p.sku}</div>
        <div className="muted ellipsis" style={{ fontSize: 12 }}>
          {p.brand} · {p.name}
        </div>
      </span>
      <span className="mono">{formatMoney(p.unitPrice).replace(/\.00$/, "")}</span>
    </button>
  );
  return (
    <Popover anchor={anchor} onClose={onClose}>
      <div className="popover-head">
        <div className="eyebrow">{object.productId ? "Change product" : "Add product"}</div>
        <div className="title">
          {object.ref} · <span style={{ fontFamily: "inherit" }}>{object.name}</span>
        </div>
        <div className="row" style={{ marginTop: 10, position: "relative" }}>
          <span style={{ position: "absolute", left: 10, top: 8, color: "var(--faint)" }}>
            <Icon name="search" />
          </span>
          <input autoFocus className="input" style={{ paddingLeft: 32 }} placeholder="Search products, brands, models…" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
      </div>
      <div className="popover-list">
        {matches.length > 0 && (
          <div className="popover-group">
            <span>{others.length ? `Matches · ${typeLabel}` : "Products"}</span>
            <span>{matches.length}</span>
          </div>
        )}
        {matches.map(row)}
        {others.length > 0 && (
          <div className="popover-group">
            <span>Other products</span>
            <span>{others.length}</span>
          </div>
        )}
        {others.map(row)}
        {matches.length + others.length === 0 && <div className="empty">No products match “{q}”.</div>}
      </div>
      <div className="popover-foot">
        <span>{matches.length + others.length} products</span>
        <span>
          <kbd>esc</kbd> to close
        </span>
      </div>
    </Popover>
  );
}
