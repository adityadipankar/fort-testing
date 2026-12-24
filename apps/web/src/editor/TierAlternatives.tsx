import {
  BASE_TIER,
  BomItem,
  applyTierFill,
  chooseWith,
  formatMoney,
  productUseCount,
  setAlternative,
  setAlternativeExtras,
  teamTiers,
  tierDesign,
  tierFill,
  tierGroups,
  updateProduct,
  type DeviceObject,
  type Pricing,
  type Product,
  type RoomDesign,
  type TeamTier,
} from "@signal/core";
import { useMemo, useState } from "react";
import { Icon } from "../ui/Icon";
import { Logo } from "../ui/Logo";
import type { Anchor } from "../ui/Popover";
import { Select } from "../ui/Select";
import { ProductFields, productPrice, productTitle } from "./ProductFields";
import { Field, TextField } from "./PropertiesPanel";

interface Props {
  object: DeviceObject;
  /** What the device is on the drawing. */
  product: Product;
  design: RoomDesign;
  readOnly: boolean;
  currency?: string;
  pricing?: Pricing;
  library: Product[];
  lookup: (id: string) => Product | undefined;
  newId: (prefix: string) => string;
  apply: (d: RoomDesign, key?: string) => void;
  /** Open the product picker for a tier. */
  pick: (tier: string, at: Anchor) => void;
  saveToLibrary: (p: Product) => void;
}

/**
 * The selected device's budget tiers: what it is on the drawing, and what it
 * becomes in each of the team's other tiers. Tiers left empty use what's on
 * the drawing. Hidden while there's nothing to show and nothing to edit.
 */
export function TierAlternatives(p: Props) {
  const { product, design, readOnly, apply } = p;
  const tiers = teamTiers(p.pricing);
  const mine = design.tiers?.[product.id];
  const [open, setOpen] = useState<string | null>(null);
  const has = tiers.some((t) => mine?.alternatives[t.id]);
  // What the library's tier picks can fill in, for this device and for the whole flowmap.
  const fills = useMemo(() => (readOnly ? [] : tierFill(design, p.library, p.lookup, p.pricing)), [readOnly, design, p.library, p.lookup, p.pricing]);
  const here = fills.filter((f) => f.productId === product.id);
  if (tiers.length < 2 || (readOnly && !has)) return null;

  const base = tiers.find((t) => t.id === BASE_TIER)!;
  // Other products with tiers, one entry per set, that this one can be chosen together with.
  const others = tierGroups(design, p.pricing).filter((g) => !(g.productIds.length === 1 && g.productIds[0] === product.id));
  const together = others.find((g) => g.productIds.includes(product.id));
  const names = (ids: string[]) =>
    ids
      .filter((id) => id !== product.id)
      .map((id) => p.lookup(id))
      .filter((x): x is Product => !!x)
      .map(productTitle)
      .join(", ");
  return (
    <div className="section">
      <h3>Budget tiers</h3>
      <div className="tier-list">
        {tiers.map((t) =>
          t.id === BASE_TIER ? (
            <div key={t.id} className="tier-row">
              <span className="tier-name ellipsis">{t.name}</span>
              <span className="tier-same grow">
                <span className="ellipsis">{productTitle(product)}</span>
                <span className="muted text-caption">On the drawing · {productPrice(product)}</span>
              </span>
            </div>
          ) : (
            <TierRow key={t.id} {...p} tier={t} base={base} open={open === t.id} setOpen={(v) => setOpen(v ? t.id : null)} />
          ),
        )}
      </div>
      {fills.length > 0 && (
        <div className="tier-fill">
          {here.length > 0 && (
            <button className="btn" onClick={() => apply(applyTierFill(design, here))} title={here.map((f) => `${f.tier.name}: ${productTitle(f.product)}, ${productPrice(f.product)}`).join("\n")}>
              <Icon name="library" size="xs" /> Fill from the library
            </button>
          )}
          {fills.length > here.length && (
            <button className="btn ghost" onClick={() => apply(applyTierFill(design, fills))} title="Give every device on this flowmap your library's first choice in each tier it has none for. Alternatives you chose stay.">
              Fill the whole flowmap ({fills.length})
            </button>
          )}
        </div>
      )}
      {has && (others.length > 0 || together) && (
        <Field label="Choose with">
          <Select
            aria-label="Choose with"
            title="Devices chosen together always change tier together, like a codec and the camera it drives."
            disabled={readOnly}
            value={together ? together.id : ""}
            onChange={(e) => {
              const g = others.find((x) => x.id === e.target.value);
              apply(chooseWith(design, product.id, g?.productIds.find((id) => id !== product.id)));
            }}
          >
            <option value="">On its own</option>
            {others.map((g) => (
              <option key={g.id} value={g.id}>
                {names(g.productIds)}
              </option>
            ))}
          </Select>
        </Field>
      )}
    </div>
  );
}

