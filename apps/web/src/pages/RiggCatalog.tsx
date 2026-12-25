import { CATEGORY_LABEL, catalogKey, missingFacts, type CatalogProduct, type Product, type ProductCategory } from "@signal/core";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api } from "../api";
import { linkProps } from "../router";
import { useSession } from "../session";
import { CatalogCurrency, factsText, productKind } from "../ui/catalogFacts";
import { FilterChip } from "../ui/FilterChip";
import { Icon } from "../ui/Icon";
import { Logo } from "../ui/Logo";
import { toast } from "../ui/Toast";

const CATEGORIES = (Object.entries(CATEGORY_LABEL) as [ProductCategory, string][]).map(([value, label]) => ({ value, label }));

/**
 * The Rigg catalog: the products that come with Rigg (core baseCatalog.ts)
 * and, where sharing is on, the ones teams chose to share (core
 * sharedCatalog.ts). Adding one puts it in the team's own library without a
 * price; for an item the team already has, only its blanks are filled.
 */
export function RiggCatalog() {
  const viewerSeat = useSession()?.seat === "viewer";
  const [q, setQ] = useState("");
  const [category, setCategory] = useState("");
  const [items, setItems] = useState<CatalogProduct[] | null>(null);
  const [total, setTotal] = useState(0);
  const [library, setLibrary] = useState<Product[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  // Answers can come back out of order while typing: only the newest search counts.
  const asked = useRef(0);

  useEffect(() => void api.library().then(setLibrary, () => setLibrary([])), []);
  const load = useCallback(
    async (offset: number) => {
      const mine = ++asked.current;
      try {
        const r = await api.searchCatalog(q.trim(), { category, offset });
        if (mine !== asked.current) return;
        setFailed(false);
        setTotal(r.total);
        setItems((cur) => (offset ? [...(cur ?? []), ...r.items] : r.items));
      } catch {
        if (mine === asked.current) setFailed(true);
      }
    },
    [q, category],
  );
  useEffect(() => {
    const t = setTimeout(() => void load(0), q ? 200 : 0);
    return () => clearTimeout(t);
  }, [load, q]);

  const held = useMemo(() => {
    const map = new Map<string, Product>();
    for (const p of library ?? []) if (p.model && !map.has(catalogKey(p.brand, p.model))) map.set(catalogKey(p.brand, p.model), p);
    return map;
  }, [library]);

  const take = async (c: CatalogProduct) => {
    setBusy(c.id);
    try {
      const { item, added } = await api.takeFromCatalog(c.id);
      setLibrary((cur) => [...(cur ?? []).filter((p) => p.id !== item.id), item]);
      const name = `${c.facts.brand} ${c.facts.model}`;
      toast(added ? `${name} is in your team catalog. Add your price when you use it.` : `Filled in the blanks of ${name}. Nothing you entered changed.`);
    } catch {
      toast("Couldn't add it. Refresh the page and try again.");
    } finally {
      setBusy(null);
    }
  };

  const action = (c: CatalogProduct) => {
    if (!library) return null;
    const own = held.get(catalogKey(c.facts.brand, c.facts.model));
    if (own && !missingFacts(own, c.facts).length)
      return (
        <span className="faint text-caption rc-held">
          <Icon name="check" size="xs" /> In your team catalog
        </span>
      );
    return (
      <button type="button" className="btn small" disabled={busy !== null} onClick={() => void take(c)} title={own ? "Adds the details your item is missing. Nothing you entered changes." : "Adds it to your team catalog without a price"}>
        {own ? "Fill in details" : "Add to team catalog"}
      </button>
    );
  };

  return (
    <div className="lib">
      <p className="muted text-caption rc-note">
        Real products with facts from their manufacturers, without prices. Each one shows the day it was last checked. Add a product to your team catalog, then set your own price. Check the facts with the manufacturer before you order.
      </p>
      <div className="lib-tools">
        <a className="btn" {...linkProps("/library")}>
          <Icon name="back" size="sm" />
          Team catalog
        </a>
        <div className="search lib-search">
          <span className="search-icon">
            <Icon name="search" />
          </span>
          <input className="input" placeholder="Search by brand, model or type…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search the Rigg catalog" />
        </div>
        <span className="rc-filter">
          <FilterChip label="Category" value={category} onChange={setCategory} options={CATEGORIES} />
        </span>
        {items && (
          <span className="grow faint text-caption">
            {total.toLocaleString()} product{total === 1 ? "" : "s"}
          </span>
        )}
      </div>
      {failed ? (
        <div className="gaps">Couldn't load the Rigg catalog. Refresh to try again.</div>
      ) : !items ? (
        <div className="empty">Loading…</div>
      ) : !items.length ? (
        <div className="empty">Nothing matches.</div>
      ) : (
        <div className="admin-table-wrap">
          <table className="admin-table lib-table">
            <thead>
              <tr>
                <th>Product</th>
                <th>Category</th>
                <th>Details</th>
                <th>Source</th>
                <th>Checked</th>
                {!viewerSeat && <th aria-label="Actions" />}
              </tr>
            </thead>
            <tbody>
              {items.map((c) => (
                <tr key={c.id}>
                  <td>
                    <div className="lib-item">
                      <Logo brand={c.facts.brand} name={c.facts.model} size="md" />
                      <div>
                        <div className="lib-model ellipsis">
                          {c.facts.brand} {c.facts.model}
                        </div>
                        {productKind(c) && <div className="faint text-caption ellipsis">{productKind(c)}</div>}
                      </div>
                    </div>
                  </td>
                  <td className="muted">{CATEGORY_LABEL[c.facts.category ?? "accessory"]}</td>
                  <td className="muted">{factsText(c.facts) || "–"}</td>
                  <td>
                    {c.facts.source ? (
                      <a className="link-btn" href={c.facts.source.url} target="_blank" rel="noreferrer noopener">
                        {c.base ? "Manufacturer" : "Open"}
                      </a>
                    ) : (
                      <span className="faint">–</span>
                    )}
                  </td>
                  <td>
                    <CatalogCurrency product={c} />
                  </td>
                  {!viewerSeat && <td className="rc-action">{action(c)}</td>}
                </tr>
              ))}
            </tbody>
          </table>
          {items.length < total && (
            <div className="rc-more">
              <button type="button" className="btn" onClick={() => void load(items.length)}>
                Show more
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
