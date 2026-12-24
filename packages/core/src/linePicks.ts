import { comparable, libraryGroups, portsMissing, sameItem, withoutTierIds, type LibraryGroup } from "./libraryTiers";
import type { DeviceObject, Product, RoomDesign } from "./model";
import type { ProductLookup } from "./ops";
import { BASE_TIER, type Pricing } from "./pricing";
import { chooseWith, keepStandard, matchPorts, setAlternative, teamTiers, tiersMovedTo } from "./tiers";

/**
 * Picking another product on a BOM line: the ones the team's library files
 * under the tier being shown, for the same kind of device, in the team's
 * order (Aditya, 2026-12-23). In another tier that sets the alternative; in the
 * drawing's own tier it changes the flowmap. Devices that share a product
 * always change together, as tiers do.
 */

export interface LinePick {
  /** Missing: the same product as on the drawing. Not current until someone chose it: the device needs a pick. */
  product?: Product;
  current: boolean;
  /** Ports in use that this product has nothing for. On the drawing's own tier such a product can't be picked here. */
  missingPorts: string[];
}

/** The library by kind, ready for `linePicks` (worked out once for a whole BOM). */
export const pickGroups = (library: readonly Product[], pricing?: Pricing): ReadonlyMap<string, LibraryGroup> =>
  new Map(libraryGroups(library, teamTiers(pricing), pricing).map((g) => [g.key, g]));

/** The drawing's products behind a line, by the devices it counts. */
function drawnOn(design: RoomDesign, sourceIds: readonly string[]): string[] {
  const ids = new Set(sourceIds);
  return [...new Set(design.objects.flatMap((o) => (ids.has(o.id) && o.productId ? [o.productId] : [])))];
}

/** What a line can be in a tier. Empty when there is nothing else to pick. `design` is the drawing, not the tier's own design. */
export function linePicks(design: RoomDesign, tier: string, sourceIds: readonly string[], groups: ReadonlyMap<string, LibraryGroup>, lookup: ProductLookup, pricing?: Pick<Pricing, "deviceTypes">): LinePick[] {
  const get = (id: string) => design.products[id] ?? lookup(id);
  const ids = drawnOn(design, sourceIds);
  const drawn = ids[0] ? get(ids[0]) : undefined;
  if (!drawn) return [];
  const chosen = tier === BASE_TIER ? undefined : design.tiers?.[ids[0]!]?.alternatives[tier]?.productId;
  const altId = chosen === ids[0] ? undefined : chosen;
  const now = (altId ? get(altId) : undefined) ?? drawn;
  const using = design.objects.filter((o) => o.productId && ids.includes(o.productId));
  const listed = (comparable(drawn, groups, pricing)?.order[design.budgetLock?.tier ?? tier] ?? []).filter((p) => !p.discontinued);
  // What it is now reads as the flowmap has it: its price may differ from the library's.
  const pick = (product: Product): LinePick => (sameItem(product, now) ? { product: now, current: true, missingPorts: [] } : { product, current: false, missingPorts: portsMissing(design, using, product) });
  const out = listed.filter((p) => tier === BASE_TIER || !sameItem(p, drawn)).map(pick);
  // Something chosen by hand stays in the list, so it's clear what is picked.
  if ((tier === BASE_TIER || altId) && !out.some((x) => x.current)) out.unshift({ product: now, current: true, missingPorts: [] });
  if (tier !== BASE_TIER) out.push({ current: chosen === ids[0], missingPorts: [] });
  return out.some((x) => !x.current) ? out : [];
}

/** The design with that product on the line in that tier (without a product: the same as on the drawing), and the devices it changed. */
export function pickForLine(design: RoomDesign, tier: string, sourceIds: readonly string[], product: Product | undefined): { design: RoomDesign; devices: DeviceObject[] } {
  const ids = drawnOn(design, sourceIds);
  const devices = design.objects.filter((o) => o.productId && ids.includes(o.productId));
  if (tier !== BASE_TIER) return { design: product ? ids.reduce((d, id) => setAlternative(d, id, tier, withoutTierIds(product)), design) : ids.reduce((d, id) => keepStandard(d, tier, id), design), devices };
  return { design: product ? ids.reduce((d, id) => swapDrawn(d, id, withoutTierIds(product)), design) : design, devices };
}

/** Every device with one product gets another, its cables staying on. Its other tiers go with it. */
export function swapDrawn(design: RoomDesign, from: string, product: Product): RoomDesign {
  if (from === product.id) return design;
  const next = design.products[product.id] ?? product;
  const used = new Set(design.connections.flatMap((c) => [`${c.from.objectId}|${c.from.portId}`, `${c.to.objectId}|${c.to.portId}`]));
  let d: RoomDesign = {
    ...design,
    products: { ...design.products, [next.id]: next },
    objects: design.objects.map((o) =>
      o.productId === from ? { ...o, productId: next.id, ports: matchPorts(o.ports, next.ports, new Set(o.ports.filter((x) => used.has(`${o.id}|${x.id}`)).map((x) => x.id))).ports } : o,
    ),
  };
  const old = d.tiers?.[from];
  if (!old) return d;
  // A product that has tiers of its own keeps those.
  const moves = !d.tiers![next.id];
  if (!moves) d = chooseWith(d, from, undefined);
  const { [from]: _gone, ...rest } = d.tiers!;
  return { ...d, tiers: moves ? { ...rest, [next.id]: tiersMovedTo(old, from, next.id) } : rest };
}