/**
 * With nothing selected: the tiers the library's picks can fill across the
 * whole flowmap. Gone once they are filled in.
 */
export function TierFillSection({ design, library, lookup, pricing, readOnly, apply }: Pick<Props, "design" | "library" | "lookup" | "pricing" | "readOnly" | "apply">) {
  const fills = useMemo(() => (readOnly ? [] : tierFill(design, library, lookup, pricing)), [readOnly, design, library, lookup, pricing]);
  if (!fills.length) return null;
  const devices = new Set(fills.map((f) => f.productId)).size;
  return (
    <div className="section">
      <h3>Budget tiers</h3>
      <p className="hint">
        Your library has products for {devices} product{devices === 1 ? "" : "s"} on this flowmap. The drawing stays as it is, and alternatives you chose are kept.
      </p>
      <div className="tier-fill">
        <button className="btn" onClick={() => apply(applyTierFill(design, fills))}>
          <Icon name="library" size="xs" /> Fill {fills.length} alternative{fills.length === 1 ? "" : "s"}
        </button>
      </div>
    </div>
  );
}

function TierRow(p: Props & { tier: TeamTier; base: TeamTier; open: boolean; setOpen: (v: boolean) => void }) {
  const { tier, product, design, readOnly, apply } = p;
  const alt = design.tiers?.[product.id]?.alternatives[tier.id];
  const other = alt && p.lookup(alt.productId);
  const at = (e: React.MouseEvent): Anchor => ({ x: e.clientX - 380, y: e.clientY - 40 });
  if (!alt || !other)
    return (
      <div className="tier-row">
        <span className="tier-name ellipsis">{tier.name}</span>
        {readOnly ? (
          <span className="muted grow">Same as {p.base.name}</span>
        ) : (
          <button className="btn ghost tier-add" onClick={(e) => p.pick(tier.id, at(e))} title={`Choose what this becomes in ${tier.name}. Left empty, it stays the same as ${p.base.name}.`}>
            <Icon name="plus" size="xs" /> Add alternative
          </button>
        )}
      </div>
    );
  const extras = alt.extras ?? [];
  const setExtras = (next: BomItem[]) => apply(setAlternativeExtras(design, product.id, tier.id, next));
  const setExtra = (id: string, patch: Partial<BomItem>) => setExtras(extras.map((x) => (x.id === id ? { ...x, ...patch } : x)));
  const sameCurrency = other.unitPrice.amount && product.unitPrice.amount && other.unitPrice.currency === product.unitPrice.currency;
  const diff = sameCurrency ? other.unitPrice.amount - product.unitPrice.amount : null;
  const problems = [...new Set(tierDesign(design, { [product.id]: tier.id }).problems.map((x) => x.message))];
  const uses = productUseCount(design, other.id);
  return (
    <>
      <div className="tier-row">
        <span className="tier-name ellipsis">{tier.name}</span>
        <button className={`product-btn tier-product ${p.open ? "on" : ""}`} aria-expanded={p.open} onClick={() => p.setOpen(!p.open)}>
          <Logo brand={other.brand} name={other.name} size="row" />
          <span className="grow">
            <div className="sku ellipsis">{productTitle(other)}</div>
            <div className={`sub ellipsis ${other.unitPrice.amount ? "" : "unset"}`}>
              {productPrice(other)}
              {diff !== null && diff !== 0 && ` (${diff > 0 ? "+" : "−"}${formatMoney({ ...other.unitPrice, amount: Math.abs(diff) }).replace(/\.00$/, "")})`}
            </div>
          </span>
          <Icon name={p.open ? "caretUp" : "chevron"} size="xs" />
        </button>
      </div>
      {problems.map((m) => (
        <div key={m} className="tier-note text-caption" role="status">
          <Icon name="alert" size="xs" /> <span>{m}. The cable is still counted.</span>
        </div>
      ))}
      {p.open && (
        <div className="tier-edit">
          {!readOnly && (
            <div className="row">
              <button className="btn grow" onClick={(e) => p.pick(tier.id, at(e))}>
                Change
              </button>
              <button className="btn grow" onClick={() => (p.setOpen(false), apply(setAlternative(design, product.id, tier.id, undefined)))} title={`${tier.name} goes back to the same as ${p.base.name}`}>
                Remove
              </button>
            </div>
          )}
          <ProductFields
            product={other}
            design={design}
            readOnly={readOnly}
            currency={p.currency}
            pricing={p.pricing}
            rackUnits={p.object.placement.kind === "rack"}
            loads={other.poeBudgetW || other.category === "network" ? "poe-supply" : other.poeDrawW ? "poe-draw" : "device"}
            onChange={(patch) => apply(updateProduct(design, other.id, patch, p.lookup))}
            library={p.library}
            inLibrary={p.library.some((x) => x.id === other.id)}
            onSaveToLibrary={() => p.saveToLibrary(other)}
          />
          {uses === 1 && <div className="muted text-caption">Also used on the drawing. Changes here apply there too.</div>}
          {(extras.length > 0 || !readOnly) && (
            <div className="tier-extras">
              <div className="text-caption muted">Comes with, per device</div>
              {extras.map((x) => (
                <div key={x.id} className="tier-extra">
                  <TextField value={x.name} disabled={readOnly} placeholder="Mount, license…" title="What comes with it" onCommit={(v) => setExtra(x.id, { name: v.trim() })} />
                  <TextField
                    value={String(x.quantity)}
                    type="number"
                    mono
                    disabled={readOnly}
                    title="Quantity for each device"
                    onCommit={(v) => Number(v) > 0 && setExtra(x.id, { quantity: Number(v) })}
                  />
                  <TextField
                    value={x.unitPrice.amount ? String(x.unitPrice.amount / 100) : ""}
                    type="number"
                    mono
                    placeholder="0.00"
                    disabled={readOnly}
                    title={`Unit price, ${x.unitPrice.currency}`}
                    onCommit={(v) => Number(v) >= 0 && setExtra(x.id, { unitPrice: { ...x.unitPrice, amount: Math.round(Number(v) * 100) } })}
                  />
                  {!readOnly && (
                    <button className="icon-btn small" title="Remove this line" aria-label="Remove this line" onClick={() => setExtras(extras.filter((y) => y.id !== x.id))}>
                      <Icon name="trash" size="xs" />
                    </button>
                  )}
                </div>
              ))}
              {!readOnly && extras.length < 20 && (
                <button
                  className="btn ghost tier-add"
                  onClick={() => setExtras([...extras, BomItem.parse({ id: p.newId("bi"), unitPrice: { amount: 0, currency: other.unitPrice.amount ? other.unitPrice.currency : (p.currency ?? other.unitPrice.currency) } })])}
                >
                  <Icon name="plus" size="xs" /> Add a line
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </>
  );
}
