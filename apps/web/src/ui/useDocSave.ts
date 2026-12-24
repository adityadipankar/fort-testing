import { useCallback, useEffect, useRef, useState } from "react";
import type { SaveState } from "../editor/useEditor";

type DocPatch<D, Extra> = { doc?: D; name?: string } & Partial<Extra>;
const replaced = <T,>(was: T, then: T): T => ({ ...was, ...then });

/**
 * Saves a page document (a proposal, a drawing package) shortly after each
 * change, one save at a time, trying again until it gets through. `save` must
 * be stable (useCallback). A patch replaces what an earlier one said, unless
 * `merge`, which must be stable too, puts the two together.
 */
export function useDocSave<D, Extra extends object = object>(save: (patch: DocPatch<D, Extra>) => Promise<void>, merge: (was: DocPatch<D, Extra>, then: DocPatch<D, Extra>) => DocPatch<D, Extra> = replaced) {
  const [saveState, setSaveState] = useState<SaveState>("saved");
  const pending = useRef<DocPatch<D, Extra>>({});
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const running = useRef<Promise<void>>(Promise.resolve());
  const saving = useRef(false);

  /** Save now. True once the server has everything. */
  const flush = useCallback(async (): Promise<boolean> => {
    clearTimeout(timer.current);
    running.current = running.current.then(async () => {
      const patch = pending.current;
      if (!Object.keys(patch).length) return;
      pending.current = {};
      saving.current = true;
      setSaveState("saving");
      try {
        await save(patch);
        setSaveState(Object.keys(pending.current).length ? "unsaved" : "saved");
      } catch {
        pending.current = merge(patch, pending.current);
        setSaveState(navigator.onLine ? "error" : "offline");
        clearTimeout(timer.current);
        timer.current = setTimeout(() => void flush(), 5000);
      } finally {
        saving.current = false;
      }
    });
    await running.current;
    return !Object.keys(pending.current).length;
  }, [save, merge]);
  const queue = useCallback(
    (patch: DocPatch<D, Extra>) => {
      pending.current = merge(pending.current, patch);
      setSaveState("unsaved");
      clearTimeout(timer.current);
      timer.current = setTimeout(() => void flush(), 700);
    },
    [flush, merge],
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
  /** What isn't on its way to the server yet. */
  const waiting = useCallback(() => pending.current, []);
  return { saveState, queue, flush, waiting };
}
