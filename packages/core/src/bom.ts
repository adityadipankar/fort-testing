import { ProductCategory, type BomItem, type DeviceObject, type Money, type OtherParty, type PriceUnit, type Product, type RoomDesign } from "./model";
import { designLookup, type ProductLookup } from "./ops";
import { partyLabel, suppliedText } from "./parties";
import { convertMoney, labourRateFor, marginPercent, taxAmount, taxLabel, type Pricing } from "./pricing";

/** How a BOM line is counted: each, by the metre, or (labour lines) by the hour. */
export type BomUnit = PriceUnit | "hour";

/** Short unit text for tables: "ea", "m", "h". */
export function unitShort(u: BomUnit): string {
  return u === "meter" ? "m" : u === "hour" ? "h" : "ea";
}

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
  priceUnit: BomUnit;
  unitPrice: Money;
  total: Money;
  /** The price as entered on the product, when it was converted into the BOM's currency. */
  sourceUnitPrice?: Money;
  /** What one unit costs the team, in the BOM's currency (team only; missing = not known). */
  unitCost?: Money;
  /** unitCost × quantity. */
  totalCost?: Money;
  /** Install hours per unit, from the product or typed line. */
  unitLabourHours?: number;
  /** Install hours for the whole line (unitLabourHours × quantity). */
  labourHours?: number;
  /** The labour rate the product picked (missing = the team's default). */
  labourRateId?: string;
  /** A line made by adding up the install hours of the other lines, at one labour rate. */
  labour?: boolean;
  /** Supplied by someone other than the integrator: listed, with no equipment price or cost. */
  suppliedBy?: OtherParty;
  /** Installed by someone other than the integrator, so without install hours. */
  installedBy?: OtherParty;
  /** Object / rack references this line covers, e.g. ["FP-01", "FP-02"]. */
  refs: string[];
  /** Ids of the objects, racks or connections behind this line. */
  sourceIds: string[];
  /** A line typed in rather than counted from the map (a BomItem's id): editable in place. */
  itemId?: string;
  /** Free text typed on the line (a counted line's own note comes from RoomDesign.bomNotes). */
  notes?: string;
  /** Lines with different notes were merged into this one (bomByProduct), so its note can't be typed as one. */
  mixedNotes?: boolean;
}

export interface BomGap {
  kind: "object_without_product" | "connection_without_cable" | "cable_without_length" | "unknown_product" | "product_without_price" | "labour_without_rate";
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
  /** What the lines cost the team (lines without a cost count as nothing), or null when lines mix currencies. Team only. */
  cost: Money | null;
  /** Subtotal less cost. Team only. */
  margin: Money | null;
  /** Margin as a percentage of the subtotal, or null without a subtotal. Team only. */
  marginPercent: number | null;
  /** Priced lines with no cost, which make the margin look better than it is. */
  uncosted: number;
  /** Install hours on the whole BOM. */
  labourHours: number;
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
/** Where labour lines (install hours added up per labour rate) are listed. */
export const LABOUR_LOCATION = "Labor";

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
 *  - what someone else supplies keeps a line of its own with no price, and what
 *    someone else installs has no install hours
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
  locationOrder.push(CABLING_LOCATION, LABOUR_LOCATION, EXTRAS_LOCATION);

  const addTo = (product: Product, location: string, qty: number, ref: string | undefined, sourceId: string, by: Pick<DeviceObject, "suppliedBy" | "installedBy"> = {}) => {
    const key = `${product.id}@${location}${byKey(by)}`;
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
        unitPrice: by.suppliedBy ? { ...product.unitPrice, amount: 0 } : product.unitPrice,
        total: { amount: 0, currency: product.unitPrice.currency },
        ...(by.suppliedBy ? { suppliedBy: by.suppliedBy } : {}),
        ...(by.installedBy ? { installedBy: by.installedBy } : {}),
        ...(product.unitCost?.amount && !by.suppliedBy ? { unitCost: product.unitCost } : {}),
        ...(product.labourHours && !by.installedBy ? { unitLabourHours: product.labourHours } : {}),
        ...(product.labourRateId ? { labourRateId: product.labourRateId } : {}),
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
    addTo(product, location, obj.bomQuantity, obj.ref, obj.id, obj);
  }

