import {
  LIBRARY_COMPUTED,
  LIBRARY_FIELD_LABEL,
  itemTiers,
  formatMoney,
  guessScreenInches,
  libraryCellText,
  libraryPastedRows,
  libraryType,
  libraryTypeChoices,
  parseClipboardTable,
  priceAge,
  priceAgeText,
  tierNames,
  tableToClipboard,
  type LibraryCellEdit,
  type LibraryField,
  type Product,
  type TeamTier,
  formatSize,
  usualProductSize,
  type TeamDeviceTypes,
} from "@signal/core";
import { inset, size } from "@signal/tokens";
import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useLengthUnit } from "../survey/unit";
import { Icon } from "../ui/Icon";
import { Logo } from "../ui/Logo";

/**
 * The team library as a spreadsheet: click a cell and type, move with the
 * arrow keys, Tab and Enter, copy and paste blocks to and from Excel, ⌘D to
 * fill down, ⌘Enter to fill the picked cells with what was typed. Type, tier
 * and unit cells offer their choices. Only the rows in view are drawn, so
 * thousands of items stay quick.
 */

/** Every row is this tall (.lib-grid td in styles.css), which is what lets rows out of view be skipped. */
const ROW = size["row-md"] + 2 * inset.xs;
/** Rows drawn beyond each edge of the view. */
const SPARE = 12;

export interface GridSection {
  key: string;
  /** The heading row, or none for a plain list. */
  head?: ReactNode;
  items: Product[];
}

export interface GridSort {
  field: LibraryField;
  down: boolean;
}

/** Where an item stands among others of its kind in one of its tiers (from 0). */
export interface TierPlace {
  tier: TeamTier;
  at: number;
  /** Every item of the kind in that tier, in order. */
  ids: string[];
}

interface Props {
  sections: GridSection[];
  fields: readonly LibraryField[];
  tiers: readonly TeamTier[];
  deviceTypes?: TeamDeviceTypes;
  staleDays: number;
  readOnly: boolean;
  /** The places items have in each tier they share with others of their kind. */
  places: ReadonlyMap<string, readonly TierPlace[]>;
  /** The one of them that dragging a row changes. */
  orderIn: ReadonlyMap<string, TierPlace>;
  /** Drag an item to another place in its tier's order. Left out while the rows aren't in that order. */
  onPlace?: (id: string, to: number) => void;
  sort: GridSort | null;
  onSort: (f: LibraryField) => void;
  /** Cells typed, pasted, filled or cleared. */
  onEdit: (edits: LibraryCellEdit[]) => void;
  /** Rows pasted below the last one. */
  onAppend: (rows: Partial<Record<LibraryField, string>>[], over: LibraryCellEdit[]) => void;
  onAdd: () => void;
  onRemove: (ids: string[]) => void;
  /** Right-click or the row's menu button, for the picked items. */
  onMenu: (ids: string[], at: { x: number; y: number }) => void;
  onUndo: () => void;
  onRedo: () => void;
  onMessage: (text: string) => void;
  /** Cost can't be typed on this plan: what to say instead. */
  costLocked?: string;
  /** Changes with what the grid is showing (filter, search, order): it then starts from the top again. */
  view: unknown;
  /** Put the cursor in this item's first cell and start typing (a row just added). */
  start: { id: string } | null;
  empty: ReactNode;
}

type Row = { kind: "head"; key: string; head: ReactNode } | { kind: "item"; item: Product; r: number } | { kind: "add" };
interface Pos {
  r: number;
  c: number;
}
interface Choice {
  label: string;
  value: string;
  /** Ticked already, where a cell holds several. */
  checked?: boolean;
}

const NUMERIC = new Set<LibraryField>(["size", "width", "depth", "height", "cost", "price", "hours", "margin", "quantity"]);
const SIZE_OF = { width: "widthMm", depth: "depthMm", height: "heightMm" } as const;
/** Fields where the text has to be one of the choices, so Enter takes the first match. */
const STRICT = new Set<LibraryField>(["type", "tier", "unit"]);

