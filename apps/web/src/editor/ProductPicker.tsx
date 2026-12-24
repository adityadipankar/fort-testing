import { ITEM_TYPES, catalogKey, getObjectType, priceAge, priceAgeText, productsFor, type CatalogProduct, type DeviceObject, type Product, type RoomDesign, type TeamTier } from "@signal/core";
import { useEffect, useMemo, useState } from "react";
import { api } from "../api";
import { CatalogStatusChip, factsText, factsType, useRiggCatalog } from "../ui/catalogFacts";
import { FilterChip } from "../ui/FilterChip";
import { Icon } from "../ui/Icon";
import { Logo } from "../ui/Logo";
import { Popover, type Anchor } from "../ui/Popover";
import { productPrice, productTitle } from "./ProductFields";

const humanize = (s: string) => (s.charAt(0).toUpperCase() + s.slice(1)).replace(/[-_]/g, " ");

/**
 * "Choose a device" dropdown (layout of Figma "Dropdown - Add Product",
 * 8472:19616). Rigg has no product catalog, so the list is what the team
 * owns: devices already in this flowmap, the team's private library, then
 * the built-in item types (brand-neutral, with typical ports). Types that
 * suit the object's type come first. "New device" starts a blank one. A search
 * also looks in the Rigg catalog (facts other teams shared, no prices);
 * picking one adds it to the team's library first.
 */
