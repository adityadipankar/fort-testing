import { z } from "zod";
import { finishBom, itemHasContent, itemLine, lineMargin, unitShort, type Bom, type BomLine } from "./bom";
import { BomItem, Id, Product as ProductSchema, type BomFlag, type DeviceObject, type Money, type PriceUnit, type Product, type RoomDesign } from "./model";
import { removeObject } from "./mapping";
import { partiesText, suppliedShort } from "./parties";
import { BLANK_PANEL, OBJECT_TYPES } from "./objectTypes";
import { nextName, nextRef, putProduct, withCost } from "./ops";
import { marginPercent, percentText, priceForMargin, type Pricing } from "./pricing";
import { isBlankProduct } from "./rackArrange";

/**
 * Bills of materials edited like a spreadsheet.
 *
 * A BOM is either linked to a flowmap or independent (Aditya, 2026-12-21):
 *  - linked: the flowmap's BOM tab. Lines are counted from the map and can't
 *    be edited; only extra lines (RoomDesign.bomExtras) are typed in.
 *  - independent: a project-level BOM sheet (BomSheetDoc), every row typed,
 *    pasted or looked up. Made from scratch, or by unlinking a flowmap's BOM.
 *    One that came from a flowmap can be linked back: its typed rows move to
 *    the flowmap's extra lines and its edits to the map's lines are dropped.
 */

export const BomSection = z.object({
  id: Id,
  name: z.string().max(200).default(""),
  items: z.array(BomItem).max(2000).default([]),
});
export type BomSection = z.infer<typeof BomSection>;

export const BomSheetDoc = z.object({
  sections: z.array(BomSection).max(200).default([]),
});
export type BomSheetDoc = z.infer<typeof BomSheetDoc>;

/** Heading for rows in a section with no name. */
export const UNNAMED_SECTION = "Items";

export function emptyBomSheet(newId: (prefix: string) => string, currency = "USD"): BomSheetDoc {
  return { sections: [{ id: newId("bs"), name: "", items: [blankItem(newId, currency)] }] };
}

export function blankItem(newId: (prefix: string) => string, currency = "USD"): BomItem {
  return BomItem.parse({ id: newId("bi"), unitPrice: { amount: 0, currency } });
}

/** A sheet as a BOM (lines by section, totals, taxes), so tables, exports and proposals draw it like any other. */
export function sheetBom(doc: BomSheetDoc, pricing?: Pricing): Bom {
  const order: string[] = [];
  const lines: BomLine[] = [];
  for (const s of doc.sections) {
    const loc = sectionLabel(s, doc);
    order.push(loc);
    for (const it of s.items) if (itemHasContent(it)) lines.push(itemLine(it, loc));
  }
  return finishBom(lines, [], order, pricing);
}

/** A section's heading; unnamed ones are "Items" (numbered when there are several). */
export function sectionLabel(s: BomSection, doc: BomSheetDoc): string {
  if (s.name.trim()) return s.name.trim();
  const unnamed = doc.sections.filter((x) => !x.name.trim());
  return unnamed.length > 1 ? `${UNNAMED_SECTION} ${unnamed.indexOf(s) + 1}` : UNNAMED_SECTION;
}

/**
 * A flowmap's BOM as an independent sheet: one section per location (areas,
 * racks, cabling, then its extra lines), prices as the BOM shows them (in the
 * project's currency). Counted lines remember the line they came from.
 */
export function sheetFromBom(bom: Bom, newId: (prefix: string) => string): BomSheetDoc {
  const sections: BomSection[] = [];
  for (const l of bom.lines) {
    // Labour lines are worked out from each row's hours, so the sheet adds them up again itself.
    if (l.labour) continue;
    let s = sections.find((x) => x.name === l.location);
    if (!s) sections.push((s = { id: newId("bs"), name: l.location, items: [] }));
    s.items.push(
      BomItem.parse({
        id: l.itemId ?? newId("bi"),
        name: l.name,
        brand: l.brand,
        model: l.model,
        quantity: l.quantity,
        priceUnit: l.priceUnit === "hour" ? "each" : l.priceUnit,
        unitPrice: l.unitPrice,
        ...(l.unitCost ? { unitCost: l.unitCost } : {}),
        ...(l.unitLabourHours ? { labourHours: l.unitLabourHours } : {}),
        ...(l.labourRateId ? { labourRateId: l.labourRateId } : {}),
        ...(l.suppliedBy ? { suppliedBy: l.suppliedBy } : {}),
        category: l.category,
        notes: lineNotesText(l),
        from: l.itemId ? undefined : l.key,
      }),
    );
  }
  return { sections };
}

/** One difference between a sheet unlinked from a flowmap and what the flowmap now says. */
export interface RelinkRow {
  id: string;
  /**
   * added: a row typed into the BOM (not from the map); removed: a map line
   * deleted from the BOM; changed: a map line edited on the BOM; gone: a line
   * the BOM still has that the map no longer does.
   */
  kind: "added" | "removed" | "changed" | "gone";
  label: string;
  /** What the map has, as text ("" when nothing). */
  map: string;
  /** What the BOM has. */
  bom: string;
  /** The BOM's row (added rows are kept as an extra line when chosen). */
  item?: BomItem;
}

