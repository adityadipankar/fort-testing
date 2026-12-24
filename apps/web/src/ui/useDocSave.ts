import { useCallback, useEffect, useRef, useState } from "react";
import type { SaveState } from "../editor/useEditor";

/**
 * Saves a page document (a proposal, a drawing package) shortly after each
 * change, one save at a time, trying again until it gets through. `save` must
 * be stable (useCallback).
 */
export function useDocSave<D>(save: (patch: { doc?: D; name?: string }) => Promise<void>) {
  const [saveState, setSaveState] = useState<SaveState>("saved");
  const pending = useRef<{ doc?: D; name?: string }>({});
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const running = useRef<Promise<void>>(Promise.resolve());
  const saving = useRef(false);

  /** Save now. True once the server has everything. */
  const flush = useCallback(async (): Promise<boolean> => {
    clearTimeout(timer.current);
    running.current = running.current.then(async () => {
      const patch = pending.current;
      if (patch.doc === undefined && patch.name === undefined) return;
      pending.current = {};
      saving.current = true;
      setSaveState("saving");
      try {
        await save(patch);
        setSaveState(Object.keys(pending.current).length ? "unsaved" : "saved");
      } catch {
        pending.current = { ...patch, ...pending.current };
        setSaveState(navigator.onLine ? "error" : "offline");
        clearTimeout(timer.current);
        timer.current = setTimeout(() => void flush(), 5000);
      } finally {
        saving.current = false;
      }
    });
    await running.current;
    return !Object.keys(pending.current).length;
  }, [save]);
  const queue = useCallback(
    (patch: { doc?: D; name?: string }) => {
      pending.current = { ...pending.current, ...patch };
      setSaveState("unsaved");
      clearTimeout(timer.current);
      timer.current = setTimeout(() => void flush(), 700);
    },
    [flush],
  );
  // Save before the tab closes, and hold it until that is done.
  useEffect(() => {
    const away = (e: BeforeUnloadEvent) => {
      const waiting = saving.current || Object.keys(pending.current).length > 0;
      void flush();
      if (waiting) e.preventDefault();
    };
    window.addEventListener("beforeunload", away);
    return () => (window.removeEventListener("beforeunload", away), void flush());
  }, [flush]);
  return { saveState, queue, flush };
}
