import { formatMoney } from "./bom";
import { portGroups } from "./connectors";
import { libraryCellText } from "./libraryGrid";
import type { Product, RoomDesign } from "./model";
import { matchPorts } from "./tiers";

/**
 * A team library item where it is used: each flowmap keeps its own copy of the
 * product. An edit to the item changes no flowmap by itself. The flowmaps that
 * use it are told, and each change is accepted or ignored there.
 */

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

/** What an edit to a library item can change where the item is used. */
export const LIBRARY_ATTRIBUTES = ["name", "brand", "model", "sku", "type", "size", "dimensions", "holes", "rackUnits", "power", "poeDraw", "poeBudget", "weight", "ports", "source", "price", "cost", "hours", "rate", "quantity"] as const;
export type LibraryAttribute = (typeof LIBRARY_ATTRIBUTES)[number];

type Rates = readonly { id: string; name: string }[];
interface Attribute {
  label: string;
  /** The product's own fields it is made of. */
  fields: readonly (keyof Product)[];
  /** Taken along with it, but not a change by themselves. */
  along?: readonly (keyof Product)[];
  text: (p: Product, rates: Rates) => string;
}
const number = (n: number | undefined, unit: string) => (n ? `${n} ${unit}` : "");
const priced = (m: Product["unitCost"], p: Product) => (m?.amount ? formatMoney(m) + (p.priceUnit === "meter" ? " per m" : "") : "");
/** "910 W × 130 D × 165 H mm", with only what is known. */
const dimensionsText = (p: Product) => {
  const known = ([["W", p.widthMm], ["D", p.depthMm], ["H", p.heightMm]] as const).flatMap(([k, v]) => (v ? [`${Math.round(v)} ${k}`] : []));
  return known.length ? `${known.join(" × ")} mm` : "";
};
const ATTRIBUTES: Record<LibraryAttribute, Attribute> = {
  name: { label: "Item", fields: ["name"], text: (p) => p.name },
  brand: { label: "Brand", fields: ["brand"], text: (p) => p.brand },
  model: { label: "Model", fields: ["model"], text: (p) => p.model },
  sku: { label: "Part no.", fields: ["sku"], text: (p) => p.sku },
  type: { label: "Type", fields: ["category", "itemType", "cableSignal"], text: (p) => libraryCellText(p, "type", []) },
  size: { label: "Size", fields: ["screenInches"], text: (p) => number(p.screenInches, "in") },
  dimensions: { label: "Dimensions", fields: ["widthMm", "depthMm", "heightMm"], text: dimensionsText },
  holes: { label: "Mounting holes", fields: ["holesWidthMm", "holesHeightMm"], text: (p) => (p.holesWidthMm && p.holesHeightMm ? `${Math.round(p.holesWidthMm)} × ${Math.round(p.holesHeightMm)} mm` : "") },
  rackUnits: { label: "Rack units", fields: ["rackUnits"], text: (p) => number(p.rackUnits, "U") },
  power: { label: "Power", fields: ["powerW"], text: (p) => number(p.powerW, "W") },
  poeDraw: { label: "PoE draw", fields: ["poeDrawW"], text: (p) => number(p.poeDrawW, "W") },
  poeBudget: { label: "PoE budget", fields: ["poeBudgetW"], text: (p) => number(p.poeBudgetW, "W") },
  weight: { label: "Weight", fields: ["weightKg"], text: (p) => number(p.weightKg, "kg") },
  ports: { label: "Ports", fields: ["ports"], text: (p) => portGroups(p.ports).map((g) => g.label + (g.ports[0]!.connector ? ` (${g.ports[0]!.connector})` : "")).join(", ") },
  source: { label: "Data sheet", fields: ["source"], text: (p) => p.source?.url ?? "" },
  price: { label: "Unit price", fields: ["unitPrice", "priceUnit"], along: ["priceUpdatedAt", "priceSource", "priceBasis"], text: (p) => priced(p.unitPrice, p) },
  cost: { label: "Unit cost", fields: ["unitCost"], text: (p) => priced(p.unitCost, p) },
  hours: { label: "Install time", fields: ["labourHours"], text: (p) => number(p.labourHours, "h") },
  rate: { label: "Labor rate", fields: ["labourRateId"], text: (p, rates) => rates.find((r) => r.id === p.labourRateId)?.name ?? "Team default" },
  quantity: { label: "BOM quantity", fields: ["defaultQuantity"], text: (p) => String(p.defaultQuantity ?? 1) },
};