/**
 * What to do with a difference on re-linking:
 *  - map: make the change on the flowmap (swap the product, add or remove devices);
 *    what can't be done safely there is flagged instead
 *  - extra: keep a typed row as an extra line on the flowmap's BOM
 *  - flag: leave a warning on the flowmap to make the change by hand
 *  - drop: let the flowmap win
 */
export type RelinkChoice = "map" | "extra" | "flag" | "drop";

/** The choices that make sense for a kind of difference, in menu order. */
export function relinkChoices(r: RelinkRow): RelinkChoice[] {
  return r.kind === "added" || r.kind === "gone" ? ["extra", "map", "flag", "drop"] : ["map", "flag", "drop"];
}

const lineLabel = (x: { brand: string; model: string; name: string }) => (x.model ? [x.brand, x.model] : [x.brand, x.name]).filter(Boolean).join(" ") || x.name || "Untitled item";
const qtyText = (q: number, u: PriceUnit | "hour") => (u === "meter" ? `${q} m` : u === "hour" ? `${q} h` : `${q} ×`);
const moneyText = (m: Money) => (m.amount ? `${(m.amount / 100).toFixed(2)} ${m.currency}` : "no price");
const describe = (x: { quantity: number; priceUnit: PriceUnit | "hour"; unitPrice: Money; brand: string; model: string; name: string }, where: string) =>
  `${qtyText(x.quantity, x.priceUnit)} ${lineLabel(x)} · ${moneyText(x.unitPrice)}${where ? ` · ${where}` : ""}`;

/**
 * Compare a sheet that was unlinked from a flowmap with the flowmap's BOM now.
 * Rows the BOM didn't touch (and the map didn't change) aren't listed.
 */
export function relinkDiff(doc: BomSheetDoc, mapBom: Bom): RelinkRow[] {
  const rows: RelinkRow[] = [];
  const lines = new Map(mapBom.lines.filter((l) => !l.itemId && !l.labour).map((l) => [l.key, l]));
  const seen = new Set<string>();
  for (const s of doc.sections)
    for (const it of s.items) {
      if (!it.from) {
        if (itemHasContent(it) && !mapBom.lines.some((l) => l.itemId === it.id && sameItem(l, it)))
          rows.push({ id: it.id, kind: "added", label: lineLabel(it), map: "", bom: describe(it, s.name), item: { ...it, from: undefined } });
        continue;
      }
      seen.add(it.from);
      const l = lines.get(it.from);
      if (!l) rows.push({ id: it.id, kind: "gone", label: lineLabel(it), map: "", bom: describe(it, s.name), item: { ...it, from: undefined } });
      else if (!sameItem(l, it) || l.location !== s.name) rows.push({ id: it.id, kind: "changed", label: lineLabel(l), map: describe(l, l.location), bom: describe(it, s.name), item: it });
    }
  for (const [key, l] of lines) if (!seen.has(key)) rows.push({ id: key, kind: "removed", label: lineLabel(l), map: describe(l, l.location), bom: "" });
  return rows;
}

/** What makes a typed row and a flowmap line the same product: brand and model, or the name when there's no model. */
const productKey = (x: { brand: string; model: string; name: string }) => [x.brand, x.model || x.name].map((t) => t.trim().toLowerCase()).join("|");

/**
 * Compare a sheet that never came from this flowmap with the flowmap's BOM,
 * to link it for the first time. Rows are matched to the map's lines by
 * product, wherever they sit; a row with no price takes the map's. Lines only
 * the flowmap has aren't differences: they join the BOM. A product the map has
 * in several places, in another quantity, comes back without an `item`: which
 * place to change is someone's to decide, so it's flagged and not applied.
 * `notes` are the typed notes of matched rows, for map lines that have none.
 */
