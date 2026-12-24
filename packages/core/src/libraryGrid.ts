import { CATEGORY_LABEL } from "./bom";
import { parseHoursText, parseMoneyText, parsePriceUnitText } from "./bomSheet";
import type { TeamDeviceTypes } from "./deviceSpecs";
import { guessCategory, guessItemType, itemTypeOf } from "./itemTypeGuess";
import { CABLE_TYPES, ITEM_TYPES } from "./itemTypes";
import { itemTiers, libraryGroup, setItemTiers, withTierIds } from "./libraryTiers";
import type { Product, ProductCategory } from "./model";
import { guessField, parseCategoryText, type PriceListField } from "./priceList";
import { formatSize, parseSize, type SizeField } from "./sizes";
import type { LengthUnit } from "./units";
import { marginPercent, priceForMargin, type TeamTier } from "./pricing";

/**
 * The team library as a spreadsheet: what each cell shows, and what typing or
 * pasting text into it does. Everything here is plain data in, data out; the
 * grid itself is apps/web/src/library/LibraryGrid.tsx.
 */

export type LibraryField = "name" | "brand" | "model" | "sku" | "type" | "size" | "width" | "depth" | "height" | "tier" | "cost" | "price" | "unit" | "hours" | "margin" | "quantity" | "updated" | "source";

export const LIBRARY_FIELDS: readonly LibraryField[] = ["name", "brand", "model", "type", "size", "width", "depth", "height", "tier", "price", "cost", "margin", "hours", "quantity", "unit", "sku", "updated", "source"];

export const LIBRARY_FIELD_LABEL: Record<LibraryField, string> = {
  name: "Item",
  brand: "Brand",
  model: "Model",
  sku: "SKU",
  type: "Type",
  size: "Screen size",
  width: "Width",
  depth: "Depth",
  height: "Height",
  tier: "Tiers",
  cost: "Cost",
  price: "Price",
  unit: "Unit",
  hours: "Labor hours",
  margin: "Margin %",
  quantity: "BOM quantity",
  updated: "Price updated",
  source: "Source",
};

const SIZES: Partial<Record<LibraryField, SizeField>> = { width: "widthMm", depth: "depthMm", height: "heightMm" };

/** Filled in by Rigg when a price changes, so they can't be typed. */
export const LIBRARY_COMPUTED = new Set<LibraryField>(["updated", "source"]);

const norm = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim();
const TYPES = [...ITEM_TYPES, ...CABLE_TYPES];
const TYPE_BY_NAME = new Map(TYPES.map((t) => [norm(t.name), t]));
const CATEGORY_BY_LABEL = new Map((Object.entries(CATEGORY_LABEL) as [ProductCategory, string][]).map(([c, l]) => [norm(l), c]));

/** What an item is, as shown in its Type cell. `sure` is false when it was read from the name rather than chosen. */
export function libraryType(p: Product): { text: string; sure: boolean } {
  const type = itemTypeOf(guessItemType(p));
  return type ? { text: type.name, sure: type.id === p.itemType } : { text: CATEGORY_LABEL[p.category], sure: false };
}

/** The choices for a Type cell: every built-in type, then the bare categories for anything without one. */
export function libraryTypeChoices(): string[] {
  return [...TYPES.map((t) => t.name), ...Object.values(CATEGORY_LABEL)];
}

const decimal = (amount: number) => (amount ? (amount / 100).toFixed(2) : "");

/** Tiers as a cell shows them: "Essential, Standard". */
export const tierNames = (tiers: readonly TeamTier[]): string => tiers.map((t) => t.name).join(", ");

/** The ids of the tiers named in a cell, separated by commas, semicolons, slashes or plus signs. Empty text names none. */
export function parseTierNames(text: string, tiers: readonly TeamTier[]): string[] | { error: string } {
  const find = (name: string) => tiers.find((x) => norm(x.name) === norm(name))?.id;
  // A tier's own name may hold one of the separators.
  const whole = find(text);
  if (whole) return [whole];
  const out: string[] = [];
  for (const name of text.split(/[,;/+]/).filter((x) => x.trim())) {
    const id = find(name);
    if (!id) return { error: `Your team has no tier called "${name.trim()}"` };
    out.push(id);
  }
  return out;
}

