import { useSyncExternalStore } from "react";
import { desktopTabs } from "./desktopTabs";

/** What the person picked: follow the computer, or always light or dark. */
export type ThemePreference = "system" | "light" | "dark";

// index.html reads the same key before first paint, so the page never flashes light.
const KEY = "riggstudio-theme";
const media = typeof window !== "undefined" ? window.matchMedia("(prefers-color-scheme: dark)") : null;
const listeners = new Set<() => void>();

function read(): ThemePreference {
  try {
    const v = localStorage.getItem(KEY);
    return v === "light" || v === "dark" ? v : "system";
  } catch {
    return "system";
  }
}

let preference = read();

/** Sets data-theme on <html>, which switches every colour token (see @signal/tokens). */
function apply() {
  const dark = preference === "dark" || (preference === "system" && !!media?.matches);
  document.documentElement.dataset.theme = dark ? "dark" : "light";
}

export function initTheme() {
  apply();
  desktopTabs()?.theme(preference);
  // Picked in another tab.
  window.addEventListener("storage", (e) => {
    if (e.key !== KEY && e.key !== null) return;
    preference = read();
    apply();
    listeners.forEach((l) => l());
  });
  media?.addEventListener("change", () => {
    apply();
    listeners.forEach((l) => l());
  });
}

export function setThemePreference(p: ThemePreference) {
  preference = p;
  try {
    if (p === "system") localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, p);
  } catch {
    // Private mode: the choice lasts for this visit.
  }
  apply();
  desktopTabs()?.theme(p);
  listeners.forEach((l) => l());
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

/** The theme as it is shown now. */
export const useShownTheme = () => useSyncExternalStore(subscribe, () => (document.documentElement.dataset.theme === "dark" ? "dark" : "light"));

export const useThemePreference = () => useSyncExternalStore(subscribe, () => preference);