export function linkDiff(doc: BomSheetDoc, mapBom: Bom): { rows: RelinkRow[]; notes: { line: BomLine; text: string }[] } {
  const rows: RelinkRow[] = [];
  const notes: { line: BomLine; text: string }[] = [];
  const lines = new Map<string, BomLine[]>();
  for (const l of mapBom.lines) if (!l.itemId && !l.labour) lines.set(productKey(l), [...(lines.get(productKey(l)) ?? []), l]);
  const typed = new Map<string, { it: BomItem; where: string }[]>();
  for (const s of doc.sections)
    for (const it of s.items) if (itemHasContent(it)) typed.set(productKey(it), [...(typed.get(productKey(it)) ?? []), { it, where: s.name }]);

  for (const [key, group] of typed) {
    const all = lines.get(key) ?? [];
    if (!all.length) {
      for (const { it, where } of group) rows.push({ id: it.id, kind: "added", label: lineLabel(it), map: "", bom: describe(it, where), item: { ...it, from: undefined } });
      continue;
    }
    const text = [...new Set(group.map(({ it }) => it.notes.trim()).filter(Boolean))].join("; ");
    if (text) for (const line of all) if (!line.notes) notes.push({ line, text });
    const asLine = (it: BomItem, l: BomLine): BomItem => ({ ...it, from: l.key, name: l.name, brand: l.brand, model: l.model, unitPrice: it.unitPrice.amount ? it.unitPrice : l.unitPrice });
    // Set aside pairs that already agree; what's left on each side is the difference.
    const left = [...all];
    const over = group.filter(({ it }) => {
      const i = left.findIndex((l) => sameItem(l, asLine(it, l)));
      if (i >= 0) left.splice(i, 1);
      return i < 0;
    });
    if (!over.length) continue;
    const l = left[0] ?? all[0]!;
    const first = over[0]!;
    if (over.length === 1 && left.length === 1) {
      const item = asLine(first.it, l);
      rows.push({ id: item.id, kind: "changed", label: lineLabel(l), map: describe(l, l.location), bom: describe(item, first.where), item });
      continue;
    }
    const total = (xs: { quantity: number }[]) => xs.reduce((n, x) => n + x.quantity, 0);
    const samePrice = over.every(({ it }) => left.every((x) => x.priceUnit === it.priceUnit && sameMoney(asLine(it, x).unitPrice, x.unitPrice)));
    if (left.length && samePrice && total(left) === total(over.map((o) => o.it))) continue;
    const several = (xs: string[]) => xs.join(" + ");
    rows.push({ id: first.it.id, kind: "changed", label: lineLabel(l), map: several(all.map((x) => describe(x, x.location))), bom: several(group.map(({ it, where }) => describe(asLine(it, l), where))) });
  }
  return { rows, notes };
}

const sameItem = (l: BomLine, it: BomItem) =>
  l.name === it.name && l.brand === it.brand && l.model === it.model && l.quantity === it.quantity && l.priceUnit === it.priceUnit && sameMoney(l.unitPrice, it.unitPrice);

/** The choice each kind of difference starts with: typed rows stay as extra lines, the rest are flagged on the flowmap. */
export const defaultRelinkChoice = (r: RelinkRow): RelinkChoice => (r.kind === "added" ? "extra" : r.kind === "gone" ? "drop" : r.kind === "changed" ? "map" : "flag");

/**
 * The flowmap's design after linking a sheet back. Typed rows chosen as extra
 * lines join its extras (replacing ones with the same id); rows chosen for the
 * map are applied to it (see applyRowToMap); rows chosen to flag, and the parts
 * of map changes that can't be made safely, become warnings. The rest follows the map.
 */
export function applyRelink(
  design: RoomDesign,
  mapBom: Bom,
  rows: RelinkRow[],
  choices: Record<string, RelinkChoice | undefined>,
  newId: (prefix: string) => string,
  at = new Date().toISOString(),
): RoomDesign {
  const choice = (r: RelinkRow) => {
    const c = choices[r.id] ?? defaultRelinkChoice(r);
    return relinkChoices(r).includes(c) ? c : defaultRelinkChoice(r);
  };
  let d = design;
  const flags: BomFlag[] = [];
  const flag = (r: RelinkRow, todo?: string) =>
    flags.push({ id: newId("bf"), kind: r.kind === "gone" ? "added" : r.kind, label: r.label, map: r.map, bom: r.bom, at, ...(todo ? { todo } : {}) });
  const extras: BomItem[] = [];
  for (const r of rows) {
    const c = choice(r);
    if (c === "extra" && r.item) extras.push(r.item);
    else if (c === "flag") flag(r);
    else if (c === "map") {
      const done = applyRowToMap(d, mapBom, r, newId);
      d = done.design;
      if (done.todo) flag(r, done.todo);
    }
  }
  const ids = new Set(extras.map((e) => e.id));
  const nextExtras = [...(d.bomExtras ?? []).filter((e) => !ids.has(e.id)), ...extras];
  return {
    ...d,
    bomExtras: nextExtras.length || d.bomExtras ? nextExtras : undefined,
    bomFlags: flags.length || d.bomFlags ? [...(d.bomFlags ?? []), ...flags] : undefined,
  };
}

/** Most devices one re-linked row may add to a map. */
const MAX_ADDED = 100;

/**
 * Make one BOM difference on the flowmap itself:
 *  - a changed brand, model, name or price swaps the product on that line's
 *    devices (racks, cables): in place when nothing else uses it, else as a copy;
 *  - a higher quantity adds copies of a device on the line, with no cables;
 *    a lower one, or a line removed on the BOM, removes devices that have no cables;
 *  - a product only the BOM has is added as devices placed in the room, in no area.
 * New devices still need placing and wiring, and what can't be done (devices
 * with cables, cable lengths) is left to do by hand: both come back as `todo`.
 */
