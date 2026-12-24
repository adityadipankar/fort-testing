import type { Product, RoomDesign } from "./model";

/**
 * A team library item where it is used: each flowmap keeps its own copy of the
 * product, and an edit to the library item can be carried to those copies.
 */

/** The facts about a product that are the same on every job. */
const FACTS = ["name", "brand", "model", "sku", "category", "itemType", "screenInches", "cableSignal", "rackUnits", "powerW", "poeDrawW", "poeBudgetW", "weightKg", "source"] as const satisfies readonly (keyof Product)[];

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** Whether a flowmap's product is a copy of this library item. A device made separate has a copy under its own id, so the same brand, model and part number count too. */
export function isCopyOf(product: Product, item: Product): boolean {
  return (
    product.id === item.id ||
    (!!product.brand.trim() && !!product.model.trim() && product.category === item.category && same(item.brand, product.brand) && same(item.model, product.model) && same(item.sku, product.sku))
  );
}

/** The team library's item for a product in a flowmap. */
export function libraryItemOf(product: Product, library: readonly Product[]): Product | undefined {
  return library.find((x) => x.id === product.id) ?? library.find((x) => isCopyOf(product, x));
}

const money = (m: Product["unitCost"]) => (m?.amount ? `${m.amount} ${m.currency}` : "");
const json = (x: unknown) => JSON.stringify(x ?? null);

/** One copy with the edit from `before` to `after` made on it. The very same object when nothing changes. */
function editCopy(copy: Product, before: Product, after: Product): Product {
  const next: Record<string, unknown> = { ...copy };
  for (const f of FACTS) if (json(before[f]) !== json(after[f])) next[f] = after[f];
  // What is decided per job moves only where the job still has the library's value, or none.
  const standard = (was: unknown, now: unknown, has: unknown) => json(was) !== json(now) && (!has || json(has) === json(was));
  if (copy.priceUnit === before.priceUnit) {
    if (standard(money(before.unitPrice), money(after.unitPrice), money(copy.unitPrice))) {
      next.unitPrice = after.unitPrice;
      next.priceUpdatedAt = after.priceUpdatedAt;
      next.priceSource = after.priceSource;
      delete next.priceBasis;
    }
    // A cost in another currency than the price would make the margin meaningless.
    if (after.unitCost && after.unitCost.currency === (next.unitPrice as Product["unitPrice"]).currency && standard(money(before.unitCost), money(after.unitCost), money(copy.unitCost))) next.unitCost = after.unitCost;
    if (standard(before.labourHours || 0, after.labourHours || 0, copy.labourHours || 0)) next.labourHours = after.labourHours ?? 0;
    if (before.priceUnit !== after.priceUnit && json(next.unitPrice) === json(after.unitPrice)) next.priceUnit = after.priceUnit;
  }
  if (standard(before.labourRateId || "", after.labourRateId || "", copy.labourRateId || "")) next.labourRateId = after.labourRateId;
  if ((before.defaultQuantity ?? 1) !== (after.defaultQuantity ?? 1)) next.defaultQuantity = after.defaultQuantity;
  return json(next) === json(copy) ? copy : (next as Product);
}

/**
 * A flowmap after a library item was edited: its copies of the item take the
 * changed facts, and the changed price, cost, install time and quantity
 * wherever nobody set another one for the job. The same design when it doesn't
 * use the item, or nothing changes for it.
 */
export function applyLibraryEdit(design: RoomDesign, before: Product, after: Product): RoomDesign {
  const products = { ...design.products };
  const copies = new Set<string>();
  let changed = false;
  for (const [id, p] of Object.entries(design.products)) {
    if (!isCopyOf(p, before)) continue;
    copies.add(id);
    const next = editCopy(p, before, after);
    if (next === p) continue;
    products[id] = { ...next, id };
    changed = true;
  }
  const [was, now] = [before.defaultQuantity ?? 1, after.defaultQuantity ?? 1];
  const objects = was === now ? design.objects : design.objects.map((o) => (o.productId && copies.has(o.productId) && o.bomQuantity === was ? ((changed = true), { ...o, bomQuantity: now }) : o));
  return changed ? { ...design, products, objects } : design;
}
