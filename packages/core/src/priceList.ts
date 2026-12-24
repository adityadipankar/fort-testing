import { Product, ProductCategory, type PriceUnit } from "./model";
import { parseMoneyText, parsePriceUnitText } from "./bomSheet";
import { CURRENCIES, PRICE_STALE_DAYS } from "./pricing";
import { formatMoney } from "./bom";
import { guessCategory } from "./itemTypeGuess";
import { formatSize, SIZE_FIELDS, type SizeField } from "./sizes";
import { isImperial, parseLength, type LengthUnit } from "./units";

/**
 * Supplier price lists, read into a team's own library.
 *
 * A team brings its suppliers' price lists (CSV or Excel) and they fill or
 * refresh that team's private library. Prices are never shared between teams;
 * product facts are, only if the team opted in (sharedCatalog.ts). The flow is:
 *
 *   rows = table from the file (string cells)
 *   header = findHeaderRow(rows)            which row names the columns
 *   mapping = guessMapping(rows[header])    which column fills which field (the person can change it)
 *   read = readPriceList(rows, header, mapping, defaults)   rows → typed entries + skipped rows
 *   plan = planPriceListImport(library, read.entries, opts) what would change, item by item
 *   plan.items → PUT to the library (only the new and changed ones)
 *
 * Items are matched by brand and model (case, spaces and punctuation
 * ignored), then by SKU / part number. Every matched or new item gets
 * `priceUpdatedAt` and `priceSource`, so the library can say when each price
 * was last confirmed and flag the old ones (`priceAge`).
 */

/** The fields a price-list column can fill. */
export const PRICE_LIST_FIELDS = [
  "brand",
  "model",
  "sku",
  "name",
  "description",
  "price",
  "cost",
  "labourHours",
  "currency",
  "priceUnit",
  "category",
  "width",
  "depth",
  "height",
] as const;
export type PriceListField = (typeof PRICE_LIST_FIELDS)[number];

export const PRICE_LIST_FIELD_LABEL: Record<PriceListField, string> = {
  brand: "Brand",
  model: "Model",
  sku: "SKU / part number",
  name: "Name",
  description: "Description",
  price: "Sell price",
  cost: "Cost",
  labourHours: "Labor hours",
  currency: "Currency",
  priceUnit: "Price unit",
  category: "Category",
  width: "Width",
  depth: "Depth",
  height: "Height",
};

/** Column index per field; a field left out isn't read. */
export type PriceListMapping = Partial<Record<PriceListField, number>>;

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

/** Header words seen in supplier price lists, most specific first. Matched on normalised text. */
const HEADER_WORDS: Record<PriceListField, string[]> = {
  brand: ["brand", "manufacturer", "mfr", "mfg", "make", "vendor", "brandname", "manufacturername"],
  model: ["model", "modelnumber", "modelno", "model#", "mpn", "manufacturerpartnumber", "mfrpartnumber", "mfrpart", "partnumber", "partno", "part", "productcode"],
  sku: ["sku", "itemcode", "itemnumber", "itemno", "suppliercode", "supplierpartnumber", "distributorcode", "stockcode", "code", "upc", "ean"],
  name: ["name", "productname", "itemname", "title", "product", "item", "shortdescription"],
  description: ["description", "longdescription", "details", "desc", "notes"],
  price: ["sellprice", "sell", "listprice", "list", "msrp", "rrp", "srp", "retail", "retailprice", "unitprice", "price", "msrpusd", "listusd", "salesprice", "saleprice"],
  cost: ["cost", "unitcost", "dealer", "dealerprice", "dealercost", "net", "netprice", "nett", "buyprice", "buy", "tradeprice", "trade", "yourprice", "costprice", "map"],
  labourHours: ["labourhours", "laborhours", "labour", "labor", "installhours", "installhrs", "installtime", "hours", "hrs", "labourhrs", "laborhrs", "labourtime", "labortime"],
  currency: ["currency", "curr", "ccy", "currencycode"],
  priceUnit: ["unit", "uom", "priceunit", "unitofmeasure", "per"],
  category: ["category", "type", "producttype", "productcategory", "group", "class"],
  // Matched by SIZE_HEADER instead, since "bandwidth" and "shipping width" hold the same words.
  width: [],
  depth: [],
  height: [],
};

