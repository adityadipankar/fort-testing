import { Fragment, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  BOM_COMPUTED,
  BOM_FIELDS,
  BOM_FIELD_LABEL,
  formatMoney,
  itemCellText,
  itemMargin,
  lineCellText,
  lineMargin,
  missingFields,
  MISSING_TEXT,
  percentText,
  unitShort,
  parseClipboardTable,
  pastedRows,
  productLabel,
  setItemCell,
  tableToClipboard,
  type BomField,
  type BomItem,
  type BomLine,
  type Product,
  partiesText,
  suppliedShort,
} from "@signal/core";
import { featureLockedText, usePlanIncludes } from "../billing/plan";
import { ContextMenu, type MenuItem } from "../ui/ContextMenu";
import { Icon, type IconName } from "../ui/Icon";
import { Logo } from "../ui/Logo";

/**
 * A bill of materials you edit like a spreadsheet. Click a cell and type;
 * Enter, Tab and the arrow keys move between cells (Shift to select a block),
 * ⌘C copies cells as a spreadsheet does, and pasting from Excel, Numbers or
 * Google Sheets fills the cells from the cursor down, adding rows as needed
 * (with a header row, columns are matched by name). Typing an item or model
 * offers matching products from the team's library to fill the row from.
 *
 * Groups are either counted from a flowmap (only their notes are typed here) or typed
 * (a list of BomItems the grid edits through `onEdit`).
 */

export type GridGroup =
  | {
      id: string;
      label: string;
      /** Shown before the heading, e.g. an area or a rack. */
      icon?: IconName;
      subtotal?: string;
      kind: "lines";
      lines: BomLine[];
    }
  | {
      id: string;
      label: string;
      subtotal?: string;
      kind: "items";
      items: BomItem[];
      /** BOM lines of these items (by item id), for totals converted into the BOM's currency. */
      lineOf?: Map<string, BomLine>;
      /** Sheet sections: the heading can be renamed and the section removed. */
      section?: boolean;
    };

/** The next typed groups, by id (only the groups that changed). */
export type GridEdit = Record<string, BomItem[]>;

interface Props {
  groups: GridGroup[];
  readOnly: boolean;
  /** The guided tour's name for the header row, when this BOM has a step about typing in it. */
  headTour?: string;
  /** Currency of new rows. */
  currency: string;
  /** Why counted lines can't be edited, shown when someone tries. */
  lockedHint: string;
  /** Where to edit instead, when nothing here can be: shown on hover and when someone tries. */
  readOnlyHint?: string;
  /** Typed rows land here when pasting or typing on a counted line. */
  fallbackGroupId?: string;
  newItemId: () => string;
  onEdit: (edit: GridEdit) => void;
  /** Notes typed on counted lines (left out: those can't be typed). */
  onLineNotes?: (changes: { line: BomLine; text: string }[]) => void;
  /** Other products a counted line can be, opened from its name. Works on a view that's otherwise read-only. */
  lineChoices?: (line: BomLine) => MenuItem[] | undefined;
  onRenameGroup?: (groupId: string, name: string) => void;
  onRemoveGroup?: (groupId: string) => void;
  onMessage: (text: string) => void;
  onUndo?: () => void;
  onRedo?: () => void;
  /** Products offered while typing an item or model. */
  products: Product[];
  foot?: ReactNode;
  empty?: ReactNode;
  /** The columns, in order (BOM_FIELDS unless given). Item and Total are always among them. */
  fields?: readonly BomField[];
  /** The header's right-click menu: which columns show. */
  columnMenu?: MenuItem[];
  /** Bring this row's first missing essential into view (a new object each time it's asked for). */
  goTo?: { itemId: string } | null;
  /** Margins under this (percent) are marked. */
  minMargin?: number;
}

type Row =
  | { kind: "group"; g: GridGroup }
  | { kind: "line"; g: GridGroup; line: BomLine; n: number }
  | { kind: "item"; g: Extract<GridGroup, { kind: "items" }>; item: BomItem; n: number }
  | { kind: "add"; g: Extract<GridGroup, { kind: "items" }> };

type CellRow = Extract<Row, { kind: "line" | "item" }>;
interface Pos {
  r: number;
  c: number;
}

const NUMERIC = new Set<BomField>(["quantity", "unitCost", "unitPrice", "total", "margin", "labourHours"]);
const LOOKUP = new Set<BomField>(["name", "model", "brand"]);
/** Column classes (widths) per field. */
const COL: Record<BomField, string> = {
  name: "col-item",
  brand: "col-brand",
  model: "col-model",
  quantity: "col-qty",
  priceUnit: "col-unit",
  unitCost: "col-cost",
  unitPrice: "col-price",
  total: "col-total",
  margin: "col-margin",
  labourHours: "col-hours",
  notes: "col-notes",
};