export function LibraryGrid(p: Props) {
  const { fields: F, readOnly, tiers } = p;
  const rows = useMemo(() => {
    const out: Row[] = [];
    let r = 0;
    for (const s of p.sections) {
      if (s.head) out.push({ kind: "head", key: s.key, head: s.head });
      for (const item of s.items) out.push({ kind: "item", item, r: r++ });
    }
    if (!readOnly) out.push({ kind: "add" });
    return out;
  }, [p.sections, readOnly]);
  const cells = useMemo(() => p.sections.flatMap((s) => s.items), [p.sections]);
  /** Where each item's row sits among all rows, headings included. */
  const lineOf = useMemo(() => {
    const out: number[] = [];
    rows.forEach((row, i) => row.kind === "item" && (out[row.r] = i));
    return out;
  }, [rows]);

  const [active, setActive] = useState<Pos | null>(null);
  const [anchor, setAnchor] = useState<Pos | null>(null);
  const [editing, setEditing] = useState<{ text: string; typed: boolean; pick: number } | null>(null);
  const wrap = useRef<HTMLDivElement>(null);
  /** The edit already ended: taking the focus back blurs its input, which would end it a second time. */
  const ended = useRef<typeof editing>(null);

  // ── Only the rows in view ──────────────────────────────────────────────
  const [view, setView] = useState({ top: 0, height: 0 });
  useLayoutEffect(() => {
    const el = wrap.current!;
    const read = () => setView((v) => (v.top === el.scrollTop && v.height === el.clientHeight ? v : { top: el.scrollTop, height: el.clientHeight }));
    read();
    const seen = new ResizeObserver(read);
    seen.observe(el);
    el.addEventListener("scroll", read, { passive: true });
    return () => (seen.disconnect(), el.removeEventListener("scroll", read));
  }, []);
  const first = useRef(true);
  useLayoutEffect(() => {
    if (first.current) return void (first.current = false);
    wrap.current!.scrollTop = 0;
    setActive(null);
    setAnchor(null);
  }, [p.view]);
  const from = Math.max(0, Math.floor(view.top / ROW) - SPARE);
  const to = Math.min(rows.length, Math.ceil((view.top + view.height) / ROW) + SPARE);

  const reveal = (pos: Pos) => {
    const el = wrap.current;
    const line = lineOf[pos.r];
    if (!el || line === undefined) return;
    // The column names stay on top and cover one row's height.
    const top = line * ROW;
    if (top < el.scrollTop) el.scrollTop = top;
    else if (top + 2 * ROW > el.scrollTop + el.clientHeight) el.scrollTop = top + 2 * ROW - el.clientHeight;
    requestAnimationFrame(() => {
      const cell = el.querySelector<HTMLElement>(`[data-cell="${pos.r}:${pos.c}"]`);
      if (!cell) return;
      // The first two columns stay in place, so a cell can hide behind them.
      const pinned = el.querySelector<HTMLElement>("th.pin")!;
      const left = pinned.offsetLeft + pinned.offsetWidth;
      if (pos.c > 0 && cell.offsetLeft - el.scrollLeft < left) el.scrollLeft = cell.offsetLeft - left;
      else if (cell.offsetLeft + cell.offsetWidth > el.scrollLeft + el.clientWidth) el.scrollLeft = cell.offsetLeft + cell.offsetWidth - el.clientWidth;
    });
  };

  // Keep the cursor on the same item when rows move.
  const activeId = useRef<string | null>(null);
  useEffect(() => {
    if (!active) return;
    const i = activeId.current ? cells.findIndex((x) => x.id === activeId.current) : -1;
    if (i >= 0 && i !== active.r) (setActive({ r: i, c: active.c }), setAnchor(null));
    else if (i < 0) (setEditing(null), setAnchor(null), setActive(cells.length ? { r: Math.min(active.r, cells.length - 1), c: active.c } : null));
  }, [cells]); // eslint-disable-line react-hooks/exhaustive-deps
  const current = active ? cells[active.r] : undefined;
  activeId.current = current?.id ?? null;
  useEffect(() => {
    const r = p.start ? cells.findIndex((x) => x.id === p.start!.id) : -1;
    if (r < 0) return;
    setAnchor(null);
    setActive({ r, c: 0 });
    setEditing({ text: "", typed: false, pick: -1 });
    reveal({ r, c: 0 });
  }, [p.start]); // eslint-disable-line react-hooks/exhaustive-deps

  const range = useMemo(() => {
    if (!active) return null;
    const a = anchor ?? active;
    return { r0: Math.min(a.r, active.r), r1: Math.max(a.r, active.r), c0: Math.min(a.c, active.c), c1: Math.max(a.c, active.c) };
  }, [active, anchor]);
  const inRange = (r: number, c: number) => !!range && r >= range.r0 && r <= range.r1 && c >= range.c0 && c <= range.c1;
  const wholeRows = !!range && range.c0 === 0 && range.c1 === F.length - 1;
  const picked = () => (range ? cells.slice(range.r0, range.r1 + 1).map((x) => x.id) : []);

  const focusGrid = () => wrap.current?.focus({ preventScroll: true });
  const go = (pos: Pos, extend = false) => {
    const next = { r: Math.max(0, Math.min(cells.length - 1, pos.r)), c: Math.max(0, Math.min(F.length - 1, pos.c)) };
    if (extend) setAnchor((a) => a ?? active);
    else setAnchor(null);
    setActive(next);
    reveal(next);
  };

  // ── Choices while editing ──────────────────────────────────────────────
  const field = active ? F[active.c]! : null;
  const brands = useMemo(() => [...new Set(cells.map((x) => x.brand).filter(Boolean))].sort((a, b) => a.localeCompare(b)), [cells]);
  const choices = useMemo((): Choice[] => {
    if (!editing || !field) return [];
    const same = (list: string[]) => list.map((x) => ({ label: x, value: x }));
    if (field === "tier") {
      // One or more: a pick from the open list adds or takes away a tier; typing finds one for the last name typed.
      const names = editing.text.split(",").map((x) => x.trim()).filter(Boolean);
      const has = (t: TeamTier) => names.some((n) => n.toLowerCase() === t.name.toLowerCase());
      if (!editing.typed) return tiers.map((t) => ({ label: t.name, checked: has(t), value: tierNames(tiers.filter((x) => (x === t ? !has(x) : has(x)))) }));
      const last = editing.text.split(",").at(-1)!.trim().toLowerCase();
      const before = editing.text.split(",").slice(0, -1).map((x) => x.trim()).filter(Boolean);
      return tiers.filter((t) => t.name.toLowerCase().includes(last)).map((t) => ({ label: t.name, checked: has(t), value: [...before, t.name].join(", ") }));
    }
    const all =
      field === "type" ? same(libraryTypeChoices())
      : field === "unit" ? [{ label: "Each", value: "ea" }, { label: "Meter", value: "m" }]
      : field === "brand" ? same(brands)
      : [];
    const q = editing.text.trim().toLowerCase();
    if (!editing.typed) return field === "brand" ? [] : all;
    if (!q) return field === "brand" ? [] : all;
    const words = q.split(/\s+/);
    const hits = all.filter((x) => words.every((w) => x.label.toLowerCase().includes(w)));
    return field === "brand" ? hits.filter((x) => x.label !== editing.text).slice(0, 8) : hits;
  }, [editing, field, tiers, brands]);
  // Nothing is highlighted in a list just opened: Enter then keeps the cell as it is.
  const pick = editing ? (editing.pick >= 0 ? Math.min(editing.pick, choices.length - 1) : editing.typed && editing.text.trim() && field && STRICT.has(field) && choices.length ? 0 : -1) : -1;

  // ── Editing ────────────────────────────────────────────────────────────
  const blocked = (f: LibraryField) =>
    readOnly ? "You can view the catalog, not change it." : LIBRARY_COMPUTED.has(f) ? "Rigg fills this in when the price changes." : f === "cost" || f === "margin" ? p.costLocked : undefined;

  const startEdit = (initial?: string) => {
    if (!current || !field) return;
    const why = blocked(field);
    if (why) return p.onMessage(why);
    setEditing({ text: initial ?? libraryCellText(current, field, tiers, unit), typed: initial !== undefined, pick: -1 });
  };
  const fillRange = (f: LibraryField, text: string): LibraryCellEdit[] => (range ? cells.slice(range.r0, range.r1 + 1).map((x) => ({ id: x.id, field: f, text })) : []);
  const commit = (then?: (pos: Pos) => void, value?: string, fill = false) => {
    if (!editing || ended.current === editing) return;
    ended.current = editing;
    if (!active || !current || !field) return setEditing(null);
    const text = value ?? (pick >= 0 ? choices[pick]!.value : editing.text);
    setEditing(null);
    if (fill) p.onEdit(fillRange(field, text));
    else if (text !== libraryCellText(current, field, tiers, unit)) p.onEdit([{ id: current.id, field, text }]);
    focusGrid();
    then?.(active);
  };
  const down = (pos: Pos) => (pos.r === cells.length - 1 && !readOnly && cells[pos.r]?.name ? p.onAdd() : go({ r: pos.r + 1, c: pos.c }));
  const right = (pos: Pos, back = false) => {
    let { r, c } = pos;
    c += back ? -1 : 1;
    if (c >= F.length) (c = 0), r++;
    if (c < 0) (c = F.length - 1), r--;
    if (r >= 0 && r < cells.length) go({ r, c });
  };

  const onEditorKey = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!editing) return;
    const arrow = e.key === "ArrowDown" ? 1 : e.key === "ArrowUp" ? -1 : 0;
    if (arrow) {
      e.preventDefault();
      if (choices.length) setEditing({ ...editing, pick: (pick + arrow + choices.length + (pick < 0 && arrow < 0 ? 1 : 0)) % choices.length });
      else commit((pos) => go({ r: pos.r + arrow, c: pos.c }));
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (e.metaKey || e.ctrlKey) commit(undefined, undefined, true);
      else commit(e.shiftKey ? (pos) => go({ r: pos.r - 1, c: pos.c }) : down);
    } else if (e.key === "Tab") {
      e.preventDefault();
      commit((pos) => right(pos, e.shiftKey));
    } else if (e.key === "Escape") {
      e.preventDefault();
      ended.current = editing;
      setEditing(null);
      focusGrid();
    }
  };

  const editable = (c: number) => !blocked(F[c]!);
  const clear = () => {
    if (!range) return;
    const edits: LibraryCellEdit[] = [];
    for (let c = range.c0; c <= range.c1; c++) if (editable(c)) edits.push(...fillRange(F[c]!, F[c] === "unit" ? "ea" : ""));
    if (edits.length) p.onEdit(edits);
    else p.onMessage(blocked(F[range.c0]!)!);
  };
  /** The first picked row copied into the ones under it. */
  const fillDown = () => {
    if (!range || range.r0 === range.r1) return p.onMessage("Pick the cell to copy and the ones below it first.");
    const edits: LibraryCellEdit[] = [];
    for (let c = range.c0; c <= range.c1; c++) if (editable(c)) edits.push(...fillRange(F[c]!, libraryCellText(cells[range.r0]!, F[c]!, tiers, unit)).slice(1));
    if (edits.length) p.onEdit(edits);
  };

  const onGridKey = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (editing || (e.target as HTMLElement).closest("input, button")) return;
    const mod = e.metaKey || e.ctrlKey;
    const key = e.key.toLowerCase();
    const run = (f: () => void) => (e.preventDefault(), f());
    if (mod && key === "z") return run(e.shiftKey ? p.onRedo : p.onUndo);
    if (mod && key === "y") return run(p.onRedo);
    if (mod && key === "a") return run(() => cells.length && (setAnchor({ r: 0, c: 0 }), setActive({ r: cells.length - 1, c: F.length - 1 })));
    if (!active) {
      if (cells.length && ["ArrowDown", "ArrowUp", "ArrowLeft", "ArrowRight", "Enter"].includes(e.key)) run(() => go({ r: 0, c: 0 }));
      return;
    }
    if (mod && key === "d") return run(() => (readOnly ? p.onMessage(blocked("name")!) : fillDown()));
    const step: Record<string, [number, number]> = { ArrowDown: [1, 0], ArrowUp: [-1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] };
    const page = Math.max(1, Math.floor(view.height / ROW) - 2);
    if (step[e.key]) {
      const [dr, dc] = step[e.key]!;
      const far = mod ? Infinity : 1;
      run(() => go({ r: dr ? active.r + dr * far : active.r, c: dc ? active.c + dc * far : active.c }, e.shiftKey));
    } else if (e.key === "PageDown" || e.key === "PageUp") run(() => go({ r: active.r + (e.key === "PageDown" ? page : -page), c: active.c }, e.shiftKey));
    else if (e.key === "Home" || e.key === "End") run(() => go({ r: mod ? (e.key === "Home" ? 0 : cells.length - 1) : active.r, c: e.key === "Home" ? 0 : F.length - 1 }, e.shiftKey));
    else if (e.key === "Tab") run(() => right(active, e.shiftKey));
    else if (e.key === "Enter") run(() => (e.shiftKey ? go({ r: active.r - 1, c: active.c }) : blocked(field!) ? go({ r: active.r + 1, c: active.c }) : startEdit()));
    else if (e.key === "F2") run(() => startEdit());
    else if (e.key === "Escape") setAnchor(null);
    else if (e.key === "Delete" || e.key === "Backspace")
      // Whole rows picked: remove the items; else clear the cells.
      run(() => (readOnly ? p.onMessage(blocked("name")!) : wholeRows ? p.onRemove(picked()) : clear()));
    else if (!mod && !e.altKey && e.key.length === 1) run(() => startEdit(e.key));
  };

  // Through the clipboard events, so the browser's own menus work too.
  const onCopy = (e: React.ClipboardEvent) => {
    if (editing || !range) return;
    e.preventDefault();
    const cols = F.slice(range.c0, range.c1 + 1);
    e.clipboardData.setData("text/plain", tableToClipboard(cells.slice(range.r0, range.r1 + 1).map((x) => cols.map((f) => libraryCellText(x, f, tiers, unit)))));
    if (e.type === "cut" && !readOnly) clear();
  };
  const onPaste = (e: React.ClipboardEvent) => {
    const table = parseClipboardTable(e.clipboardData.getData("text/plain"));
    if (!table.length) return;
    // Inside a cell being edited, a single value pastes as text.
    if (editing && table.length === 1 && table[0]!.length === 1) return;
    e.preventDefault();
    if (readOnly) return p.onMessage(blocked("name")!);
    ended.current = editing;
    setEditing(null);
    focusGrid();
    // One value over several cells fills them all.
    if (table.length === 1 && table[0]!.length === 1 && range && (range.r0 !== range.r1 || range.c0 !== range.c1)) {
      const edits: LibraryCellEdit[] = [];
      for (let c = range.c0; c <= range.c1; c++) if (editable(c)) edits.push(...fillRange(F[c]!, table[0]![0]!));
      return p.onEdit(edits);
    }
    const values = libraryPastedRows(table, range?.c0 ?? 0, F);
    if (p.costLocked && values.some((v) => v.cost)) p.onMessage(p.costLocked);
    if (p.costLocked) for (const v of values) delete v.cost;
    const at = range?.r0 ?? cells.length;
    const over = values.slice(0, cells.length - at).flatMap((v, i) => (Object.entries(v) as [LibraryField, string][]).map(([f, text]) => ({ id: cells[at + i]!.id, field: f, text })));
    const extra = values.slice(cells.length - at);
    if (extra.length) p.onAppend(extra, over);
    else if (over.length) p.onEdit(over);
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
    const here = active?.r === pos.r && active.c === pos.c;
    if (editing && here) return;
    if (editing) commit();
    e.preventDefault();
    focusGrid();
    if (e.shiftKey && active) setAnchor((a) => a ?? active);
    else setAnchor(null);
    setActive(pos);
    dragging.current = true;
  };
  const onCellEnter = (pos: Pos) => {
    if (!dragging.current || !active) return;
    setAnchor((a) => a ?? active);
    setActive(pos);
  };
  const pickRow = (r: number, e: React.MouseEvent) => {
    if (e.button !== 0) return;
    if (editing) commit();
    e.preventDefault();
    focusGrid();
    if (e.shiftKey && active) setAnchor((a) => ({ r: (a ?? active).r, c: 0 }));
    else setAnchor({ r, c: 0 });
    setActive({ r, c: F.length - 1 });
  };
  const menuFor = (r: number, at: { x: number; y: number }) => {
    if (range && r >= range.r0 && r <= range.r1) return p.onMenu(picked(), at);
    setAnchor(null);
    setActive({ r, c: active?.c ?? 0 });
    p.onMenu([cells[r]!.id], at);
  };

  // ── Dragging a row to another place in its tier ─────────────────────────
  const [moving, setMoving] = useState<{ id: string; over: string | null } | null>(null);
  /** The place the dragged row would take when let go on this one. */
  const placeOn = (id: string) => {
    if (!moving || moving.id === id) return null;
    const [from, to] = [p.orderIn.get(moving.id), p.orderIn.get(id)];
    return from && to && from.tier.id === to.tier.id && from.ids.includes(id) ? to.at : null;
  };

  /** The row under the pointer, when the dragged one can go there. */
  const under = (x: number, y: number) => {
    const id = document.elementFromPoint(x, y)?.closest<HTMLElement>("tr[data-item]")?.dataset.item;
    return id && placeOn(id) !== null ? id : null;
  };
  const drag = (x: number, y: number) => {
    const el = wrap.current!;
    // Held against the top or bottom edge, the list scrolls on.
    const box = el.getBoundingClientRect();
    if (y < box.top + 2 * ROW) el.scrollTop -= ROW / 2;
    else if (y > box.bottom - ROW) el.scrollTop += ROW / 2;
    const over = under(x, y);
    setMoving((m) => m && (m.over === over ? m : { ...m, over }));
  };
  useEffect(() => {
    if (!moving) return;
    const key = (e: KeyboardEvent) => e.key === "Escape" && setMoving(null);
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [moving]);

  const unit = useLengthUnit();
  const now = useMemo(() => new Date(), [p.sections]); // eslint-disable-line react-hooks/exhaustive-deps
  const shown = (x: Product, f: LibraryField): ReactNode => {
    switch (f) {
      case "name":
        return (
          <span className="lib-name">
            <Logo brand={x.brand} name={x.name} size="sm" />
            <span className="ellipsis">{x.name}</span>
            {x.discontinued && <Icon name="discontinued" size="xs" />}
          </span>
        );
      case "type": {
        const t = libraryType(x);
        return t.sure ? t.text : <span className="lib-guess">{t.text}</span>;
      }
      case "size": {
        const guess = x.screenInches ?? guessScreenInches(x);
        return guess ? <span className={x.screenInches ? "" : "lib-guess"}>{guess}"</span> : "";
      }
      case "width":
      case "depth":
      case "height": {
        const usual = x[SIZE_OF[f]] ? undefined : usualProductSize(x, p.deviceTypes)?.[SIZE_OF[f]];
        return usual ? <span className="lib-guess">{formatSize(usual, unit)}</span> : libraryCellText(x, f, tiers, unit);
      }
      case "tier": {
        const places = p.places.get(x.id);
        return itemTiers(x, tiers).map((t) => {
          const place = places?.find((q) => q.tier.id === t.id);
          return (
            <span key={t.id} className="lib-tier">
              {t.name}
              {place && <span className="lib-place">{place.at + 1}</span>}
            </span>
          );
        });
      }
      case "price":
        return x.unitPrice.amount ? formatMoney(x.unitPrice) : "";
      case "cost":
        return x.unitCost?.amount ? formatMoney(x.unitCost) : "";
      case "updated": {
        const age = priceAge(x, now, p.staleDays);
        return age ? <span className={age.stale ? "lib-stale" : ""}>{age.stale && <Icon name="alert" size="xs" />}{priceAgeText(age.days)}</span> : "";
      }
      default:
        return libraryCellText(x, f, tiers, unit);
    }
  };
  const tip = (x: Product, f: LibraryField): string | undefined => {
    if (f === "name") return x.discontinued ? `${x.name} (discontinued)` : x.name;
    if (f === "tier" && p.places.has(x.id)) return p.places.get(x.id)!.map((q) => `Choice ${q.at + 1} of ${q.ids.length} in ${q.tier.name}`).join("\n");
    if ((f === "width" || f === "depth" || f === "height") && !x[SIZE_OF[f]] && usualProductSize(x, p.deviceTypes)) return readOnly ? "The usual size for its type." : "The usual size for its type. Type the real one, and drawings use it.";
    if (f === "updated") return x.priceUpdatedAt && new Date(x.priceUpdatedAt).toLocaleString();
    if (f === "type" && !libraryType(x).sure) return x.itemType || readOnly ? undefined : "Worked out from the name and category. Pick a type to set it.";
    return libraryCellText(x, f, tiers, unit) || undefined;
  };

  const renderCell = (x: Product, r: number, c: number) => {
    const f = F[c]!;
    const on = active?.r === r && active.c === c;
    const cls = ["cell", c === 0 ? "pin" : "", NUMERIC.has(f) ? "num" : "", LIBRARY_COMPUTED.has(f) ? "computed" : "", inRange(r, c) ? "in-range" : "", on ? "active" : ""].filter(Boolean).join(" ");
    if (on && editing)
      return (
        <td key={f} className={`${cls} editing`} data-cell={`${r}:${c}`}>
          <input
            autoFocus
            className="cell-input"
            value={editing.text}
            aria-label={LIBRARY_FIELD_LABEL[f]}
            placeholder={f === "name" && !x.name ? "Name" : undefined}
            inputMode={NUMERIC.has(f) ? "decimal" : undefined}
            onFocus={(e) => !editing.typed && STRICT.has(f) && e.currentTarget.select()}
            onChange={(e) => setEditing({ text: e.target.value, typed: true, pick: -1 })}
            onKeyDown={onEditorKey}
            onBlur={() => commit()}
          />
          {choices.length > 0 && <Choices choices={choices} pick={pick} current={STRICT.has(f) ? libraryCellText(x, f, tiers, unit) : undefined} cell={() => wrap.current?.querySelector(`[data-cell="${r}:${c}"]`) ?? null} onPick={(v) => (f === "tier" && !editing.typed ? setEditing({ ...editing, text: v }) : commit(undefined, v))} />}
        </td>
      );
    return (
      <td key={f} className={cls} title={tip(x, f)} data-cell={`${r}:${c}`} aria-selected={inRange(r, c)} onMouseDown={(e) => onCellDown(e, { r, c })} onMouseEnter={() => onCellEnter({ r, c })} onDoubleClick={() => startEdit()}>
        <div className="cell-text">{shown(x, f)}</div>
        {on && STRICT.has(f) && !readOnly && (
          <button className="lib-open" tabIndex={-1} title={`Choose the ${LIBRARY_FIELD_LABEL[f].toLowerCase()}`} aria-label={`Choose the ${LIBRARY_FIELD_LABEL[f].toLowerCase()}`} onMouseDown={(e) => (e.preventDefault(), e.stopPropagation())} onClick={() => startEdit()}>
            <Icon name="chevron" size="2xs" />
          </button>
        )}
      </td>
    );
  };

  const cols = F.length + (readOnly ? 1 : 2);
  return (
    <div ref={wrap} className={`lib-grid${readOnly ? " read-only" : ""}`} tabIndex={0} role="grid" aria-label="Team catalog" aria-rowcount={cells.length} aria-multiselectable onKeyDown={onGridKey} onCopy={onCopy} onCut={onCopy} onPaste={onPaste}>
      <table>
        <colgroup>
          <col className="col-n" />
          {F.map((f) => (
            <col key={f} className={`col-${f}`} />
          ))}
          {!readOnly && <col className="col-more" />}
        </colgroup>
        <thead>
          <tr>
            <th className="n" aria-label="Row" />
            {F.map((f, c) => (
              <th key={f} className={`${c === 0 ? "pin" : ""} ${NUMERIC.has(f) ? "num" : ""}`} aria-sort={p.sort?.field === f ? (p.sort.down ? "descending" : "ascending") : undefined}>
                <button className="lib-sort" onClick={() => p.onSort(f)} title={`Sort by ${LIBRARY_FIELD_LABEL[f].toLowerCase()}`}>
                  {LIBRARY_FIELD_LABEL[f]}
                  {p.sort?.field === f && <Icon name={p.sort.down ? "arrowDown" : "arrowUp"} size="2xs" />}
                </button>
              </th>
            ))}
            {!readOnly && <th className="more" aria-label="Actions" />}
          </tr>
        </thead>
        <tbody>
          {from > 0 && (
            <tr aria-hidden="true" style={{ height: from * ROW }}>
              <td className="gap" colSpan={cols} />
            </tr>
          )}
          {rows.slice(from, to).map((row) => {
            if (row.kind === "head")
              return (
                <tr key={`h:${row.key}`} className="lib-head">
                  <td className="gap" colSpan={cols}>
                    <div className="lib-head-row">{row.head}</div>
                  </td>
                </tr>
              );
            if (row.kind === "add")
              return (
                <tr key="add" className="lib-add">
                  <td className="gap" colSpan={cols}>
                    <button className="link-btn" onClick={p.onAdd}>
                      <Icon name="plus" size="xs" /> Add an item
                    </button>
                  </td>
                </tr>
              );
            const { item, r } = row;
            const canMove = !readOnly && !!p.onPlace && p.orderIn.has(item.id);
            const dropAt = moving?.over === item.id ? placeOn(item.id) : null;
            return (
              <Fragment key={item.id}>
                <tr
                  className={`${range && wholeRows && r >= range.r0 && r <= range.r1 ? "row-on" : ""} ${item.discontinued ? "lib-discontinued" : ""}${canMove ? " lib-movable" : ""}${moving?.id === item.id ? " lib-moving" : ""}${dropAt === null ? "" : dropAt < p.orderIn.get(moving!.id)!.at ? " drop-before" : " drop-after"}`}
                  data-item={item.id}
                  aria-rowindex={r + 1}
                  onContextMenu={(e) => {
                    if (readOnly || editing) return;
                    e.preventDefault();
                    menuFor(r, { x: e.clientX, y: e.clientY });
                  }}
                >
                  <td className="n" onMouseDown={(e) => pickRow(r, e)} title="Pick the row. Shift-click picks more.">
                    <span className="lib-no">{r + 1}</span>
                    {canMove && (
                      <span
                        className="lib-grip"
                        title={moving ? undefined : `Drag to change the order in ${p.orderIn.get(item.id)!.tier.name}`}
                        onMouseDown={(e) => (e.preventDefault(), e.stopPropagation())}
                        onPointerDown={(e) => {
                          if (e.button !== 0) return;
                          if (editing) commit();
                          e.currentTarget.setPointerCapture(e.pointerId);
                          setMoving({ id: item.id, over: null });
                        }}
                        onPointerMove={(e) => moving && drag(e.clientX, e.clientY)}
                        onPointerUp={(e) => {
                          const over = under(e.clientX, e.clientY);
                          const to = over ? placeOn(over) : null;
                          if (moving && to !== null) p.onPlace?.(moving.id, to);
                          setMoving(null);
                        }}
                        onPointerCancel={() => setMoving(null)}
                      >
                        <Icon name="grip" size="sm" />
                      </span>
                    )}
                  </td>
                  {F.map((_, c) => renderCell(item, r, c))}
                  {!readOnly && (
                    <td className="more">
                      <button
                        type="button"
                        className="icon-btn small"
                        title="More"
                        aria-label={`More for ${item.name || "this item"}`}
                        aria-haspopup="menu"
                        onClick={(e) => {
                          const b = e.currentTarget.getBoundingClientRect();
                          menuFor(r, { x: b.left, y: b.bottom });
                        }}
                      >
                        <Icon name="more" size="sm" />
                      </button>
                    </td>
                  )}
                </tr>
              </Fragment>
            );
          })}
          {to < rows.length && (
            <tr aria-hidden="true" style={{ height: (rows.length - to) * ROW }}>
              <td className="gap" colSpan={cols} />
            </tr>
          )}
        </tbody>
      </table>
      {!cells.length && <div className="empty">{p.empty}</div>}
    </div>
  );
}

