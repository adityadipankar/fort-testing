import { ProductCategory, type BomItem, type Money, type PriceUnit, type Product, type RoomDesign } from "./model";
import { designLookup, type ProductLookup } from "./ops";
import { convertMoney, taxAmount, taxLabel, type Pricing } from "./pricing";

export interface BomLine {
  /** Stable key: productId + location. */
  key: string;
  productId: string;
  brand: string;
  model: string;
  name: string;
  category: ProductCategory;
  /** Area name, rack name, or "Cabling". */
  location: string;
  quantity: number;
  priceUnit: PriceUnit;
  unitPrice: Money;
  total: Money;
  /** The price as entered on the product, when it was converted into the BOM's currency. */
  sourceUnitPrice?: Money;
  /** Object / rack references this line covers, e.g. ["FP-01", "FP-02"]. */
  refs: string[];
  /** Ids of the objects, racks or connections behind this line. */
  sourceIds: string[];
  /** A line typed in rather than counted from the map (a BomItem's id): editable in place. */
  itemId?: string;
  /** Free text typed on an item line. */
  notes?: string;
}

export interface BomGap {
  kind: "object_without_product" | "connection_without_cable" | "cable_without_length" | "unknown_product" | "product_without_price";
  id: string;
  label: string;
}

export interface Bom {
  lines: BomLine[];
  /** Things that are on the map but cannot be priced yet. */
  gaps: BomGap[];
  /** Sum of the lines before tax, or null when lines mix currencies. */
  subtotal: Money | null;
  /** Taxes on the subtotal (only with pricing). */
  taxes: BomTax[];
  /** Grand total: subtotal plus taxes, or null when lines mix currencies. */
  grandTotal: Money | null;
  currencies: string[];
  /** Currencies on products that have no exchange rate into the BOM's currency. */
  missingRates: string[];
}

export interface BomTax {
  id: string;
  name: string;
  percent: number;
  amount: Money;
}

export const CABLING_LOCATION = "Cabling";
/** Where a flowmap BOM's extra lines (shipping, labour, services) are listed. */
export const EXTRAS_LOCATION = "Other items";

/** Cable length rounded up to the next 0.5 m, the usual cut length. */
export function billableLength(lengthM: number): number {
  return Math.ceil(lengthM * 2) / 2;
}

function lineTotal(unit: Money, quantity: number): Money {
  return { amount: Math.round(unit.amount * quantity), currency: unit.currency };
}

/**
 * Derive the bill of materials from a design:
 *  - every object with a product → one unit × bomQuantity, grouped by product and location
 *  - every rack with a product → one line under the rack's name
 *  - every connection with a cable product → grouped under "Cabling",
 *    summed in metres for per-metre cables or counted for each-priced cables
 * Lines are ordered by location (areas in design order, racks, then cabling).
 */
/** BOM location of objects that sit in the room but in no area. */
export const ROOM_LOCATION = "Room (no area)";