export function applyRowToMap(design: RoomDesign, mapBom: Bom, r: RelinkRow, newId: (prefix: string) => string): { design: RoomDesign; todo?: string } {
  const todos: string[] = [];
  let d = design;
  const line = mapBom.lines.find((l) => l.key === r.id) ?? mapBom.lines.find((l) => !l.itemId && r.item?.from === l.key);
  const item = r.item;

  if (r.kind === "added" || r.kind === "gone") {
    if (!item) return { design: d, todo: "Add it to the flowmap" };
    const product: Product = ProductSchema.parse({
      id: newId("p"),
      name: item.name || lineLabel(item),
      brand: item.brand,
      model: item.model,
      category: item.category,
      unitPrice: item.unitPrice,
      priceUnit: item.priceUnit,
    });
    if (item.priceUnit === "meter") return { design: putProduct(d, product), todo: "Run it as cables on the flowmap" };
    const n = Math.min(MAX_ADDED, Math.max(1, Math.round(item.quantity)));
    d = putProduct(d, product);
    for (let i = 0; i < n; i++) d = addLooseDevice(d, product, newId);
    return { design: d, todo: `${n === 1 ? "Added to the map in no area" : `${n} added to the map in no area`}: place and wire ${n === 1 ? "it" : "them"}` };
  }

  if (!line) return { design: d, todo: "Make this change on the flowmap" };
  const objects = line.sourceIds.map((id) => d.objects.find((o) => o.id === id)).filter((o): o is DeviceObject => !!o);
  const connected = (o: DeviceObject) => d.connections.some((c) => c.from.objectId === o.id || c.to.objectId === o.id);

  if (r.kind === "removed") {
    let left = 0;
    for (const o of objects) (connected(o) ? left++ : (d = removeObject(d, o.id)));
    const other = line.sourceIds.length - objects.length;
    if (left || other) todos.push(`Remove ${left + other} by hand (${other ? "racks or cables" : "they have cables"})`);
    return { design: d, todo: todos.join("; ") || undefined };
  }

  // changed
  if (!item) return { design: d, todo: "Make this change on the flowmap" };
  const swap = item.name !== line.name || item.brand !== line.brand || item.model !== line.model || item.priceUnit !== line.priceUnit || !sameMoney(item.unitPrice, line.unitPrice);
  if (swap) {
    const patch = { name: item.name || line.name, brand: item.brand, model: item.model, priceUnit: item.priceUnit, unitPrice: item.unitPrice };
    const current = d.products[line.productId];
    const users = new Set(line.sourceIds);
    const elsewhere =
      d.objects.some((o) => o.productId === line.productId && !users.has(o.id)) ||
      d.racks.some((x) => x.productId === line.productId && !users.has(x.id)) ||
      d.connections.some((c) => c.cable.productId === line.productId && !users.has(c.id));
    if (current && !elsewhere) d = putProduct(d, { ...current, ...patch });
    else {
      const base = current ?? ProductSchema.parse({ id: line.productId, name: line.name, brand: line.brand, model: line.model, category: line.category });
      const copy = { ...structuredClone(base), ...patch, id: newId("p") };
      d = {
        ...putProduct(d, copy),
        objects: d.objects.map((o) => (users.has(o.id) ? { ...o, productId: copy.id } : o)),
        racks: d.racks.map((x) => (users.has(x.id) ? { ...x, productId: copy.id } : x)),
        connections: d.connections.map((c) => (users.has(c.id) ? { ...c, cable: { ...c.cable, productId: copy.id } } : c)),
      };
    }
  }
  const diff = Math.round(item.quantity - line.quantity);
  if (diff) {
    // A device that already counts several units (a 4-speaker pack) takes the change as its count.
    const multi = objects.find((o) => o.bomQuantity !== 1);
    if (!objects.length || item.priceUnit === "meter" || line.priceUnit === "meter") todos.push(`Change the quantity to ${item.quantity} on the flowmap`);
    else if (multi) {
      const q = Math.max(1, multi.bomQuantity + diff);
      d = { ...d, objects: d.objects.map((o) => (o.id === multi.id ? { ...o, bomQuantity: q } : o)) };
      const left = diff - (q - multi.bomQuantity);
      if (left) todos.push(`Remove ${-left} more by hand`);
    } else if (diff > 0) {
      const n = Math.min(MAX_ADDED, diff);
      const like = objects[0]!;
      for (let i = 0; i < n; i++) d = copyDevice(d, like, newId);
      todos.push(`${n} added to the map with no cables${like.placement.kind === "rack" ? ", in no area" : ""}: place and wire ${n === 1 ? "it" : "them"}`);
    } else {
      let need = -diff;
      for (const o of [...objects].reverse()) {
        if (!need) break;
        if (connected(o)) continue;
        d = removeObject(d, o.id);
        need--;
      }
      if (need) todos.push(`Remove ${need} more by hand (they have cables)`);
    }
  }
  return { design: d, todo: todos.join("; ") || undefined };
}