export function BomGrid(p: Props) {
  const { groups, readOnly } = p;
  const F = p.fields ?? BOM_FIELDS;
  const lowMargin = (m: number | null) => m !== null && p.minMargin !== undefined && m < p.minMargin;
  const rows = useMemo(() => {
    const out: Row[] = [];
    let n = 0;
    for (const g of groups) {
      out.push({ kind: "group", g });
      if (g.kind === "lines") for (const line of g.lines) out.push({ kind: "line", g, line, n: ++n });
      else {
        for (const item of g.items) out.push({ kind: "item", g, item, n: ++n });
        if (!readOnly) out.push({ kind: "add", g });
      }
    }
    return out;
  }, [groups, readOnly]);
  const cells = useMemo(() => rows.filter((r): r is CellRow => r.kind === "line" || r.kind === "item"), [rows]);
  const cellIndex = useMemo(() => new Map(cells.map((r, i) => [r, i])), [cells]);

  /** Where the header's column menu is open. */
  const [menuAt, setMenuAt] = useState<{ x: number; y: number } | null>(null);
  const closeMenu = useCallback(() => setMenuAt(null), []);
  /** Where a cell's right-click menu is open. */
  const [cellMenu, setCellMenu] = useState<{ x: number; y: number } | null>(null);
  const closeCellMenu = useCallback(() => (setCellMenu(null), wrap.current?.focus({ preventScroll: true })), []);
  /** The line whose products are being chosen from, and where the list is open. */
  const [choosing, setChoosing] = useState<{ line: BomLine; at: { x: number; y: number } } | null>(null);
  const closeChoices = useCallback(() => (setChoosing(null), wrap.current?.focus({ preventScroll: true })), []);
  const choicesOf = (r: CellRow | undefined, f: BomField) => (r?.kind === "line" && f === "name" ? p.lineChoices?.(r.line) : undefined);
  const openChoices = (line: BomLine, pos: Pos) => {
    const box = wrap.current?.querySelector(`[data-cell="${pos.r}:${pos.c}"]`)?.getBoundingClientRect();
    if (box) setChoosing({ line, at: { x: box.left, y: box.bottom } });
  };

  const [active, setActive] = useState<Pos | null>(null);
  const [anchor, setAnchor] = useState<Pos | null>(null);
  const [editing, setEditing] = useState<{ text: string; pick: number } | null>(null);
  const wrap = useRef<HTMLDivElement>(null);
  // Where to put the cursor once a row that's being added shows up.
  const want = useRef<{ itemId: string; c: number; edit?: string } | null>(null);

  const keyOf = (r: CellRow) => (r.kind === "line" ? `l:${r.line.key}` : `i:${r.item.id}`);
  // Keep the cursor on the same row when rows move around (a save, a teammate's edit).
  const activeKey = useRef<string | null>(null);
  useEffect(() => {
    if (want.current) {
      const w = want.current;
      const i = cells.findIndex((r) => r.kind === "item" && r.item.id === w.itemId);
      if (i >= 0) {
        want.current = null;
        setActive({ r: i, c: w.c });
        setAnchor(null);
        if (w.edit !== undefined) setEditing({ text: w.edit, pick: -1 });
        return;
      }
    }
    if (!active) return;
    const i = activeKey.current ? cells.findIndex((r) => keyOf(r) === activeKey.current) : -1;
    if (i >= 0 && i !== active.r) setActive({ r: i, c: active.c });
    else if (i < 0 && active.r >= cells.length) setActive(cells.length ? { r: cells.length - 1, c: active.c } : null);
  }, [cells]); // eslint-disable-line react-hooks/exhaustive-deps
  // The cursor is a column's position: when columns come or go, let go of it rather than land on another one.
  const columns = F.join();
  useEffect(() => (setActive(null), setAnchor(null), setEditing(null)), [columns]);
  const activeRow = active ? cells[active.r] : undefined;
  activeKey.current = activeRow ? keyOf(activeRow) : null;

  // Cost and margin are on paid plans: costs already typed still show, but can't be changed.
  const costOpen = usePlanIncludes("costMargin");
  const costLocked = (f: BomField) => !costOpen && (f === "unitCost" || f === "margin");
  /** A counted line's notes: the one cell of it that's typed here. */
  const noteCell = (r: CellRow | undefined, f: BomField): boolean => r?.kind === "line" && f === "notes" && !readOnly && !!p.onLineNotes && !r.line.labour;
  const editable = (r: CellRow | undefined, f: BomField) => !!r && !readOnly && (r.kind === "item" ? !BOM_COMPUTED.has(f) && !costLocked(f) : noteCell(r, f));
  const MIXED = "Switch to By area to edit these notes";
  const textOf = (r: CellRow, f: BomField) => (r.kind === "item" ? itemCellText(r.item, f) : lineCellText(r.line, f));

  const range = useMemo(() => {
    if (!active) return null;
    const a = anchor ?? active;
    return { r0: Math.min(a.r, active.r), r1: Math.max(a.r, active.r), c0: Math.min(a.c, active.c), c1: Math.max(a.c, active.c) };
  }, [active, anchor]);

  const focusGrid = () => wrap.current?.focus({ preventScroll: true });
  const go = useCallback(
    (pos: Pos, extend = false) => {
      const r = Math.max(0, Math.min(cells.length - 1, pos.r));
      const c = Math.max(0, Math.min(F.length - 1, pos.c));
      if (extend) setAnchor((a) => a ?? active);
      else setAnchor(null);
      setActive({ r, c });
      requestAnimationFrame(() => wrap.current?.querySelector(`[data-cell="${r}:${c}"]`)?.scrollIntoView({ block: "nearest", inline: "nearest" }));
    },
    [cells.length, F.length, active],
  );

  // Asked for from the "need attention" button: put the cursor on what's missing.
  useEffect(() => {
    if (!p.goTo) return;
    const r = cells.findIndex((x) => x.kind === "item" && x.item.id === p.goTo!.itemId);
    const row = cells[r];
    if (row?.kind !== "item") return;
    const f = missingFields(row.item)[0];
    setEditing(null);
    go({ r, c: f ? F.indexOf(f) : 0 });
    focusGrid();
  }, [p.goTo]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Edits ──────────────────────────────────────────────────────────────
  // Edits sent but not yet back as props: a commit followed by "add a row" in the
  // same keypress must build on the committed list, not the stale one.
  const sent = useRef<{ groups: GridGroup[]; edit: GridEdit }>({ groups, edit: {} });
  if (sent.current.groups !== groups) sent.current = { groups, edit: {} };
  const emit = (edit: GridEdit) => {
    Object.assign(sent.current.edit, edit);
    p.onEdit(edit);
  };
  const itemsOf = (gid: string) => {
    if (sent.current.edit[gid]) return sent.current.edit[gid]!;
    const g = groups.find((x) => x.id === gid);
    return g?.kind === "items" ? g.items : null;
  };
  const blank = (): BomItem => ({ id: p.newItemId(), name: "", brand: "", model: "", quantity: 1, priceUnit: "each", unitPrice: { amount: 0, currency: p.currency }, category: "accessory", notes: "" });

  /** Set cells: each { item, field, text } on typed rows. */
  const setCells = (changes: { gid: string; itemId: string; f: BomField; text: string }[]) => {
    const edit: GridEdit = {};
    for (const ch of changes) {
      const list = edit[ch.gid] ?? itemsOf(ch.gid);
      if (!list) continue;
      edit[ch.gid] = list.map((it) => (it.id === ch.itemId ? setItemCell(it, ch.f, ch.text) : it));
    }
    if (Object.keys(edit).length) emit(edit);
  };

  const addRow = (gid: string, afterId: string | null, c = 0, edit?: string) => {
    const list = itemsOf(gid);
    if (!list) return;
    const it = blank();
    const at = afterId ? list.findIndex((x) => x.id === afterId) + 1 : list.length;
    const next = [...list];
    next.splice(at, 0, it);
    want.current = { itemId: it.id, c, edit };
    emit({ [gid]: next });
  };

  const removeRows = (ids: Set<string>) => {
    const edit: GridEdit = {};
    for (const g of groups) if (g.kind === "items" && g.items.some((i) => ids.has(i.id))) edit[g.id] = g.items.filter((i) => !ids.has(i.id));
    if (Object.keys(edit).length) emit(edit);
  };

  const pickProduct = (r: Extract<CellRow, { kind: "item" }>, prod: Product) => {
    const next: BomItem = {
      ...r.item,
      name: prod.name,
      brand: prod.brand,
      model: prod.model,
      unitPrice: prod.unitPrice.amount ? prod.unitPrice : r.item.unitPrice,
      ...(prod.unitCost?.amount ? { unitCost: prod.unitCost } : {}),
      ...(prod.labourHours ? { labourHours: prod.labourHours } : {}),
      priceUnit: prod.priceUnit,
      category: prod.category,
    };
    emit({ [r.g.id]: (itemsOf(r.g.id) ?? r.g.items).map((i) => (i.id === r.item.id ? next : i)) });
  };

  // ── Lookup while typing an item or model ───────────────────────────────
  const lookupRow = editing && activeRow?.kind === "item" && active && LOOKUP.has(F[active.c]!) ? activeRow : null;
  const matches = useMemo(() => {
    const q = editing?.text.trim().toLowerCase();
    if (!lookupRow || !q || q.length < 2) return [];
    const seen = new Set<string>();
    return p.products
      .filter((x) => `${x.brand} ${x.model} ${x.name} ${x.sku}`.toLowerCase().includes(q))
      .filter((x) => {
        const k = `${x.brand}|${x.model}|${x.name}`.toLowerCase();
        return !seen.has(k) && !!seen.add(k);
      })
      .slice(0, 8);
  }, [editing?.text, lookupRow, p.products]);

  // ── Commit / move ──────────────────────────────────────────────────────
  const commit = (then?: (pos: Pos) => void) => {
    const f = active ? F[active.c]! : "name";
    if (!editing || !active || !activeRow || !editable(activeRow, f)) {
      setEditing(null);
      return;
    }
    const pick = editing.pick >= 0 ? matches[editing.pick] : undefined;
    if (activeRow.kind === "line") {
      if (editing.text.trim() !== (activeRow.line.notes ?? "")) p.onLineNotes!([{ line: activeRow.line, text: editing.text }]);
    } else if (pick) pickProduct(activeRow, pick);
    else if (editing.text !== itemCellText(activeRow.item, f)) setCells([{ gid: activeRow.g.id, itemId: activeRow.item.id, f, text: editing.text }]);
    setEditing(null);
    focusGrid();
    then?.(active);
  };

  const startEdit = (initial?: string) => {
    if (!active || !activeRow) return;
    editCell(active, activeRow, initial);
  };
  const editCell = (active: Pos, activeRow: CellRow, initial?: string) => {
    const f = F[active.c]!;
    if (initial === undefined && activeRow.kind === "line" && choicesOf(activeRow, f)) return openChoices(activeRow.line, active);
    if (readOnly) return p.onMessage(p.readOnlyHint ?? "View only");
    if (f === "total") return p.onMessage("Quantity × unit price");
    if (costLocked(f)) return p.onMessage(featureLockedText("costMargin"));
    if (f === "margin" && activeRow.kind === "item" && !activeRow.item.unitCost?.amount && !readOnly) return p.onMessage("Enter the unit cost first");
    if (activeRow.kind === "line" && noteCell(activeRow, f)) {
      if (activeRow.line.mixedNotes) return p.onMessage(MIXED);
      setAnchor(null);
      return setEditing({ text: initial ?? activeRow.line.notes ?? "", pick: -1 });
    }
    if (activeRow.kind === "line") {
      // Typing on a counted line starts a new typed row instead, when there's somewhere to put it.
      if (initial !== undefined && p.fallbackGroupId) {
        addRow(p.fallbackGroupId, null, active.c, initial);
        return p.onMessage("Added under Other items");
      }
      return p.onMessage(p.lockedHint);
    }
    setAnchor(null);
    setEditing({ text: initial ?? itemCellText(activeRow.item, f), pick: -1 });
  };

  /** Enter on the last typed row of a group adds a row below it, like a spreadsheet's next line. */
  const down = (pos: Pos) => {
    const r = cells[pos.r];
    const nextRow = cells[pos.r + 1];
    if (r?.kind === "item" && !readOnly && (!nextRow || nextRow.g !== r.g) && (r.item.name || r.item.model || r.item.brand)) addRow(r.g.id, r.item.id, pos.c);
    else go({ r: pos.r + 1, c: pos.c });
  };
  const right = (pos: Pos, back = false) => {
    let { r, c } = pos;
    c += back ? -1 : 1;
    if (c >= F.length) (c = 0), r++;
    if (c < 0) (c = F.length - 1), r--;
    if (r < 0 || r >= cells.length) return;
    go({ r, c });
  };

  const onEditorKey = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!editing) return;
    if (matches.length && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
      e.preventDefault();
      const n = matches.length;
      setEditing({ ...editing, pick: e.key === "ArrowDown" ? (editing.pick + 1) % n : (editing.pick - 1 + n) % n });
      return;
    }
    if (e.key === "Enter") {
      e.preventDefault();
      commit(e.shiftKey ? (pos) => go({ r: pos.r - 1, c: pos.c }) : down);
    } else if (e.key === "Tab") {
      e.preventDefault();
      commit((pos) => right(pos, e.shiftKey));
    } else if (e.key === "Escape") {
      e.preventDefault();
      setEditing(null);
      focusGrid();
    } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      commit((pos) => go({ r: pos.r + (e.key === "ArrowDown" ? 1 : -1), c: pos.c }));
    }
  };

  const copy = () => {
    if (!range) return "";
    const out: string[][] = [];
    for (let r = range.r0; r <= range.r1; r++) {
      const row = cells[r]!;
      const line: string[] = [];
      for (let c = range.c0; c <= range.c1; c++) line.push(textOf(row, F[c]!));
      out.push(line);
    }
    return tableToClipboard(out);
  };

  const clear = () => {
    if (!range || readOnly) return;
    const changes: { gid: string; itemId: string; f: BomField; text: string }[] = [];
    for (let r = range.r0; r <= range.r1; r++) {
      const row = cells[r]!;
      if (row.kind !== "item") continue;
      for (let c = range.c0; c <= range.c1; c++) if (!BOM_COMPUTED.has(F[c]!) && F[c] !== "margin") changes.push({ gid: row.g.id, itemId: row.item.id, f: F[c]!, text: F[c] === "priceUnit" ? "ea" : "" });
    }
    const notes = cells.slice(range.r0, range.r1 + 1).flatMap((r) => (F.slice(range.c0, range.c1 + 1).includes("notes") && r.kind === "line" && noteCell(r, "notes") && r.line.notes ? [r.line] : []));
    if (changes.length) setCells(changes);
    else if (notes.some((l) => l.mixedNotes)) p.onMessage(MIXED);
    else if (notes.length) p.onLineNotes!(notes.map((line) => ({ line, text: "" })));
    else if (range.c0 === range.c1 && noteCell(activeRow, F[range.c0]!)) return;
    else p.onMessage(p.lockedHint);
  };

  const onGridKey = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (editing || (e.target as HTMLElement).closest("input, textarea, button")) return;
    const mod = e.metaKey || e.ctrlKey;
    if (mod && e.key.toLowerCase() === "z") {
      e.preventDefault();
      (e.shiftKey ? p.onRedo : p.onUndo)?.();
      return;
    }
    if (mod && e.key.toLowerCase() === "y") {
      e.preventDefault();
      p.onRedo?.();
      return;
    }
    if (mod && e.key.toLowerCase() === "a") {
      e.preventDefault();
      if (cells.length) (setAnchor({ r: 0, c: 0 }), setActive({ r: cells.length - 1, c: F.length - 1 }));
      return;
    }
    if (!active) {
      if (cells.length && ["ArrowDown", "ArrowUp", "ArrowLeft", "ArrowRight", "Tab", "Enter"].includes(e.key)) (e.preventDefault(), go({ r: 0, c: 0 }));
      return;
    }
    const step: Record<string, [number, number]> = { ArrowDown: [1, 0], ArrowUp: [-1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] };
    if (step[e.key]) {
      e.preventDefault();
      const [dr, dc] = step[e.key]!;
      const jump = mod ? (dr ? (dr > 0 ? cells.length : -cells.length) : dc > 0 ? F.length : -F.length) : 0;
      go({ r: active.r + (jump && dr ? jump : dr), c: active.c + (jump && dc ? jump : dc) }, e.shiftKey);
    } else if (e.key === "Tab") {
      e.preventDefault();
      right(active, e.shiftKey);
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (e.shiftKey) go({ r: active.r - 1, c: active.c });
      else if (editable(activeRow, F[active.c]!) || choicesOf(activeRow, F[active.c]!)) startEdit();
      else {
        if (activeRow?.kind === "line" && !readOnly) p.onMessage(p.lockedHint);
        down(active);
      }
    } else if (e.key === "F2") {
      e.preventDefault();
      startEdit();
    } else if (e.key === "Escape") {
      setAnchor(null);
    } else if (e.key === "Delete" || e.key === "Backspace") {
      e.preventDefault();
      // Whole rows picked (every column): remove the rows; else clear the cells.
      if (range && range.c0 === 0 && range.c1 === F.length - 1 && !readOnly) {
        const ids = new Set(cells.slice(range.r0, range.r1 + 1).flatMap((r) => (r.kind === "item" ? [r.item.id] : [])));
        if (ids.size) removeRows(ids);
        else p.onMessage(p.lockedHint);
      } else clear();
    } else if (!mod && !e.altKey && e.key.length === 1) {
      e.preventDefault();
      startEdit(e.key);
    }
  };

  // Copy, cut and paste through the clipboard events, so they work from the browser's menus too.
  const onCopy = (e: React.ClipboardEvent) => {
    if (editing || !range) return;
    e.preventDefault();
    e.clipboardData.setData("text/plain", copy());
  };
  const onCut = (e: React.ClipboardEvent) => {
    if (editing || !range) return;
    onCopy(e);
    clear();
  };
  const onPaste = (e: React.ClipboardEvent) => {
    const text = e.clipboardData.getData("text/plain");
    if (!text) return;
    const table = parseClipboardTable(text);
    // Inside a cell being edited, a single value pastes as text.
    if (editing && table.length <= 1 && (table[0]?.length ?? 0) <= 1) return;
    e.preventDefault();
    if (readOnly) return p.onMessage(p.readOnlyHint ?? "View only");
    if (editing) setEditing(null);
    paste(table);
    focusGrid();
  };

  const paste = (table: string[][]) => {
    const startC = active?.c ?? 0;
    // One value onto a counted line's notes is its note, not a new row.
    if (activeRow?.kind === "line" && noteCell(activeRow, F[startC]!) && table.length === 1 && table[0]!.length === 1) {
      if (activeRow.line.mixedNotes) return p.onMessage(MIXED);
      return p.onLineNotes!([{ line: activeRow.line, text: table[0]![0]! }]);
    }
    const values = pastedRows(table, startC, F);
    if (!values.length) return;
    // Where the rows go: the typed group the cursor is in (from its row down), else the fallback group's end.
    const here = activeRow?.kind === "item" ? activeRow : null;
    const gid = here?.g.id ?? p.fallbackGroupId ?? groups.find((g) => g.kind === "items")?.id;
    const list = gid ? itemsOf(gid) : null;
    if (!gid || !list) return p.onMessage(p.lockedHint);
    const next = [...list];
    let at = here ? list.findIndex((i) => i.id === here.item.id) : list.length;
    let added = 0;
    for (const v of values) {
      let it = next[at];
      if (!it) {
        it = blank();
        next.push(it);
        added++;
      }
      for (const [f, text] of Object.entries(v) as [BomField, string][]) it = setItemCell(it, f, text);
      next[at] = it;
      at++;
    }
    emit({ [gid]: next });
    p.onMessage(`Pasted ${values.length} row${values.length === 1 ? "" : "s"}${added ? `, ${added} added` : ""}${table.length > values.length && values.length ? "" : ""}`);
  };

  // ── Mouse ──────────────────────────────────────────────────────────────
  const dragging = useRef(false);
  useEffect(() => {
    const up = () => void (dragging.current = false);
    window.addEventListener("mouseup", up);
    return () => window.removeEventListener("mouseup", up);
  }, []);
  const onCellDown = (e: React.MouseEvent, pos: Pos) => {
    if (e.button !== 0) return;
    if (editing && active && (active.r !== pos.r || active.c !== pos.c)) commit();
    if (editing && active?.r === pos.r && active.c === pos.c) return;
    e.preventDefault();
    focusGrid();
    if (e.shiftKey && active) setAnchor((a) => a ?? active);
    else setAnchor(null);
    setActive(pos);
    dragging.current = true;
  };
  /** The pencil on a cell: one click and you're typing. */
  const onPencil = (e: React.MouseEvent, row: CellRow, pos: Pos) => {
    if (e.button !== 0 || e.shiftKey) return;
    e.preventDefault();
    e.stopPropagation();
    if (editing) commit();
    setAnchor(null);
    setActive(pos);
    editCell(pos, row);
  };
  // A click anywhere but a cell lets go of the selection; what was being typed is saved first (leaving its field saves it).
  const selected = !!active;
  useEffect(() => {
    if (!selected) return;
    const away = (e: MouseEvent) => {
      const t = e.target;
      if (!(t instanceof Element) || t.closest(".ctx-menu")) return;
      if (wrap.current?.contains(t) && t.closest("td.cell, td.n")) return;
      // The scroll bar isn't a click elsewhere.
      const box = t.getBoundingClientRect();
      if (t.scrollHeight > t.clientHeight && e.clientX >= box.left + t.clientLeft + t.clientWidth) return;
      const field = document.activeElement;
      if (field instanceof HTMLInputElement && wrap.current?.contains(field)) field.blur();
      setActive(null);
      setAnchor(null);
    };
    document.addEventListener("mousedown", away, true);
    return () => document.removeEventListener("mousedown", away, true);
  }, [selected]);
  const onCellMenu = (e: React.MouseEvent, pos: Pos) => {
    e.preventDefault();
    if (editing) commit();
    // Right-clicking inside a picked block acts on the block.
    if (!inRange(pos.r, pos.c)) {
      setAnchor(null);
      setActive(pos);
    }
    setCellMenu({ x: e.clientX, y: e.clientY });
  };
  const cellMenuItems = (): MenuItem[] => {
    if (!active || !range) return [];
    const f = F[active.c]!;
    const picked = cells.slice(range.r0, range.r1 + 1).flatMap((r) => F.slice(range.c0, range.c1 + 1).map((x) => ({ r, x })));
    const canClear = picked.some(({ r, x }) => editable(r, x) && x !== "margin" && textOf(r, x) !== "");
    const copyCells = () => void navigator.clipboard.writeText(copy()).catch(() => p.onMessage("Couldn't copy"));
    return [
      ...(!isBlock && choicesOf(activeRow, f) ? [{ label: "Change product…", onSelect: () => startEdit() }] : []),
      ...(!isBlock && editable(activeRow, f) ? [{ label: "Edit", hint: "↵", onSelect: () => startEdit() }] : []),
      { label: "Copy", hint: "⌘C", onSelect: copyCells },
      ...(canClear ? [{ label: isBlock ? "Clear cells" : "Clear", hint: "⌫", onSelect: clear }] : []),
    ];
  };
  const onCellEnter = (pos: Pos) => {
    if (!dragging.current || !active) return;
    setAnchor((a) => a ?? active);
    setActive(pos);
  };
  const pickRow = (r: number, e: React.MouseEvent) => {
    e.preventDefault();
    focusGrid();
    setEditing(null);
    if (e.shiftKey && active) setAnchor((a) => a ?? { r: active.r, c: 0 });
    else setAnchor({ r, c: 0 });
    setActive({ r, c: F.length - 1 });
  };

  /** More than one cell picked: only then are they filled, so a single cell always looks the same. */
  const isBlock = !!range && (range.r0 !== range.r1 || range.c0 !== range.c1);
  const inRange = (r: number, c: number) => !!range && r >= range.r0 && r <= range.r1 && c >= range.c0 && c <= range.c1;

  const cellClass = (f: BomField, extra = "") => `${NUMERIC.has(f) ? "num mono" : ""} ${f === "model" ? "mono" : ""} ${extra}`;

  const renderCell = (row: CellRow, ri: number, ci: number) => {
    const f = F[ci]!;
    const isActive = active?.r === ri && active.c === ci;
    const cls = `cell ${cellClass(f)} ${isBlock && inRange(ri, ci) ? "in-range" : ""} ${isActive ? "active" : ""} ${choicesOf(row, f) ? "choosable" : ""} ${editable(row, f) ? "editable" : "locked"}`;
    let shown: ReactNode;
    if (isActive && editing && (row.kind === "item" || noteCell(row, f))) {
      return (
        <td key={f} className={`${cls} editing`} data-cell={`${ri}:${ci}`}>
          <input
            autoFocus
            className="cell-input"
            value={editing.text}
            aria-label={BOM_FIELD_LABEL[f]}
            inputMode={NUMERIC.has(f) ? "decimal" : undefined}
            onChange={(e) => setEditing({ text: e.target.value, pick: -1 })}
            onKeyDown={onEditorKey}
            onBlur={() => editing && commit()}
          />
          {lookupRow && matches.length > 0 && (
            <ul className="cell-lookup" role="listbox" aria-label="Products">
              {matches.map((m, i) => (
                <li
                  key={m.id}
                  role="option"
                  aria-selected={i === editing.pick}
                  className={i === editing.pick ? "on" : ""}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    pickProduct(lookupRow, m);
                    setEditing(null);
                    focusGrid();
                  }}
                >
                  <Logo brand={m.brand} name={m.name} size="sm" />
                  <span className="grow ellipsis">{productLabel(m)}</span>
                  <span className="muted mono">{m.unitPrice.amount ? formatMoney(m.unitPrice) : ""}</span>
                </li>
              ))}
            </ul>
          )}
        </td>
      );
    }
    let low = false;
    if (row.kind === "line") {
      const l = row.line;
      low = f === "margin" && lowMargin(lineMargin(l));
      shown =
        f === "name" ? (
          <span className="row">
            {l.labour ? <Icon name="clock" size="sm" /> : <Logo brand={l.brand} name={l.name} size="sm" />}
            <span className="ellipsis">{l.name}</span>
          </span>
        ) : f === "unitCost" ? (
          l.unitCost?.amount ? formatMoney(l.unitCost) : "—"
        ) : f === "margin" ? (
          (() => {
            const m = lineMargin(l);
            return m === null ? "—" : percentText(m);
          })()
        ) : f === "unitPrice" ? (
          <>
            {l.suppliedBy ? <span className="muted" title={partiesText(l)}>{suppliedShort(l.suppliedBy)}</span> : l.unitPrice.amount ? formatMoney(l.unitPrice) : "—"}
            {l.sourceUnitPrice && <span className="converted" title={`Entered as ${formatMoney(l.sourceUnitPrice)}, converted at the team's rate`}>*</span>}
          </>
        ) : f === "total" ? (
          l.suppliedBy ? "—" : formatMoney(l.total)
        ) : f === "notes" && l.notes ? (
          <span title={lineCellText(l, f)}>
            {(l.refs.length > 0 || partiesText(l)) && <span className="muted">{[l.refs.join(", "), partiesText(l)].filter(Boolean).join(" · ")} · </span>}
            <span className="line-note">{l.notes}</span>
          </span>
        ) : (
          lineCellText(l, f)
        );
    } else {
      const it = row.item;
      const line = row.g.lineOf?.get(it.id);
      low = f === "margin" && lowMargin(itemMargin(it));
      shown =
        f === "unitPrice" ? (
          it.unitPrice.amount ? (
            <>
              {formatMoney(it.unitPrice)}
              {line?.sourceUnitPrice && <span className="converted" title={`Converted at the team's rate: ${formatMoney(line.unitPrice)}`}>*</span>}
            </>
          ) : (
            ""
          )
        ) : f === "total" ? (
          line?.suppliedBy ? "" : line ? formatMoney(line.total) : it.unitPrice.amount ? formatMoney({ amount: Math.round(it.unitPrice.amount * it.quantity), currency: it.unitPrice.currency }) : ""
        ) : f === "priceUnit" ? (
          unitShort(it.priceUnit)
        ) : f === "unitCost" ? (
          it.unitCost?.amount ? formatMoney(it.unitCost) : ""
        ) : (
          itemCellText(it, f)
        );
    }
    // An essential that's missing, once the row says anything (not while it's being typed).
    const typing = editing && active?.r === ri;
    const missing = row.kind === "item" && !typing ? missingFields(row.item).find((m) => m === f) : undefined;
    const choices = choicesOf(row, f);
    const hint = choices ? undefined : missing ? MISSING_TEXT[missing] : low ? `Below the team's ${percentText(p.minMargin!)} minimum margin` : p.readOnlyHint;
    if (missing)
      shown = (
        <span className="missing-mark">
          <Icon name="alert" size="sm" />
          <span className="sr-only">{MISSING_TEXT[missing]}</span>
        </span>
      );
    return (
      <td key={f} className={`${cls}${low ? " low-margin" : ""}${missing ? " missing" : ""}`} title={hint} data-cell={`${ri}:${ci}`} onMouseDown={(e) => onCellDown(e, { r: ri, c: ci })} onContextMenu={(e) => onCellMenu(e, { r: ri, c: ci })} onMouseEnter={() => onCellEnter({ r: ri, c: ci })} onDoubleClick={() => startEdit()}>
        <div className="cell-text">{shown}</div>
        {choices && row.kind === "line" && (
          <button
            type="button"
            className="cell-choose"
            tabIndex={-1}
            title="Choose another product"
            aria-label={`Choose another product for ${row.line.name}`}
            aria-haspopup="menu"
            onMouseDown={(e) => {
              if (e.button !== 0) return;
              e.preventDefault();
              e.stopPropagation();
              if (editing) commit();
              setAnchor(null);
              setActive({ r: ri, c: ci });
            }}
            onClick={() => openChoices(row.line, { r: ri, c: ci })}
          >
            <Icon name="chevron" size="xs" />
          </button>
        )}
        {editable(row, f) && (
          <span className="cell-pencil" title={`Edit ${BOM_FIELD_LABEL[f].toLowerCase()}`} aria-hidden onMouseDown={(e) => onPencil(e, row, { r: ri, c: ci })}>
            <Icon name="pencil" size="sm" />
          </span>
        )}
      </td>
    );
  };

  return (
    <div
      ref={wrap}
      className={`bom-grid${readOnly ? " read-only" : ""}${F.length > BOM_FIELDS.length ? " costs" : ""}`}
      tabIndex={0}
      role="grid"
      aria-label="Bill of materials"
      aria-rowcount={cells.length}
      onKeyDown={onGridKey}
      onCopy={onCopy}
      onCut={onCut}
      onPaste={onPaste}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null) && !editing) setAnchor(null);
      }}
    >
      <table>
        <colgroup>
          <col className="col-n" />
          {F.map((f) => (
            <col key={f} className={COL[f]} />
          ))}
        </colgroup>
        <thead>
          <tr
            data-tour={p.headTour}
            title={p.columnMenu && "Right-click to choose columns"}
            onContextMenu={(e) => {
              if (!p.columnMenu) return;
              e.preventDefault();
              setMenuAt({ x: e.clientX, y: e.clientY });
            }}
          >
            <th className="n">No.</th>
            {F.map((f) => (
              <th key={f} className={NUMERIC.has(f) ? "num" : ""}>
                {BOM_FIELD_LABEL[f]}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            if (row.kind === "group")
              return (
                <tr key={`g:${row.g.id}`} className="loc" data-tour={`bom-${row.g.id}`}>
                  <td className="n" />
                  <td colSpan={F.indexOf("total")}>
                    <GroupLabel group={row.g} canEdit={!readOnly && row.g.kind === "items" && !!row.g.section} onRename={p.onRenameGroup} onRemove={p.onRemoveGroup} />
                  </td>
                  <td className="num mono">{row.g.subtotal ?? ""}</td>
                  {F.at(-1) !== "total" && <td colSpan={F.length - F.indexOf("total") - 1} />}
                </tr>
              );
            if (row.kind === "add")
              return (
                <tr key={`a:${row.g.id}`} className="add-row">
                  <td className="n" />
                  <td colSpan={F.length}>
                    <button className="link-btn" onClick={() => addRow(row.g.id, null, 0, "")}>
                      <Icon name="plus" size="xs" /> Add a row
                    </button>
                  </td>
                </tr>
              );
            const ri = cellIndex.get(row)!;
            const id = row.kind === "item" ? row.item.id : row.line.key;
            return (
              <Fragment key={id}>
                <tr className={`${row.kind === "line" ? "counted" : "typed"} ${range && ri >= range.r0 && ri <= range.r1 ? "row-on" : ""}`} aria-rowindex={ri + 1}>
                  <td className="n" onMouseDown={(e) => pickRow(ri, e)} title={row.kind === "line" ? p.lockedHint : "Pick the row (Shift-click for more); Delete removes it"}>
                    {row.kind === "line" && (
                      <span className="row-lock">
                        <Icon name="lock" size="2xs" />
                      </span>
                    )}
                    <span className="mono">{row.n}</span>
                    {row.kind === "item" && !readOnly && (
                      <button
                        className="row-remove"
                        title="Remove this row"
                        aria-label={`Remove row ${row.n}`}
                        onMouseDown={(e) => e.stopPropagation()}
                        onClick={() => removeRows(new Set([row.item.id]))}
                      >
                        <Icon name="trash" size="2xs" />
                      </button>
                    )}
                  </td>
                  {F.map((_, ci) => renderCell(row, ri, ci))}
                </tr>
              </Fragment>
            );
          })}
          {!cells.length && p.empty && (
            <tr>
              <td colSpan={F.length + 1} className="empty">
                {p.empty}
              </td>
            </tr>
          )}
        </tbody>
        {p.foot}
      </table>
      {choosing && <ContextMenu at={choosing.at} items={p.lineChoices?.(choosing.line) ?? []} label={`Products for ${choosing.line.name}`} onClose={closeChoices} />}
      {cellMenu && active && <ContextMenu at={cellMenu} items={cellMenuItems()} label="Cell" onClose={closeCellMenu} />}
      {menuAt && p.columnMenu && <ContextMenu at={menuAt} items={p.columnMenu} label="Columns" onClose={closeMenu} />}
    </div>
  );
}

