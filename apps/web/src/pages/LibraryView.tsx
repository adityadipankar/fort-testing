import {
  LIBRARY_FIELDS,
  Product,
  editLibrary,
  guessScreenInches,
  libraryCellText,
  libraryDuplicates,
  libraryReadiness,
  itemTiers,
  orderTier,
  suggestTierPicks,
  type LibraryCellEdit,
  type LibraryField,
  type LibraryGroup,
} from "@signal/core";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ContextMenu, type MenuItem } from "../ui/ContextMenu";
import { MergeLibraryDialog } from "./MergeLibraryDialog";
import { api, newId } from "../api";
import { featureLockedText, usePlanIncludes } from "../billing/plan";
import { DeviceTypes } from "../library/DeviceTypes";
import { LibraryGrid, type GridSection, type GridSort, type TierPlace } from "../library/LibraryGrid";
import { libraryItemPath } from "../library/libraryNews";
import { useLibrary } from "../library/useLibrary";
import { linkProps, navigate } from "../router";
import { useSession } from "../session";
import { useLengthUnit } from "../survey/unit";
import { useRiggCatalog } from "../ui/catalogFacts";
import { confirmDialog } from "../ui/Dialog";
import { Icon, type IconName } from "../ui/Icon";
import { SaveStatus } from "../ui/SaveStatus";
import { Select } from "../ui/Select";
import { toast } from "../ui/Toast";
import { PriceListImport } from "./PriceListImport";

type Filter = "all" | "picks" | "untyped" | "unpriced" | "stale" | "duplicates" | "discontinued";
const itemTitle = (p: Product) => (p.brand || p.model ? `${p.brand} ${p.model}`.trim() : p.name || "This item");
const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

const COSTS_KEY = "signal.library.costs";

/** The catalog's sections (Aditya, 2026-12-24): the items, which tiers they are in, and what each type of device is specified by. */
export type LibrarySection = "products" | "tiers" | "device-types";
const SECTIONS: { id: LibrarySection; path: string; label: string }[] = [
  { id: "products", path: "/library", label: "Products" },
  { id: "tiers", path: "/library/tiers", label: "Tiers" },
  { id: "device-types", path: "/library/device-types", label: "Device types" },
];

/** A view choice kept on this device. */
function useKept(key: string, first: boolean): [boolean, () => void] {
  const [on, setOn] = useState(() => (localStorage.getItem(key) ?? (first ? "on" : "off")) === "on");
  return [on, () => setOn((v) => (localStorage.setItem(key, v ? "off" : "on"), !v))];
}

/** What a column sorts by: numbers as numbers, everything else as its text. Blanks go last either way. */
const sortValue = (p: Product, f: LibraryField, text: (p: Product) => string): string | number | null =>
  f === "price" ? p.unitPrice.amount || null
  : f === "cost" ? p.unitCost?.amount || null
  : f === "hours" ? p.labourHours || null
  : f === "margin" || f === "quantity" ? Number(text(p)) || null
  : f === "width" ? (p.widthMm ?? null)
  : f === "depth" ? (p.depthMm ?? null)
  : f === "height" ? (p.heightMm ?? null)
  : f === "size" ? (guessScreenInches(p) ?? null)
  : text(p) || null;

/**
 * The team's library as a spreadsheet: every device, rack and cable the team
 * typed in, saved from a flowmap or imported from a supplier price list. The
 * filters above it are what still needs doing before a flowmap can fill its
 * budget tiers from here: items without a type or a price, old prices,
 * duplicates, and kinds of item with nothing in a tier.
 */