export function ProductPicker({
  object,
  design,
  library,
  priceStaleDays,
  tier,
  anchor,
  onPick,
  onTake,
  onOpenCatalog,
  onClose,
}: {
  object: DeviceObject;
  design: RoomDesign;
  library: Product[];
  /** The team's age for flagging old prices; missing = the default. */
  priceStaleDays?: number;
  /** Picking what the device becomes in this budget tier, rather than what's on the drawing. */
  tier?: TeamTier;
  anchor: Anchor;
  onPick: (p: Product) => void;
  /** Add a Rigg catalog product to the library and use it. */
  onTake: (catalogId: string) => Promise<void>;
  /** Open the team's catalog, on this item when one is given. Left out for people who can't change it. */
  onOpenCatalog?: (id?: string) => void;
  onClose: () => void;
}) {
  const [q, setQ] = useState("");
  // An alternative is usually the same kind of device; clearing the filter shows the rest.
  const [category, setCategory] = useState<string>((tier && design.products?.[object.productId ?? ""]?.category) || "");
  const inDesign = useMemo(() => Object.values(design.products ?? {}), [design.products]);
  const current = tier ? design.tiers?.[object.productId ?? ""]?.alternatives[tier.id]?.productId : object.productId;
  // A tier needs something other than what's on the drawing.
  const devices = (ps: Product[]) => ps.filter((p) => p.category !== "cable" && p.category !== "rack" && !(tier && p.id === object.productId));
  const ownIds = useMemo(() => new Set([...inDesign, ...library].map((p) => p.id)), [inDesign, library]);
  const types = useMemo(() => productsFor(ITEM_TYPES.filter((t) => !ownIds.has(t.id)), object.objectType), [ownIds, object.objectType]);
  const pool = useMemo(() => devices([...inDesign, ...library, ...ITEM_TYPES]), [inDesign, library]);
  const categories = useMemo(() => [...new Set(pool.map((p) => p.category))].sort(), [pool]);
  const f = (p: Product) =>
    (!q || `${p.brand} ${p.model} ${p.name} ${p.sku}`.toLowerCase().includes(q.toLowerCase())) && (!category || p.category === category);
  const libIds = new Set(library.map((p) => p.id));
  const groups: [string, Product[], "lib" | "own" | "type"][] = [
    ["In this flowmap", devices(inDesign).filter((p) => !libIds.has(p.id)).filter(f), "own"],
    // Discontinued items last: still there for repairs and matching, but not the first choice.
    ["Team catalog", devices(library).filter(f).sort((a, b) => Number(!!a.discontinued) - Number(!!b.discontinued)), "lib"],
    [types.others.length ? `Item types · ${getObjectType(object.objectType)?.label ?? object.name}` : "Item types", types.matches.filter(f), "type"],
    ["Other item types", types.others.filter(f), "type"],
  ];
  const riggCatalog = useRiggCatalog();
  const [shared, setShared] = useState<CatalogProduct[]>([]);
  const [taking, setTaking] = useState(false);
  const words = q.trim();
  useEffect(() => {
    if (!riggCatalog || words.length < 2) return setShared([]);
    let current = true;
    const t = setTimeout(() => api.searchCatalog(words, { category, limit: 20 }).then((r) => current && setShared(r.items), () => current && setShared([])), 200);
    return () => ((current = false), clearTimeout(t));
  }, [riggCatalog, words, category]);
  const held = useMemo(() => new Set([...inDesign, ...library].filter((p) => p.model).map((p) => catalogKey(p.brand, p.model))), [inDesign, library]);
  const offered = shared.filter((c) => c.facts.category !== "cable" && c.facts.category !== "rack" && !held.has(catalogKey(c.facts.brand, c.facts.model)));
  const take = (c: CatalogProduct) => {
    if (taking) return;
    setTaking(true);
    void onTake(c.id).finally(() => setTaking(false));
  };
  const total = groups.reduce((n, [, ps]) => n + ps.length, 0) + offered.length;
  const blank: Product = {
    id: "",
    sku: "",
    brand: "",
    model: "",
    name: object.name,
    category: getObjectType(object.objectType)?.categories[0] ?? "accessory",
    unitPrice: { amount: 0, currency: "USD" },
    priceUnit: "each",
    ports: [],
  };
  const oldPrice = (p: Product) => {
    const age = priceAge(p, undefined, priceStaleDays);
    return age?.stale ? priceAgeText(age.days) : null;
  };
  const row = (p: Product, kind: "lib" | "own" | "type") => (
    <div key={p.id} className={`popover-item product-row ${p.id === current ? "active" : ""}`} role="button" tabIndex={0} onClick={() => onPick(p)} onKeyDown={(e) => e.key === "Enter" && onPick(p)}>
      <Logo brand={p.brand} name={p.name} size="row" />
      <span className="grow">
        <div className="model ellipsis">{kind === "type" ? p.name : productTitle(p)}</div>
        <div className="sub ellipsis">
          {kind === "type" ? `${p.ports.length} typical port${p.ports.length === 1 ? "" : "s"}${p.rackUnits ? ` · ${p.rackUnits}U` : ""}` : `${p.name} · ${p.ports.length} ports`}
          {p.discontinued && <span className="stale"> · discontinued</span>}
          {kind === "lib" && !p.discontinued && oldPrice(p) && <span className="stale"> · price {oldPrice(p)}</span>}
        </div>
      </span>
      {kind !== "type" && <span className="price">{productPrice(p)}</span>}
      {kind === "lib" && onOpenCatalog && (
        <button type="button" className="icon-btn small" title="Edit in the catalog" aria-label={`Edit ${productTitle(p)} in the catalog`} onClick={(e) => (e.stopPropagation(), onOpenCatalog(p.id))} onKeyDown={(e) => e.stopPropagation()}>
          <Icon name="pencil" size="xs" />
        </button>
      )}
    </div>
  );
  return (
    <Popover anchor={anchor} onClose={onClose}>
      <div className="popover-head">
        <div className="eyebrow">{tier ? `${tier.name} alternative` : object.productId ? "Change device" : "Choose a device"}</div>
        <div className="title">
          {object.ref} · <span className="name">{object.name}</span>
        </div>
      </div>
      <div className="popover-tools">
        <div className="search">
          <span className="search-icon">
            <Icon name="search" />
          </span>
          <input autoFocus className="input" placeholder="Search your devices and item types…" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <div className="filters">
          <FilterChip label="Category" value={category} onChange={setCategory} options={categories.map((c) => ({ value: c, label: humanize(c) }))} />
        </div>
      </div>
      <div className="popover-list">
        <button className="popover-item product-row" onClick={() => onPick(blank)}>
          <Icon name="plus" />
          <span className="grow">
            <div className="model ellipsis">New device</div>
            <div className="sub ellipsis">Type in the brand, model, price and ports yourself</div>
          </span>
        </button>
        {groups.map(
          ([label, ps, kind]) =>
            ps.length > 0 && (
              <div key={label}>
                <div className="popover-group">
                  <span>{label}</span>
                  <span className="count">{ps.length}</span>
                </div>
                {ps.map((p) => row(p, kind))}
              </div>
            ),
        )}
        {offered.length > 0 && (
          <div>
            <div className="popover-group" title="Product facts shared by teams on Rigg, without prices">
              <span>Rigg catalog</span>
              <span className="count">{offered.length}</span>
            </div>
            {offered.map((c) => (
              <div key={c.id} className="popover-item product-row" role="button" tabIndex={0} aria-disabled={taking} title="Adds it to your team catalog without a price" onClick={() => take(c)} onKeyDown={(e) => e.key === "Enter" && take(c)}>
                <Logo brand={c.facts.brand} name={c.facts.model} size="row" />
                <span className="grow">
                  <div className="model ellipsis">
                    {c.facts.brand} {c.facts.model}
                  </div>
                  <div className="sub ellipsis">{[factsType(c.facts), factsText(c.facts)].filter(Boolean).join(" · ")}</div>
                </span>
                <CatalogStatusChip product={c} />
              </div>
            ))}
          </div>
        )}
        {total === 0 && <div className="empty">Nothing matches. Start a new device instead.</div>}
      </div>
      <div className="popover-foot">
        <span>
          {total} option{total === 1 ? "" : "s"}
        </span>
        {onOpenCatalog ? (
          <button type="button" className="btn ghost small" onClick={() => onOpenCatalog()}>
            <Icon name="library" size="xs" />
            Open catalog
          </button>
        ) : (
          <span>
            <kbd>esc</kbd> to close
          </span>
        )}
      </div>
    </Popover>
  );
}