/** The list under a cell being edited. It floats over the grid, so the grid's edge doesn't cut it off. */
function Choices({ choices, pick, current, cell, onPick }: { choices: Choice[]; pick: number; current?: string; cell: () => Element | null; onPick: (value: string) => void }) {
  const isOn = (x: Choice) => x.checked ?? (current !== undefined && x.value === current);
  const [box, setBox] = useState<DOMRect | null>(null);
  const list = useRef<HTMLUListElement>(null);
  useLayoutEffect(() => {
    const read = () => setBox(cell()?.getBoundingClientRect() ?? null);
    read();
    window.addEventListener("scroll", read, true);
    window.addEventListener("resize", read);
    return () => (window.removeEventListener("scroll", read, true), window.removeEventListener("resize", read));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const on = pick >= 0 ? list.current?.children[pick] : list.current?.querySelector("[data-current]");
    on?.scrollIntoView({ block: "nearest" });
  }, [pick, !!box]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!box) return null;
  const below = window.innerHeight - box.bottom - inset.sm;
  const above = box.top - inset.sm;
  const place = below >= Math.min(size["popover-sm"], above) ? { top: box.bottom, maxHeight: Math.min(below, size["popover-w"]) } : { bottom: window.innerHeight - box.top, maxHeight: Math.min(above, size["popover-w"]) };
  return createPortal(
    <ul ref={list} className="cell-lookup lib-choices" role="listbox" style={{ left: Math.min(box.left, window.innerWidth - size["popover-md"] - inset.sm), minWidth: box.width, ...place }}>
      {choices.map((x, i) => (
        <li
          key={x.label}
          role="option"
          aria-selected={i === pick}
          data-current={isOn(x) ? "" : undefined}
          className={i === pick ? "on" : ""}
          onMouseDown={(e) => {
            e.preventDefault();
            onPick(x.value);
          }}
        >
          <span className="grow ellipsis">{x.label}</span>
          {isOn(x) && <Icon name="check" size="xs" />}
        </li>
      ))}
    </ul>,
    document.body,
  );
}
