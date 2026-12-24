import {
  BASE_TIER,
  BomItem,
  applyKindFills,
  applyTierFill,
  chooseWith,
  formatMoney,
  keepStandard,
  keepsStandard,
  kindFills,
  libraryGroup,
  needsPick,
  productUseCount,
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
import { useMemo, useState, type ReactNode } from "react";
import { Icon } from "../ui/Icon";
import { Logo } from "../ui/Logo";
import type { Anchor } from "../ui/Popover";
import { Select } from "../ui/Select";
import { ItemValues } from "./ItemValues";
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
  /** The product just started from scratch, whose values open by themselves. */
  fillIn?: string;
  onFillIn?: () => void;
}

/**
 * The selected device in each of the team's budget tiers, worked like the BOM:
 * the tiers as a switch above the product, and one set of details below for the
 * tier chosen. The drawing's own tier shows `children`; the others show what
 * the device becomes there. Hidden while there's nothing to show and nothing
 * to edit, which leaves the children alone.
 */
export function DeviceTiers(p: Props & { children: ReactNode; lineTotal: (product: Product, extras?: BomItem[]) => ReactNode }) {
  const { product, design, readOnly, apply } = p;
  const tiers = teamTiers(p.pricing);
  const mine = design.tiers?.[product.id];
  const [picked, setPicked] = useState<string>(BASE_TIER);
  // What the library's tier picks can fill in, for this device and for the whole flowmap.
  const fills = useMemo(() => (readOnly ? [] : tierFill(design, p.library, p.lookup, p.pricing)), [readOnly, design, p.library, p.lookup, p.pricing]);
  const here = fills.filter((f) => f.productId === product.id);
  const has = tiers.some((t) => mine?.alternatives[t.id]);
  const base = tiers.find((t) => t.id === BASE_TIER)!;
  // Once the client has approved a budget there is one product, and nothing left to compare.
  if (tiers.length < 2 || design.budgetLock || (readOnly && !has))
    return (
      <>
        <h3>Device</h3>
        {p.children}
        {p.lineTotal(product)}
      </>
    );

  // A tier removed from the team's settings while it was open.
  const tier = tiers.find((t) => t.id === picked) ?? base;
  const chosen = (t: TeamTier) => {
    const alt = mine?.alternatives[t.id];
    return alt && alt.productId !== product.id ? p.lookup(alt.productId) : undefined;
  };
  const same = (t: TeamTier) => keepsStandard(design, product.id, t.id);
  /** Nobody decided, in a tier the flowmap uses. */
  const needs = (t: TeamTier) => needsPick(design, t.id, p.pricing).some((n) => n.productId === product.id);
  const trouble = (t: TeamTier) => (chosen(t) ? [...new Set(tierDesign(design, { [product.id]: t.id }).problems.map((x) => x.message))] : []);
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
  const other = tier.id === BASE_TIER ? undefined : chosen(tier);
  return (
    <>
      <h3>Device</h3>
      <div className="tier-head">
        <div className="seg" role="group" aria-label="Budget tier">
          {tiers.map((t) => {
            const x = t.id === BASE_TIER ? product : chosen(t);
            const problems = needs(t) ? ["Needs a pick"] : trouble(t);
            return (
              <button
                key={t.id}
                className={t === tier ? "on" : x ? "" : "same"}
                aria-pressed={t === tier}
                onClick={() => setPicked(t.id)}
                title={[...(t.description ? [t.description] : []), x ? `${productTitle(x)}, ${productPrice(x)}` : same(t) ? `Same as ${base.name}` : "No product yet", ...problems].join("\n")}
              >
                <span className="ellipsis">{t.name}</span>
                {problems.length > 0 && <Icon name="alert" size="xs" />}
              </button>
            );
          })}
        </div>
      </div>
      {tier.id === BASE_TIER ? (
        p.children
      ) : other ? (
        <TierDetails key={tier.id} {...p} tier={tier} base={base} other={other} problems={trouble(tier)} />
      ) : (
        <NoAlternative {...p} tier={tier} base={base} same={same(tier)} needs={needs(tier)} first={here.find((f) => f.tier.id === tier.id)?.product} />
      )}
      {fills.length > 0 && (
        <div className="tier-fill">
          {here.length > 0 && !here.some((f) => f.tier.id === tier.id) && (
            <button className="btn" onClick={() => apply(applyTierFill(design, here))} title={here.map((f) => `${f.tier.name}: ${productTitle(f.product)}, ${productPrice(f.product)}`).join("\n")}>
              <Icon name="library" size="xs" /> Fill tiers from the catalog
            </button>
          )}
          {fills.length > here.length && (
            <button className="btn ghost" onClick={() => apply(applyTierFill(design, fills))} title="Give every device on this flowmap your team catalog's first choice in each tier it has none for. Alternatives you chose stay.">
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
    </>
  );
}

/** A tier with nothing of its own for the device: the same as the drawing on purpose, or still to be picked. */
function NoAlternative({ tier, base, same, needs, first, ...p }: Props & { tier: TeamTier; base: TeamTier; same: boolean; needs: boolean; first?: Product }) {
  const kind = libraryGroup(p.product, p.pricing?.deviceTypes);
  return (
    <div className="tier-fill">
      {same ? (
        <p className="hint">
          {tier.name} uses the same device as {base.name}.
        </p>
      ) : (
        <div className={`tier-note text-caption${needs ? "" : " muted"}`} role={needs ? "status" : undefined}>
          {needs && <Icon name="alert" size="xs" />}
          <span>
            {needs ? "Needs a pick. " : ""}
            {first ? `Your catalog's first choice is ${productTitle(first)}, ${productPrice(first)}.` : `Your catalog has no ${tier.name} product for this${kind.known ? ` (${kind.label})` : ""}.`}
          </span>
        </div>
      )}
      {!p.readOnly && (
        <>
          {!same && first && (
            <button className="btn" onClick={() => p.apply(applyTierFill(p.design, [{ productId: p.product.id, tier, product: first }]))}>
              Use the first choice
            </button>
          )}
          {!same && first?.id !== p.product.id && (
            <button className="btn" onClick={() => p.apply(keepStandard(p.design, tier.id, p.product.id))} title={`${tier.name} gets the same product as ${base.name}`}>
              Use the {base.name} one
            </button>
          )}
          <button className="btn ghost" onClick={(e) => p.pick(tier.id, anchorAt(e))}>
            <Icon name="plus" size="xs" /> Pick {same ? "another product" : "a product"}
          </button>
        </>
      )}
    </div>
  );
}

const anchorAt = (e: React.MouseEvent): Anchor => ({ x: e.clientX - 380, y: e.clientY - 40 });

const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

/**
 * With nothing selected: what the catalog can do for the whole flowmap, and
 * the tiers where devices still need a pick. Gone once all is decided.
 */
export function TierFillSection({ design, library, lookup, pricing, readOnly, apply }: Pick<Props, "design" | "library" | "lookup" | "pricing" | "readOnly" | "apply">) {
  const fills = useMemo(() => (readOnly ? [] : tierFill(design, library, lookup, pricing)), [readOnly, design, library, lookup, pricing]);
  const kinds = useMemo(() => (readOnly ? [] : kindFills(design, library, lookup, pricing)), [readOnly, design, library, lookup, pricing]);
  const tiers = teamTiers(pricing);
  const base = tiers.find((t) => t.id === BASE_TIER)!;
  const needs = design.budgetLock ? [] : tiers.map((tier) => ({ tier, left: needsPick(design, tier.id, pricing) })).filter((x) => x.left.length);
  if (!fills.length && !kinds.length && !needs.length) return null;
  const devices = new Set(fills.map((f) => f.productId)).size;
  return (
    <div className="section">
      <h3>Budget tiers</h3>
      {kinds.length > 0 && (
        <div className="tier-fill">
          <p className="hint">Your team catalog has products for {plural(kinds.length, "kind")} of device on this flowmap.</p>
          <button className="btn" onClick={() => apply(applyKindFills(design, kinds, library, lookup, pricing))} title={kinds.map((k) => `${lookup(k.typeId)?.name ?? "Device"}: ${productTitle(k.product)}`).join("\n")}>
            <Icon name="library" size="xs" /> Use your products
          </button>
        </div>
      )}
      {fills.length > 0 && (
        <div className="tier-fill">
          <p className="hint">Your team catalog can fill the tiers of {plural(devices, "product")}. The drawing stays as it is, and what you chose is kept.</p>
          <button className="btn" onClick={() => apply(applyTierFill(design, fills))}>
            <Icon name="library" size="xs" /> Fill {plural(fills.length, "pick")}
          </button>
        </div>
      )}
      {needs.map(({ tier, left }) => (
        <div key={tier.id} className="tier-fill">
          <div className="tier-note text-caption" role="status">
            <Icon name="alert" size="xs" />
            <span>
              {plural(left.length, "product")} {left.length === 1 ? "needs" : "need"} a pick in {tier.name}, so it can't go on a proposal yet.
            </span>
          </div>
          {!readOnly && (
            <button className="btn" onClick={() => apply(keepStandard(design, tier.id, ...left.map((n) => n.productId)))} title={left.map((n) => `${n.objects.map((o) => o.ref).join(", ")}: ${n.objects[0]!.name}`).join("\n")}>
              Use {base.name} for all in {tier.name}
            </button>
          )}
        </div>
      ))}
    </div>
  );
}

/** What the device becomes in one tier: the same fields as the device on the drawing, and what comes with it. */
function TierDetails(p: Props & { tier: TeamTier; base: TeamTier; other: Product; problems: string[]; lineTotal: (product: Product, extras?: BomItem[]) => ReactNode }) {
  const { tier, product, other, design, readOnly, apply } = p;
  const extras = design.tiers?.[product.id]?.alternatives[tier.id]?.extras ?? [];
  const setExtras = (next: BomItem[]) => apply(setAlternativeExtras(design, product.id, tier.id, next));
  const setExtra = (id: string, patch: Partial<BomItem>) => setExtras(extras.map((x) => (x.id === id ? { ...x, ...patch } : x)));
  const sameCurrency = other.unitPrice.amount && product.unitPrice.amount && other.unitPrice.currency === product.unitPrice.currency;
  const diff = sameCurrency ? other.unitPrice.amount - product.unitPrice.amount : null;
  const uses = productUseCount(design, other.id);
  return (
    <>
      <div className="item-pick">
        <button className="product-btn" disabled={readOnly} title={readOnly ? undefined : `Pick another product for ${tier.name}`} onClick={(e) => p.pick(tier.id, anchorAt(e))}>
          <Logo brand={other.brand} name={other.name} size="md" />
          <span className="grow">
            <div className="sku ellipsis">{productTitle(other)}</div>
            <div className={`sub ellipsis ${other.unitPrice.amount ? "" : "unset"}`} title={diff ? `Compared with ${p.base.name}` : undefined}>
              {productPrice(other)}
              {!!diff && ` (${diff > 0 ? "+" : "−"}${formatMoney({ ...other.unitPrice, amount: Math.abs(diff) }).replace(/\.00$/, "")})`}
            </div>
          </span>
          {!readOnly && <Icon name="chevron" />}
        </button>
        <ItemValues startOpen={p.fillIn === other.id} onStarted={p.onFillIn}>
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
            onSaveToLibrary={() => p.saveToLibrary(other)}
          />
          {uses === 1 && <div className="muted text-caption">Also used on the drawing. Changes here apply there too.</div>}
          {p.lineTotal(other, extras)}
        </ItemValues>
      </div>
      {p.problems.map((m) => (
        <div key={m} className="tier-note text-caption" role="status">
          <Icon name="alert" size="xs" /> <span>{m}. The cable is still counted.</span>
        </div>
      ))}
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
      {!readOnly && (
        <button className="btn ghost" onClick={() => apply(keepStandard(design, tier.id, product.id))} title={`${tier.name} goes back to the same product as ${p.base.name}`}>
          Use the {p.base.name} one
        </button>
      )}
    </>
  );
}