/** A device for a product, in the room but in no area, with the product's ports and no cables. */
function addLooseDevice(d: RoomDesign, product: Product, newId: (prefix: string) => string): RoomDesign {
  const t = OBJECT_TYPES.find((x) => x.categories.includes(product.category) && (x.key !== BLANK_PANEL || isBlankProduct(product))) ?? OBJECT_TYPES.find((x) => x.key === "wall_object")!;
  const o: DeviceObject = {
    id: newId("o"),
    ref: nextRef(d, t.refPrefix),
    name: nextName(product.name, d.objects.map((x) => x.name)),
    objectType: t.key,
    placement: { kind: "room" },
    mount: t.defaultMount,
    notes: "",
    media: [],
    productId: product.id,
    bomQuantity: 1,
    ports: product.ports.map((p) => ({ ...p, id: newId("pt") })),
  };
  return { ...d, objects: [...d.objects, o] };
}

/** A copy of a device (same product, ports with new ids, no cables): in the same area, or in no area when the original sits in a rack. */
function copyDevice(d: RoomDesign, like: DeviceObject, newId: (prefix: string) => string): RoomDesign {
  const prefix = like.ref.replace(/-?\d+$/, "") || "EQ";
  const o: DeviceObject = {
    ...structuredClone(like),
    id: newId("o"),
    ref: nextRef(d, prefix),
    name: nextName(like.name.replace(/\s+\d+$/, ""), d.objects.map((x) => x.name)),
    placement: like.placement.kind === "area" ? { kind: "area", areaId: like.placement.areaId } : { kind: "room" },
    ports: like.ports.map((p) => ({ ...p, id: newId("pt") })),
    media: [],
    locked: undefined,
  };
  return { ...d, objects: [...d.objects, o] };
}

const sameMoney = (a: Money, b: Money) => a.amount === b.amount && a.currency === b.currency;

// ─── Typing and pasting ──────────────────────────────────────────────────────

/** Every column a BOM grid can show. */
export type BomField = "name" | "brand" | "model" | "quantity" | "priceUnit" | "unitCost" | "unitPrice" | "total" | "margin" | "labourHours" | "notes";
/** The columns a BOM grid edits, in order (Total sits between price and notes, read-only). */
export const BOM_FIELDS: readonly BomField[] = ["name", "brand", "model", "quantity", "priceUnit", "unitPrice", "total", "notes"];
/** The same with what the team pays, the margin and install hours: for the team, never for clients. */
export const BOM_COST_FIELDS: readonly BomField[] = ["name", "brand", "model", "quantity", "priceUnit", "unitCost", "unitPrice", "total", "margin", "labourHours", "notes"];
/** Columns worked out from others: typing in them is refused (margin is typed only where there's a cost). */
export const BOM_COMPUTED = new Set<BomField>(["total"]);
export const BOM_FIELD_LABEL: Record<BomField, string> = {
  name: "Item",
  brand: "Brand",
  model: "Model",
  quantity: "Qty",
  priceUnit: "Unit",
  unitCost: "Unit cost",
  unitPrice: "Unit price",
  total: "Total",
  margin: "Margin",
  labourHours: "Hrs/unit",
  notes: "Notes",
};

/** Header words people use in their own spreadsheets, for pasting a table with its header row. */
const HEADER_WORDS: Record<Exclude<BomField, "total">, RegExp> = {
  name: /^(item|items|description|desc\.?|product|name|equipment|item description)$/i,
  brand: /^(brand|manufacturer|make|mfr\.?|mfg\.?|vendor|oem)$/i,
  model: /^(model|model no\.?|model number|part|part no\.?|part number|p\/n|sku|mpn)$/i,
  quantity: /^(qty\.?|quantity|qnty|nos\.?|count|units)$/i,
  priceUnit: /^(unit|uom|u\/m|unit of measure)$/i,
  unitCost: /^(unit cost|cost|cost each|cost price|buy price|net price|net|dealer price|dealer)$/i,
  unitPrice: /^(unit price|price|rate|sell|sell price|unit rate|each|price each|list price|msrp)$/i,
  margin: /^(margin|margin %|gp|gp %|gross margin)$/i,
  labourHours: /^(labou?r|labou?r hours|labou?r hrs|hours|hrs|install hours|hrs\/unit|hours each)$/i,
  notes: /^(notes?|remarks?|comments?|references?|refs?)$/i,
};

/**
 * A table from the clipboard (tab-separated, as Excel, Numbers and Google
 * Sheets copy cells): rows of cells. Quoted cells may hold tabs, newlines and
 * doubled quotes. A trailing empty line is dropped.
 */
