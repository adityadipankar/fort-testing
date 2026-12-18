import { ApiError, mergeDesigns, type Option, type ProjectTree, type Room } from "@signal/client";
import {
  OPTION_TRANSITIONS,
  RoomDesign,
  canTransition,
  productLookup,
  validateDesign,
  type OptionStatus,
  type Comment,
  type Product,
} from "@signal/core";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api } from "../api";

export type SaveState = "saved" | "unsaved" | "saving" | "offline" | "error";

interface History {
  past: RoomDesign[];
  present: RoomDesign;
  future: RoomDesign[];
}

const SAVE_DELAY_MS = 700;

/**
 * Loads an option with everything around it and keeps its design editable:
 * undo/redo history, autosave with optimistic locking, and a three-way merge
 * when someone else (e.g. a comment from the mobile app) saved in between.
 */
export function useEditor(optionId: string) {
  const [option, setOption] = useState<Option | null>(null);
  const [room, setRoom] = useState<Room | null>(null);
  const [tree, setTree] = useState<ProjectTree | null>(null);
  const [catalog, setCatalog] = useState<Product[]>([]);
  const [history, setHistory] = useState<History | null>(null);
  const [saveState, setSaveState] = useState<SaveState>("saved");
  const [loadError, setLoadError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  // What the server last confirmed, for optimistic locking and merges.
  const server = useRef<{ version: number; design: RoomDesign } | null>(null);
  const pending = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latest = useRef<RoomDesign | null>(null);
  const saving = useRef(false);

  const flash = useCallback((m: string) => {
    setMessage(m);
    setTimeout(() => setMessage((cur) => (cur === m ? null : cur)), 3000);
  }, []);

  const load = useCallback(async () => {
    try {
      const [opt, products] = await Promise.all([api.option(optionId), api.products()]);
      const design = RoomDesign.parse(opt.design);
      server.current = { version: opt.version, design };
      latest.current = design;
      setOption(opt);
      setCatalog(products);
      setHistory({ past: [], present: design, future: [] });
      setSaveState("saved");
      const r = await api.room(opt.roomId);
      setRoom(r);
      setTree(await api.project(r.projectId));
    } catch (e) {
      setLoadError(e instanceof ApiError && e.status === 404 ? "This flowmap doesn't exist." : "Couldn't reach the server.");
    }
  }, [optionId]);

  useEffect(() => {
    void load();
  }, [load]);

  const save = useCallback(async () => {
    if (saving.current || !server.current || !latest.current) return;
    const design = latest.current;
    if (design === server.current.design) return;
    saving.current = true;
    setSaveState("saving");
    try {
      let base = server.current;
      try {
        const saved = await api.saveDesign(optionId, base.version, design);
        server.current = { version: saved.version, design };
        setOption(saved);
      } catch (e) {
        if (!(e instanceof ApiError && e.status === 409)) throw e;
        // Someone else saved: merge their changes with ours and try once more.
        const remote = await api.option(optionId);
        const merged = mergeDesigns(base.design, design, RoomDesign.parse(remote.design));
        base = { version: remote.version, design: RoomDesign.parse(remote.design) };
        const saved = await api.saveDesign(optionId, base.version, merged);
        server.current = { version: saved.version, design: merged };
        latest.current = merged;
        setOption(saved);
        setHistory((h) => (h ? { ...h, present: merged } : h));
        flash("Merged changes made elsewhere");
      }
      setSaveState(latest.current === server.current.design ? "saved" : "unsaved");
    } catch (e) {
      setSaveState(e instanceof TypeError ? "offline" : "error");
    } finally {
      saving.current = false;
      if (latest.current !== server.current?.design) {
        if (pending.current) clearTimeout(pending.current);
        pending.current = setTimeout(() => void save(), SAVE_DELAY_MS * 3);
      }
    }
  }, [optionId, flash]);

  const schedule = useCallback(() => {
    setSaveState("unsaved");
    if (pending.current) clearTimeout(pending.current);
    pending.current = setTimeout(() => void save(), SAVE_DELAY_MS);
  }, [save]);

  // Save before the tab closes.
  useEffect(() => {
    const onUnload = (e: BeforeUnloadEvent) => {
      if (latest.current !== server.current?.design) {
        void save();
        e.preventDefault();
      }
    };
    window.addEventListener("beforeunload", onUnload);
    return () => window.removeEventListener("beforeunload", onUnload);
  }, [save]);

  const readOnly = option?.status === "approved";

  const apply = useCallback(
    (next: RoomDesign) => {
      if (readOnly) return;
      latest.current = next;
      setHistory((h) => (h ? { past: [...h.past, h.present].slice(-100), present: next, future: [] } : h));
      schedule();
    },
    [schedule, readOnly],
  );

  /**
   * Change the comments. Like Figma, comments sit outside undo/redo, and they
   * can be added even when the map itself is view-only (approved).
   */
  const updateComments = useCallback(
    (change: (comments: Comment[]) => Comment[]) => {
      setHistory((h) => {
        if (!h) return h;
        const present = { ...h.present, comments: change(h.present.comments) };
        latest.current = present;
        return { ...h, present };
      });
      schedule();
    },
    [schedule],
  );

  const undo = useCallback(() => {
    setHistory((h) => {
      if (!h || h.past.length === 0) return h;
      // Undo never takes back a comment (or brings back a deleted one).
      const present = { ...h.past[h.past.length - 1]!, comments: h.present.comments };
      latest.current = present;
      return { past: h.past.slice(0, -1), present, future: [h.present, ...h.future] };
    });
    schedule();
  }, [schedule]);

  const redo = useCallback(() => {
    setHistory((h) => {
      if (!h || h.future.length === 0) return h;
      const present = { ...h.future[0]!, comments: h.present.comments };
      latest.current = present;
      return { past: [...h.past, h.present], present, future: h.future.slice(1) };
    });
    schedule();
  }, [schedule]);

  const setStatus = useCallback(
    async (to: OptionStatus) => {
      if (!option || !canTransition(OPTION_TRANSITIONS, option.status, to)) return;
      await save();
      try {
        setOption(await api.setOptionStatus(optionId, to));
      } catch {
        flash("Couldn't change the status");
      }
    },
    [option, optionId, save, flash],
  );

  const lookup = useMemo(() => productLookup(catalog), [catalog]);
  const design = history?.present ?? null;
  const issues = useMemo(() => (design ? validateDesign(design, lookup) : []), [design, lookup]);

  return {
    option,
    room,
    tree,
    catalog,
    lookup,
    design,
    issues,
    readOnly,
    updateComments,
    saveState,
    loadError,
    message,
    flash,
    canUndo: (history?.past.length ?? 0) > 0,
    canRedo: (history?.future.length ?? 0) > 0,
    apply,
    undo,
    redo,
    setStatus,
    reload: load,
  };
}

export type Editor = ReturnType<typeof useEditor>;
