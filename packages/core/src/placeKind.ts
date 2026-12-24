import { deviceKind, isKindId, kindMatches } from "./deviceTypes";
import { isItemType } from "./itemTypes";
import { swapDrawn } from "./linePicks";
import { applyTierFill, firstThatFits, libraryGroup, tierFill, tierOrder, withoutTierIds } from "./libraryTiers";
import type { DeviceObject, Product, RoomDesign } from "./model";
import type { ProductLookup } from "./ops";
import { BASE_TIER, type Pricing } from "./pricing";

/**
 * Placing a kind of device, such as "43-inch display", rather than a product:
 * the drawing takes the team's first choice in Standard, and each other tier
 * takes its own (libraryTiers.ts). A tier with nothing of that kind is left
 * for someone to pick.
 */

/** The team's first choice in Standard for a kind of device, with a port for every cable on these devices. Once the client has approved a budget, the first choice in that tier. */
export function kindChoice(type: Product, library: readonly Product[], pricing?: Pricing, design?: RoomDesign, using: readonly DeviceObject[] = []): Product | undefined {
  const team = pricing?.deviceTypes;
  const { key, known, kind } = libraryGroup(type, team);
  if (!known) return undefined;
  const alike = (p: Product) => {
    const have = kind && deviceKind(p, team);
    return kind ? !!have && kindMatches(kind, have) : libraryGroup(p, team).key === key;
  };
  const ordered = tierOrder(library.filter(alike), design?.budgetLock?.tier ?? BASE_TIER, pricing);
  const pick = design ? firstThatFits(design, using, ordered) : ordered.find((p) => !p.discontinued);
  return pick && withoutTierIds(pick);
}

/** The other tiers of some products filled in from the catalog. */
export function fillTiersOf(design: RoomDesign, productIds: readonly string[], library: readonly Product[], lookup: ProductLookup, pricing?: Pricing): RoomDesign {
  return applyTierFill(design, tierFill(design, library, lookup, pricing).filter((f) => productIds.includes(f.productId)));
}

/** A kind on the drawing, as devices arrive from a site survey, that the catalog has a product for. */
export interface KindFill {
  typeId: string;
  product: Product;
  objects: DeviceObject[];
}

/** The kinds on a flowmap the catalog can turn into products. One someone gave a brand, a model or a price is a product already. */
export function kindFills(design: RoomDesign, library: readonly Product[], lookup: ProductLookup, pricing?: Pricing): KindFill[] {
  const byType = new Map<string, DeviceObject[]>();
  for (const o of design.objects) if (o.productId && (isItemType(o.productId) || isKindId(o.productId))) byType.set(o.productId, [...(byType.get(o.productId) ?? []), o]);
  return [...byType].flatMap(([typeId, objects]) => {
    const type = design.products[typeId] ?? lookup(typeId);
    if (!type || type.brand || type.model || type.unitPrice.amount) return [];
    const product = kindChoice(type, library, pricing, design, objects);
    return product ? [{ typeId, product, objects }] : [];
  });
}

/** The flowmap with those kinds turned into products, cables kept, and their other tiers filled in. */
export function applyKindFills(design: RoomDesign, fills: readonly KindFill[], library: readonly Product[], lookup: ProductLookup, pricing?: Pricing): RoomDesign {
  const drawn = fills.reduce((d, f) => swapDrawn(d, f.typeId, f.product), design);
  return fillTiersOf(drawn, fills.map((f) => f.product.id), library, lookup, pricing);
}
