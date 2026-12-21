import { CATEGORY_LABEL, PRICE_STALE_DAYS, formatMoney, priceAge, priceAgeText, type Product } from "@signal/core";
import { useCallback, useEffect, useMemo, useState } from "react";
import { api } from "../api";
import { featureLockedText, usePlanIncludes } from "../billing/plan";
import { navigate } from "../router";
import { useSession } from "../session";
import { confirmDialog } from "../ui/Dialog";
import { Icon } from "../ui/Icon";
import { toast } from "../ui/Toast";
import { PriceListImport } from "./PriceListImport";

const priceText = (p: Product) => (p.unitPrice.amount ? `${formatMoney(p.unitPrice)}${p.priceUnit === "meter" ? " / m" : ""}` : "No price");

/**
 * The team's library as a list: every device, rack and cable the team saved
 * or imported from a supplier price list, with when each price was last
 * confirmed and where it came from. Prices older than PRICE_STALE_DAYS are
 * flagged so the team knows to ask their supplier for a fresh list.
 */
export function LibraryView() {
  const viewerSeat = useSession()?.seat === "viewer";
  const [items, setItems] = useState<Product[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [q, setQ] = useState("");
  const [staleOnly, setStaleOnly] = useState(false);
  const [importing, setImporting] = useState(false);
  // Importing supplier price lists is on paid plans: on Free the button says so and offers the plans.
  const canImport = usePlanIncludes("priceListImport");
  const load = useCallback(() => api.library().then(setItems, () => setFailed(true)), []);
  useEffect(() => void load(), [load]);

  const now = useMemo(() => new Date(), [items]); // eslint-disable-line react-hooks/exhaustive-deps
  const stale = useMemo(() => (items ?? []).filter((p) => priceAge(p, now)?.stale), [items, now]);
  const shown = useMemo(() => {
    const words = q.trim().toLowerCase();
    return (staleOnly ? stale : (items ?? []))
      .filter((p) => !words || `${p.brand} ${p.model} ${p.name} ${p.sku} ${p.priceSource ?? ""}`.toLowerCase().includes(words))
      .sort((a, b) => a.brand.localeCompare(b.brand) || a.model.localeCompare(b.model) || a.name.localeCompare(b.name));
  }, [items, stale, staleOnly, q]);

  const remove = async (p: Product) => {
    const ok = await confirmDialog({ title: `Remove ${p.brand ? `${p.brand} ${p.model}` : p.name} from the library?`, body: "Flowmaps that use it keep their own copy.", action: "Remove", danger: true });
    if (!ok) return;
    api.deleteLibraryItem(p.id).then(
      () => setItems((cur) => cur?.filter((x) => x.id !== p.id) ?? null),
      () => toast("Couldn't remove it. Check the connection and try again."),
    );
  };

  if (failed) return <div className="gaps">Couldn't load the library. Refresh to try again.</div>;
  if (!items) return <div className="empty">Loading…</div>;

  const importButton = !viewerSeat && (
    <button
      type="button"
      className="btn primary"
      onClick={() => (canImport ? setImporting(true) : toast(featureLockedText("priceListImport"), { label: "See plans", run: () => navigate("/billing") }))}
    >
      <Icon name="upload" size="sm" />
      Import price list
    </button>
  );
  const dialog = importing && (
    <PriceListImport
      library={items}
      onClose={() => setImporting(false)}
      onDone={() => {
        setImporting(false);
        void load();
      }}
    />
  );

  if (!items.length)
    return (
      <div className="home-empty">
        <span className="tile lg sketch">
          <Icon name="library" />
        </span>
        <strong>Your team library is empty</strong>
        <p className="muted lib-empty-note">
          Import your suppliers' price lists (CSV or Excel) to fill it, or save devices from a flowmap. Only your team sees it, and you pick items from it when you choose a device.
        </p>
        {importButton}
        {dialog}
      </div>
    );

  return (
    <div className="lib">
      <div className="lib-tools">
        <div className="search lib-search">
          <span className="search-icon">
            <Icon name="search" />
          </span>
          <input className="input" placeholder="Search the library…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search the library" />
        </div>
        {stale.length > 0 && (
          <button type="button" className={`filter-chip ${staleOnly ? "on" : ""}`} aria-pressed={staleOnly} onClick={() => setStaleOnly((s) => !s)} title={`Prices last confirmed more than ${PRICE_STALE_DAYS} days ago`}>
            <Icon name="alert" size="xs" />
            {stale.length} old price{stale.length === 1 ? "" : "s"}
          </button>
        )}
        <span className="grow faint text-caption">
          {shown.length === items.length ? `${items.length} item${items.length === 1 ? "" : "s"}` : `${shown.length} of ${items.length}`}
        </span>
        {importButton}
      </div>
      <div className="admin-table-wrap">
        <table className="admin-table lib-table">
          <thead>
            <tr>
              <th>Item</th>
              <th>Category</th>
              <th>SKU</th>
              <th className="num">Price</th>
              <th>Price updated</th>
              <th>Source</th>
              {!viewerSeat && <th aria-label="Actions" />}
            </tr>
          </thead>
          <tbody>
            {shown.map((p) => {
              const age = priceAge(p, now);
              return (
                <tr key={p.id}>
                  <td>
                    <div className="lib-model ellipsis">{p.brand || p.model ? `${p.brand} ${p.model}`.trim() : p.name}</div>
                    {(p.brand || p.model) && p.name !== `${p.brand} ${p.model}`.trim() && <div className="faint text-caption ellipsis">{p.name}</div>}
                  </td>
                  <td className="muted">{CATEGORY_LABEL[p.category]}</td>
                  <td className="muted">{p.sku || "–"}</td>
                  <td className="num">{priceText(p)}</td>
                  <td>
                    {age ? (
                      <span className={age.stale ? "lib-stale" : "muted"} title={new Date(p.priceUpdatedAt!).toLocaleString()}>
                        {age.stale && <Icon name="alert" size="xs" />}
                        {priceAgeText(age.days)}
                      </span>
                    ) : (
                      <span className="faint">Not dated</span>
                    )}
                  </td>
                  <td className="muted ellipsis">{p.priceSource || "–"}</td>
                  {!viewerSeat && (
                    <td className="lib-actions">
                      <button type="button" className="icon-btn" title="Remove from the library" aria-label={`Remove ${p.name}`} onClick={() => void remove(p)}>
                        <Icon name="trash" size="sm" />
                      </button>
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
        {!shown.length && <div className="empty">Nothing matches.</div>}
      </div>
      {dialog}
    </div>
  );
}
