import { CATEGORY_LABEL, PRICE_STALE_DAYS, formatMoney, libraryDuplicates, priceAge, priceAgeText, type Product } from "@signal/core";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ContextMenu, type MenuItem } from "../ui/ContextMenu";
import { MergeLibraryDialog } from "./MergeLibraryDialog";
import { api } from "../api";
import { featureLockedText, usePlanIncludes } from "../billing/plan";
import { linkProps, navigate } from "../router";
import { useSession } from "../session";
import { useRiggCatalog } from "../ui/catalogFacts";
import { confirmDialog } from "../ui/Dialog";
import { Icon } from "../ui/Icon";
import { Logo } from "../ui/Logo";
import { toast } from "../ui/Toast";
import { PriceListImport } from "./PriceListImport";

type Filter = "all" | "stale" | "duplicates" | "discontinued";
const itemTitle = (p: Product) => (p.brand || p.model ? `${p.brand} ${p.model}`.trim() : p.name);

const priceText = (p: Product) => (p.unitPrice.amount ? `${formatMoney(p.unitPrice)}${p.priceUnit === "meter" ? " / m" : ""}` : "No price");

/**
 * The team's library as a list: every device, rack and cable the team saved
 * or imported from a supplier price list, with when each price was last
 * confirmed and where it came from. Prices older than the
 * team allows (Team > Settings > Pricing) are flagged so the team knows to ask their supplier for a fresh list.
 */