export function generateBom(design: RoomDesign, fallback: ProductLookup, pricing?: Pricing): Bom {
  const lookup = designLookup(design, fallback);
  const lines = new Map<string, BomLine>();
  const gaps: BomGap[] = [];
  const locationOrder: string[] = [];

  const areaName = new Map(design.areas.map((a) => [a.id, a.name]));
  const rackName = new Map(design.racks.map((r) => [r.id, `${r.ref} ${r.name}`]));
  for (const a of design.areas) locationOrder.push(a.name);
  locationOrder.push(ROOM_LOCATION);
  for (const r of design.racks) locationOrder.push(`${r.ref} ${r.name}`);
  locationOrder.push(CABLING_LOCATION, EXTRAS_LOCATION);

  const addTo = (product: Product, location: string, qty: number, ref: string | undefined, sourceId: string) => {
    const key = `${product.id}@${location}`;
    let line = lines.get(key);
    if (!line) {
      line = {
        key,
        productId: product.id,
        brand: product.brand,
        model: product.model,
        name: product.name,
        category: product.category,
        location,
        quantity: 0,
        priceUnit: product.priceUnit,
        unitPrice: product.unitPrice,
        total: { amount: 0, currency: product.unitPrice.currency },
        refs: [],
        sourceIds: [],
      };
      lines.set(key, line);
    }
    line.quantity += qty;
    if (ref) line.refs.push(ref);
    line.sourceIds.push(sourceId);
  };

  for (const obj of design.objects) {
    if (!obj.productId) {
      gaps.push({ kind: "object_without_product", id: obj.id, label: `${obj.ref} ${obj.name}` });
      continue;
    }
    const product = lookup(obj.productId);
    if (!product) {
      gaps.push({ kind: "unknown_product", id: obj.id, label: `${obj.ref} ${obj.name}` });
      continue;
    }
    const location =
      obj.placement.kind === "area"
        ? (areaName.get(obj.placement.areaId) ?? "Unassigned area")
        : obj.placement.kind === "rack"
          ? (rackName.get(obj.placement.rackId) ?? "Unassigned rack")
          : ROOM_LOCATION;
    addTo(product, location, obj.bomQuantity, obj.ref, obj.id);
  }

  for (const rack of design.racks) {
    if (!rack.productId) continue;
    const product = lookup(rack.productId);
    if (!product) {
      gaps.push({ kind: "unknown_product", id: rack.id, label: `${rack.ref} ${rack.name}` });
      continue;
    }
    addTo(product, `${rack.ref} ${rack.name}`, 1, rack.ref, rack.id);
  }

  const refOf = new Map(design.objects.map((o) => [o.id, o.ref]));
  for (const c of design.connections) {
    const label = `${refOf.get(c.from.objectId) ?? "?"} → ${refOf.get(c.to.objectId) ?? "?"}`;
    if (!c.cable.productId) {
      gaps.push({ kind: "connection_without_cable", id: c.id, label });
      continue;
    }
    const product = lookup(c.cable.productId);
    if (!product) {
      gaps.push({ kind: "unknown_product", id: c.id, label });
      continue;
    }
    if (product.priceUnit === "meter") {
      if (!c.cable.lengthM) {
        gaps.push({ kind: "cable_without_length", id: c.id, label });
        continue;
      }
      addTo(product, CABLING_LOCATION, billableLength(c.cable.lengthM), undefined, c.id);
    } else {
      addTo(product, CABLING_LOCATION, 1, undefined, c.id);
    }
  }

  const extras = (design.bomExtras ?? []).filter(itemHasContent).map((it) => itemLine(it, EXTRAS_LOCATION));
  return finishBom([...lines.values(), ...extras], gaps, locationOrder, pricing);
}

/** Whether a typed line says anything (empty rows left in a sheet aren't BOM lines). */
export function itemHasContent(it: BomItem): boolean {
  return !!(it.name.trim() || it.brand.trim() || it.model.trim() || it.unitPrice.amount);
}

/** A typed line (BomItem) as a BOM line under `location`. */
export function itemLine(it: BomItem, location: string): BomLine {
  return {
    key: it.id,
    productId: it.id,
    itemId: it.id,
    brand: it.brand,
    model: it.model,
    name: it.name || [it.brand, it.model].filter(Boolean).join(" ") || "Untitled item",
    category: it.category,
    location,
    quantity: it.quantity,
    priceUnit: it.priceUnit,
    unitPrice: it.unitPrice,
    total: { amount: 0, currency: it.unitPrice.currency },
    refs: [],
    sourceIds: [it.id],
    notes: it.notes || undefined,
  };
}

/**
 * Shared end of every BOM: unpriced products listed as gaps, prices
 * converted into the project's currency, lines ordered by location (in
 * `locationOrder`, unknown locations after, in first-seen order), totals and taxes.
 */
