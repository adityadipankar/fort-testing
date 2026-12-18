import { formatMoney, getObjectType, productsFor, type DeviceObject, type Product } from "@signal/core";
import { useMemo, useState } from "react";
import { FilterChip } from "../ui/FilterChip";
import { Icon } from "../ui/Icon";
import { Logo } from "../ui/Logo";
import { Popover, type Anchor } from "../ui/Popover";

/** Price bands for the Budget filter, in minor units. */
const BUDGETS = [
  { key: "lt500", label: "Under $500", test: (a: number) => a < 50_000 },
  { key: "500-2k", label: "$500 – $2,000", test: (a: number) => a >= 50_000 && a <= 200_000 },
  { key: "gt2k", label: "Over $2,000", test: (a: number) => a > 200_000 },
] as const;

const humanize = (s: string) => (s.charAt(0).toUpperCase() + s.slice(1)).replace(/[-_]/g, " ");

/**
 * "Add product" dropdown (Figma "Dropdown - Add Product", 8472:19616):
 * products matching the object's type first, then the rest, with search and
 * Category / Brand / Budget filter chips. Rows are Figma "Product Row"
 * (8472:19493); the current product carries the Match=On tint.
 */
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
  const [category, setCategory] = useState("");
  const [brand, setBrand] = useState("");
  const [budget, setBudget] = useState("");
  const all = useMemo(() => productsFor(catalog, object.objectType), [catalog, object.objectType]);
  const pool = useMemo(() => [...all.matches, ...all.others], [all]);
  const categories = useMemo(() => [...new Set(pool.map((p) => p.category))].sort(), [pool]);
  const brands = useMemo(() => [...new Set(pool.map((p) => p.brand))].sort(), [pool]);
  const { matches, others } = useMemo(() => {
    const band = BUDGETS.find((b) => b.key === budget);
    const f = (p: Product) =>
      (!q || `${p.brand} ${p.model} ${p.name} ${p.sku}`.toLowerCase().includes(q.toLowerCase())) &&
      (!category || p.category === category) &&
      (!brand || p.brand === brand) &&
      (!band || band.test(p.unitPrice.amount));
    return { matches: all.matches.filter(f), others: all.others.filter(f) };
  }, [all, q, category, brand, budget]);
  const typeLabel = getObjectType(object.objectType)?.label ?? object.name;
  const row = (p: Product) => (
    <button key={p.id} className={`popover-item product-row ${p.id === object.productId ? "active" : ""}`} onClick={() => onPick(p)}>
      <Logo brand={p.brand} size="row" />
      <span className="grow">
        <div className="model ellipsis">{p.sku}</div>
        <div className="sub ellipsis">
          {p.brand} · {p.name}
        </div>
      </span>
      <span className="price">{formatMoney(p.unitPrice).replace(/\.00$/, "")}</span>
    </button>
  );
  const group = (label: string, n: number) => (
    <div className="popover-group">
      <span>{label}</span>
      <span className="count">{n}</span>
    </div>
  );
  return (
    <Popover anchor={anchor} onClose={onClose}>
      <div className="popover-head">
        <div className="eyebrow">{object.productId ? "Change product" : "Add product"}</div>
        <div className="title">
          {object.ref} · <span className="name">{object.name}</span>
        </div>
      </div>
      <div className="popover-tools">
        <div className="search">
          <span className="search-icon">
            <Icon name="search" />
          </span>
          <input autoFocus className="input" placeholder="Search products, brands, models…" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <div className="filters">
          {categories.length > 1 && (
            <FilterChip label="Category" value={category} onChange={setCategory} options={categories.map((c) => ({ value: c, label: humanize(c) }))} />
          )}
          <FilterChip label="Brand" value={brand} onChange={setBrand} options={brands.map((b) => ({ value: b, label: b }))} />
          <FilterChip label="Budget" value={budget} onChange={setBudget} options={BUDGETS.map((b) => ({ value: b.key, label: b.label }))} />
        </div>
      </div>
      <div className="popover-list">
        {matches.length > 0 && group(others.length ? `Matches · ${typeLabel}` : "Products", matches.length)}
        {matches.map(row)}
        {others.length > 0 && group("Other products", others.length)}
        {others.map(row)}
        {matches.length + others.length === 0 && <div className="empty">No products match these filters.</div>}
      </div>
      <div className="popover-foot">
        <span>
          {matches.length + others.length} product{matches.length + others.length === 1 ? "" : "s"}
        </span>
        <span>
          <kbd>esc</kbd> to close
        </span>
      </div>
    </Popover>
  );
}
