import { bomByProduct, generateBom, setLineNotes, type BomLine } from "./bom";
import { ASSUMED_NOTE, ASSUMED_SUFFIX, ESTIMATE_NOTE, INSTALL_LINE, isEstimated, withInstallation } from "./indicative";
import { removeObject } from "./mapping";
import { BomItem, type Money, type OtherParty, type Product, type RoomDesign } from "./model";
import { isItemType } from "./itemTypes";
import { rekeyProduct, updateProduct, type ProductLookup } from "./ops";
import type { Pricing } from "./pricing";
import { picksForTier, tierDesign } from "./tiers";

/**
 * The list someone checks before a budget proposal goes out (Rigg Survey): one
 * line per item in a tier, with edits that go straight into the flowmap and
 * its BOM, so the web shows what was sent.
 */
export interface QuoteLine {
  key: string;
  kind: "device" | "cable" | "labour" | "extra";
  name: string;
  brand: string;
  model: string;
  quantity: number;
  unit: BomLine["priceUnit"];
  unitPrice: Money;
  total: Money;
  /** Our rough price (or our installation share), until someone types their own. */
  estimated: boolean;
  /** Nobody surveyed it: we added it because the room needs one. */
  assumed: boolean;
  /** Nobody has priced it. */
  unpriced: boolean;
  /** Someone else supplies it, so it has no price. */
  suppliedBy?: OtherParty;
  /** The amount can be typed: not for ready-made leads (one per cable on the drawing) or hours. */
  canCount: boolean;
  /** The name and price can be typed: not for hours, which come from the team's labour rates, nor for what someone else supplies. */
  canEdit: boolean;
  productId?: string;
  itemId?: string;
  sourceIds: string[];
}

export interface QuoteList {
  lines: QuoteLine[];
  subtotal: Money | null;
  taxes: { name: string; percent: number; amount: Money }[];
  total: Money | null;
}

const NO_PRODUCT: ProductLookup = () => undefined;

/** The list in one tier, devices first, then cables, labour and added lines. */
export function quoteLines(design: RoomDesign, tier: string, pricing?: Pricing, lookup: ProductLookup = NO_PRODUCT): QuoteList {
  const d = tierDesign(design, picksForTier(design, tier, pricing)).design;
  const bom = generateBom(d, lookup, pricing);
  const groups = bomByProduct(bom.lines).flatMap((g) => g.lines);
  const kind = (l: BomLine): QuoteLine["kind"] => (l.labour ? "labour" : l.itemId ? "extra" : l.category === "cable" ? "cable" : "device");
  const order: QuoteLine["kind"][] = ["device", "cable", "labour", "extra"];
  const lines = groups
    .map((l): QuoteLine => {
      const k = kind(l);
      return {
        key: l.key,
        kind: k,
        name: l.name,
        brand: l.brand,
        model: l.model,
        quantity: l.quantity,
        unit: l.priceUnit,
        unitPrice: l.unitPrice,
        total: l.total,
        estimated: l.suppliedBy ? false : k === "extra" ? l.itemId!.startsWith("est_") && l.notes === ESTIMATE_NOTE : k !== "labour" && (isEstimated(d.products[l.productId]) || l.notes === ESTIMATE_NOTE),
        assumed: l.notes === ASSUMED_NOTE,
        unpriced: !l.unitPrice.amount && !l.suppliedBy,
        ...(l.suppliedBy ? { suppliedBy: l.suppliedBy } : {}),
        canCount: k === "device" ? !l.sourceIds.some((id) => d.racks.some((r) => r.id === id)) : k === "extra" || (k === "cable" && l.priceUnit === "meter"),
        canEdit: k !== "labour" && !l.suppliedBy,
        ...(k === "device" || k === "cable" ? { productId: l.productId } : {}),
        ...(l.itemId ? { itemId: l.itemId } : {}),
        sourceIds: l.sourceIds,
      };
    })
    .sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind));
  return { lines, subtotal: bom.subtotal, taxes: bom.taxes.map(({ name, percent, amount }) => ({ name, percent, amount })), total: bom.grandTotal };
}

export interface QuoteEdit {
  name?: string;
  brand?: string;
  model?: string;
  quantity?: number;
  /** In the currency the list is shown in. */
  unitPrice?: Money;
}