/** A cell as plain text: what is copied, and what editing it starts from. Its width, depth and height read in `unit`. */
export function libraryCellText(p: Product, f: LibraryField, tiers: readonly TeamTier[], unit: LengthUnit = "mm"): string {
  switch (f) {
    case "type":
      return libraryType(p).text;
    case "size":
      return p.screenInches ? String(p.screenInches) : "";
    case "width":
    case "depth":
    case "height": {
      const mm = p[SIZES[f]!];
      return mm ? formatSize(mm, unit) : "";
    }
    case "tier":
      return tierNames(itemTiers(p, tiers));
    case "cost":
      return decimal(p.unitCost?.amount ?? 0);
    case "price":
      return decimal(p.unitPrice.amount);
    case "unit":
      return p.priceUnit === "meter" ? "m" : "ea";
    case "hours":
      return p.labourHours ? String(p.labourHours) : "";
    case "margin": {
      const margin = p.unitCost?.amount && p.unitPrice.amount ? marginPercent(p.unitPrice.amount, p.unitCost.amount) : null;
      return margin === null ? "" : String(Number(margin.toFixed(1)));
    }
    case "quantity":
      // Cables are counted by the runs on the drawing.
      return p.category === "cable" ? "" : String(p.defaultQuantity ?? 1);
    case "updated":
      return p.priceUpdatedAt?.slice(0, 10) ?? "";
    case "source":
      return p.priceSource ?? "";
    default:
      return p[f];
  }
}

