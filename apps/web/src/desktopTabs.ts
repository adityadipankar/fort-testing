import { useEffect } from "react";
import { nameFileTab } from "./analytics";
import type { ThemePreference } from "./theme";

/**
 * Tabs in RiggStudio for Mac (apps/desktop, 1.1.0 and later). Each file opens
 * in a tab of its own there: when a link leaves the file on screen, the app
 * decides which tab shows it (apps/desktop/src/tabs.ts). In a browser, and in
 * older versions of the app, everything here does nothing.
 */
interface TabsBridge {
  open: (path: string) => void;
  title: (path: string, title: string) => void;
  theme: (preference: ThemePreference) => void;
  account: (id: string | null) => void;
  signedOut: () => void;
  onGo: (go: (path: string) => void) => void;
}

export const desktopTabs = (): TabsBridge | undefined => (globalThis as { riggDesktop?: { tabs?: TabsBridge } }).riggDesktop?.tabs;

/** The file an address shows, or null for the dashboard, projects, team and the like. A flowmap's BOM and cable views count as the flowmap; an older version of it opens beside it. */
export function fileOf(path: string): string | null {
  const version = /^\/options\/[^/]+\/versions\/([^/?#]+)/.exec(path);
  if (version) return `versions/${version[1]}`;
  const m = /^\/(options|boms|proposals|drawings|invoices)\/([^/?#]+)|^\/(rooms)\/([^/?#]+)\/survey/.exec(path);
  return m ? `${m[1] ?? m[3]}/${m[2] ?? m[4]}` : null;
}

/**
 * Whether going from one address to another leaves the file or opens one, so
 * the app should pick the tab. Moves inside a file, and between dashboard
 * pages, stay where they are.
 */
export function leavesFile(from: string, to: string): boolean {
  return fileOf(from) !== fileOf(to);
}

/** Names the browser or Mac app tab this page is in, once the name is known. */
export function useTabTitle(name: string | null | undefined, view = "") {
  useEffect(() => {
    if (!name) return;
    desktopTabs()?.title(location.pathname, name);
    nameFileTab(name);
  }, [name, view]);
}