export function finishBom(raw: BomLine[], gaps: BomGap[], locationOrder: string[], pricing?: Pricing): Bom {
  const lines = new Map(raw.map((l) => [l.key, l]));
  const order = [...locationOrder];
  for (const l of raw) if (!order.includes(l.location)) order.push(l.location);
  // A product nobody has priced yet: listed once, so the total isn't read as complete.
  const unpriced = new Set<string>();
  for (const l of lines.values())
    if (l.unitPrice.amount === 0 && !unpriced.has(l.productId) && unpriced.add(l.productId)) gaps.push({ kind: "product_without_price", id: l.sourceIds[0]!, label: [l.brand, l.model].filter(Boolean).join(" ") || l.name });

  // Prices in the project's currency, where the team has a rate for them.
  const missing = new Set<string>();
  const convert = (l: BomLine): BomLine => {
    if (!pricing || l.unitPrice.currency === pricing.currency) return l;
    const unit = convertMoney(l.unitPrice, pricing);
    if (!unit) {
      if (l.unitPrice.amount) missing.add(l.unitPrice.currency);
      return l.unitPrice.amount ? l : { ...l, unitPrice: { amount: 0, currency: pricing.currency } };
    }
    return { ...l, unitPrice: unit, sourceUnitPrice: l.unitPrice };
  };

  // Typed lines keep the order they were typed in; counted ones sort by brand and model.
  const typed = new Map(raw.map((l, i) => [l.key, i]));
  const ordered = [...lines.values()]
    .map(convert)
    .map((l) => ({ ...l, total: lineTotal(l.unitPrice, l.quantity) }))
    .sort((a, b) => {
      const byLoc = order.indexOf(a.location) - order.indexOf(b.location);
      if (byLoc !== 0) return byLoc;
      if (a.itemId || b.itemId) return a.itemId && b.itemId ? typed.get(a.key)! - typed.get(b.key)! : a.itemId ? 1 : -1;
      return `${a.brand} ${a.model}`.localeCompare(`${b.brand} ${b.model}`);
    });

  const currencies = [...new Set(ordered.map((l) => l.total.currency))];
  const subtotal: Money | null =
    currencies.length > 1
      ? null
      : {
          amount: ordered.reduce((sum, l) => sum + l.total.amount, 0),
          currency: currencies[0] ?? pricing?.currency ?? "USD",
        };
  const taxes: BomTax[] = subtotal ? (pricing?.taxes ?? []).map((t) => ({ ...t, amount: { amount: taxAmount(subtotal.amount, t.percent), currency: subtotal.currency } })) : [];
  const grandTotal: Money | null = subtotal && { amount: subtotal.amount + taxes.reduce((s, t) => s + t.amount.amount, 0), currency: subtotal.currency };

  return { lines: ordered, gaps, subtotal, taxes, grandTotal, currencies, missingRates: [...missing].sort() };
}

/** Format minor units as a currency string, e.g. 2998000 USD → "$29,980.00". */
export function formatMoney(m: Money, locale = "en-US"): string {
  return new Intl.NumberFormat(locale, { style: "currency", currency: m.currency }).format(m.amount / 100);
}