/** A line changed. The same product in other tiers changes with it; other tiers' own products don't. */
export function editQuoteLine(design: RoomDesign, line: QuoteLine, edit: QuoteEdit, pricing?: Pricing): RoomDesign {
  const { quantity, ...text } = edit;
  const patch: Partial<Pick<Product, "name" | "brand" | "model" | "unitPrice">> = {};
  if (text.name?.trim()) patch.name = text.name.trim();
  if (text.brand !== undefined) patch.brand = text.brand.trim();
  if (text.model !== undefined) patch.model = text.model.trim();
  if (text.unitPrice && text.unitPrice.amount !== line.unitPrice.amount) patch.unitPrice = text.unitPrice;
  let d = design;
  if (line.itemId) {
    // Once edited it is theirs: no longer an estimate, and no longer worked out again.
    d = { ...d, bomExtras: (d.bomExtras ?? []).map((x) => (x.id === line.itemId ? { ...x, ...patch, ...(quantity !== undefined ? { quantity } : {}), notes: x.notes === ESTIMATE_NOTE ? "" : x.notes } : x)) };
    return withInstallation(d, pricing);
  }
  if (line.productId && line.canEdit && Object.keys(patch).length && d.products[line.productId]) d = updateProduct(d, line.productId, patch);
  const counted = quantity !== undefined && line.canCount && quantity !== line.quantity;
  if (counted) d = setQuantity(d, line, quantity);
  if (counted || Object.keys(patch).length) d = confirmed(d, line);
  return withInstallation(d, pricing);
}

/** Someone looked at a line and changed it: it no longer reads as our guess. */
function confirmed(d: RoomDesign, line: QuoteLine): RoomDesign {
  const ids = new Set(line.sourceIds);
  const ours = (d.bomNotes ?? []).filter((n) => ids.has(n.id) && (n.text === ESTIMATE_NOTE || n.text === ASSUMED_NOTE)).map((n) => n.id);
  if (!ours.length) return d;
  const plain = <T extends { id: string; name: string }>(x: T): T => (ids.has(x.id) && x.name.endsWith(ASSUMED_SUFFIX) ? { ...x, name: x.name.slice(0, -ASSUMED_SUFFIX.length) } : x);
  return setLineNotes({ ...d, objects: d.objects.map(plain), racks: d.racks.map(plain) }, [{ line: { sourceIds: ours }, text: "" }]);
}

function setQuantity(design: RoomDesign, line: QuoteLine, wanted: number): RoomDesign {
  if (line.kind === "cable") {
    if (!(wanted > 0) || !line.quantity) return design;
    const ids = new Set(line.sourceIds);
    const runs = design.connections.filter((c) => ids.has(c.id));
    // Each run is billed to the half metre, so the last one takes what rounding leaves over.
    const half = (m: number) => Math.max(0.5, Math.round(m * 2) / 2);
    let left = wanted;
    const length = new Map(
      runs.map((c, i) => {
        const m = i === runs.length - 1 ? half(left) : half(((c.cable.lengthM ?? 0) * wanted) / line.quantity);
        left -= m;
        return [c.id, m] as const;
      }),
    );
    return { ...design, connections: design.connections.map((c) => (length.has(c.id) ? { ...c, cable: { ...c.cable, lengthM: length.get(c.id)! } } : c)) };
  }
  const n = Math.max(1, Math.round(wanted));
  const on = design.objects.filter((o) => line.sourceIds.includes(o.id));
  if (!on.length) return design;
  // Fewer: the last ones come off the flowmap. More: the last one counts for the rest.
  let d = design;
  const keep = on.slice(0, Math.min(on.length, n));
  for (const o of on.slice(keep.length)) d = removeObject(d, o.id);
  const extra = n - keep.length;
  const last = keep.at(-1)!;
  return { ...d, objects: d.objects.map((o) => (keep.some((k) => k.id === o.id) ? { ...o, bomQuantity: o.id === last.id ? 1 + extra : 1 } : o)) };
}