function GroupLabel({ group, canEdit, onRename, onRemove }: { group: GridGroup; canEdit: boolean; onRename?: (id: string, name: string) => void; onRemove?: (id: string) => void }) {
  const [text, setText] = useState<string | null>(null);
  if (!canEdit)
    return group.kind === "lines" && group.icon ? (
      <span className="row section-label">
        <Icon name={group.icon} size="sm" /> {group.label.toUpperCase()}
      </span>
    ) : (
      <>{group.label.toUpperCase()}</>
    );
  if (text !== null)
    return (
      <input
        autoFocus
        className="cell-input section-input"
        value={text}
        aria-label="Section name"
        placeholder="Section name"
        onChange={(e) => setText(e.target.value)}
        onBlur={() => (onRename?.(group.id, text.trim()), setText(null))}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === "Enter") (e.currentTarget as HTMLInputElement).blur();
          if (e.key === "Escape") setText(null);
        }}
      />
    );
  return (
    <span className="row section-label">
      <button className="link-btn section-name" title="Rename the section" onClick={() => setText(group.kind === "items" && group.section ? group.label : "")}>
        {group.label.toUpperCase()}
      </button>
      {onRemove && (
        <button className="icon-btn small section-remove" title="Remove the section and its rows" aria-label={`Remove section ${group.label}`} onClick={() => onRemove(group.id)}>
          <Icon name="trash" size="2xs" />
        </button>
      )}
    </span>
  );
}