/** BOM as CSV for export (one row per line plus a total row). */
export function bomToCsv(bom: Bom): string {
  const esc = (v: string | number) => {
    const s = String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const rows: (string | number)[][] = [
    ["Product", "Brand", "Model", "Location", "Qty", "Unit", "Unit price", "Total", "Currency", "Notes"],
    ...bom.lines.map((l) => [
      l.name,
      l.brand,
      l.model,
      l.location,
      l.quantity,
      l.priceUnit === "meter" ? "m" : "ea",
      (l.unitPrice.amount / 100).toFixed(2),
      (l.total.amount / 100).toFixed(2),
      l.total.currency,
      l.refs.join(" "),
    ]),
  ];
  const sum = (label: string, m: Money) => rows.push([label, "", "", "", "", "", "", (m.amount / 100).toFixed(2), m.currency, ""]);
  if (bom.subtotal && bom.taxes.length) {
    sum("Subtotal", bom.subtotal);
    for (const t of bom.taxes) sum(taxLabel(t), t.amount);
  }
  if (bom.grandTotal) sum("Grand total", bom.grandTotal);
  return rows.map((r) => r.map(esc).join(",")).join("\n") + "\n";
}

/**
 * The BOM as a plain table for CSV / Excel export (amounts as numbers, in major units).
 * "area": one line per product per area, as the BOM tab shows it by area.
 * "product": one line per product wherever it's used, headed by kind of product, for ordering.
 */
export function bomTable(bom: Bom, grouping: "area" | "product" = "area"): { header: string[]; rows: (string | number | null)[][] } {
  const money = (m: Money) => Math.round(m.amount) / 100;
  const unit = (l: BomLine) => (l.priceUnit === "meter" ? "m" : "ea");
  const byArea = grouping === "area";
  const header = ["Item", "Brand", "Model", byArea ? "Location" : "Category", "Qty", "Unit", "Unit price", "Total", "Currency", "References"];
  const rows: (string | number | null)[][] =
    grouping === "area"
      ? bom.lines.map((l) => [l.name, l.brand, l.model, l.location, l.quantity, unit(l), money(l.unitPrice), money(l.total), l.total.currency, l.refs.join(" ")])
      : bomByProduct(bom.lines).flatMap((g) =>
          g.lines.map((l) => [l.name, l.brand, l.model, g.label, l.quantity, unit(l), money(l.unitPrice), money(l.total), l.total.currency, l.refs.join(" ")]),
        );
  const sum = (label: string, m: Money) => rows.push([label, "", "", "", null, "", null, money(m), m.currency, ""]);
  if (bom.subtotal && bom.taxes.length) {
    sum("Subtotal", bom.subtotal);
    for (const t of bom.taxes) sum(taxLabel(t), t.amount);
  }
  if (bom.grandTotal) sum("Grand total", bom.grandTotal);
  return { header, rows };
}

/** Plural headings for BOM lines grouped by kind of product. */
export const CATEGORY_LABEL: Record<ProductCategory, string> = {
  display: "Displays",
  projector: "Projectors",
  screen: "Screens",
  camera: "Cameras",
  microphone: "Microphones",
  speaker: "Speakers",
  dsp: "Audio processing",
  switcher: "Switching",
  extender: "Extenders",
  network: "Networking",
  wireless_ap: "Wireless",
  control: "Control",
  floor_box: "Floor and table boxes",
  connectivity: "Connectivity",
  rack: "Racks",
  mount: "Mounts",
  cable: "Cabling",
  accessory: "Accessories",
};

/**
 * The same BOM with each product on one line, whatever area or rack it sits
 * in: quantities, totals and references added up. Grouped by kind of product
 * (in catalog order), for ordering from suppliers rather than reading by area.
 */
export function bomByProduct(lines: BomLine[]): { category: ProductCategory; label: string; lines: BomLine[] }[] {
  const merged = new Map<string, BomLine>();
  // Lines typed in (shipping, labour…) keep their own group at the end, as typed.
  const typed = lines.filter((l) => l.itemId);
  for (const l of lines) {
    if (l.itemId) continue;
    const m = merged.get(l.productId);
    if (!m) merged.set(l.productId, { ...l, key: l.productId, location: "", refs: [...l.refs], sourceIds: [...l.sourceIds] });
    else {
      m.quantity = Math.round((m.quantity + l.quantity) * 10) / 10;
      m.total = { ...m.total, amount: m.total.amount + l.total.amount };
      m.refs.push(...l.refs);
      m.sourceIds.push(...l.sourceIds);
    }
  }
  const order = ProductCategory.options;
  const groups = new Map<ProductCategory, BomLine[]>();
  for (const l of merged.values()) groups.set(l.category, [...(groups.get(l.category) ?? []), l]);
  return [...groups.entries()]
    .sort(([a], [b]) => order.indexOf(a) - order.indexOf(b))
    .map(([category, ls]) => ({ category, label: CATEGORY_LABEL[category], lines: ls.sort((a, b) => a.name.localeCompare(b.name)) }))
    .concat(typed.length ? [{ category: "accessory" as ProductCategory, label: EXTRAS_LOCATION, lines: typed }] : []);
}