/** A line taken off: its devices leave the flowmap with their cables; a cable only leaves the BOM. */
export function removeQuoteLine(design: RoomDesign, line: QuoteLine, pricing?: Pricing): RoomDesign {
  const ids = new Set(line.sourceIds);
  let d = design;
  if (line.itemId) return { ...d, bomExtras: (d.bomExtras ?? []).filter((x) => x.id !== line.itemId) };
  if (line.kind === "labour") d = { ...d, products: Object.fromEntries(Object.entries(d.products).map(([id, p]) => [id, p.labourHours ? { ...p, labourHours: 0 } : p])) };
  else if (line.kind === "cable") d = { ...d, connections: d.connections.map((c) => (ids.has(c.id) ? { ...c, cable: { ...c.cable, productId: undefined } } : c)) };
  else {
    // A rack comes off the BOM; what's mounted in it stays.
    d = { ...d, racks: d.racks.map((r) => (ids.has(r.id) ? { ...r, productId: undefined } : r)) };
    for (const o of design.objects) if (ids.has(o.id)) d = removeObject(d, o.id);
  }
  return withInstallation(d, pricing);
}

/** What stops working without a line: names of the items that connect through it ("4 × Ceiling speaker"). Empty when nothing does. */
export function dependsOnLine(design: RoomDesign, line: QuoteLine): string[] {
  if (line.kind !== "device") return [];
  const gone = new Set(line.sourceIds);
  const byId = new Map(design.objects.map((o) => [o.id, o]));
  const category = (id: string) => design.products[byId.get(id)?.productId ?? ""]?.category;
  // Only boxes others run through: taking a screen or a microphone away breaks nothing else.
  const HUBS = new Set(["dsp", "switcher", "network", "control", "speaker", "extender"]);
  const hubs = [...gone].filter((id) => byId.get(id)?.mount === "rack" && HUBS.has(category(id) ?? ""));
  const reached = new Set<string>();
  const queue = [...hubs];
  while (queue.length) {
    const at = queue.pop()!;
    for (const c of design.connections) {
      const other = c.from.objectId === at ? c.to.objectId : c.to.objectId === at ? c.from.objectId : null;
      if (!other || gone.has(other) || reached.has(other) || byId.get(other)?.mount === "rack") continue;
      const signal = byId.get(c.from.objectId)?.ports.find((p) => p.id === c.from.portId)?.signal;
      if (signal === "power") continue;
      reached.add(other);
      // Speakers pass the sound on, so the whole chain goes quiet.
      if (signal === "speaker") queue.push(other);
    }
  }
  const counts = new Map<string, number>();
  for (const id of reached) {
    const o = byId.get(id)!;
    const name = design.products[o.productId ?? ""]?.name ?? o.name;
    counts.set(name, (counts.get(name) ?? 0) + o.bomQuantity);
  }
  return [...counts].map(([name, n]) => (n > 1 ? `${n} × ${name}` : name));
}

/**
 * A line's product as it goes in the team's library, and the design using that copy. `held` is the
 * library's own copy, when it has one: only what the list can change is changed on it. A new one is
 * filed under the tier being looked at. Null for lines that aren't products.
 */
export function quoteLineForLibrary(design: RoomDesign, line: Pick<QuoteLine, "productId">, tier: string, held: Product | undefined, newId: () => string): { design: RoomDesign; item: Product } | null {
  const product = line.productId ? design.products[line.productId] : undefined;
  if (!product) return null;
  if (held) return { design, item: { ...held, name: product.name, brand: product.brand, model: product.model, unitPrice: product.unitPrice, ...(held.priceBasis === "estimate" ? { priceBasis: undefined } : {}) } };
  // A built-in type's id is shared by every team, so theirs gets its own.
  const builtIn = isItemType(product.id);
  const id = builtIn ? newId() : product.id;
  const basis = product.priceBasis === "estimate" ? { priceBasis: undefined } : {};
  const item: Product = { ...product, ...basis, id, itemType: product.itemType ?? (builtIn ? product.id : undefined), tierIds: product.tierIds ?? [tier] };
  const d = rekeyProduct(design, product.id, id);
  return { design: { ...d, products: { ...d.products, [id]: { ...d.products[id]!, ...basis } } }, item };
}

/** A line typed in: installation, shipping, a licence. */
export function addQuoteLine(design: RoomDesign, item: { id: string; name: string; quantity: number; unitPrice: Money }): RoomDesign {
  return { ...design, bomExtras: [...(design.bomExtras ?? []), BomItem.parse(item)] };
}

/** Whether the installation line is still ours (and so follows the equipment). */
export const installationFollows = (d: RoomDesign): boolean => !!d.bomExtras?.some((x) => x.id === INSTALL_LINE && x.notes === ESTIMATE_NOTE);
