import { ApiError, mergeDesigns, type ProjectTree, type Room } from "@signal/client";
import { RoomDesign, commit, historyOf, redo as redoStep, undo as undoStep, type History } from "@signal/core";
import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "../api";
import type { SaveState } from "../editor/useEditor";
import { useRemoteUpdates } from "../ui/RemoteUpdates";

const SAVE_DELAY_MS = 600;

/**
 * Loads a room's survey and keeps it editable on the desktop: undo/redo, and
 * autosave with the same optimistic locking as the Rigg Survey app (a stale
 * save merges with what was saved elsewhere, then saves again).
 */
export function useSurvey(roomId: string) {
  const [room, setRoom] = useState<Room | null>(null);
  const [tree, setTree] = useState<ProjectTree | null>(null);
  const [history, setHistory] = useState<History | null>(null);
  const [saveState, setSaveState] = useState<SaveState>("saved");
  const [loadError, setLoadError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const server = useRef<{ version: number; design: RoomDesign } | null>(null);
  const latest = useRef<RoomDesign | null>(null);
  const pending = useRef<ReturnType<typeof setTimeout> | null>(null);
  const saving = useRef(false);

  const flash = useCallback((m: string) => {
    setMessage(m);
    setTimeout(() => setMessage((cur) => (cur === m ? null : cur)), 3000);
  }, []);

  useEffect(() => {
    let live = true;
    (async () => {
      try {
        const r = await api.room(roomId);
        if (!live) return;
        const design = RoomDesign.parse(r.survey);
        server.current = { version: r.surveyVersion, design };
        latest.current = design;
        setRoom(r);
        setHistory(historyOf(design));
        setTree(await api.project(r.projectId));
      } catch (e) {
        if (live) setLoadError(e instanceof ApiError && e.status === 404 ? "This survey doesn't exist." : "Couldn't reach the server.");
      }
    })();
    return () => {
      live = false;
    };
  }, [roomId]);

  const save = useCallback(async () => {
    pending.current = null;
    if (saving.current || !server.current || !latest.current) return;
    const design = latest.current;
    if (design === server.current.design) return;
    saving.current = true;
    setSaveState("saving");
    try {
      try {
        const saved = await api.saveSurvey(roomId, server.current.version, design);
        server.current = { version: saved.surveyVersion, design };
        setRoom((r) => (r ? { ...r, ...saved, survey: design } : r));
      } catch (e) {
        if (!(e instanceof ApiError && e.status === 409)) throw e;
        // Saved elsewhere (the phone on site, or another tab): merge and save once more.
        const remote = await api.room(roomId);
        const theirs = RoomDesign.parse(remote.survey);
        const mine = latest.current ?? design;
        const merged = mergeDesigns(server.current.design, mine, theirs);
        const saved = await api.saveSurvey(roomId, remote.surveyVersion, merged);
        server.current = { version: saved.surveyVersion, design: merged };
        if (latest.current === mine) {
          latest.current = merged;
          setHistory((h) => (h ? { ...h, present: merged } : h));
        }
        setRoom((r) => ({ ...r, ...saved, survey: merged }));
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
  }, [roomId, flash]);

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

  /**
   * Someone saved this sketch elsewhere (Rigg Survey on site, another tab):
   * the top bar offers "New updates · Sync". Sync merges their version into
   * what is on screen; edits not saved here yet are kept and saved after.
   */
  const remote = useRemoteUpdates({
    enabled: !!room,
    poll: () => api.roomVersion(roomId).then((r) => r.surveyVersion),
    isNew: (v) => !saving.current && !!server.current && v > server.current.version,
  });
  const syncRemote = useCallback(async () => {
    if (saving.current || !server.current) return;
    try {
      const r = await api.room(roomId);
      const base = server.current;
      if (r.surveyVersion > base.version) {
        const theirs = RoomDesign.parse(r.survey);
        const mine = latest.current ?? base.design;
        const next = mine === base.design ? theirs : mergeDesigns(base.design, mine, theirs);
        server.current = { version: r.surveyVersion, design: theirs };
        latest.current = next;
        setHistory((h) => (h ? { ...h, present: next } : h));
        setRoom(r);
        if (next !== theirs) schedule();
      }
      flash("Synced the latest changes");
    } catch {
      flash("Couldn't sync. Check your connection and try again.");
    } finally {
      remote.rebase();
    }
  }, [roomId, flash, schedule, remote.rebase]);

  /** Shared with this person to view: nothing they do changes the sketch. */
  const viewOnly = room?.access?.role === "view";
  const apply = useCallback(
    /** `merge`: replace the last step instead of adding one (a burst of arrow-key nudges undoes as one). */
    (next: RoomDesign, merge = false) => {
      if (viewOnly) return flash("You can view this sketch but not edit it.");
      latest.current = next;
      setHistory((h) => (!h ? h : merge && h.past.length ? { ...h, present: next, future: [] } : commit(h, next)));
      schedule();
    },
    [schedule, viewOnly, flash],
  );

  const step = useCallback(
    (fn: (h: History) => History) => {
      if (viewOnly) return;
      setHistory((h) => {
        if (!h) return h;
        const n = fn(h);
        latest.current = n.present;
        return n;
      });
      schedule();
    },
    [schedule, viewOnly],
  );

  const rename = useCallback(
    async (sketchName: string) => {
      const before = room?.sketchName ?? "";
      if (!sketchName.trim() || sketchName === before) return;
      setRoom((r) => (r ? { ...r, sketchName } : r));
      try {
        await api.renameSketch(roomId, sketchName);
      } catch {
        setRoom((r) => (r ? { ...r, sketchName: before } : r));
        flash("Couldn't rename the sketch");
      }
    },
    [room?.sketchName, roomId, flash],
  );

  return {
    rename,
    room,
    /** The server has a newer sketch than this tab: offer Sync. */
    remoteUpdates: remote.updates,
    syncRemote,
    tree,
    viewOnly,
    design: history?.present ?? null,
    saveState,
    loadError,
    message,
    flash,
    canUndo: (history?.past.length ?? 0) > 0,
    canRedo: (history?.future.length ?? 0) > 0,
    apply,
    undo: useCallback(() => step(undoStep), [step]),
    redo: useCallback(() => step(redoStep), [step]),
  };
}

export type SurveyEditor = ReturnType<typeof useSurvey>;
