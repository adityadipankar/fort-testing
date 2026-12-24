/**
 * The rules for tabs, free of Electron so they can be tested. A tab shows one
 * file (a flowmap, BOM, sketch, proposal, drawing package or invoice). The first tab is Home:
 * the dashboard and everything that isn't a file; it is always there.
 */

export type TabKind = "flowmap" | "bom" | "survey" | "proposal" | "drawings" | "invoice" | "project" | "page";

/** One tab as it is drawn in the strip. */
export interface StripTab { id: number; title: string; kind: TabKind; home: boolean }
export interface StripState { tabs: StripTab[]; active: number; fullScreen: boolean }

export interface Place {
  kind: TabKind;
  /** The same for every address that shows the same thing; null for pages that aren't a file or a project. */
  key: string | null;
  file: boolean;
  /** What the tab is called until the page says its name. */
  label: string;
}

const PAGES: Record<string, string> = {
  "/": "Recent",
  "/projects": "Projects",
  "/favorites": "Favorites",
  "/invoices": "Invoices",
  "/search": "Search",
  "/trash": "Recently Deleted",
  "/library": "Catalog",
  "/library/tiers": "Catalog",
  "/library/device-types": "Catalog",
  "/templates": "Templates",
  "/shared": "Shared with me",
  "/billing": "Plan and billing",
};

/** What an address of the web app shows (its routes are in apps/web/src/App.tsx). */
export function placeOf(path: string): Place {
  const p = path.replace(/[?#].*$/, "").replace(/(.)\/+$/, "$1");
  const [root, id, view, sub] = p.split("/").slice(1);
  const file = (kind: TabKind, label: string): Place => ({ kind, key: `${kind}:${id}`, file: true, label });
  if (id) {
    // An older version of a flowmap opens beside the flowmap itself.
    if (root === "options" && view === "versions" && sub) return { ...file("flowmap", "Version"), key: `version:${sub}` };
    // The cable schedule and site panel are views of the flowmap; its BOM is a file of its own.
    if (root === "options") return view === "bom" ? file("bom", "BOM") : file("flowmap", "Flowmap");
    if (root === "boms") return { ...file("bom", "BOM"), key: `sheet:${id}` };
    if (root === "rooms" && view === "survey") return file("survey", "Sketch");
    if (root === "proposals") return file("proposal", "Proposal");
    if (root === "drawings") return file("drawings", "Drawing package");
    if (root === "invoices") return file("invoice", "Invoice");
    if (root === "projects") return { kind: "project", key: `project:${id}`, file: false, label: "Project" };
  }
  const label = PAGES[p] ?? (root === "team" ? "Team" : root === "admin" ? "Admin" : "RiggStudio");
  return { kind: "page", key: null, file: false, label };
}

/** An address inside the app ("/options/1?comment=2"), or null for anything else a page might send. */
export function cleanPath(to: unknown): string | null {
  if (typeof to !== "string" || to.length > 2000 || !/^\/(?![/\\])/.test(to)) return null;
  try {
    const u = new URL(to, "https://app.invalid");
    return u.host === "app.invalid" ? u.pathname + u.search + u.hash : null;
  } catch {
    return null;
  }
}

export type Move =
  /** Show this tab; `go` when it also has to move to the address. */
  | { do: "show"; id: number; go: boolean }
  /** Go there in the tab that asked. */
  | { do: "here" }
  /** Open a new tab beside the one that asked. */
  | { do: "open" };

/**
 * Where a link leads when it leaves the file or page a tab shows:
 *  - a file that is already open: its tab;
 *  - a file, from Home or from another file: a new tab;
 *  - a file, from a tab the user opened on the dashboard: that same tab;
 *  - anything else, from a file: the Home tab.
 */
export function route(tabs: { id: number; path: string; home: boolean }[], from: number, to: string): Move {
  const target = placeOf(to);
  const asking = tabs.find((t) => t.id === from);
  if (!asking) return { do: "here" };
  if (target.file) {
    const open = tabs.find((t) => t.id !== from && placeOf(t.path).key === target.key);
    // The same address needs no move; ?comment=… and the like do.
    if (open) return { do: "show", id: open.id, go: /[?#]/.test(to) };
    return asking.home || placeOf(asking.path).file ? { do: "open" } : { do: "here" };
  }
  if (asking.home || !placeOf(asking.path).file) return { do: "here" };
  return { do: "show", id: tabs.find((t) => t.home)!.id, go: true };
}

/** The list with one tab moved to `index`. Home stays first. */
export function moveTab<T extends { id: number; home: boolean }>(tabs: T[], id: number, index: number): T[] {
  const tab = tabs.find((t) => t.id === id);
  if (!tab || tab.home || !Number.isInteger(index)) return tabs;
  const rest = tabs.filter((t) => t !== tab);
  rest.splice(Math.min(Math.max(index, 1), rest.length), 0, tab);
  return rest;
}

/** The tab to show after `id` closes: the one to its right, else the one to its left. */
export function afterClose(ids: number[], id: number): number | null {
  const i = ids.indexOf(id);
  return ids[i + 1] ?? ids[i - 1] ?? null;
}

/** The tabs of the last window, as kept between launches. */
export interface SavedTabs { tabs: { path: string; title: string | null }[]; active: number }

/** Reads saved tabs back, dropping anything that isn't a tab. `active` counts Home as 0. */
export function readSaved(v: unknown): SavedTabs {
  const raw = (v ?? {}) as { tabs?: unknown; active?: unknown };
  const list = Array.isArray(raw.tabs) ? raw.tabs.slice(0, 50) : [];
  const tabs = list.flatMap((t: { path?: unknown; title?: unknown } | null) => {
    const path = cleanPath(t?.path);
    return path ? [{ path, title: typeof t?.title === "string" ? t.title.slice(0, 200) : null }] : [];
  });
  const active = Number.isInteger(raw.active) ? (raw.active as number) : 0;
  return { tabs, active: active >= 0 && active <= tabs.length ? active : 0 };
}
