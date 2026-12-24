import { formatMoney, marginPercent, percentText, priceAge, priceAgeText, priceForMargin, priceWithMarkup, productUseCount, type Pricing, type Product, type RoomDesign } from "@signal/core";
import { useMemo, useState, type MouseEvent } from "react";
import { featureLockedText, usePlanIncludes } from "../billing/plan";
import { linkProps } from "../router";
import { CurrencySelect } from "../ui/CurrencySelect";
import { Icon } from "../ui/Icon";
import { Select } from "../ui/Select";
import { BrandField } from "./BrandField";
import { EditInLibraryDialog } from "./EditInLibraryDialog";
import { hasStandardValues, libraryItemOf, standardValues, type EditInLibrary } from "./libraryItem";
import { Field, TextField } from "./PropertiesPanel";

export type ProductLoads = "device" | "poe-draw" | "poe-supply" | "rack";

/**
 * The editable details of a product used in a design: what it is, brand,
 * model, part number and price (Rigg has no catalog; the team types these in
 * or starts from an item type or its library). Edits go to the design's copy
 * of the product, so every item that uses it changes together. A product from
 * the team library shows only what is decided per job.
 */
export function ProductFields({
  product,
  design,
  readOnly,
  onChange,
  onSaveToLibrary,
  onEditInLibrary,
  onChangeProduct,
  quantity,
  onUseStandard,
  onDetach,
  rackUnits,
  priceUnit,
  loads,
  currency,
  pricing,
  library = [],
}: {
  product: Product;
  design: RoomDesign;
  readOnly: boolean;
  onChange: (patch: Partial<Omit<Product, "id">>) => void;
  /** Offered for a product typed in by hand, until the library has it. */
  onSaveToLibrary?: () => void;
  /** Correct a library product's facts for the whole team, and in this flowmap. */
  onEditInLibrary: EditInLibrary;
  /** Pick another product (where there's no list to choose from beside the fields). */
  onChangeProduct?: (e: MouseEvent) => void;
  /** Give the selected item its own copy (shown when others share the product). */
  onDetach?: () => void;
  /** The device's BOM quantity, to compare with the library's standard one. */
  quantity?: number;
  /** Take the library's standard values, for a device with its quantity. Without it they go through onChange. */
  onUseStandard?: (item: Product) => void;
  /** Show the rack-units field (rack-mounted devices). */
  rackUnits?: boolean;
  /** Show "each / per metre" (cables). */
  priceUnit?: boolean;
  /**
   * Show the figures rack and room totals add up: power, weight and PoE for a
   * device ("poe-draw" when it is fed over Ethernet, "poe-supply" for a PoE
   * switch), weight alone for a rack.
   */
  loads?: ProductLoads;
  /** The project's currency: a product priced for the first time takes it. */
  currency?: string;
  /** The project's pricing: the team's markup, minimum margin, labour rates and when a price counts as old. */
  pricing?: Pricing;
  /** The team's library: its brands are offered first in the brand field. */
  library?: readonly Product[];
}) {
  const brands = useMemo(() => [...Object.values(design.products ?? {}), ...library].map((p) => p.brand), [design.products, library]);
  // A library product's facts are the same on every job, so they're hidden here
  // and corrected in the library (Aditya, 2026-12-24). What's decided per job stays.
  const libraryItem = libraryItemOf(product, library);
  const [editing, setEditing] = useState(false);
  const uses = productUseCount(design, product.id);
  // Cost and margin are on paid plans; a cost already entered still shows.
  const costOpen = usePlanIncludes("costMargin");
  const price = product.unitPrice.amount ? String(product.unitPrice.amount / 100) : "";
  const perM = priceUnit && product.priceUnit === "meter";
  // Cost is kept in the price's currency, so the margin compares like with like.
  const priceCurrency = !product.unitPrice.amount && currency ? currency : product.unitPrice.currency;
  const cost = product.unitCost?.amount ?? 0;
  const margin = cost && product.unitPrice.amount ? marginPercent(product.unitPrice.amount, cost) : null;
  const low = margin !== null && pricing?.minMarginPercent !== undefined && margin < pricing.minMarginPercent;
  const rates = pricing?.labourRates ?? [];
  return (
    <>
      {libraryItem && !readOnly && (
        <div className="product-actions">
          {onChangeProduct && (
            <button className="btn" onClick={onChangeProduct}>
              Change product
            </button>
          )}
          <button className="btn" onClick={() => setEditing(true)} title="Correct its details for the whole team">
            Edit in library
          </button>
        </div>
      )}
      {libraryItem && editing && (
        <EditInLibraryDialog
          item={libraryItem}
          brands={brands}
          rackUnits={rackUnits}
          loads={loads}
          onClose={() => setEditing(false)}
          onSave={(facts) => onEditInLibrary(libraryItem, facts, product.id)}
        />
      )}
      {!libraryItem && <ProductIdentity product={product} readOnly={readOnly} brands={brands} onChange={onChange} />}
      <Field label={priceUnit && product.priceUnit === "meter" ? "Price per m" : "Unit price"}>
        <div className="row">
          <TextField
            value={price}
            type="number"
            mono
            disabled={readOnly}
            placeholder="0.00"
            onCommit={(v) => {
              const n = Number(v);
              if (v === "" || (Number.isFinite(n) && n >= 0))
                onChange({
                  unitPrice: {
                    // A first price is in the project's currency; after that the currency stays as set.
                    currency: !product.unitPrice.amount && currency ? currency : product.unitPrice.currency,
                    amount: Math.round((Number(v) || 0) * 100),
                  },
                  // A price typed here is dated, like one from a supplier price list.
                  priceUpdatedAt: new Date().toISOString(),
                  priceSource: "Edited by hand",
                });
            }}
          />
          <CurrencySelect
            inline
            label="Price currency"
            value={!product.unitPrice.amount && currency ? currency : product.unitPrice.currency}
            disabled={readOnly}
            onChange={(code) => onChange({ unitPrice: { ...product.unitPrice, currency: code }, ...(product.unitCost ? { unitCost: { ...product.unitCost, currency: code } } : {}) })}
          />
        </div>
        <PriceDate product={product} staleDays={pricing?.priceStaleDays} />
      </Field>
      <Field label={perM ? "Cost per m" : "Unit cost"}>
        <div className="row">
          <TextField
            value={cost ? String(cost / 100) : ""}
            type="number"
            mono
            disabled={readOnly || !costOpen}
            placeholder={costOpen ? "What you pay" : "Pro and Team"}
            onCommit={(v) => {
              const n = Number(v);
              if (v !== "" && !(Number.isFinite(n) && n >= 0)) return;
              const amount = Math.round((n || 0) * 100);
              // Cleared costs are kept as zero, so older apps saving the design can't be mistaken for a clear.
              const patch: Partial<Omit<Product, "id">> = { unitCost: { currency: priceCurrency, amount } };
              // No price yet: start it from the cost plus the team's markup.
              if (amount && !product.unitPrice.amount && pricing?.markupPercent !== undefined)
                patch.unitPrice = { currency: priceCurrency, amount: priceWithMarkup(amount, pricing.markupPercent) };
              onChange(patch);
            }}
          />
          <span className="muted mono nowrap">{priceCurrency}</span>
        </div>
      </Field>
      <Field label="Margin">
        <div className="row">
          <TextField
            value={margin === null ? "" : String(Number(margin.toFixed(1)))}
            type="number"
            mono
            disabled={readOnly || !cost || !costOpen}
            placeholder={cost ? "0" : "Enter a cost first"}
            onCommit={(v) => {
              const n = Number(v);
              if (v.trim() === "" || !Number.isFinite(n) || n >= 100 || !cost) return;
              onChange({ unitPrice: { currency: priceCurrency, amount: priceForMargin(cost, n) } });
            }}
          />
          <span className="muted mono nowrap">%</span>
        </div>
        {low && (
          <span className="field-note text-caption">Below the team's {percentText(pricing!.minMarginPercent!)} minimum</span>
        )}
        {!costOpen && !readOnly && (
          <span className="field-note text-caption">
            {featureLockedText("costMargin")}{" "}
            <a className="link-btn" {...linkProps("/billing")}>
              See plans
            </a>
          </span>
        )}
      </Field>
      <Field label={perM ? "Install per m" : "Install time"}>
        <div className="row">
          <TextField
            value={product.labourHours ? String(product.labourHours) : ""}
            type="number"
            mono
            disabled={readOnly}
            placeholder="No labor"
            onCommit={(v) => {
              const n = Number(v);
              if (v.trim() === "") onChange({ labourHours: 0 });
              else if (Number.isFinite(n) && n >= 0 && n <= 1000) onChange({ labourHours: Math.round(n * 100) / 100 });
            }}
          />
          <span className="muted mono nowrap">h</span>
        </div>
      </Field>
      {rates.length > 1 && !!product.labourHours && (
        <Field label="Labor rate">
          <Select
            value={rates.some((r) => r.id === product.labourRateId) ? product.labourRateId : ""}
            disabled={readOnly}
            aria-label="Labor rate"
            onChange={(e) => onChange({ labourRateId: e.target.value })}
          >
            <option value="">Team default ({(rates.find((r) => r.default) ?? rates[0])!.name})</option>
            {rates.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
          </Select>
        </Field>
      )}
      {priceUnit && (
        <Field label="Sold">
          <div className="seg" role="group" aria-label="How it is sold">
            {(["meter", "each"] as const).map((u) => (
              <button key={u} className={product.priceUnit === u ? "on" : ""} aria-pressed={product.priceUnit === u} disabled={readOnly} onClick={() => onChange({ priceUnit: u })}>
                {u === "meter" ? "By the meter" : "Each"}
              </button>
            ))}
          </div>
        </Field>
      )}
      {libraryItem && !readOnly && !hasStandardValues(product, libraryItem, quantity) && (
        <button className="btn ghost" onClick={() => (onUseStandard ? onUseStandard(libraryItem) : onChange(standardValues(libraryItem)))} title="Put back the standard price, cost, install time and quantity from your team's library">
          <Icon name="library" size="xs" /> Use library values
        </button>
      )}
      {!libraryItem && <ProductSpecs product={product} readOnly={readOnly} rackUnits={rackUnits} loads={loads} onChange={onChange} />}
      {uses > 1 && (
        <div className="product-shared muted text-caption">
          Used by {uses} items in this flowmap. Changes apply to all of them.
          {!readOnly && onDetach && (
            <button className="link-btn" onClick={onDetach}>
              Make this one separate
            </button>
          )}
        </div>
      )}
      {!readOnly && !libraryItem && onSaveToLibrary && (
        <button className="btn ghost" onClick={onSaveToLibrary} title="Reuse it in this team's other designs">
          <Icon name="plus" size="xs" /> Save to team library
        </button>
      )}
    </>
  );
}

type Facts = { product: Product; readOnly: boolean; onChange: (patch: Partial<Omit<Product, "id">>) => void };

/** What the product is: item, brand, model and part number. */
export function ProductIdentity({ product, readOnly, brands, onChange }: Facts & { brands: string[] }) {
  return (
    <>
      <Field label="Item">
        <TextField value={product.name} disabled={readOnly} placeholder="What it is" onCommit={(v) => v.trim() && onChange({ name: v.trim() })} />
      </Field>
      <Field label="Brand">
        <BrandField value={product.brand} name={product.name} disabled={readOnly} own={brands} onCommit={(brand) => onChange({ brand })} />
      </Field>
      <Field label="Model">
        <TextField value={product.model} mono disabled={readOnly} placeholder="Model" onCommit={(v) => onChange({ model: v.trim() })} />
      </Field>
      <Field label="Part no.">
        <TextField value={product.sku} mono disabled={readOnly} placeholder="SKU / order code" onCommit={(v) => onChange({ sku: v.trim() })} />
      </Field>
    </>
  );
}

/** What its data sheet says: rack units, power, weight and the sheet itself. */
export function ProductSpecs({ product, readOnly, rackUnits, loads, onChange }: Facts & { rackUnits?: boolean; loads?: ProductLoads }) {
  return (
    <>
      {rackUnits && (
        <Field label="Rack units">
          <TextField
            value={product.rackUnits ? String(product.rackUnits) : ""}
            type="number"
            mono
            placeholder="1"
            disabled={readOnly}
            onCommit={(v) => {
              const n = Math.round(Number(v));
              onChange({ rackUnits: v === "" ? undefined : n >= 1 && n <= 20 ? n : product.rackUnits });
            }}
          />
        </Field>
      )}
      {loads && loads !== "rack" && loads !== "poe-draw" && (
        <LoadField label="Power" unit="W" value={product.powerW} readOnly={readOnly} max={20000} onChange={(powerW) => onChange({ powerW })} />
      )}
      {loads === "poe-draw" && (
        <>
          <LoadField label="PoE draw" unit="W" value={product.poeDrawW} readOnly={readOnly} max={100} onChange={(poeDrawW) => onChange({ poeDrawW })} />
          <LoadField label="Mains power" unit="W" value={product.powerW} readOnly={readOnly} max={20000} onChange={(powerW) => onChange({ powerW })} />
        </>
      )}
      {loads === "poe-supply" && (
        <LoadField label="PoE budget" unit="W" value={product.poeBudgetW} readOnly={readOnly} max={10000} onChange={(poeBudgetW) => onChange({ poeBudgetW })} />
      )}
      {loads && <LoadField label="Weight" unit="kg" value={product.weightKg} readOnly={readOnly} max={2000} onChange={(weightKg) => onChange({ weightKg })} />}
      <Field label="Data sheet">
        <div className="row">
          <TextField
            value={product.source?.url ?? ""}
            disabled={readOnly}
            placeholder="Link to the maker's page"
            onCommit={(v) => {
              const url = v.trim();
              if (!url) onChange({ source: undefined });
              else if (/^https?:\/\/\S+$/i.test(url) && URL.canParse(url)) onChange({ source: { url, checked: new Date().toISOString().slice(0, 10) } });
            }}
          />
          {product.source && (
            <a className="icon-btn" href={product.source.url} target="_blank" rel="noreferrer noopener" title="Open the data sheet" aria-label="Open the data sheet">
              <Icon name="link" size="sm" />
            </a>
          )}
        </div>
      </Field>
    </>
  );
}

/** A number from the product's data sheet: blank while unknown, which rack and room totals flag. */
function LoadField({ label, unit, value, max, readOnly, onChange }: { label: string; unit: string; value: number | undefined; max: number; readOnly: boolean; onChange: (v: number | undefined) => void }) {
  return (
    <Field label={label}>
      <div className="row">
        <TextField
          value={value !== undefined ? String(value) : ""}
          type="number"
          mono
          disabled={readOnly}
          placeholder="Not set"
          onCommit={(v) => {
            const n = Number(v);
            if (v.trim() === "") onChange(undefined);
            else if (Number.isFinite(n) && n > 0 && n <= max) onChange(Math.round(n * 10) / 10);
          }}
        />
        <span className="muted mono nowrap">{unit}</span>
      </div>
    </Field>
  );
}

/** "Brand Model", or the item name while brand and model are blank. */
export function productTitle(p: Product): string {
  return [p.brand, p.model].filter(Boolean).join(" ") || p.name;
}

/** Price for display, or "No price" while it is zero. */
export function productPrice(p: Product): string {
  return p.unitPrice.amount ? formatMoney(p.unitPrice).replace(/\.00$/, "") + (p.priceUnit === "meter" ? "/m" : "") : "No price";
}

/** Under a price: where it came from and how old it is, in the warning colour once it's older than the team allows. */
export function PriceDate({ product, staleDays }: { product: Product; staleDays?: number }) {
  const age = product.unitPrice.amount ? priceAge(product, undefined, staleDays) : null;
  if (!age) return null;
  const when = age.days < 1 ? "dated today" : priceAgeText(age.days);
  return (
    <div className={`price-date text-caption ${age.stale ? "stale" : "faint"}`} title={new Date(product.priceUpdatedAt!).toLocaleString()}>
      {age.stale && <Icon name="alert" size="xs" />}
      <span className="ellipsis">
        {product.priceSource ? `${product.priceSource} · ` : ""}
        {when}
      </span>
    </div>
  );
}