  for (const rack of design.racks) {
    if (!rack.productId) continue;
    const product = lookup(rack.productId);
    if (!product) {
      gaps.push({ kind: "unknown_product", id: rack.id, label: `${rack.ref} ${rack.name}` });
      continue;
    }
    addTo(product, `${rack.ref} ${rack.name}`, 1, rack.ref, rack.id, rack);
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

  if (design.bomNotes?.length) {
    const noteOf = new Map(design.bomNotes.map((n) => [n.id, n.text]));
    for (const l of lines.values()) l.notes = joinNotes(l.sourceIds.map((id) => noteOf.get(id)));
  }

  const extras = (design.bomExtras ?? []).filter(itemHasContent).map((it) => itemLine(it, EXTRAS_LOCATION));
  return finishBom([...lines.values(), ...extras], gaps, locationOrder, pricing);
}

/** Tells lines of one product apart when someone else supplies or installs some of them. */
const byKey = (x: Pick<DeviceObject, "suppliedBy" | "installedBy">) => (x.suppliedBy || x.installedBy ? `#${x.suppliedBy ?? ""}/${x.installedBy ?? ""}` : "");

/** Each different note once, or undefined when there are none. */
const joinNotes = (notes: (string | undefined)[]): string | undefined => [...new Set(notes.filter(Boolean))].join("; ") || undefined;

/**
 * The design with a note set on a counted BOM line ("" clears it). Notes of
 * things no longer on the map are dropped on the way.
 */
export function setLineNotes(design: RoomDesign, changes: { line: Pick<BomLine, "sourceIds">; text: string }[]): RoomDesign {
  const live = new Set([...design.objects, ...design.racks, ...design.connections].map((x) => x.id));
  const notes = new Map((design.bomNotes ?? []).filter((n) => live.has(n.id)).map((n) => [n.id, n.text]));
  for (const { line, text } of changes)
    for (const id of line.sourceIds) {
      const t = text.trim().slice(0, 1000);
      if (t) notes.set(id, t);
      else notes.delete(id);
    }
  return { ...design, bomNotes: [...notes].map(([id, text]) => ({ id, text })) };
}

/** Whether a typed line says anything (empty rows left in a sheet aren't BOM lines). */
export function itemHasContent(it: BomItem): boolean {
  return !!(it.name.trim() || it.brand.trim() || it.model.trim() || it.unitPrice.amount || it.unitCost?.amount || it.labourHours);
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
    // Someone typed a price for it after all.
    ...(it.suppliedBy && !it.unitPrice.amount ? { suppliedBy: it.suppliedBy } : {}),
    ...(it.unitCost?.amount ? { unitCost: it.unitCost } : {}),
    ...(it.labourHours ? { unitLabourHours: it.labourHours } : {}),
    ...(it.labourRateId ? { labourRateId: it.labourRateId } : {}),
    refs: [],
    sourceIds: [it.id],
    notes: it.notes || undefined,
  };
}

/**
 * Shared end of every BOM: labour lines added up from install hours, unpriced
 * products listed as gaps, prices and costs converted into the project's
 * currency, lines ordered by location (in `locationOrder`, unknown locations
 * after, in first-seen order), totals, taxes, cost and margin.
 */
