import type { DeviceSpec, SpecValue, TeamDeviceTypes } from "./deviceSpecs";
import { deviceKind, deviceTypeOf, kindProduct, specValue, typeSpecs, withSpec } from "./deviceTypes";
import { sameItem } from "./libraryTiers";
import type { BudgetLock, Product, RoomDesign } from "./model";
import { detachProduct, updateProduct, type ProductLookup } from "./ops";
import { fillTiersOf, kindChoice } from "./placeKind";
import type { Pricing } from "./pricing";
import { matchPorts, teamTiers } from "./tiers";

/**
 * A flowmap before and after the client approves a budget (Aditya,
 * 2026-12-24). Before, it shows device types with the specs the room decides,
 * and the products wait in the tiers. After, it shows the products of the
 * budget that was approved, and the tiers are settled.
 *
 * Only what is shown changes. The Standard product stays behind each device
 * while the budget is open, so the BOM and the prices work as always. A
 * flowmap that doesn't use tiers has nothing left to approve and shows its
 * products from the start.
 */

/** Whether the flowmap is still waiting for a budget: something on it has another tier, and no budget is approved. */
export function budgetOpen(design: RoomDesign, pricing?: Pick<Pricing, "tiers">): boolean {
  if (design.budgetLock || !design.tiers) return false;
  const others = teamTiers(pricing).map((t) => t.id);
  const drawn = new Set(design.objects.map((o) => o.productId));
  return Object.entries(design.tiers).some(([id, t]) => drawn.has(id) && Object.keys(t.alternatives).some((tier) => others.includes(tier)));
}

/** The flowmap with the budget the client approved: what is on it is settled, and nothing else can be offered. */
export function lockBudget(design: RoomDesign, lock: BudgetLock): RoomDesign {
  // An empty record rather than none: a missing one means an app that doesn't know tiers saved it.
  return { ...design, tiers: {}, budgetLock: lock };
}

/** The products as a flowmap draws them: while the budget is open, a device's type and specs in place of its brand and model. */
export function drawnLookup(design: RoomDesign, lookup: ProductLookup, pricing?: Pick<Pricing, "tiers" | "deviceTypes">): ProductLookup {
  return budgetOpen(design, pricing) ? asKinds(lookup, pricing?.deviceTypes) : lookup;
}

function asKinds(lookup: ProductLookup, team?: TeamDeviceTypes): ProductLookup {
  const seen = new Map<Product, Product>();
  return (id) => {
    const p = lookup(id);
    if (!p || p.category === "rack" || p.category === "cable") return p;
    let shown = seen.get(p);
    // One whose type can't be told goes by its own name.
    if (!shown) seen.set(p, (shown = { ...p, name: deviceKind(p, team)?.label ?? p.name, brand: "", model: "", sku: "" }));
    return shown;
  };
}

/** The design to draw, for drawings that read products from the design itself. `open`: whether its budget is, when the design was already worked out in one tier. */
export function drawnDesign(design: RoomDesign, lookup: ProductLookup, pricing?: Pick<Pricing, "tiers" | "deviceTypes">, open = budgetOpen(design, pricing)): RoomDesign {
  if (!open) return design;
  const get = asKinds((id) => design.products[id] ?? lookup(id), pricing?.deviceTypes);
  const ids = new Set(design.objects.flatMap((o) => (o.productId ? [o.productId] : [])));
  return { ...design, products: { ...design.products, ...Object.fromEntries([...ids].flatMap((id) => (get(id) ? [[id, get(id)!]] : []))) } };
}

/** The specs the room decides for a device, and what they are now. */
export function flowmapSpecs(product: Product, pricing?: Pick<Pricing, "deviceTypes">): { spec: DeviceSpec; value: SpecValue | undefined }[] {
  const type = deviceTypeOf(product);
  if (!type) return [];
  return typeSpecs(type, pricing?.deviceTypes)
    .filter((s) => s.on === "flowmap")
    .map((spec) => ({ spec, value: specValue(product, type, spec) }));
}

export interface SpecChange {
  design: RoomDesign;
  /** What the device is now. */
  product: Product;
  /** The catalog had a product for it, rather than only the kind of device. */
  chosen: boolean;
}

/**
 * Set a spec on one device. A device whose product doesn't fit any more takes
 * the team's first choice that does, in Standard and in each other tier, or
 * becomes the kind of device itself when the catalog has none. Filling in a
 * spec its product never said keeps the product, and so does a change to one
 * typed in by hand on a flowmap that doesn't use tiers.
 */
export function setDeviceSpec(design: RoomDesign, objectId: string, spec: DeviceSpec, value: SpecValue | undefined, library: readonly Product[], lookup: ProductLookup, newId: (prefix: string) => string, pricing?: Pricing): SpecChange | undefined {
  const o = design.objects.find((x) => x.id === objectId);
  const product = o?.productId ? (design.products[o.productId] ?? lookup(o.productId)) : undefined;
  const type = product && deviceTypeOf(product);
  if (!o || !product || !type) return undefined;
  const was = specValue(product, type, spec);
  if (was === value) return undefined;
  const team = pricing?.deviceTypes;
  const asked = withSpec(product, spec, value);
  const real = !!(product.brand || product.model || product.unitPrice.amount);
  // On a flowmap that doesn't use tiers, a product typed in here (not one of the catalog's) is being described, not asked for.
  const described = real && !budgetOpen(design, pricing) && !library.some((p) => sameItem(p, product));
  // Cleared, still the same kind (a size typed more exactly), or something a real product never said.
  const keeps = value === undefined || described || (was === undefined && real) || deviceKind(asked, team)?.key === deviceKind(product, team)?.key;
  if (keeps) {
    const shared = design.objects.some((x) => x.id !== o.id && x.productId === product.id);
    const id = shared ? newId("pd") : product.id;
    const own = shared ? detachProduct(design, o.id, id, lookup) : design;
    return { design: updateProduct(own, id, { specs: asked.specs, brand: asked.brand, screenInches: asked.screenInches }, lookup), product: { ...asked, id }, chosen: true };
  }
  const choice = kindChoice(kindProduct(asked, team), library, pricing, design, [o]);
  const next = choice ?? { ...kindProduct(asked, team), unitPrice: { amount: 0, currency: product.unitPrice.currency } };
  // The other tiers were chosen for the old specs: they are filled again from what matches.
  const { [product.id]: _old, ...others } = design.tiers ?? {};
  const alone = !design.objects.some((x) => x.id !== o.id && x.productId === product.id);
  const cleared = design.tiers && alone ? { ...design, tiers: others } : design;
  // Its cables stay on: ports in use are matched by what they carry, and one the new device lacks is kept.
  const used = new Set(design.connections.flatMap((c) => [c.from, c.to].flatMap((e) => (e.objectId === o.id ? [e.portId] : []))));
  const swapped: RoomDesign = {
    ...cleared,
    // The design's own copy wins: it may carry edits.
    products: cleared.products[next.id] ? cleared.products : { ...cleared.products, [next.id]: next },
    objects: cleared.objects.map((x) => (x.id === o.id ? { ...x, productId: next.id, ports: matchPorts(x.ports, next.ports, used).ports } : x)),
  };
  const filled = fillTiersOf(swapped, [next.id], library, (id) => swapped.products[id] ?? lookup(id), pricing);
  return { design: filled, product: filled.products[next.id] ?? next, chosen: !!choice };
}