export function LibraryView() {
  const session = useSession();
  const viewerSeat = session?.seat === "viewer";
  const isAdmin = !!session && session.role !== "member";
  const riggCatalog = useRiggCatalog();
  // Items an admin keeps out of the Rigg catalog; null while the team doesn't share (or to members).
  const [keptOut, setKeptOut] = useState<Set<string> | null>(null);
  const [items, setItems] = useState<Product[] | null>(null);
  const [staleDays, setStaleDays] = useState(PRICE_STALE_DAYS);
  const [failed, setFailed] = useState(false);
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [menu, setMenu] = useState<{ at: { x: number; y: number }; item: Product } | null>(null);
  const [merging, setMerging] = useState<Product[] | null>(null);
  const [importing, setImporting] = useState(false);
  // Importing supplier price lists is on paid plans: on Free the button says so and offers the plans.
  const canImport = usePlanIncludes("priceListImport");
  // The team's age for old prices comes with the items, so none flash as old first.
  const load = useCallback(
    () =>
      Promise.all([api.library(), api.team().then((t) => t.settings?.priceStaleDays, () => undefined)]).then(
        ([list, days]) => {
          setStaleDays(days ?? PRICE_STALE_DAYS);
          setItems(list);
        },
        () => setFailed(true),
      ),
    [],
  );
  useEffect(() => void load(), [load]);
  useEffect(() => {
    if (isAdmin && riggCatalog) api.catalogSharing().then((s) => setKeptOut(s.sharing ? new Set(s.privateIds) : null), () => undefined);
  }, [isAdmin, riggCatalog]);
  const setKeepOut = (p: Product, out: boolean) =>
    api.setLibraryItemPrivate(p.id, out).then(
      () => {
        setKeptOut((cur) => cur && new Set(out ? [...cur, p.id] : [...cur].filter((id) => id !== p.id)));
        toast(out ? `${itemTitle(p)} is out of the Rigg catalog` : `${itemTitle(p)} can be in the Rigg catalog`);
      },
      () => toast("Couldn't save that. Check the connection and try again."),
    );

  const now = useMemo(() => new Date(), [items]); // eslint-disable-line react-hooks/exhaustive-deps
  const stale = useMemo(() => (items ?? []).filter((p) => priceAge(p, now, staleDays)?.stale), [items, now, staleDays]);
  const discontinued = useMemo(() => (items ?? []).filter((p) => p.discontinued), [items]);
  // The same product saved more than once (by brand and model, or SKU): core libraryTidy.ts.
  const dupGroups = useMemo(() => libraryDuplicates(items ?? []), [items]);
  const groupOf = useMemo(() => new Map(dupGroups.flatMap((g, i) => g.map((p) => [p.id, i] as const))), [dupGroups]);
  const shown = useMemo(() => {
    const words = q.trim().toLowerCase();
    const pool = filter === "stale" ? stale : filter === "discontinued" ? discontinued : filter === "duplicates" ? dupGroups.flat() : (items ?? []);
    const byName = (a: Product, b: Product) => a.brand.localeCompare(b.brand) || a.model.localeCompare(b.model) || a.name.localeCompare(b.name);
    return pool
      .filter((p) => !words || `${p.brand} ${p.model} ${p.name} ${p.sku} ${p.priceSource ?? ""}`.toLowerCase().includes(words))
      .sort((a, b) => (filter === "duplicates" ? groupOf.get(a.id)! - groupOf.get(b.id)! : 0) || byName(a, b));
  }, [items, stale, discontinued, dupGroups, groupOf, filter, q]);
  // A filter whose items are all gone goes back to everything.
  useEffect(() => {
    if ((filter === "stale" && !stale.length) || (filter === "discontinued" && !discontinued.length) || (filter === "duplicates" && !dupGroups.length)) setFilter("all");
  }, [filter, stale.length, discontinued.length, dupGroups.length]);

  const setDiscontinued = (p: Product, on: boolean) => {
    const next: Product = { ...p, discontinued: on || undefined };
    setItems((cur) => cur?.map((x) => (x.id === p.id ? next : x)) ?? null);
    api.saveLibraryItem(next).then(
      (saved) => setItems((cur) => cur?.map((x) => (x.id === saved.id ? saved : x)) ?? null),
      () => {
        setItems((cur) => cur?.map((x) => (x.id === p.id ? p : x)) ?? null);
        toast("Couldn't save that. Check the connection and try again.");
      },
    );
  };
  const menuItems = (p: Product): MenuItem[] => {
    const group = groupOf.has(p.id) ? dupGroups[groupOf.get(p.id)!]! : null;
    return [
      p.discontinued ? { label: "Mark as current", onSelect: () => setDiscontinued(p, false) } : { label: "Mark discontinued", icon: "discontinued", onSelect: () => setDiscontinued(p, true) },
      { label: group ? `Merge with ${group.length - 1} duplicate${group.length === 2 ? "" : "s"}…` : "Merge with…", icon: "join", disabled: !group && (items?.length ?? 0) < 2, onSelect: () => setMerging(group ?? [p]) },
      ...(keptOut && p.brand && p.model
        ? [keptOut.has(p.id) ? { label: "Share with the Rigg catalog", icon: "share" as const, onSelect: () => void setKeepOut(p, false) } : { label: "Keep out of the Rigg catalog", icon: "lock" as const, onSelect: () => void setKeepOut(p, true) }]
        : []),
      "separator",
      { label: "Remove from the library", icon: "trash", danger: true, onSelect: () => void remove(p) },
    ];
  };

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
  const catalogLink = riggCatalog && (
    <a className="btn" {...linkProps("/library/rigg-catalog")}>
      <Icon name="search" size="sm" />
      Rigg catalog
    </a>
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
        <div className="row">
          {catalogLink}
          {importButton}
        </div>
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
          <button type="button" className={`filter-chip ${filter === "stale" ? "on" : ""}`} aria-pressed={filter === "stale"} onClick={() => setFilter((f) => (f === "stale" ? "all" : "stale"))} title={`Prices last confirmed more than ${staleDays} day${staleDays === 1 ? "" : "s"} ago`}>
            <Icon name="alert" size="xs" />
            {stale.length} old price{stale.length === 1 ? "" : "s"}
          </button>
        )}
        {dupGroups.length > 0 && (
          <button
            type="button"
            className={`filter-chip ${filter === "duplicates" ? "on" : ""}`}
            aria-pressed={filter === "duplicates"}
            onClick={() => setFilter((f) => (f === "duplicates" ? "all" : "duplicates"))}
            title="Items with the same brand and model, or the same SKU. Merge each set into one."
          >
            <Icon name="join" size="xs" />
            {dupGroups.length} possible duplicate{dupGroups.length === 1 ? "" : "s"}
          </button>
        )}
        {discontinued.length > 0 && (
          <button type="button" className={`filter-chip plain ${filter === "discontinued" ? "on" : ""}`} aria-pressed={filter === "discontinued"} onClick={() => setFilter((f) => (f === "discontinued" ? "all" : "discontinued"))}>
            <Icon name="discontinued" size="xs" />
            {discontinued.length} discontinued
          </button>
        )}
        <span className="grow faint text-caption">
          {shown.length === items.length ? `${items.length} item${items.length === 1 ? "" : "s"}` : `${shown.length} of ${items.length}`}
        </span>
        {catalogLink}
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
            {shown.map((p, i) => {
              const age = priceAge(p, now, staleDays);
              const group = filter === "duplicates" ? groupOf.get(p.id)! : -1;
              const firstOfGroup = group >= 0 && (i === 0 || groupOf.get(shown[i - 1]!.id) !== group);
              return (
                <tr key={p.id} className={`${p.discontinued ? "lib-discontinued" : ""} ${firstOfGroup && i > 0 ? "lib-group-start" : ""}`}>
                  <td>
                    <div className="lib-item">
                      <Logo brand={p.brand} name={p.name} size="md" />
                      <div>
                        <div className="lib-model ellipsis">
                          {itemTitle(p)}
                          {p.discontinued && (
                            <span className="lib-tag">
                              <Icon name="discontinued" size="2xs" />
                              Discontinued
                            </span>
                          )}
                        </div>
                        {(p.brand || p.model) && p.name !== `${p.brand} ${p.model}`.trim() && <div className="faint text-caption ellipsis">{p.name}</div>}
                      </div>
                    </div>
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
                      {firstOfGroup && (
                        <button type="button" className="btn small" title="Merge these into one item" onClick={() => setMerging(dupGroups[group]!)}>
                          Merge {dupGroups[group]!.length}
                        </button>
                      )}
                      <button
                        type="button"
                        className="icon-btn"
                        title="More"
                        aria-label={`More for ${itemTitle(p)}`}
                        aria-haspopup="menu"
                        onClick={(e) => {
                          const r = e.currentTarget.getBoundingClientRect();
                          setMenu({ at: { x: r.left, y: r.bottom }, item: p });
                        }}
                      >
                        <Icon name="more" size="sm" />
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
      {menu && <ContextMenu at={menu.at} items={menuItems(menu.item)} label={itemTitle(menu.item)} onClose={() => setMenu(null)} />}
      {merging && (
        <MergeLibraryDialog
          items={merging}
          library={items}
          onClose={() => setMerging(null)}
          onMerged={(kept, removed) => {
            setMerging(null);
            setItems((cur) => cur?.filter((x) => !removed.includes(x.id)).map((x) => (x.id === kept.id ? kept : x)) ?? null);
            toast(`Merged into ${itemTitle(kept)}`);
          }}
        />
      )}
    </div>
  );
}
