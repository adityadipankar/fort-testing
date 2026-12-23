import { useCallback, useEffect, useRef, useState } from "react";
import { hasOpenedFiles } from "../router";
import { Icon } from "./Icon";

/** How often an open page asks the server whether anything changed elsewhere. */
export const CHECK_EVERY_MS = 15_000;

/**
 * When this tab last changed something on the server. A change seen soon
 * after is taken to be our own (a rename, a save) and is not offered as
 * "New updates". Set from the API client's onWrite (api.ts).
 */
let lastWriteAt = 0;
export function noteWrite() {
  lastWriteAt = Date.now();
}

/**
 * Watches the server for changes made elsewhere (Rigg Survey on site, a
 * teammate in another tab) while a page is open. `poll` returns a fingerprint
 * of what the page shows; when it moves and this tab didn't cause it,
 * `updates` turns true. Call `rebase()` after the page has loaded fresh data
 * (its own Sync or reload) to start watching from there. `isNew` replaces
 * the fingerprint comparison when the page knows exactly which version it has
 * (the sketch editor). Checks every 15 s while the tab is visible, and at once
 * when it comes back into view. Never reloads by itself: people choose when.
 */
export function useRemoteUpdates<T>({ poll, enabled = true, isNew }: { poll: () => Promise<T>; enabled?: boolean; isNew?: (v: T) => boolean }) {
  const [updates, setUpdates] = useState(false);
  const baseline = useRef<{ v: T } | null>(null);
  const lastCheck = useRef(0);
  const fns = useRef({ poll, isNew });
  fns.current = { poll, isNew };
  const busy = useRef(false);

  const check = useCallback(async () => {
    if (busy.current || document.hidden) return;
    busy.current = true;
    const since = lastCheck.current;
    try {
      const v = await fns.current.poll();
      lastCheck.current = Date.now();
      const exact = fns.current.isNew;
      if (exact) {
        setUpdates(exact(v));
        return;
      }
      const b = baseline.current;
      if (!b || b.v === v) baseline.current = { v };
      else if (lastWriteAt >= since) baseline.current = { v }; // our own change since the last check
      else setUpdates(true);
    } catch {
      // Offline or signed out: try again next time.
    } finally {
      busy.current = false;
    }
  }, []);

  useEffect(() => {
    if (!enabled) return;
    void check();
    const timer = setInterval(() => void check(), CHECK_EVERY_MS);
    const onShow = () => !document.hidden && void check();
    document.addEventListener("visibilitychange", onShow);
    window.addEventListener("focus", onShow);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onShow);
      window.removeEventListener("focus", onShow);
    };
  }, [enabled, check]);

  const rebase = useCallback(() => {
    baseline.current = null;
    setUpdates(false);
    void check();
  }, [check]);

  return { updates, rebase };
}

/**
 * Files open in tabs of their own, so a dashboard or project page is still
 * there, out of date, when its person comes back from one. Loads it again
 * then, and counts what changed as their own rather than "New updates".
 */
export function useReloadOnReturn(reload: () => unknown) {
  const fn = useRef(reload);
  fn.current = reload;
  useEffect(() => {
    const onShow = () => {
      if (document.hidden || !hasOpenedFiles()) return;
      noteWrite();
      void fn.current();
    };
    document.addEventListener("visibilitychange", onShow);
    return () => document.removeEventListener("visibilitychange", onShow);
  }, []);
}

/**
 * "New updates · Sync" for a top bar: shown only while the server has changes
 * this page doesn't. Sync pulls them in without reloading the page.
 */
export function NewUpdates({ show, onSync, what = "this page" }: { show: boolean; onSync: () => void | Promise<void>; what?: string }) {
  const [syncing, setSyncing] = useState(false);
  if (!show && !syncing) return null;
  const run = async () => {
    setSyncing(true);
    try {
      await onSync();
    } finally {
      setSyncing(false);
    }
  };
  return (
    <span className="new-updates" role="status" aria-live="polite">
      <span className="new-updates-dot" aria-hidden />
      <span className="new-updates-text">New updates</span>
      <button type="button" className="btn small primary" disabled={syncing} onClick={() => void run()} title={`Bring in changes made elsewhere to ${what}`}>
        <span className={syncing ? "new-updates-spin" : undefined}>
          <Icon name="sync" />
        </span>
        {syncing ? "Syncing…" : "Sync"}
      </button>
    </span>
  );
}