export function parseClipboardTable(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let i = 0;
  const t = text.replace(/\r\n?/g, "\n");
  let atCellStart = true;
  while (i < t.length) {
    const ch = t[i]!;
    if (atCellStart && ch === '"') {
      // Quoted cell: up to the closing quote, "" is a quote.
      let j = i + 1;
      let out = "";
      let closed = false;
      while (j < t.length) {
        if (t[j] === '"') {
          if (t[j + 1] === '"') (out += '"'), (j += 2);
          else {
            closed = true;
            j++;
            break;
          }
        } else out += t[j++];
      }
      if (closed && (j >= t.length || t[j] === "\t" || t[j] === "\n")) {
        cell = out;
        i = j;
        atCellStart = false;
        continue;
      }
      // Not a real quoted cell ("12" screen…): read it as plain text.
    }
    atCellStart = false;
    if (ch === "\t") {
      row.push(cell);
      cell = "";
      atCellStart = true;
    } else if (ch === "\n") {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
      atCellStart = true;
    } else cell += ch;
    i++;
  }
  if (cell !== "" || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows.map((r) => r.map((c) => c.trim())).filter((r, n, all) => !(n === all.length - 1 && r.every((c) => !c)));
}

/** Plain text of cells for the clipboard, tab-separated like a spreadsheet. */
export function tableToClipboard(rows: string[][]): string {
  const q = (c: string) => (/[\t\n"]/.test(c) ? `"${c.replace(/"/g, '""')}"` : c);
  return rows.map((r) => r.map(q).join("\t")).join("\n");
}

/** When the first pasted row is a header (two or more known column names): which field each column fills. */
export function pastedHeader(row: string[], visible: readonly BomField[] = BOM_FIELDS): (BomField | null)[] | null {
  const fields = row.map((c) => {
    const f = (Object.keys(HEADER_WORDS) as Exclude<BomField, "total">[]).find((k) => HEADER_WORDS[k].test(c.trim()));
    return f ?? (/^(total|amount|ext\.? price|extended|line total|subtotal)$/i.test(c.trim()) ? "total" : null);
  });
  const known = new Set(fields.filter((f): f is BomField => !!f));
  // A grid without cost columns reads a lone "Cost" column as the price, as before.
  if (!visible.includes("unitCost") && !known.has("unitPrice")) return known.size >= 2 ? fields.map((f) => (f === "unitCost" ? "unitPrice" : f)) : null;
  return known.size >= 2 ? fields : null;
}

/**
 * Money typed or pasted: "$1,234.50", "1.234,50 €", "1 234,5", "₹ 12,500",
 * "(12.00)" → minor units. Null when it isn't a number.
 */
export function parseMoneyText(text: string): number | null {
  let s = text.replace(/[\s\u00a0\u202f]/g, "").replace(/^\((.*)\)$/, "$1");
  s = s.replace(/[^\d.,-]/g, "").replace(/^[.,]+/, "");
  if (!/\d/.test(s)) return null;
  const lastDot = s.lastIndexOf(".");
  const lastComma = s.lastIndexOf(",");
  if (lastDot >= 0 && lastComma >= 0) {
    // Both: the later one is the decimal mark.
    s = lastDot > lastComma ? s.replace(/,/g, "") : s.replace(/\./g, "").replace(",", ".");
  } else if (lastComma >= 0) {
    // Only commas: thousands when every group after the first has three digits ("12,500"), else a decimal comma ("12,5").
    s = /^-?\d{1,3}(,\d{2,3})*,\d{3}$/.test(s) ? s.replace(/,/g, "") : s.replace(/,/g, ".");
  } else if ((s.match(/\./g) ?? []).length > 1) s = s.replace(/\./g, "");
  const n = Number(s);
  if (!Number.isFinite(n)) return null;
  return Math.max(0, Math.round(Math.abs(n) * 100));
}

/** A quantity typed or pasted ("2", "2.5", "3 pcs", "12,5 m"). Null when it isn't a number. */
export function parseQuantityText(text: string): number | null {
  const m = text.replace(/\s/g, "").match(/^(\d+(?:[.,]\d+)?)/);
  if (!m) return null;
  const n = Number(m[1]!.replace(",", "."));
  return Number.isFinite(n) ? Math.min(10_000_000, Math.round(n * 1000) / 1000) : null;
}

/** "m", "metre", "meters", "lm", "ft"… → per metre; anything else → each. */
export function parsePriceUnitText(text: string): PriceUnit {
  return /^(m|mtr|mtrs|metre|metres|meter|meters|lm|rm|per m|\/m)$/i.test(text.trim()) ? "meter" : "each";
}

/** An item's margin (percent of its price), or null without both a price and a cost. */
export function itemMargin(it: BomItem): number | null {
  return it.unitCost?.amount && it.unitPrice.amount ? marginPercent(it.unitPrice.amount, it.unitCost.amount) : null;
}

/** What a cell shows, as text to edit or copy. */
export function itemCellText(it: BomItem, f: BomField): string {
  switch (f) {
    case "quantity":
      return String(it.quantity);
    case "priceUnit":
      return unitShort(it.priceUnit);
    case "unitPrice":
      return it.unitPrice.amount ? (it.unitPrice.amount / 100).toFixed(2) : "";
    case "unitCost":
      return it.unitCost?.amount ? (it.unitCost.amount / 100).toFixed(2) : "";
    case "total":
      return ((Math.round(it.unitPrice.amount * it.quantity) || 0) / 100).toFixed(2);
    case "margin": {
      const m = itemMargin(it);
      return m === null ? "" : percentText(m);
    }
    case "labourHours":
      return it.labourHours ? String(it.labourHours) : "";
    default:
      return it[f];
  }
}

/** What a counted line's cell shows, as text to copy. */
/** A line's notes cell: a counted line shows its references, then any note typed on it. */
export const lineNotesText = (l: BomLine): string => (l.itemId ? (l.notes ?? "") : [l.refs.join(", "), partiesText(l), l.notes].filter(Boolean).join(" · ").slice(0, 1000));

export function lineCellText(l: BomLine, f: BomField): string {
  switch (f) {
    case "quantity":
      return l.priceUnit === "meter" ? l.quantity.toFixed(1) : String(l.quantity);
    case "priceUnit":
      return unitShort(l.priceUnit);
    case "unitPrice":
      return l.suppliedBy ? suppliedShort(l.suppliedBy) : l.unitPrice.amount ? (l.unitPrice.amount / 100).toFixed(2) : "";
    case "unitCost":
      return l.unitCost?.amount ? (l.unitCost.amount / 100).toFixed(2) : "";
    case "total":
      return l.suppliedBy ? "" : (l.total.amount / 100).toFixed(2);
    case "margin": {
      const m = lineMargin(l);
      return m === null ? "" : percentText(m);
    }
    case "labourHours":
      return l.unitLabourHours ? String(l.unitLabourHours) : "";
    case "notes":
      return lineNotesText(l);
    default:
      return l[f];
  }
}

/** Hours typed or pasted ("1.5", "1,5 h", "2 hrs"). Null when it isn't a number. */
export function parseHoursText(text: string): number | null {
  const q = parseQuantityText(text);
  return q === null ? null : Math.min(1000, Math.round(q * 100) / 100);
}

/**
 * An item with one cell set from typed or pasted text. Numbers that don't
 * read as numbers leave the cell as it was; an empty price or quantity
 * clears it (0). The total is worked out, so it can't be typed.
 */
/** What a typed row can't do without, as the warning on its empty cell. */
export const MISSING_TEXT = { name: "Item name needed", quantity: "Quantity needed", unitPrice: "Unit price needed" } as const;
export type MissingField = keyof typeof MISSING_TEXT;

/**
 * The essentials a typed row still lacks. Empty rows lack nothing: they aren't
 * BOM lines. A brand or model names a row as well as an item name does, and
 * a row of install hours is priced by the labor rate.
 */
export function missingFields(it: BomItem): MissingField[] {
  if (!itemHasContent(it)) return [];
  const out: MissingField[] = [];
  if (!it.name.trim() && !it.brand.trim() && !it.model.trim()) out.push("name");
  if (!it.quantity) out.push("quantity");
  if (!it.unitPrice.amount && !it.labourHours && !it.suppliedBy) out.push("unitPrice");
  return out;
}

export function setItemCell(it: BomItem, f: BomField, text: string): BomItem {
  const t = text.trim();
  switch (f) {
    case "total":
      return it;
    case "quantity": {
      if (!t) return { ...it, quantity: 0 };
      const q = parseQuantityText(t);
      return q === null ? it : { ...it, quantity: q, priceUnit: /\d\s*(m|mtr|metres?|meters?)$/i.test(t) ? "meter" : it.priceUnit };
    }
    case "priceUnit":
      return { ...it, priceUnit: parsePriceUnitText(t) };
    case "unitPrice": {
      if (!t) return { ...it, unitPrice: { ...it.unitPrice, amount: 0 } };
      const a = parseMoneyText(t);
      return a === null ? it : { ...it, unitPrice: { ...it.unitPrice, amount: a } };
    }
    case "unitCost": {
      // A cleared cost stays as zero (not removed), like a product's.
      if (!t) return it.unitCost ? { ...it, unitCost: { ...it.unitCost, amount: 0 } } : it;
      const a = parseMoneyText(t);
      return a === null ? it : { ...it, unitCost: { currency: it.unitCost?.currency ?? it.unitPrice.currency, amount: a } };
    }
    case "margin": {
      // Typing a margin sets the price from the cost; without a cost there's nothing to work from.
      const n = Number(t.replace(/[%\s]/g, "").replace(",", "."));
      if (!t || !it.unitCost?.amount || !Number.isFinite(n) || n >= 100) return it;
      return { ...it, unitPrice: { ...it.unitPrice, amount: priceForMargin(it.unitCost.amount, n), currency: it.unitCost.currency } };
    }
    case "labourHours": {
      if (!t) return it.labourHours ? { ...it, labourHours: 0 } : it;
      const h = parseHoursText(t);
      return h === null ? it : { ...it, labourHours: h };
    }
    case "name":
      return { ...it, name: t.slice(0, 300) };
    case "brand":
    case "model":
      return { ...it, [f]: t.slice(0, 120) };
    case "notes":
      return { ...it, notes: t.slice(0, 1000) };
  }
}

/**
 * Pasted rows as cell values per field. With a header row the columns are
 * matched by name, wherever the cursor is; without one they fill across from
 * the column the cursor is in (`startCol`, an index into BOM_FIELDS).
 */
export function pastedRows(table: string[][], startCol: number, visible: readonly BomField[] = BOM_FIELDS): Partial<Record<BomField, string>>[] {
  if (!table.length) return [];
  const header = pastedHeader(table[0]!, visible);
  const body = header ? table.slice(1) : table;
  const fields = header ?? table[0]!.map((_, i) => visible[startCol + i] ?? null);
  return body
    .filter((r) => r.some((c) => c.trim()))
    .map((r) => {
      const out: Partial<Record<BomField, string>> = {};
      r.forEach((c, i) => {
        const f = fields[i];
        if (f && !BOM_COMPUTED.has(f)) out[f] = c;
      });
      return out;
    });
}

const SECTION_HEADER = /^(section|location|area|room|zone|category|group)$/i;
const CURRENCY_HEADER = /^(currency|ccy)$/i;
const SUM_ROW = /^((sub|grand|net|gross)?[\s-]*total\b|(sales |service )?tax\b|vat\b|gst\b|hst\b|pst\b|[cs]gst\b|igst\b)/i;

/** Rows read from a file, by section. */
export interface ImportedSection {
  name: string;
  items: BomItem[];
}

/**
 * The rows of a spreadsheet or CSV file as BOM items. The first row with two or
 * more column names we know is the header (titles above it are passed over).
 * Sections come from a Section, Location, Area or Category column, or from rows
 * holding nothing but a name. Totals and taxes are left out: the BOM works out
 * its own. Null when no header is found.
 */
export function importedSections(table: string[][], newId: (prefix: string) => string, currency = "USD"): ImportedSection[] | null {
  const at = table.slice(0, 50).findIndex((r) => pastedHeader(r) && r.some((c) => HEADER_WORDS.name.test(c.trim()) || HEADER_WORDS.model.test(c.trim())));
  if (at < 0) return null;
  const header = table[at]!.map((c) => c.trim());
  const fields = pastedHeader(header)!;
  const sectionCol = header.findIndex((c, i) => !fields[i] && SECTION_HEADER.test(c));
  const currencyCol = header.findIndex((c) => CURRENCY_HEADER.test(c));
  const out: ImportedSection[] = [];
  let heading = "";
  let summing = false;
  for (const row of table.slice(at + 1)) {
    const cells = new Map<BomField, string>();
    fields.forEach((f, i) => {
      const text = (row[i] ?? "").trim();
      if (!f || !text) return;
      // References and notes both land in Notes.
      if (!cells.has(f)) cells.set(f, text);
      else if (f === "notes") cells.set(f, `${cells.get(f)} · ${text}`);
    });
    if (!cells.size) continue;
    const first = row.map((c) => c.trim()).find(Boolean) ?? "";
    const counted = cells.has("quantity") || cells.has("unitPrice");
    // From the first total down, rows with only an amount are taxes and totals, whatever they're called.
    summing = !counted && (summing || SUM_ROW.test(first));
    if (summing) continue;
    if (row.filter((c) => c.trim()).length === 1 && cells.has("name")) {
      heading = cells.get("name")!.slice(0, 200);
      continue;
    }
    // A row with only a total (a lump sum) is one of that price.
    const total = cells.get("total");
    if (total && !counted) cells.set("unitPrice", total);
    if (cells.has("unitPrice")) cells.delete("margin");
    let it = blankItem(newId, currency);
    const code = currencyCol >= 0 ? (row[currencyCol] ?? "").trim().toUpperCase() : "";
    if (/^[A-Z]{3}$/.test(code)) it = { ...it, unitPrice: { ...it.unitPrice, currency: code } };
    for (const [f, text] of cells) if (!BOM_COMPUTED.has(f) && f !== "margin") it = setItemCell(it, f, text);
    if (cells.has("margin")) it = setItemCell(it, "margin", cells.get("margin")!);
    const name = ((sectionCol >= 0 && row[sectionCol]?.trim()) || heading).slice(0, 200);
    const into = out.find((s) => s.name === name);
    if (into) into.items.push(it);
    else out.push({ name, items: [it] });
  }
  return out;
}

/** A sheet's unit costs as they were stored, whatever a save says (see freezeCosts). */
export function freezeSheetCosts(stored: BomSheetDoc, incoming: BomSheetDoc): BomSheetDoc {
  const old = new Map(stored.sections.flatMap((s) => s.items.map((i) => [i.id, i.unitCost] as const)));
  return { ...incoming, sections: incoming.sections.map((s) => ({ ...s, items: s.items.map((i) => withCost(i, old.get(i.id))) })) };
}
