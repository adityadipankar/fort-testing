import { BRAND_SPEC, SIZE_SPEC, deviceTypeOf, editLibrary, itemTiers, libraryCellText, libraryTypeChoices, setItemTiers, type LibraryField, type Pricing, type Product, type TeamDeviceTypes, type TeamTier, specValue, typeSpecs, withSpec } from "@signal/core";
import { useEffect, useMemo, useState } from "react";
import { nameFileTab } from "../analytics";
import { api } from "../api";
import { ProductIdentity, ProductPricing, ProductSpecs, productTitle } from "../editor/ProductFields";
import { PortList } from "../editor/Connectors";
import { Field, TextField } from "../editor/PropertiesPanel";
import { announceLibraryChange } from "../library/libraryNews";
import { SpecInput } from "../library/SpecInput";
import { useLibrary } from "../library/useLibrary";
import { linkProps, navigate } from "../router";
import { useSession } from "../session";
import { confirmDialog } from "../ui/Dialog";
import { Icon } from "../ui/Icon";
import { Select } from "../ui/Select";
import { TierChips } from "../ui/TierChips";
import { toast } from "../ui/Toast";

/**
 * One library item with all its details, on its own page: what "Edit in
 * catalog" on a flowmap opens in a new tab. Nothing changes until Publish,
 * which changes the library alone: the flowmaps that use the item are asked to
 * review what changed (editor/LibraryUpdates.tsx).
 */
export function LibraryItemPage({ itemId }: { itemId: string }) {
  const viewerSeat = useSession()?.seat === "viewer";
  const { items, settings, failed, replace } = useLibrary();
  const item = items?.find((p) => p.id === itemId);
  const [edited, setDraft] = useState<Product | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const draft = edited ?? item;
  const dirty = !!edited && JSON.stringify(edited) !== JSON.stringify(item);
  useEffect(() => {
    if (!dirty) return;
    const away = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", away);
    return () => window.removeEventListener("beforeunload", away);
  }, [dirty]);

  const title = item && productTitle(item);
  useEffect(() => {
    if (title) nameFileTab(title);
  }, [title]);

  if (failed) return <div className="gaps">Couldn't load the catalog. Refresh to try again.</div>;
  if (!items) return <div className="empty">Loading…</div>;
  if (!draft || !item)
    return (
      <div className="home-empty">
        <strong>This item is no longer in your catalog</strong>
        <a className="btn" {...linkProps("/library")}>
          See all items
        </a>
      </div>
    );

  const publish = async () => {
    if (!draft.name.trim()) return setError("Give the item a name first.");
    setError("");
    setBusy(true);
    try {
      const [saved] = await api.saveLibraryItems([draft]);
      replace(items.map((p) => (p.id === itemId ? saved! : p)));
      setDraft(null);
      announceLibraryChange();
      toast(`Published ${productTitle(saved!)}. Flowmaps that use it can review the change.`);
    } catch {
      setError("Couldn't publish it. Check the connection and try again.");
    }
    setBusy(false);
  };
  const back = async () => {
    if (!dirty || (await confirmDialog({ title: "Discard your changes?", body: `What you changed on ${productTitle(item)} isn't published.`, action: "Discard", danger: true }))) navigate("/library");
  };
  return (
    <>
      <div className="library-item-head">
        <button type="button" className="icon-btn" title="All items" aria-label="Back to all items" onClick={() => void back()} disabled={busy}>
          <Icon name="arrowLeft" />
        </button>
        <div className="grow">
          <h2 className="text-h4">{productTitle(item)}</h2>
          {!viewerSeat && <span className="muted text-caption">Flowmaps that use this item will be asked to review what you publish.</span>}
        </div>
        {error && <span className="pattern-error text-caption">{error}</span>}
        {!viewerSeat && (
          <button type="button" className="btn primary" onClick={() => void publish()} disabled={busy || !dirty}>
            Publish
          </button>
        )}
      </div>
      <ItemForm items={items} tiers={settings.tiers} deviceTypes={settings.deviceTypes} draft={draft} busy={busy || viewerSeat} currency={settings.currency} onChange={setDraft} />
    </>
  );
}

