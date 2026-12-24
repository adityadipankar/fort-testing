import { DEFAULT_CURRENCY, DEFAULT_TIERS, PRICE_STALE_DAYS, type Product, type TeamDeviceTypes, type TeamTier } from "@signal/core";
import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "../api";
import { announceLibraryChange } from "./libraryNews";
import type { SaveState } from "../editor/useEditor";

/** Most items one save may hold (the API's limit). */
const SAVE_LIMIT = 500;

/** What one edit did, by item: undefined on a side where the item didn't exist. */
type Change = Map<string, { before?: Product; after?: Product }>;

export interface LibrarySettings {
  staleDays: number;
  tiers: readonly TeamTier[];
  currency: string;
  deviceTypes?: TeamDeviceTypes;
}

/**
 * The team library, edited in place: every change shows at once, is saved
 * shortly after, and can be undone. A row being typed in isn't saved until it
 * has something to go by (a name, brand or model).
 */
export function useLibrary() {
  const [items, setState] = useState<Product[] | null>(null);
  const [settings, setSettings] = useState<LibrarySettings>({ staleDays: PRICE_STALE_DAYS, tiers: DEFAULT_TIERS, currency: DEFAULT_CURRENCY });
  const [failed, setFailed] = useState(false);
  const [saveState, setSaveState] = useState<SaveState>("saved");
  /** Goes up when the list was read afresh, so views know to sort it again. */
  const [loads, setLoads] = useState(0);
  const latest = useRef<Product[]>([]);
  const setItems = useCallback((next: Product[]) => {
    latest.current = next;
    setState(next);
  }, []);

  // ── Save ───────────────────────────────────────────────────────────────
  const dirty = useRef(new Set<string>());
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const running = useRef<Promise<void> | null>(null);
  const flush = useCallback((): Promise<void> => {
    clearTimeout(timer.current);
    if (running.current) return running.current.then(() => (dirty.current.size ? flush() : undefined));
    if (!dirty.current.size) return Promise.resolve();
    const ids = [...dirty.current].slice(0, SAVE_LIMIT);
    ids.forEach((id) => dirty.current.delete(id));
    const now = new Map(latest.current.map((p) => [p.id, p]));
    const save = ids.flatMap((id) => (now.get(id)?.name ? [now.get(id)!] : []));
    // A row undone before it was ever saved is removed too, which does no harm.
    const remove = ids.filter((id) => !now.has(id));
    const run = async () => {
      if (!save.length && !remove.length) return;
      setSaveState("saving");
      const saved = await api.saveLibraryItems(save, remove);
      announceLibraryChange();
      const sent = new Map(save.map((p, i) => [p, saved[i]!]));
      // The server dates new prices: take that in, unless the row has changed again since.
      setItems(latest.current.map((p) => sent.get(p) ?? p));
      setSaveState(dirty.current.size ? "unsaved" : "saved");
    };
    const failedSave = () => {
      ids.forEach((id) => dirty.current.add(id));
      setSaveState(navigator.onLine ? "error" : "offline");
      timer.current = setTimeout(() => void flush(), 5000);
      return "failed" as const;
    };
    running.current = run()
      .catch(failedSave)
      .then((r) => {
        running.current = null;
        if (r !== "failed" && dirty.current.size) return flush();
      });
    return running.current;
  }, [setItems]);
  const queue = useCallback(
    (ids: Iterable<string>) => {
      for (const id of ids) dirty.current.add(id);
      if (!dirty.current.size) return;
      setSaveState("unsaved");
      clearTimeout(timer.current);
      timer.current = setTimeout(() => void flush(), 600);
    },
    [flush],
  );
  useEffect(() => {
    const away = (e: BeforeUnloadEvent) => {
      void flush();
      if (running.current || dirty.current.size) e.preventDefault();
    };
    window.addEventListener("beforeunload", away);
    return () => (window.removeEventListener("beforeunload", away), void flush());
  }, [flush]);

  // ── Load ───────────────────────────────────────────────────────────────
  const load = useCallback(
    () =>
      Promise.all([api.library(), api.team().then((t) => t.settings, () => undefined)]).then(
        ([list, s]) => {
          // The team's tiers and age for old prices come with the items, so nothing flashes first.
          setSettings({ staleDays: s?.priceStaleDays ?? PRICE_STALE_DAYS, tiers: s?.tiers ?? DEFAULT_TIERS, currency: s?.currency ?? DEFAULT_CURRENCY, deviceTypes: s?.deviceTypes });
          const mine = new Map(latest.current.map((p) => [p.id, p]));
          const kept = list.filter((p) => !dirty.current.has(p.id) || mine.has(p.id)).map((p) => (dirty.current.has(p.id) ? mine.get(p.id)! : p));
          const known = new Set(kept.map((p) => p.id));
          setItems([...kept, ...latest.current.filter((p) => (dirty.current.has(p.id) || !p.name) && !known.has(p.id))]);
          setLoads((n) => n + 1);
        },
        () => setFailed(true),
      ),
    [setItems],
  );
  useEffect(() => void load(), [load]);

  // ── Edits and undo ─────────────────────────────────────────────────────
  const history = useRef<{ past: Change[]; future: Change[] }>({ past: [], future: [] });
  /** Take over a new list; `ids` are the items that differ. */
  const change = useCallback(
    (next: Product[], ids: readonly string[]) => {
      if (!ids.length) return;
      const [was, is] = [latest.current, next].map((l) => new Map(l.map((p) => [p.id, p])));
      const step: Change = new Map(ids.map((id) => [id, { before: was!.get(id), after: is!.get(id) }]));
      history.current = { past: [...history.current.past, step].slice(-100), future: [] };
      setItems(next);
      queue(ids);
    },
    [queue, setItems],
  );
  const step = useCallback(
    (from: "past" | "future") => {
      const h = history.current;
      const done = h[from][h[from].length - 1];
      if (!done) return false;
      const back = from === "past";
      history.current = back ? { past: h.past.slice(0, -1), future: [...h.future, done] } : { past: [...h.past, done], future: h.future.slice(0, -1) };
      const have = new Set(latest.current.map((p) => p.id));
      const want = new Map([...done].map(([id, c]) => [id, back ? c.before : c.after] as const));
      const other = (id: string) => (back ? done.get(id)!.after : done.get(id)!.before);
      // An item removed or merged away since stays gone.
      const added = [...want].flatMap(([id, p]) => (p && !have.has(id) && !other(id) ? [p] : []));
      setItems([...latest.current.flatMap((p) => (want.has(p.id) ? (want.get(p.id) ? [want.get(p.id)!] : []) : [p])), ...added]);
      queue(want.keys());
      return true;
    },
    [queue, setItems],
  );
  const undo = useCallback(() => step("past"), [step]);
  const redo = useCallback(() => step("future"), [step]);

  /** Remove for good: not something undo brings back, because what the server knew about the item goes too. */
  const remove = useCallback(
    (ids: readonly string[]) => {
      const gone = new Set(ids);
      setItems(latest.current.filter((p) => !gone.has(p.id)));
      queue(ids);
    },
    [queue, setItems],
  );
  /** Changes the server already has (a merge). */
  const replace = useCallback((next: Product[]) => setItems(next), [setItems]);

  /** Save the team's changes to device types. They show at once, and go back if they can't be saved. */
  const setDeviceTypes = useCallback(
    async (next: TeamDeviceTypes) => {
      const was = settings.deviceTypes;
      setSettings((s) => ({ ...s, deviceTypes: next }));
      setSaveState("saving");
      try {
        await api.updateTeamSettings({ deviceTypes: Object.keys(next).length ? next : null });
        setSaveState("saved");
        return true;
      } catch {
        setSettings((s) => (s.deviceTypes === next ? { ...s, deviceTypes: was } : s));
        setSaveState("saved");
        return false;
      }
    },
    [settings.deviceTypes],
  );

  return { items, latest, settings, setDeviceTypes, failed, saveState, loads, load, flush, change, undo, redo, remove, replace };
}