/** An attribute in a form that compares: nothing, zero and blank are the same, and so is a quantity left at 1. */
function key(p: Product, a: LibraryAttribute): string {
  if (a === "quantity") return String(p.defaultQuantity ?? 1);
  // An amount of nothing has no currency or unit worth telling apart.
  if (a === "price" && !p.unitPrice.amount) return "";
  if (a === "cost" && !p.unitCost?.amount) return "";
  if (a === "ports") return JSON.stringify(p.ports.map((x) => [x.name, x.signal, x.direction, x.connector ?? ""]));
  return JSON.stringify(ATTRIBUTES[a].fields.map((f) => p[f]).map((v) => (v && typeof v === "object" ? Object.entries(v).sort(([x], [y]) => (x < y ? -1 : 1)) : v || null)));
}

/** What differs between two states of a library item, as far as a flowmap is concerned (not its tier or place in it). */
export const libraryDiff = (before: Product, after: Product): LibraryAttribute[] => LIBRARY_ATTRIBUTES.filter((a) => key(before, a) !== key(after, a));

/** `to` with these attributes as `from` has them. */
export function takeAttributes(to: Product, from: Product, attributes: readonly LibraryAttribute[]): Product {
  const next: Record<string, unknown> = { ...to };
  for (const a of attributes)
    for (const f of [...ATTRIBUTES[a].fields, ...(ATTRIBUTES[a].along ?? [])]) {
      if (from[f] === undefined) delete next[f];
      else next[f] = from[f];
    }
  return next as Product;
}

/** A library item edited since a flowmap last took or turned down its values. */
export interface LibraryUpdate {
  /** The flowmap's copy (its key in `design.products`). */
  productId: string;
  /** The library item as it is now. */
  item: Product;
  /** The item as this flowmap last reviewed it: attribute by attribute, what was accepted or ignored counts as reviewed. */
  before: Product;
}

export interface LibraryChange {
  attribute: LibraryAttribute;
  label: string;
  /** What this flowmap has, and what the library has now; "" when there is nothing. */
  from: string;
  to: string;
}

const devicesAtStandard = (design: RoomDesign, u: LibraryUpdate) => design.objects.filter((o) => o.productId === u.productId && o.bomQuantity === (u.before.defaultQuantity ?? 1));

/** What is there to review in a flowmap: each used product with the attributes that changed in the library and differ here. */
export function libraryChanges(design: RoomDesign, updates: readonly LibraryUpdate[], rates: Rates = []): { update: LibraryUpdate; copy: Product; changes: LibraryChange[] }[] {
  return updates.flatMap((update) => {
    const copy = design.products[update.productId];
    if (!copy) return [];
    const changes = libraryDiff(update.before, update.item)
      // The quantity is on the devices: only those still at the standard one follow it.
      .filter((a) => (a === "quantity" ? devicesAtStandard(design, update).length > 0 : key(copy, a) !== key(update.item, a)))
      .map((attribute) => {
        const { label, text } = ATTRIBUTES[attribute];
        return { attribute, label, from: text(attribute === "quantity" ? update.before : copy, rates), to: text(update.item, rates) };
      });
    return changes.length ? [{ update, copy, changes }] : [];
  });
}

/** The flowmap with these changes accepted. */
export function acceptLibraryChanges(design: RoomDesign, update: LibraryUpdate, attributes: readonly LibraryAttribute[]): RoomDesign {
  const copy = design.products[update.productId];
  if (!copy) return design;
  const at = new Set(attributes.includes("quantity") ? devicesAtStandard(design, update).map((o) => o.id) : []);
  const bomQuantity = update.item.defaultQuantity ?? 1;
  // Cables stay on the ports that do the same job; one the item no longer has is kept while a cable is on it.
  const ports = attributes.includes("ports");
  const used = new Set(ports ? design.connections.flatMap((c) => [c.from, c.to]).map((e) => `${e.objectId}|${e.portId}`) : []);
  return {
    ...design,
    products: { ...design.products, [update.productId]: { ...takeAttributes(copy, update.item, attributes), id: copy.id } },
    objects: design.objects.map((o) => {
      const next = at.has(o.id) ? { ...o, bomQuantity } : o;
      return ports && o.productId === update.productId ? { ...next, ports: matchPorts(o.ports, update.item.ports, new Set(o.ports.filter((p) => used.has(`${o.id}|${p.id}`)).map((p) => p.id))).ports } : next;
    }),
  };
}