/** "Width", "Product Height (in)", "Depth mm". */
const SIZE_HEADER = /^(?:product|item|unit|overall)?(width|depth|height)(in|inch|inches|mm|cm|m)?$/;

/** "Model #", "Mfr. Part No." → the field it most likely is, or null. */
export function guessField(header: string): PriceListField | null {
  const h = norm(header.replace(/#/g, "number"));
  if (!h) return null;
  const size = SIZE_HEADER.exec(h)?.[1];
  if (size) return size as PriceListField;
  for (const f of PRICE_LIST_FIELDS) if (HEADER_WORDS[f].some((w) => norm(w.replace(/#/g, "number")) === h)) return f;
  // Looser: the header contains a known word ("List Price (USD)", "Dealer Cost ex GST").
  const order: PriceListField[] = ["labourHours", "cost", "price", "currency", "sku", "model", "brand", "category", "description", "name", "priceUnit"];
  for (const f of order) if (HEADER_WORDS[f].some((w) => w.length >= 4 && h.includes(norm(w))) || (f === "labourHours" && /(hrs|hours)$/.test(h))) return f;
  return null;
}

/** Which column fills which field, from the header row. Each field takes the first column that fits. */
export function guessMapping(header: string[]): PriceListMapping {
  const out: PriceListMapping = {};
  header.forEach((cell, i) => {
    const f = guessField(cell ?? "");
    if (f && out[f] === undefined) out[f] = i;
  });
  return out;
}

/**
 * Supplier sheets often start with a logo, an address and a date: the header
 * is the first row (of the first 30) that names two or more known fields.
 */
export function findHeaderRow(rows: string[][]): number {
  for (let i = 0; i < Math.min(rows.length, 30); i++) {
    const fields = new Set(rows[i]!.map((c) => guessField(c ?? "")).filter(Boolean));
    if (fields.size >= 2) return i;
  }
  return 0;
}

/** Words in a category column → Rigg's product category. */
const CATEGORY_WORDS: [ProductCategory, RegExp][] = [
  ["cable", /cable|cord|wire|\blead\b/],
  ["rack", /rack|cabinet|enclosure/],
  ["mount", /mount|bracket|pole|stand|trolley/],
  ["control", /control|touch ?panel|touch ?screen|keypad/],
  ["projector", /projector/],
  ["screen", /screen/],
  ["display", /display|monitor|\btv\b|panel|signage|led wall|video ?wall/],
  ["camera", /camera|ptz/],
  ["microphone", /\bmics?\b|microphone/],
  ["speaker", /speaker|subwoofer|soundbar/],
  ["wireless_ap", /access point|wi-?fi|wireless/],
  ["network", /network|ethernet|\bpoe\b|router|firewall/],
  ["dsp", /dsp|processor|amplifier|\bamps?\b|mixer|audio/],
  ["switcher", /switcher|matrix|scaler|presentation|switch/],
  ["extender", /extender|hdbaset|transmitter|receiver|balun/],
  ["floor_box", /floor ?box|wall ?box|table ?box|cubby/],
  ["connectivity", /connect|plate|adapter|dongle|module/],
];

export function parseCategoryText(text: string): ProductCategory | null {
  const t = text.trim().toLowerCase();
  if (!t) return null;
  const exact = ProductCategory.safeParse(t.replace(/[\s-]+/g, "_"));
  if (exact.success) return exact.data;
  for (const [cat, re] of CATEGORY_WORDS) if (re.test(t)) return cat;
  return null;
}

/** One usable row of a price list. Money in minor units. */
export interface PriceListEntry {
  /** 1-based row number in the file, for messages. */
  row: number;
  brand: string;
  model: string;
  sku: string;
  name: string;
  description: string;
  price: number | null;
  cost: number | null;
  labourHours: number | null;
  currency: string;
  priceUnit: PriceUnit | null;
  category: ProductCategory | null;
  /** Real size in millimetres, each part null when the row doesn't say. */
  widthMm: number | null;
  depthMm: number | null;
  heightMm: number | null;
}

export interface PriceListSkip {
  row: number;
  reason: string;
}

export interface PriceListDefaults {
  /** For rows without a currency column (or an unknown code). */
  currency: string;
  /** What a width, depth or height without a unit is in, when its column's name doesn't say either. */
  unit?: LengthUnit;
  /** For new items whose category isn't given, and whose name doesn't say. */
  category: ProductCategory;
}

const isBlankRow = (r: string[]) => r.every((c) => !String(c ?? "").trim());

/** Rows after the header → entries, plus the rows that can't be used and why. */
export function readPriceList(
  rows: string[][],
  headerRow: number,
  mapping: PriceListMapping,
  defaults: PriceListDefaults,
): { entries: PriceListEntry[]; skipped: PriceListSkip[] } {
  const entries: PriceListEntry[] = [];
  const skipped: PriceListSkip[] = [];
  const cell = (r: string[], f: PriceListField) => {
    const i = mapping[f];
    return i === undefined ? "" : String(r[i] ?? "").trim();
  };
  const sizeIn = (f: "width" | "depth" | "height"): LengthUnit => {
    const named = mapping[f] === undefined ? undefined : SIZE_HEADER.exec(norm(rows[headerRow]?.[mapping[f]] ?? ""))?.[2];
    return named ? (named.startsWith("in") ? "in" : (named as LengthUnit)) : defaults.unit && isImperial(defaults.unit) ? "in" : "mm";
  };
  const size = (r: string[], f: "width" | "depth" | "height") => {
    const mm = parseLength(cell(r, f), sizeIn(f));
    return mm !== null && mm > 0 && mm <= 100_000 ? Math.round(mm * 100) / 100 : null;
  };
  const currencies = new Set(CURRENCIES.map((c) => c.code));
  for (let i = headerRow + 1; i < rows.length; i++) {
    const r = rows[i]!;
    if (isBlankRow(r)) continue;
    const row = i + 1;
    const brand = cell(r, "brand");
    const model = cell(r, "model");
    const sku = cell(r, "sku");
    if (!model && !sku) {
      skipped.push({ row, reason: "No model or SKU" });
      continue;
    }
    const priceText = cell(r, "price");
    const costText = cell(r, "cost");
    const price = priceText ? parseMoneyText(priceText) : null;
    const cost = costText ? parseMoneyText(costText) : null;
    if (priceText && price === null && (!costText || cost === null)) {
      skipped.push({ row, reason: `Price "${priceText}" isn't a number` });
      continue;
    }
    const hoursText = cell(r, "labourHours");
    if ((mapping.price !== undefined || mapping.cost !== undefined) && !priceText && !costText && !hoursText) {
      skipped.push({ row, reason: "No price" });
      continue;
    }
    const hoursNum = hoursText ? Number(hoursText.replace(",", ".").replace(/[^\d.]/g, "")) : NaN;
    const labourHours = Number.isFinite(hoursNum) && hoursText ? Math.min(1000, Math.max(0, hoursNum)) : null;
    const code = cell(r, "currency").toUpperCase();
    const unitText = cell(r, "priceUnit");
    entries.push({
      row,
      brand: brand.slice(0, 120),
      model: model.slice(0, 120),
      sku: sku.slice(0, 120),
      name: cell(r, "name").slice(0, 300),
      description: cell(r, "description").slice(0, 1000),
      price,
      cost,
      labourHours,
      currency: currencies.has(code) ? code : defaults.currency,
      priceUnit: unitText ? parsePriceUnitText(unitText) : null,
      category: parseCategoryText(cell(r, "category")),
      widthMm: size(r, "width"),
      depthMm: size(r, "depth"),
      heightMm: size(r, "height"),
    });
  }
  return { entries, skipped };
}

export type PriceListChangeKind = "new" | "changed" | "same";

export interface PriceListFieldChange {
  field: "price" | "cost" | "labourHours" | "sku" | "description" | "priceUnit" | SizeField;
  from: string;
  to: string;
}

export interface PriceListPlanItem {
  kind: PriceListChangeKind;
  row: number;
  /** The library item as it would be saved. */
  item: Product;
  /** The library item now (changed and same only). */
  before?: Product;
  changes: PriceListFieldChange[];
  /** Price change as a fraction (0.05 = 5% up); null when either side has no price or the currency differs. */
  priceDelta: number | null;
}

export interface PriceListPlan {
  items: PriceListPlanItem[];
  skipped: PriceListSkip[];
  counts: { new: number; changed: number; same: number; skipped: number };
}

export interface PlanOptions {
  /** Supplier or file name, kept on each item as `priceSource`. */
  source: string;
  /** When the prices were checked, ISO date-time. */
  at: string;
  /** Add rows that match nothing in the library (default true). Off: only refresh existing items. */
  addNew?: boolean;
  /** New ids for new items, e.g. newId("pd"). */
  newId: (prefix: string) => string;
  defaults: PriceListDefaults;
  /** The team's markup on cost, in percent: a new item with a cost and no sell price is priced at cost plus this. */
  markupPercent?: number;
}

/** The library key an item or row is matched on: brand + model, ignoring case and punctuation. */
export const libraryKey = (brand: string, model: string) => `${norm(brand)}|${norm(model)}`;

const money = (amount: number, currency: string) => formatMoney({ amount, currency });

/** Cost and labour fields only count once Product has them (the cost/margin work); before that they'd be dropped on save. */
const productHas = (field: string) => field in Product.shape;

/** The fields the cost/labour work adds to Product, read loosely so this works before and after it lands. */
type CostFields = { unitCost?: { amount: number; currency: string }; labourHours?: number };
const costOf = (p: Product) => (p as Product & CostFields).unitCost;
const hoursOf = (p: Product) => (p as Product & CostFields).labourHours;

/** Sell price from cost and the team's markup; 0 (no price yet) without either. */
const fromCost = (cost: number | null, markup?: number) => (cost && markup !== undefined && markup >= 0 ? Math.round(cost * (1 + markup / 100)) : 0);

/** What importing these entries would do to the library, item by item. Nothing is saved here. */
export function planPriceListImport(library: Product[], entries: PriceListEntry[], opts: PlanOptions): PriceListPlan {
  const byKey = new Map<string, Product>();
  const byModel = new Map<string, Product[]>();
  const bySku = new Map<string, Product>();
  for (const p of library) {
    if (p.model) {
      byKey.set(libraryKey(p.brand, p.model), p);
      const m = norm(p.model);
      byModel.set(m, [...(byModel.get(m) ?? []), p]);
    }
    if (p.sku) bySku.set(norm(p.sku), p);
  }

  const items: PriceListPlanItem[] = [];
  const skipped: PriceListSkip[] = [];
  const seen = new Map<string, number>();

  for (const e of entries) {
    // Same item twice in one file: keep the first, say which row it repeats.
    const fileKey = e.model ? libraryKey(e.brand, e.model) : `sku|${norm(e.sku)}`;
    const first = seen.get(fileKey);
    if (first !== undefined) {
      skipped.push({ row: e.row, reason: `Same item as row ${first}` });
      continue;
    }
    seen.set(fileKey, e.row);

    let match: Product | undefined;
    if (e.model && e.brand) match = byKey.get(libraryKey(e.brand, e.model));
    if (!match && e.model && !e.brand) {
      const list = byModel.get(norm(e.model)) ?? [];
      if (list.length === 1) match = list[0];
      else if (list.length > 1) {
        skipped.push({ row: e.row, reason: `Model ${e.model} is in the catalog under ${list.length} brands; add a brand column` });
        continue;
      }
    }
    if (!match && e.sku) match = bySku.get(norm(e.sku));

    // A list of sizes alone says nothing about how old a price is.
    const stamp = e.price === null && e.cost === null ? {} : { priceUpdatedAt: opts.at, priceSource: opts.source.slice(0, 120) || undefined };

    if (match) {
      const changes: PriceListFieldChange[] = [];
      const next: Record<string, unknown> = { ...match, ...stamp };
      if (e.price !== null) {
        const old = match.unitPrice;
        if (old.amount !== e.price || old.currency !== e.currency) {
          changes.push({ field: "price", from: old.amount ? money(old.amount, old.currency) : "none", to: money(e.price, e.currency) });
          next.unitPrice = { amount: e.price, currency: e.currency };
        }
      }
      if (e.cost !== null && productHas("unitCost")) {
        const old = costOf(match);
        if (!old || old.amount !== e.cost || old.currency !== e.currency) {
          // A cleared cost is stored as 0, not removed.
          changes.push({ field: "cost", from: old?.amount ? money(old.amount, old.currency) : "none", to: money(e.cost, e.currency) });
          next.unitCost = { amount: e.cost, currency: e.currency };
        }
      }
      if (e.labourHours !== null && productHas("labourHours") && hoursOf(match) !== e.labourHours) {
        changes.push({ field: "labourHours", from: hoursOf(match) === undefined ? "none" : `${hoursOf(match)} h`, to: `${e.labourHours} h` });
        next.labourHours = e.labourHours;
      }
      if (e.priceUnit && e.priceUnit !== match.priceUnit) {
        changes.push({ field: "priceUnit", from: match.priceUnit, to: e.priceUnit });
        next.priceUnit = e.priceUnit;
      }
      // Only fill blanks: a team's own wording for an item wins over the supplier's.
      if (e.sku && !match.sku) {
        changes.push({ field: "sku", from: "none", to: e.sku });
        next.sku = e.sku;
      }
      if (e.description && !match.description) {
        changes.push({ field: "description", from: "none", to: e.description });
        next.description = e.description;
      }
      for (const f of SIZE_FIELDS)
        if (e[f] && !match[f]) {
          changes.push({ field: f, from: "none", to: formatSize(e[f], opts.defaults.unit ?? "mm") });
          next[f] = e[f];
        }
      const item = Product.parse(next);
      const oldPrice = match.unitPrice;
      const priceDelta =
        e.price !== null && oldPrice.amount > 0 && oldPrice.currency === e.currency ? (e.price - oldPrice.amount) / oldPrice.amount : null;
      items.push({ kind: changes.length ? "changed" : "same", row: e.row, item, before: match, changes, priceDelta });
      continue;
    }

    if (opts.addNew === false) continue;
    // No name column: a short supplier description reads better than repeating brand and model.
    const short = e.description && e.description.length <= 80 ? e.description : "";
    const name = e.name || short || [e.brand, e.model].filter(Boolean).join(" ") || e.sku;
    const category = e.category ?? guessCategory(name) ?? opts.defaults.category;
    const fresh: Record<string, unknown> = {
      id: opts.newId("pd"),
      brand: e.brand,
      model: e.model,
      sku: e.sku,
      name,
      description: e.description || undefined,
      category,
      unitPrice: { amount: e.price ?? fromCost(e.cost, opts.markupPercent), currency: e.currency },
      priceUnit: e.priceUnit ?? (category === "cable" ? "meter" : "each"),
      ...stamp,
    };
    if (e.cost !== null) fresh.unitCost = { amount: e.cost, currency: e.currency };
    if (e.labourHours !== null) fresh.labourHours = e.labourHours;
    for (const f of SIZE_FIELDS) if (e[f]) fresh[f] = e[f];
    items.push({ kind: "new", row: e.row, item: Product.parse(fresh), changes: [], priceDelta: null });
  }

  const count = (k: PriceListChangeKind) => items.filter((i) => i.kind === k).length;
  return { items, skipped, counts: { new: count("new"), changed: count("changed"), same: count("same"), skipped: skipped.length } };
}

/** How old an item's price is: days since it was last imported or edited, and whether that's older than the team allows (`staleDays`). Null when nobody dated it. */
export function priceAge(p: Pick<Product, "priceUpdatedAt">, now: Date = new Date(), staleDays: number = PRICE_STALE_DAYS): { days: number; stale: boolean } | null {
  if (!p.priceUpdatedAt) return null;
  const t = Date.parse(p.priceUpdatedAt);
  if (!Number.isFinite(t)) return null;
  const days = Math.max(0, Math.floor((now.getTime() - t) / 86_400_000));
  return { days, stale: days > staleDays };
}

/** "today", "12 days old", "3 months old", "1 year old": a price's age, said simply. */
export function priceAgeText(days: number): string {
  if (days < 1) return "today";
  if (days < 31) return `${days} day${days === 1 ? "" : "s"} old`;
  const months = Math.round(days / 30.4);
  if (months < 12) return `${months} month${months === 1 ? "" : "s"} old`;
  const years = Math.round(days / 365);
  return `${years} year${years === 1 ? "" : "s"} old`;
}
