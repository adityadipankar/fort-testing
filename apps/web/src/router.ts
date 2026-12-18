import { useSyncExternalStore } from "react";

/** A tiny path router: enough for a handful of screens, no dependency. */
const listeners = new Set<() => void>();

/*
 * Where we are in this tab's history, for the dashboard's back and forward
 * arrows. Each entry we push carries its index; the furthest index is kept
 * for the tab (sessionStorage) so a reload still knows there is a "forward".
 */
const MAX_KEY = "rigg.history.max";
let index = 0;
let maxIndex = 0;
const stateIndex = () => (history.state && typeof history.state.idx === "number" ? (history.state.idx as number) : null);
if (typeof window !== "undefined") {
  const known = stateIndex();
  if (known === null) history.replaceState({ ...(history.state ?? {}), idx: 0 }, "");
  index = known ?? 0;
  maxIndex = Math.max(index, Number(sessionStorage.getItem(MAX_KEY)) || 0);
}
let snapshot = { canBack: index > 0, canForward: index < maxIndex };
const notify = () => {
  snapshot = { canBack: index > 0, canForward: index < maxIndex };
  listeners.forEach((l) => l());
};
if (typeof window !== "undefined")
  window.addEventListener("popstate", () => {
    index = stateIndex() ?? 0;
    notify();
  });

export function navigate(to: string, opts: { replace?: boolean } = {}) {
  if (opts.replace) history.replaceState({ idx: index }, "", to);
  else {
    index += 1;
    maxIndex = index;
    try {
      sessionStorage.setItem(MAX_KEY, String(maxIndex));
    } catch {
      // Private mode: forward just isn't remembered across a reload.
    }
    history.pushState({ idx: index }, "", to);
  }
  notify();
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

/** Whether this tab can go back or forward (pages pushed by the app). */
export function useHistoryNav(): { canBack: boolean; canForward: boolean } {
  return useSyncExternalStore(subscribe, () => snapshot);
}

export function useLocation(): { path: string; query: URLSearchParams } {
  const href = useSyncExternalStore(subscribe, () => location.pathname + location.search);
  const url = new URL(href, location.origin);
  return { path: url.pathname, query: url.searchParams };
}

/** Match "/options/:id" style patterns. */
export function match(pattern: string, path: string): Record<string, string> | null {
  const p = pattern.split("/").filter(Boolean);
  const s = path.split("/").filter(Boolean);
  if (p.length !== s.length) return null;
  const params: Record<string, string> = {};
  for (let i = 0; i < p.length; i++) {
    if (p[i]!.startsWith(":")) params[p[i]!.slice(1)] = decodeURIComponent(s[i]!);
    else if (p[i] !== s[i]) return null;
  }
  return params;
}

export function linkProps(to: string) {
  return {
    href: to,
    onClick: (e: React.MouseEvent) => {
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
      e.preventDefault();
      navigate(to);
    },
  };
}
