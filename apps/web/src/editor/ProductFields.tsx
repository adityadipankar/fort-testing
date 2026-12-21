import { formatMoney, priceAge, priceAgeText, productUseCount, type Product, type RoomDesign } from "@signal/core";
import { CurrencySelect } from "../ui/CurrencySelect";
import { Icon } from "../ui/Icon";
import { Field, TextField } from "./PropertiesPanel";

/**
 * The editable details of a product used in a design: what it is, brand,
 * model, part number and price (Rigg has no catalog; the team types these in
 * or starts from an item type or its library). Edits go to the design's copy
 * of the product, so every item that uses it changes together.
 */
export function ProductFields({
  product,
  design,
  readOnly,
  onChange,
  inLibrary,
  onSaveToLibrary,
  onDetach,
  rackUnits,
  priceUnit,
  loads,
  currency,
}: {
  product: Product;
  design: RoomDesign;
  readOnly: boolean;
  onChange: (patch: Partial<Omit<Product, "id">>) => void;
  /** The team library already has this product (saving updates it). */
  inLibrary: boolean;
  onSaveToLibrary?: () => void;
  /** Give the selected item its own copy (shown when others share the product). */
  onDetach?: () => void;
  /** Show the rack-units field (rack-mounted devices). */
  rackUnits?: boolean;
  /** Show "each / per metre" (cables). */
  priceUnit?: boolean;
  /**
   * Show the figures rack and room totals add up: power, weight and PoE for a
   * device ("poe-draw" when it is fed over Ethernet, "poe-supply" for a PoE
   * switch), weight alone for a rack.
   */
  loads?: "device" | "poe-draw" | "poe-supply" | "rack";
  /** The project's currency: a product priced for the first time takes it. */
  currency?: string;
}) {
  const uses = productUseCount(design, product.id);
  const price = product.unitPrice.amount ? String(product.unitPrice.amount / 100) : "";
  return (
    <>
      <Field label="Item">
        <TextField value={product.name} disabled={readOnly} placeholder="What it is" onCommit={(v) => v.trim() && onChange({ name: v.trim() })} />
      </Field>
      <Field label="Brand">
        <TextField value={product.brand} disabled={readOnly} placeholder="Any brand" onCommit={(v) => onChange({ brand: v.trim() })} />
      </Field>
      <Field label="Model">
        <TextField value={product.model} mono disabled={readOnly} placeholder="Model" onCommit={(v) => onChange({ model: v.trim() })} />
      </Field>
      <Field label="Part no.">
        <TextField value={product.sku} mono disabled={readOnly} placeholder="SKU / order code" onCommit={(v) => onChange({ sku: v.trim() })} />
      </Field>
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
            onChange={(code) => onChange({ unitPrice: { ...product.unitPrice, currency: code } })}
          />
        </div>
        <PriceDate product={product} />
      </Field>
      {priceUnit && (
        <Field label="Sold">
          <div className="seg" role="group" aria-label="How it is sold">
            {(["meter", "each"] as const).map((u) => (
              <button key={u} className={product.priceUnit === u ? "on" : ""} aria-pressed={product.priceUnit === u} disabled={readOnly} onClick={() => onChange({ priceUnit: u })}>
                {u === "meter" ? "By the metre" : "Each"}
              </button>
            ))}
          </div>
        </Field>
      )}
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
      {!readOnly && onSaveToLibrary && (
        <button className="btn ghost" onClick={onSaveToLibrary} title="Reuse it in this team's other designs">
          <Icon name="plus" size="xs" /> {inLibrary ? "Update in team library" : "Save to team library"}
        </button>
      )}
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

/** Under a price: where it came from and how old it is, in the warning colour once it's stale. */
export function PriceDate({ product }: { product: Product }) {
  const age = product.unitPrice.amount ? priceAge(product) : null;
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