/** An item with one cell set from text, or why the text can't go there. */
export function setLibraryCell(p: Product, f: LibraryField, text: string, tiers: readonly TeamTier[], unit: LengthUnit = "mm"): Product | { error: string } {
  const t = text.trim();
  switch (f) {
    case "name":
      return { ...p, name: t.slice(0, 300) };
    case "brand":
    case "model":
    case "sku":
      return { ...p, [f]: t.slice(0, 120) };
    case "type":
      return setType(p, t);
    case "size": {
      if (!t) return { ...p, screenInches: undefined };
      const n = Number(t.replace(/(?:"|”|″|''|inch(?:es)?|in)\s*$/i, "").replace(",", ".").trim());
      return n > 0 && n <= 2000 ? { ...p, screenInches: Math.round(n * 10) / 10 } : { error: `"${t}" isn't a size in inches` };
    }
    case "width":
    case "depth":
    case "height": {
      const mm = t ? parseSize(t, unit) : undefined;
      return mm === null ? { error: `"${t}" isn't a length` } : { ...p, [SIZES[f]!]: mm };
    }
    case "tier": {
      const read = parseTierNames(t, tiers);
      return Array.isArray(read) ? setItemTiers(p, read, tiers) : read;
    }
    case "price": {
      const amount = t ? parseMoneyText(t) : 0;
      return amount === null ? { error: `"${t}" isn't a price` } : { ...p, unitPrice: { ...p.unitPrice, amount } };
    }
    case "cost": {
      // A cleared cost stays as zero (not removed), so an older app's save can be told apart.
      const amount = t ? parseMoneyText(t) : 0;
      if (amount === null) return { error: `"${t}" isn't a cost` };
      return !t && !p.unitCost ? p : { ...p, unitCost: { currency: p.unitCost?.currency ?? p.unitPrice.currency, amount } };
    }
    case "unit":
      return { ...p, priceUnit: parsePriceUnitText(t) };
    case "hours": {
      const h = t ? parseHoursText(t) : 0;
      return h === null ? { error: `"${t}" isn't a number of hours` } : { ...p, labourHours: h || undefined };
    }
    case "margin": {
      // Typing a margin sets the price from the cost, as on the flowmap.
      if (!t) return p;
      const n = Number(t.replace(/%\s*$/, "").replace(",", ".").trim());
      if (!Number.isFinite(n) || n >= 100) return { error: `"${t}" isn't a margin` };
      if (!p.unitCost?.amount) return { error: "Enter a cost first, then its margin" };
      return { ...p, unitPrice: { currency: p.unitCost.currency, amount: priceForMargin(p.unitCost.amount, n) } };
    }
    case "quantity": {
      if (p.category === "cable") return t ? { error: "Cables are counted by the runs on the drawing" } : p;
      // Back to 1 is kept as 1 (not removed), so an older app's save can be told apart.
      const n = t ? Number(t) : 1;
      return Number.isInteger(n) && n >= 1 && n <= 10_000 ? { ...p, defaultQuantity: n } : { error: `"${t}" isn't a whole quantity` };
    }
    default:
      return p;
  }
}

function setType(p: Product, t: string): Product | { error: string } {
  if (!t) return { ...p, itemType: undefined };
  const bare = CATEGORY_BY_LABEL.get(norm(t));
  let type = TYPE_BY_NAME.get(norm(t));
  const category = type?.category ?? bare ?? parseCategoryText(t);
  if (!category) return { error: `No type called "${t}". Pick one from the list.` };
  // A supplier's own words ("65in touch display") may still say which kind it is.
  if (!type && !bare) type = itemTypeOf(guessItemType({ id: "", name: t, category }));
  const signal = category === "cable" ? (type?.cableSignal ?? p.cableSignal) : undefined;
  return { ...p, category, itemType: type?.id, cableSignal: signal };
}

const brandModel = (p: Product) => [p.brand, p.model].filter(Boolean).join(" ");

export interface LibraryCellEdit {
  id: string;
  field: LibraryField;
  text: string;
}

export interface LibraryEditResult {
  items: Product[];
  /** Ids of the items that changed. */
  changed: string[];
  /** The first text that couldn't be used, said to the person. */
  error?: string;
}

/**
 * Set cells across the library. Any number of items of a kind can share a
 * tier; one that joins a tier, or moves into another kind, goes after the ones
 * already put in order there.
 */
export function editLibrary(items: readonly Product[], edits: readonly LibraryCellEdit[], tiers: readonly TeamTier[], deviceTypes?: TeamDeviceTypes, unit?: LengthUnit): LibraryEditResult {
  const next = new Map(items.map((p) => [p.id, p]));
  let error: string | undefined;
  for (const e of edits) {
    const p = next.get(e.id);
    if (!p || LIBRARY_COMPUTED.has(e.field) || libraryCellText(p, e.field, tiers, unit) === e.text.trim()) continue;
    const r = setLibraryCell(p, e.field, e.text, tiers, unit);
    if ("error" in r) {
      error ??= r.error;
      continue;
    }
    // An item without a name of its own goes by its brand and model, and keeps up with them.
    const unnamed = !r.name || (e.field !== "name" && r.name === brandModel(p));
    // A new row is filed by the first name it's given.
    if (e.field === "name" && !p.name && !r.itemType && r.category === "accessory") r.category = guessCategory(r.name) ?? r.category;
    const done = unnamed ? { ...r, name: brandModel(r) || p.name } : r;
    const moved = libraryGroup(done, deviceTypes).key !== libraryGroup(p, deviceTypes).key;
    next.set(e.id, moved ? { ...withTierIds(done), tierRanks: undefined } : done);
  }
  return { items: items.map((p) => next.get(p.id)!), changed: items.filter((p) => next.get(p.id) !== p).map((p) => p.id), error };
}

const FROM_PRICE_LIST: Partial<Record<PriceListField, LibraryField>> = {
  brand: "brand",
  model: "model",
  sku: "sku",
  name: "name",
  description: "name",
  price: "price",
  cost: "cost",
  labourHours: "hours",
  priceUnit: "unit",
  category: "type",
  width: "width",
  depth: "depth",
  height: "height",
};

/** When a pasted row names two or more columns: which field each column fills. */
export function libraryPasteHeader(row: readonly string[]): (LibraryField | null)[] | null {
  const seen = new Set<LibraryField>();
  const fields = row.map((cell) => {
    const t = cell.trim();
    // Prices and sizes are values, not column names.
    const guess = /\d{2,}/.test(t) ? null : guessField(t);
    const own = LIBRARY_FIELDS.find((x) => norm(LIBRARY_FIELD_LABEL[x]) === norm(t));
    const f = own ?? (/\btier\b/i.test(t) ? "tier" : /^(screen )?(size|diagonal)\b/i.test(t) ? "size" : guess ? (FROM_PRICE_LIST[guess] ?? null) : null);
    if (!f || seen.has(f)) return null;
    seen.add(f);
    return f;
  });
  return seen.size >= 2 ? fields : null;
}

/** Pasted cells by field: matched by column name when there is a header row, else across from the cursor's column. */
export function libraryPastedRows(table: readonly string[][], startCol: number, visible: readonly LibraryField[]): Partial<Record<LibraryField, string>>[] {
  if (!table.length) return [];
  const header = libraryPasteHeader(table[0]!);
  const fields = header ?? table[0]!.map((_, i) => visible[startCol + i] ?? null);
  return (header ? table.slice(1) : table)
    .filter((r) => r.some((c) => c.trim()))
    .map((r) => {
      const out: Partial<Record<LibraryField, string>> = {};
      r.forEach((c, i) => {
        const f = fields[i];
        if (f && !LIBRARY_COMPUTED.has(f)) out[f] = c;
      });
      return out;
    });
}