export function LibraryView({ section: asked = "products" }: { section?: LibrarySection }) {
  const session = useSession();
  const viewerSeat = session?.seat === "viewer";
  const isAdmin = !!session && session.role !== "member";
  // Device types are a team setting: only those who can change them see them.
  const sections = SECTIONS.filter((s) => s.id !== "device-types" || isAdmin);
  const section = sections.some((s) => s.id === asked) ? asked : "products";
  const riggCatalog = useRiggCatalog();
  // Items an admin keeps out of the Rigg catalog; null while the team doesn't share (or to members).
  const [keptOut, setKeptOut] = useState<Set<string> | null>(null);
  const lib = useLibrary();
  const { items, latest, loads } = lib;
  const { tiers, staleDays, currency, deviceTypes } = lib.settings;
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [sort, setSort] = useState<GridSort | null>(null);
  const [costs, toggleCosts] = useKept(COSTS_KEY, true);
  // Grouped by type: show one tier alone, to put it in order.
  const [onlyTier, setOnlyTier] = useState("");
  const [menu, setMenu] = useState<{ at: { x: number; y: number }; ids: string[] } | null>(null);
  const [merging, setMerging] = useState<Product[] | null>(null);
  const [importing, setImporting] = useState(false);
  const [start, setStart] = useState<{ id: string } | null>(null);
  // Importing supplier price lists is on paid plans: on Free the button says so and offers the plans.
  const canImport = usePlanIncludes("priceListImport");
  const canCost = usePlanIncludes("costMargin");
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

  const unit = useLengthUnit();
  const now = useMemo(() => new Date(), [loads]); // eslint-disable-line react-hooks/exhaustive-deps
  const named = useMemo(() => (items ?? []).filter((p) => p.name), [items]);
  const ready = useMemo(() => libraryReadiness(named, tiers, now, staleDays, deviceTypes), [named, tiers, now, staleDays, deviceTypes]);
  const discontinued = useMemo(() => named.filter((p) => p.discontinued), [named]);
  // The same product saved more than once (by brand and model, or SKU): core libraryTidy.ts.
  const duplicates = useMemo(() => libraryDuplicates(named), [named]);
  const suggested = useMemo(() => suggestTierPicks(ready.missing, tiers), [ready.missing, tiers]);
  const left: Record<Filter, number> = {
    all: named.length,
    picks: ready.missing.length,
    untyped: ready.untyped.length,
    unpriced: ready.unpriced.length,
    stale: ready.stale.length,
    duplicates: duplicates.length,
    discontinued: discontinued.length,
  };
  // A filter whose last item was dealt with goes back to everything.
  const done = filter !== "all" && !left[filter];
  useEffect(() => {
    if (done) setFilter("all");
  }, [done]);

  // ── Which rows, in which order ─────────────────────────────────────────
  // Worked out when the view changes, not on every edit: a row keeps its place while someone works on it.
  const byKind = section === "tiers" || filter === "picks";
  const one = byKind ? tiers.find((t) => t.id === onlyTier) : undefined;
  const layout = useMemo((): { key: string; ids: string[] }[] => {
    const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const hit = (p: Product) => {
      const text = `${p.brand} ${p.model} ${p.name} ${p.sku} ${p.priceSource ?? ""}`.toLowerCase();
      return words.every((w) => text.includes(w));
    };
    const byName = (a: Product, b: Product) => a.brand.localeCompare(b.brand) || a.model.localeCompare(b.model, undefined, { numeric: true }) || a.name.localeCompare(b.name);
    const order = (list: readonly Product[]) => {
      const kept = list.filter(hit).sort(byName);
      if (!sort) return kept;
      const value = new Map(kept.map((p) => [p.id, sortValue(p, sort.field, (x) => libraryCellText(x, sort.field, tiers, unit))]));
      return kept.sort((a, b) => {
        const [x, y] = [value.get(a.id)!, value.get(b.id)!];
        if (x === null || y === null) return x === y ? 0 : x === null ? 1 : -1;
        const d = typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y), undefined, { numeric: true });
        return sort.down ? -d : d;
      });
    };
    const ids = (list: readonly Product[]) => order(list).map((p) => p.id);
    if (filter === "duplicates") return duplicates.map((g) => ({ key: `dup:${g[0]!.id}`, ids: ids(g) })).filter((g) => g.ids.length);
    const pool = filter === "untyped" ? ready.untyped : filter === "unpriced" ? ready.unpriced : filter === "stale" ? ready.stale : filter === "discontinued" ? discontinued : named;
    if (!byKind) return [{ key: "", ids: ids(pool) }];
    const inPool = new Set((one ? pool.filter((p) => itemTiers(p, tiers).includes(one)) : pool).map((p) => p.id));
    return (filter === "picks" ? ready.missing : ready.groups).map((g) => ({ key: g.key, ids: ids(g.items.filter((p) => inPool.has(p.id))) })).filter((g) => g.ids.length);
  }, [q, filter, sort, byKind, one?.id, loads, !items]); // eslint-disable-line react-hooks/exhaustive-deps
  /** Rows added since then, at the end. */
  const [fresh, setFresh] = useState<string[]>([]);
  /** Items of a kind that share a tier, in the team's order: what a flowmap tries first. */
  const places = useMemo(() => {
    const out = new Map<string, TierPlace[]>();
    for (const g of ready.groups)
      if (g.known)
        for (const tier of tiers) {
          const ids = (g.order[tier.id] ?? []).map((p) => p.id);
          if (ids.length > 1) ids.forEach((id, at) => out.set(id, [...(out.get(id) ?? []), { at, ids, tier }]));
        }
    return out;
  }, [ready.groups, tiers]);
  /** The tier each row is listed under: the one shown alone, else the item's lowest. */
  const orderIn = useMemo(() => {
    const out = new Map<string, TierPlace>();
    for (const p of named) {
      const under = one ?? itemTiers(p, tiers)[0];
      const place = places.get(p.id)?.find((x) => x.tier.id === under?.id);
      if (place) out.set(p.id, place);
    }
    return out;
  }, [named, places, one, tiers]);
  // Grouped by type, each tier's items sit together in that order, unless a column is sorted.
  // Then the tier sits beside the name, so the order can be read without scrolling sideways.
  const fields = useMemo(() => {
    const shown = costs ? LIBRARY_FIELDS : LIBRARY_FIELDS.filter((f) => f !== "cost" && f !== "margin" && f !== "hours");
    return byKind ? (["name", "tier", ...shown.filter((f) => f !== "name" && f !== "tier")] as const) : shown;
  }, [costs, byKind]);
  const inOrder = byKind && !sort && filter !== "duplicates";
  useEffect(() => setFresh([]), [layout]);

  const rows = useMemo((): GridSection[] => {
    const byId = new Map((items ?? []).map((p) => [p.id, p]));
    const groups = new Map(ready.groups.map((g) => [g.key, g]));
    const take = (ids: string[]) => ids.flatMap((id) => (byId.has(id) ? [byId.get(id)!] : []));
    const out: GridSection[] = layout.flatMap(({ key, ids }) => {
      const list = take(ids);
      if (!list.length) return [];
      if (key.startsWith("dup:")) return [{ key, items: list, head: <DuplicateHead items={list} onMerge={viewerSeat ? undefined : () => setMerging(list)} /> }];
      const g = groups.get(key);
      if (g && inOrder) {
        const at = new Map<string, number>();
        for (const p of (one ? [one] : tiers).flatMap((t) => g.order[t.id] ?? [])) if (!at.has(p.id)) at.set(p.id, at.size);
        list.sort((a, b) => (at.get(a.id) ?? at.size) - (at.get(b.id) ?? at.size));
      }
      return [{ key, items: list, head: key ? g ? <GroupHead group={g} tiers={tiers} /> : <strong>{libraryCellText(list[0]!, "type", tiers, unit)}</strong> : undefined }];
    });
    const shown = new Set(layout.flatMap((g) => g.ids));
    const added = take(fresh.filter((id) => !shown.has(id)));
    if (!added.length) return out;
    if (out.length === 1 && !out[0]!.key) return [{ ...out[0]!, items: [...out[0]!.items, ...added] }];
    return [...out, { key: "new", items: added, head: layout.some((g) => g.key) ? <strong>New items</strong> : undefined }];
  }, [layout, fresh, items, ready.groups, tiers, viewerSeat, inOrder, one]);
  const shownCount = rows.reduce((n, s) => n + s.items.length, 0);

  // ── Edits ──────────────────────────────────────────────────────────────
  const undoAction = { label: "Undo", run: () => void lib.undo() };
  const edit = useCallback(
    (edits: LibraryCellEdit[], base = latest.current, added: string[] = []) => {
      const r = editLibrary(base, edits, tiers, deviceTypes, unit);
      lib.change(r.items, [...new Set([...added, ...r.changed])]);
      if (r.error) toast(r.error);
      return r;
    },
    [tiers, deviceTypes, unit, lib.change], // eslint-disable-line react-hooks/exhaustive-deps
  );
  /** Put an item at a place in a tier's order. */
  const place = (id: string, to: number, p = orderIn.get(id)) => {
    if (!p || to === p.at || to < 0 || to >= p.ids.length) return;
    const ids = p.ids.filter((x) => x !== id);
    ids.splice(to, 0, id);
    const r = orderTier(latest.current, p.tier.id, ids, tiers);
    lib.change(r.items, r.changed);
  };
  const blank = (): Product => ({ ...Product.parse({ id: newId("pd"), name: "-", category: "accessory", unitPrice: { amount: 0, currency } }), name: "" });
  const add = () => {
    // An empty row left from before is used again rather than a second one added.
    const open = latest.current.find((p) => !p.name && fresh.includes(p.id));
    const p = open ?? blank();
    if (!open) {
      lib.replace([...latest.current, p]);
      setFresh((cur) => [...cur, p.id]);
    }
    setStart({ id: p.id });
  };
  const append = (rows: Partial<Record<LibraryField, string>>[], over: LibraryCellEdit[]) => {
    const added = rows.map((row) => ({ item: blank(), row }));
    const ids = added.map((a) => a.item.id);
    const edits = added.flatMap(({ item, row }) => (Object.entries(row) as [LibraryField, string][]).map(([field, text]) => ({ id: item.id, field, text })));
    edit([...over, ...edits], [...latest.current, ...added.map((a) => a.item)], ids);
    setFresh((cur) => [...cur, ...ids]);
    toast(`Pasted ${count(rows.length + new Set(over.map((e) => e.id)).size, "row")}, ${rows.length} new`, undoAction);
  };
  const setDiscontinued = (ids: string[], on: boolean) => {
    const set = new Set(ids);
    lib.change(latest.current.map((p) => (set.has(p.id) ? { ...p, discontinued: on || undefined } : p)), ids);
  };
  const remove = async (ids: string[]) => {
    const list = latest.current.filter((p) => ids.includes(p.id));
    const real = list.filter((p) => p.name);
    if (real.length) {
      const title = real.length === 1 ? `Remove ${itemTitle(real[0]!)} from the catalog?` : `Remove ${real.length} items from the catalog?`;
      const ok = await confirmDialog({ title, body: `Flowmaps that use ${real.length === 1 ? "it" : "them"} keep their own copy. This can't be undone.`, action: "Remove", danger: true });
      if (!ok) return;
    }
    lib.remove(ids);
  };
  const suggest = () => {
    edit([...suggested].map(([id, tier]) => ({ id, field: "tier" as const, text: tiers.find((t) => t.id === tier)!.name })));
    toast(`Picked ${count(suggested.size, "item")} from their prices. Check them and change any that don't fit.`, undoAction);
  };

  const menuItems = (ids: string[]): MenuItem[] => {
    const list = (items ?? []).filter((p) => ids.includes(p.id));
    const p = list[0];
    if (!p) return [];
    const single = list.length === 1;
    const twins = single ? duplicates.find((g) => g.some((x) => x.id === p.id)) : undefined;
    const all = single ? "" : ` ${list.length} items`;
    const spots = single ? (places.get(p.id) ?? []) : [];
    return [
      ...(single ? [{ label: "Open item", icon: "pencil" as const, onSelect: () => void lib.flush().then(() => navigate(libraryItemPath(p.id))) }] : []),
      ...spots.flatMap((spot): MenuItem[] => [
        ...(spot.at > 0 ? [{ label: `Make first choice in ${spot.tier.name}`, onSelect: () => place(p.id, 0, spot) }] : []),
        // One step at a time only in the tier the rows are in order of.
        ...(spot.at > 0 && spot === orderIn.get(p.id) ? [{ label: `Move up in ${spot.tier.name}`, icon: "arrowUp" as const, onSelect: () => place(p.id, spot.at - 1, spot) }] : []),
        ...(spot.at < spot.ids.length - 1 && spot === orderIn.get(p.id) ? [{ label: `Move down in ${spot.tier.name}`, icon: "arrowDown" as const, onSelect: () => place(p.id, spot.at + 1, spot) }] : []),
      ]),
      ...(spots.length ? ["separator" as const] : []),
      list.every((x) => x.discontinued)
        ? { label: `Mark${all} as current`, onSelect: () => setDiscontinued(ids, false) }
        : { label: `Mark${all} discontinued`, icon: "discontinued", onSelect: () => setDiscontinued(ids, true) },
      single
        ? { label: twins ? `Merge with ${count(twins.length - 1, "duplicate")}…` : "Merge with…", icon: "join", disabled: !twins && named.length < 2, onSelect: () => setMerging(twins ?? [p]) }
        : { label: `Merge${all}…`, icon: "join", disabled: list.length > 50, onSelect: () => setMerging(list) },
      ...(single && keptOut && p.brand && p.model
        ? [keptOut.has(p.id) ? { label: "Share with the Rigg catalog", icon: "share" as const, onSelect: () => void setKeepOut(p, false) } : { label: "Keep out of the Rigg catalog", icon: "lock" as const, onSelect: () => void setKeepOut(p, true) }]
        : []),
      "separator",
      { label: `Remove${all} from the catalog`, icon: "trash", danger: true, onSelect: () => void remove(ids) },
    ];
  };

  if (lib.failed) return <div className="gaps">Couldn't load the catalog. Refresh to try again.</div>;
  if (!items) return <div className="empty">Loading…</div>;

  const chip = (f: Filter, icon: IconName, label: string, title: string) =>
    left[f] > 0 && (
      <button type="button" className={`filter-chip ${f === "discontinued" ? "plain" : ""} ${filter === f ? "on" : ""}`} aria-pressed={filter === f} onClick={() => setFilter((cur) => (cur === f ? "all" : f))} title={title}>
        <Icon name={icon} size="xs" />
        {label}
      </button>
    );
  const importButton = !viewerSeat && (
    <button
      type="button"
      className="btn primary"
      onClick={() => (canImport ? void lib.flush().then(() => setImporting(true)) : toast(featureLockedText("priceListImport"), { label: "See plans", run: () => navigate("/billing") }))}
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
      library={named}
      onClose={() => setImporting(false)}
      onDone={() => {
        setImporting(false);
        void lib.load();
      }}
    />
  );

  const tabs = (
    <nav className="seg lib-sections" aria-label="Catalog sections">
      {sections.map((s) => (
        <a key={s.id} className={s.id === section ? "on" : ""} aria-current={s.id === section ? "page" : undefined} {...linkProps(s.path)}>
          {s.label}
        </a>
      ))}
    </nav>
  );
  if (section === "device-types")
    return (
      <div className="lib">
        <div className="lib-tools">
          {tabs}
          <span className="grow" />
          <SaveStatus state={lib.saveState} />
        </div>
        <DeviceTypes items={named} team={deviceTypes} onChange={(next) => void lib.setDeviceTypes(next).then((ok) => ok || toast("Couldn't save that. Check the connection and try again."))} />
      </div>
    );

  if (!items.length)
    return (
      <div className="lib">
      <div className="lib-tools">{tabs}</div>
      <div className="home-empty">
        <span className="tile lg sketch">
          <Icon name="library" />
        </span>
        <strong>Your team catalog is empty</strong>
        <p className="muted lib-empty-note">
          Import a price list (CSV or Excel) and match its columns, or type items in as you would in a spreadsheet. Only your team sees it, and you pick items from it when you choose a device.
        </p>
        <div className="row">
          {catalogLink}
          {!viewerSeat && (
            <button type="button" className="btn" onClick={add}>
              <Icon name="plus" size="sm" />
              Type items in
            </button>
          )}
          {importButton}
        </div>
        {dialog}
      </div>
      </div>
    );

  return (
    <div className="lib">
      <div className="lib-tools">
        {tabs}
        <div className="search lib-search">
          <span className="search-icon">
            <Icon name="search" />
          </span>
          <input className="input" placeholder="Search the catalog…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search the catalog" />
        </div>
        <span className="grow faint text-caption lib-count">{shownCount === items.length ? count(named.length, "item") : `${shownCount} of ${named.length}`}</span>
        <SaveStatus state={lib.saveState} />
        {byKind && filter !== "duplicates" && (
          <Select className="lib-only" aria-label="Tier to show" title="Show one tier alone to put its items in order" value={one?.id ?? ""} onChange={(e) => setOnlyTier(e.target.value)}>
            <option value="">All tiers</option>
            {tiers.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </Select>
        )}
        <button type="button" className={`btn${costs ? " on" : ""}`} aria-pressed={costs} onClick={toggleCosts} title="Show or hide cost and labor hours. Clients never see them.">
          <Icon name="chart" size="sm" />
          {costs ? "Hide costs" : "Show costs"}
        </button>
        {catalogLink}
        {importButton}
      </div>
      <div className="lib-tools lib-todo" role="group" aria-label="What needs doing">
        {chip("picks", "coins", `${count(left.picks, "type")} missing a tier`, "Kinds of item with nothing in one of your budget tiers")}
        {chip("untyped", "info", `${left.untyped} without a type`, "Pick a type for these, so they can be compared with items like them")}
        {chip("unpriced", "coins", `${left.unpriced} without a price`, "Items nobody has priced yet")}
        {chip("stale", "alert", count(left.stale, "old price"), `Prices last confirmed more than ${count(staleDays, "day")} ago`)}
        {chip("duplicates", "join", count(left.duplicates, "possible duplicate"), "Items with the same brand and model, or the same SKU. Merge each set into one.")}
        {chip("discontinued", "discontinued", `${left.discontinued} discontinued`, "Items the manufacturer no longer makes")}
        {filter === "picks" && suggested.size > 0 && !viewerSeat && (
          <button type="button" className="btn small" onClick={suggest} title="Cheapest to your lowest tier, dearest to your highest. Only for kinds you haven't picked for yet.">
            Pick {count(suggested.size, "item")} by price
          </button>
        )}
      </div>
      <LibraryGrid
        sections={rows}
        fields={fields}
        deviceTypes={deviceTypes}
        tiers={tiers}
        staleDays={staleDays}
        readOnly={viewerSeat}
        places={places}
        orderIn={orderIn}
        onPlace={inOrder ? place : undefined}
        sort={sort}
        onSort={(f) => setSort((s) => (s?.field !== f ? { field: f, down: false } : s.down ? null : { field: f, down: true }))}
        onEdit={(edits) => void edit(edits)}
        onAppend={append}
        onAdd={add}
        onRemove={(ids) => void remove(ids)}
        onMenu={(ids, at) => setMenu({ ids, at })}
        onUndo={() => void lib.undo()}
        onRedo={() => void lib.redo()}
        onMessage={toast}
        costLocked={canCost ? undefined : featureLockedText("costMargin")}
        view={layout}
        start={start}
        empty="Nothing matches."
      />
      {dialog}
      {menu && <ContextMenu at={menu.at} items={menuItems(menu.ids)} label="Catalog items" onClose={() => setMenu(null)} />}
      {merging && (
        <MergeLibraryDialog
          items={merging}
          library={named}
          onClose={() => setMerging(null)}
          onMerged={(kept, removed) => {
            setMerging(null);
            lib.replace(latest.current.filter((x) => !removed.includes(x.id)).map((x) => (x.id === kept.id ? kept : x)));
            toast(`Merged into ${itemTitle(kept)}`);
          }}
        />
      )}
    </div>
  );
}

