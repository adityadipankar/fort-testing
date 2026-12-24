import { useSyncExternalStore } from "react";
import { leavingFor } from "./analytics";
import { desktopApp } from "./desktopApp";
import { desktopTabs, leavesFile } from "./desktopTabs";
import { getSession } from "./session";

/** A tiny path router: enough for a handful of screens, no dependency. */
const listeners = new Set<() => void>();

/*
 * Where we are in this tab's history, for the dashboard's back and forward
 * arrows. Each entry we push carries its index; the furthest index is kept
 * for the tab (sessionStorage) so a reload still knows there is a "forward".
 * Which entries are dashboard pages (not editors) is kept too: the arrows
 * step only between pages and skip any sketch, flowmap, BOM, proposal or
 * invoice opened in between (Aditya, 2026-12-21).
 */
const MAX_KEY = "rigg.history.max";
const PAGES_KEY = "rigg.history.pages";
let index = 0;
let maxIndex = 0;
/** For each history index: true for a dashboard page, false for an editor. */
let pages: boolean[] = [];
const stateIndex = () => (history.state && typeof history.state.idx === "number" ? (history.state.idx as number) : null);

/** Editors and canvases: everything the dashboard's arrows step over. */
const EDITOR = /^\/(rooms\/[^/]+\/survey|proposals\/|drawings\/|invoices\/|boms\/|options\/)/;
export const isDashboardPage = (path: string) => !EDITOR.test(path);

const save = () => {
  try {
    sessionStorage.setItem(MAX_KEY, String(maxIndex));
    sessionStorage.setItem(PAGES_KEY, JSON.stringify(pages.slice(0, maxIndex + 1)));
  } catch {
    // Private mode: forward just isn't remembered across a reload.
  }
};
const mark = (path: string) => {
  pages[index] = isDashboardPage(path);
  save();
};
if (typeof window !== "undefined") {
  const known = stateIndex();
  if (known === null) history.replaceState({ ...(history.state ?? {}), idx: 0 }, "");
  index = known ?? 0;
  maxIndex = Math.max(index, Number(sessionStorage.getItem(MAX_KEY)) || 0);
  try {
    const kept: unknown = JSON.parse(sessionStorage.getItem(PAGES_KEY) ?? "[]");
    if (Array.isArray(kept)) pages = kept.map((v) => v !== false);
  } catch {
    pages = [];
  }
  mark(location.pathname);
}

/** The nearest dashboard page before or after this entry, as a step count for history.go, or null. */
const pageStep = (dir: -1 | 1): number | null => {
  for (let i = index + dir; i >= 0 && i <= maxIndex; i += dir) if (pages[i] !== false) return i - index;
  return null;
};
const snap = () => ({ canBack: pageStep(-1) !== null, canForward: pageStep(1) !== null });
let snapshot = snap();
const notify = () => {
  snapshot = snap();
  listeners.forEach((l) => l());
};
if (typeof window !== "undefined")
  window.addEventListener("popstate", () => {
    leavingFor(location.pathname);
    index = stateIndex() ?? 0;
    mark(location.pathname);
    notify();
  });

/** Back or forward to the nearest dashboard page, skipping editors in between. */
export function goPage(dir: -1 | 1): boolean {
  const step = pageStep(dir);
  if (step === null) return false;
  history.go(step);
  return true;
}

/** `here`: stay in this tab of the Mac app even when `to` is another file (see desktopTabs.ts). */
export function navigate(to: string, opts: { replace?: boolean; here?: boolean } = {}) {
  const tabs = desktopTabs();
  if (tabs && !opts.replace && !opts.here && getSession() && leavesFile(location.pathname, to)) return tabs.open(to);
  leavingFor(to);
  if (opts.replace) history.replaceState({ idx: index }, "", to);
  else {
    index += 1;
    maxIndex = index;
    pages = pages.slice(0, index);
    history.pushState({ idx: index }, "", to);
  }
  mark(new URL(to, location.origin).pathname);
  notify();
}

let openedAway = false;
/** Whether this page has opened a file in another tab, so what it lists may change there. */
export const hasOpenedFiles = () => openedAway;

/**
 * Open a file from the dashboard or a project page in a tab of its own, so the
 * page stays where it was (Aditya, 2026-12-23). The Mac app picks the tab
 * itself; versions of it without tabs open the file in place. Call it straight
 * from the click: browsers block new tabs opened later.
 */
export function openFile(to: string) {
  openedAway = true;
  if (desktopApp()) return navigate(to);
  // noopener also keeps this tab's sessionStorage (its history arrows) out of the new one.
  window.open(new URL(to, location.origin).toString(), "_blank", "noopener");
}

/** A link to a file on those pages, inside a row that opens it too. */
export function fileLinkProps(to: string) {
  return {
    href: to,
    onClick: (e: React.MouseEvent) => {
      e.stopPropagation();
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
      e.preventDefault();
      if (e.detail < 2) openFile(to);
    },
  };
}

// The Mac app moves this tab, for example to a comment in a file that was already open.
desktopTabs()?.onGo((path) => path !== location.pathname + location.search && navigate(path, { here: true }));

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

/** Whether this tab can go back or forward to another dashboard page. */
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
