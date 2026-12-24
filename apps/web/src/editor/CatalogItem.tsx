import { editLibrary, libraryCellText, libraryTypeChoices, type LibraryField, type Pricing, type Product, type TeamTier } from "@signal/core";
import { useMemo, useState } from "react";
import { api } from "../api";
import { confirmDialog } from "../ui/Dialog";
import { Icon } from "../ui/Icon";
import { Select } from "../ui/Select";
import { toast } from "../ui/Toast";
import { usesText } from "./libraryItem";
import { ProductIdentity, ProductPricing, ProductSpecs, productTitle } from "./ProductFields";
import { Field, TextField } from "./PropertiesPanel";

/** An item opened from the catalog's list: itself, and what it's edited against. */
export interface OpenItem {
  item: Product;
  /** Not in the catalog yet. */
  fresh?: boolean;
  items: readonly Product[];
  tiers: readonly TeamTier[];
}

/**
 * The catalog's second step: everything the catalog holds about one item.
 * Nothing changes until Save, which first says how many flowmaps it reaches.
 */
export function useCatalogItem({ open, onSave, onSaved }: { open: OpenItem; onSave: (item: Product, fresh: boolean) => Promise<boolean>; onSaved: (item: Product) => void }) {
  const [draft, setDraft] = useState(open.item);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const dirty = draft !== open.item && JSON.stringify(draft) !== JSON.stringify(open.item);

  const save = async () => {
    if (!draft.name.trim()) return setError("Give the item a name first.");
    if (!dirty) return onSaved(draft);
    setError("");
    setBusy(true);
    try {
      const uses = open.fresh ? null : await api.libraryUses(draft.id);
      if (uses?.flowmaps && !(await confirmDialog({ title: `Change ${productTitle(draft)} everywhere?`, body: usesText(uses), action: "Change everywhere" }))) return setBusy(false);
      if (await onSave(draft, !!open.fresh)) return onSaved(draft);
    } catch {
      // Said below.
    }
    setError("Couldn't save it. Check the connection and try again.");
    setBusy(false);
  };
  /** Whether it's fine to go: nothing typed is lost without asking. */
  const leave = async () => !busy && (!dirty || (await confirmDialog({ title: "Discard your changes?", body: `What you changed on ${productTitle(draft) || "this item"} isn't saved.`, action: "Discard", danger: true })));
  return { draft, setDraft, busy, error, save, leave };
}

export function CatalogItemForm({ open, draft, busy, currency, pricing, onChange }: { open: OpenItem; draft: Product; busy: boolean; currency?: string; pricing?: Pricing; onChange: (p: Product) => void }) {
  const { items, tiers } = open;
  const brands = useMemo(() => items.map((p) => p.brand), [items]);
  const types = useMemo(() => libraryTypeChoices(), []);
  const patch = (x: Partial<Product>) => onChange({ ...draft, ...x });
  const text = (f: LibraryField) => libraryCellText(draft, f, tiers);
  /** Set as the catalog's own cell would be: a tier joined goes last in it, a type brings its category. */
  const cell = (field: LibraryField) => (value: string) => {
    const r = editLibrary([...items.filter((p) => p.id !== draft.id), draft], [{ id: draft.id, field, text: value }], tiers);
    if (r.error) return toast(r.error);
    onChange(r.items.find((p) => p.id === draft.id)!);
  };
  const cable = draft.category === "cable";
  const rack = draft.category === "rack";
  return (
    <div className="catalog-item">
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
        {["display", "projector", "screen"].includes(draft.category) || draft.screenInches ? (
          <Field label="Size (in)">
            <TextField value={text("size")} type="number" mono disabled={busy} placeholder="Not set" onCommit={cell("size")} />
          </Field>
        ) : null}
        <Field label="Tier">
          <Select value={text("tier")} disabled={busy} aria-label="Tier" onChange={(e) => cell("tier")(e.target.value)}>
            <option value="">No tier</option>
            {tiers.map((t) => (
              <option key={t.id}>{t.name}</option>
            ))}
          </Select>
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
          loads={cable ? undefined : rack ? "rack" : draft.poeBudgetW || draft.category === "network" ? "poe-supply" : draft.poeDrawW ? "poe-draw" : "device"}
          onChange={patch}
        />
      </section>
    </div>
  );
}

/** Back to the list, for the window's heading. */
export const BackToList = ({ onClick, disabled }: { onClick: () => void; disabled?: boolean }) => (
  <button type="button" className="icon-btn" title="All items" aria-label="Back to all items" onClick={onClick} disabled={disabled}>
    <Icon name="arrowLeft" />
  </button>
);