/** Everything the library holds about one item. */
function ItemForm({ items, tiers, deviceTypes, draft, busy, currency, pricing, onChange }: { items: readonly Product[]; tiers: readonly TeamTier[]; deviceTypes?: TeamDeviceTypes; draft: Product; busy: boolean; currency?: string; pricing?: Pricing; onChange: (p: Product) => void }) {
  const brands = useMemo(() => items.map((p) => p.brand), [items]);
  const types = useMemo(() => libraryTypeChoices(), []);
  const patch = (x: Partial<Product>) => onChange({ ...draft, ...x });
  const text = (f: LibraryField) => libraryCellText(draft, f, tiers);
  /** Set as the catalog's own cell would be: a tier joined goes last in it, a type brings its category. */
  const cell = (field: LibraryField) => (value: string) => {
    const r = editLibrary([...items.filter((p) => p.id !== draft.id), draft], [{ id: draft.id, field, text: value }], tiers, deviceTypes);
    if (r.error) return toast(r.error);
    onChange(r.items.find((p) => p.id === draft.id)!);
  };
  const cable = draft.category === "cable";
  const sized = ["display", "screen"].includes(draft.category) || !!draft.screenInches;
  const type = deviceTypeOf(draft);
  const rack = draft.category === "rack";
  return (
    <div className="library-item">
      <section>
        <h3>Product</h3>
        <ProductIdentity product={draft} readOnly={busy} brands={brands} onChange={patch} />
        <Field label="Type">
          <Select value={text("type")} disabled={busy} aria-label="Type" onChange={(e) => cell("type")(e.target.value)}>
            {types.map((t) => (
              <option key={t}>{t}</option>
            ))}
          </Select>
        </Field>
        {sized ? (
          <Field label="Size (in)">
            <TextField value={text("size")} type="number" mono disabled={busy} placeholder={type && !draft.screenInches ? String(specValue(draft, type, { id: SIZE_SPEC }) ?? "Not set") : "Not set"} onCommit={cell("size")} />
          </Field>
        ) : null}
        {type &&
          typeSpecs(type, deviceTypes)
            .filter((s) => s.id !== BRAND_SPEC && !(s.id === SIZE_SPEC && sized))
            .map((s) => (
              <Field key={s.id} label={s.unit ? `${s.name} (${s.unit === '"' ? "in" : s.unit})` : s.name}>
                <SpecInput spec={s} value={specValue(draft, type, s)} disabled={busy} onChange={(v) => onChange(withSpec(draft, s, v))} />
              </Field>
            ))}
        <Field label="Tiers">
          <TierChips tiers={tiers} value={itemTiers(draft, tiers).map((t) => t.id)} disabled={busy} onChange={(ids) => onChange(setItemTiers(draft, ids, tiers))} />
        </Field>
      </section>
      <section>
        <h3>Standard values</h3>
        <ProductPricing product={draft} readOnly={busy} currency={currency} pricing={pricing} priceUnit={cable} onChange={patch} />
        {!cable && (
          <Field label="BOM quantity">
            <TextField value={text("quantity")} type="number" mono disabled={busy} onCommit={cell("quantity")} />
          </Field>
        )}
      </section>
      <section>
        <h3>Data sheet</h3>
        <ProductSpecs
          product={draft}
          readOnly={busy}
          rackUnits={!cable && !rack}
          deviceTypes={deviceTypes}
          loads={cable ? undefined : rack ? "rack" : draft.poeBudgetW || draft.category === "network" ? "poe-supply" : draft.poeDrawW ? "poe-draw" : "device"}
          onChange={patch}
        />
      </section>
      {!cable && !rack && (
        <section className="library-item-wide">
          <h3>Ports</h3>
          <PortList product={draft} team={deviceTypes} readOnly={busy} onChange={(ports) => patch({ ports })} />
        </section>
      )}
    </div>
  );
}