/** A kind of item and the team's first choice in each tier. */
function GroupHead({ group, tiers }: { group: LibraryGroup; tiers: readonly { id: string; name: string }[] }) {
  return (
    <>
      <strong className="ellipsis">{group.label}</strong>
      <span className="faint">{group.items.length}</span>
      {group.known && group.items.length > 1 ? (
        tiers.map((t) => {
          const pick = group.picks[t.id];
          return (
            <span key={t.id} className={`lib-pick ellipsis ${pick ? "" : group.missing.length ? "missing" : "faint"}`} title={pick && `First choice in ${t.name}`}>
              {t.name}: {pick ? itemTitle(pick) : "none"}
              {(group.order[t.id]?.length ?? 0) > 1 && ` +${group.order[t.id]!.length - 1}`}
            </span>
          );
        })
      ) : !group.known ? (
        <span className="faint ellipsis">Pick a type to compare these with items like them</span>
      ) : null}
    </>
  );
}

function DuplicateHead({ items, onMerge }: { items: Product[]; onMerge?: () => void }) {
  return (
    <>
      <strong className="ellipsis">{itemTitle(items[0]!)}</strong>
      <span className="faint">{items.length}</span>
      {onMerge && items.length > 1 && (
        <button type="button" className="btn small" title="Merge these into one item" onClick={onMerge}>
          Merge {items.length}
        </button>
      )}
    </>
  );
}