export function finishBom(raw: BomLine[], gaps: BomGap[], locationOrder: string[], pricing?: Pricing): Bom {
  const all = [...raw, ...labourLines(raw, pricing)];
  const lines = new Map(all.map((l) => [l.key, l]));
  const order = [...locationOrder];
  for (const l of all) if (!order.includes(l.location)) order.push(l.location);
  // A product nobody has priced yet: listed once, so the total isn't read as complete.
  const unpriced = new Set<string>();
  for (const l of lines.values()) {
    if (l.unitPrice.amount !== 0 || l.suppliedBy || unpriced.has(l.productId)) continue;
    unpriced.add(l.productId);
    if (l.labour) gaps.push({ kind: "labour_without_rate", id: l.key, label: l.name });
    else gaps.push({ kind: "product_without_price", id: l.sourceIds[0] ?? l.key, label: [l.brand, l.model].filter(Boolean).join(" ") || l.name });
  }

  // Prices in the project's currency, where the team has a rate for them.
  const missing = new Set<string>();
  const to = (m: Money): Money | null => {
    if (!pricing || m.currency === pricing.currency) return m;
    const c = convertMoney(m, pricing);
    if (!c && m.amount) missing.add(m.currency);
    return c;
  };
  const convert = (l: BomLine): BomLine => {
    let next = l;
    const unit = to(l.unitPrice);
    if (!unit) next = l.unitPrice.amount ? l : { ...l, unitPrice: { amount: 0, currency: pricing!.currency } };
    else if (unit !== l.unitPrice) next = { ...l, unitPrice: unit, sourceUnitPrice: l.unitPrice };
    if (l.unitCost) {
      // A cost is only comparable with the price when both are in the same currency.
      const cost = to(l.unitCost);
      const { unitCost: _drop, ...rest } = next;
      next = cost && cost.currency === next.unitPrice.currency ? { ...next, unitCost: cost } : rest;
    }
    return next;
  };

  // Typed lines keep the order they were typed in; counted ones sort by brand and model.
  const typed = new Map(all.map((l, i) => [l.key, i]));
  const ordered = [...lines.values()]
    .map(convert)
    .map((l) => ({
      ...l,
      total: lineTotal(l.unitPrice, l.quantity),
      ...(l.unitCost ? { totalCost: lineTotal(l.unitCost, l.quantity) } : {}),
      ...(l.unitLabourHours ? { labourHours: roundHours(l.unitLabourHours * l.quantity) } : {}),
    }))
    .sort((a, b) => {
      const byLoc = order.indexOf(a.location) - order.indexOf(b.location);
      if (byLoc !== 0) return byLoc;
      if (a.itemId || b.itemId) return a.itemId && b.itemId ? typed.get(a.key)! - typed.get(b.key)! : a.itemId ? 1 : -1;
      if (a.labour || b.labour) return typed.get(a.key)! - typed.get(b.key)!;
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
  const cost: Money | null = subtotal && { amount: ordered.reduce((sum, l) => sum + (l.totalCost?.amount ?? 0), 0), currency: subtotal.currency };
  const margin: Money | null = subtotal && cost && { amount: subtotal.amount - cost.amount, currency: subtotal.currency };

  return {
    lines: ordered,
    gaps,
    subtotal,
    taxes,
    grandTotal,
    currencies,
    missingRates: [...missing].sort(),
    cost,
    margin,
    marginPercent: subtotal && margin ? marginPercent(subtotal.amount, subtotal.amount - margin.amount) : null,
    uncosted: ordered.filter((l) => l.total.amount && !l.totalCost).length,
    labourHours: roundHours(ordered.reduce((sum, l) => sum + (l.labour ? 0 : (l.labourHours ?? 0)), 0)),
  };
}

const roundHours = (h: number) => Math.round(h * 100) / 100;

/**
 * Install hours added up per labour rate, as lines under "Labour": the
 * hours are the quantity, the rate the unit price (and the rate's cost the
 * unit cost). Hours the team hasn't set a rate for still show, unpriced.
 */
export function labourLines(lines: BomLine[], pricing?: Pricing): BomLine[] {
  const byRate = new Map<string, { name: string; hours: number; rate?: Money; cost?: Money }>();
  const base = pricing?.base ?? pricing?.currency ?? "USD";
  for (const l of lines) {
    if (l.labour || !l.unitLabourHours) continue;
    const rate = labourRateFor(pricing, l.labourRateId);
    const key = rate?.id ?? "";
    const g = byRate.get(key) ?? { name: rate?.name ?? "Labor", hours: 0, rate: rate && { amount: rate.rate, currency: base }, cost: rate?.cost !== undefined ? { amount: rate.cost, currency: base } : undefined };
    g.hours += l.unitLabourHours * l.quantity;
    byRate.set(key, g);
  }
  return [...byRate.entries()].map(([id, g]) => ({
    key: `labour:${id}`,
    productId: `labour:${id}`,
    brand: "",
    model: "",
    name: g.name,
    category: "accessory" as ProductCategory,
    location: LABOUR_LOCATION,
    quantity: roundHours(g.hours),
    priceUnit: "hour" as const,
    unitPrice: g.rate ?? { amount: 0, currency: pricing?.currency ?? base },
    total: { amount: 0, currency: g.rate?.currency ?? base },
    ...(g.cost?.amount ? { unitCost: g.cost } : {}),
    refs: [],
    sourceIds: [],
    labour: true,
  }));
}

/**
 * A BOM as a client may see it: the same lines and totals without what
 * anything costs the team or the margin.
 */
export function clientBom(bom: Bom): Bom {
  return {
    ...bom,
    lines: bom.lines.map(({ unitCost: _a, totalCost: _b, ...l }) => l),
    cost: null,
    margin: null,
    marginPercent: null,
    uncosted: 0,
  };
}

/** A line's margin as a percentage of its price, or null without both a price and a cost. */
export function lineMargin(l: BomLine): number | null {
  return l.totalCost && l.total.amount ? marginPercent(l.total.amount, l.totalCost.amount) : null;
}

// Making a formatter is slow next to using one, and long tables format thousands of prices.
const formatters = new Map<string, Intl.NumberFormat>();

/** Format minor units as a currency string, e.g. 2998000 USD → "$29,980.00". */
export function formatMoney(m: Money, locale = "en-US"): string {
  const key = `${locale}|${m.currency}`;
  let f = formatters.get(key);
  if (!f) formatters.set(key, (f = new Intl.NumberFormat(locale, { style: "currency", currency: m.currency })));
  return f.format(m.amount / 100);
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
      unitShort(l.priceUnit),
      (l.unitPrice.amount / 100).toFixed(2),
      (l.total.amount / 100).toFixed(2),
      l.total.currency,
      [l.refs.join(" "), suppliedText(l)].filter(Boolean).join(" · "),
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
 * `notes` adds the notes typed on the lines, which are the team's own: left out of drawings made to hand over.
 */
export function bomTable(bom: Bom, grouping: "area" | "product" = "area", opts: { notes?: boolean } = {}): { header: string[]; rows: (string | number | null)[][] } {
  const money = (m: Money) => Math.round(m.amount) / 100;
  const unit = (l: BomLine) => unitShort(l.priceUnit);
  const byArea = grouping === "area";
  // Only worth a column when someone else supplies part of it.
  const others = bom.lines.some((l) => l.suppliedBy);
  const header = ["Item", "Brand", "Model", byArea ? "Location" : "Category", "Qty", "Unit", "Unit price", "Total", "Currency", "References", ...(others ? ["Supplied by"] : []), ...(opts.notes ? ["Notes"] : [])];
  const notes = (l?: BomLine) => [...(others ? [l && !l.labour ? partyLabel(l.suppliedBy) : ""] : []), ...(opts.notes ? [l?.notes ?? ""] : [])];
  const rows: (string | number | null)[][] =
    grouping === "area"
      ? bom.lines.map((l) => [l.name, l.brand, l.model, l.location, l.quantity, unit(l), money(l.unitPrice), money(l.total), l.total.currency, l.refs.join(" "), ...notes(l)])
      : bomByProduct(bom.lines).flatMap((g) =>
          g.lines.map((l) => [l.name, l.brand, l.model, g.label, l.quantity, unit(l), money(l.unitPrice), money(l.total), l.total.currency, l.refs.join(" "), ...notes(l)]),
        );
  const sum = (label: string, m: Money) => rows.push([label, "", "", "", null, "", null, money(m), m.currency, "", ...notes()]);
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
  const labour = lines.filter((l) => l.labour);
  for (const l of lines) {
    if (l.itemId || l.labour) continue;
    // What someone else supplies has no price, or no install hours, so it stays apart from the rest.
    const key = `${l.productId}${byKey(l)}`;
    const m = merged.get(key);
    if (!m) merged.set(key, { ...l, key, location: "", refs: [...l.refs], sourceIds: [...l.sourceIds] });
    else {
      m.quantity = Math.round((m.quantity + l.quantity) * 10) / 10;
      m.total = { ...m.total, amount: m.total.amount + l.total.amount };
      if (m.totalCost && l.totalCost) m.totalCost = { ...m.totalCost, amount: m.totalCost.amount + l.totalCost.amount };
      else if (l.totalCost || m.totalCost) m.totalCost = undefined; // part of it has no cost
      if (l.labourHours || m.labourHours) m.labourHours = roundHours((m.labourHours ?? 0) + (l.labourHours ?? 0));
      m.refs.push(...l.refs);
      if (m.notes !== l.notes) {
        m.notes = joinNotes([m.notes, l.notes]);
        m.mixedNotes = true;
      }
      m.sourceIds.push(...l.sourceIds);
    }
  }
  const order = ProductCategory.options;
  const groups = new Map<ProductCategory, BomLine[]>();
  for (const l of merged.values()) groups.set(l.category, [...(groups.get(l.category) ?? []), l]);
  return [...groups.entries()]
    .sort(([a], [b]) => order.indexOf(a) - order.indexOf(b))
    .map(([category, ls]) => ({ category, label: CATEGORY_LABEL[category], lines: ls.sort((a, b) => a.name.localeCompare(b.name)) }))
    .concat(labour.length ? [{ category: "accessory" as ProductCategory, label: LABOUR_LOCATION, lines: labour }] : [])
    .concat(typed.length ? [{ category: "accessory" as ProductCategory, label: EXTRAS_LOCATION, lines: typed }] : []);
}
