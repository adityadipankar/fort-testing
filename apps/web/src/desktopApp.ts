/**
 * What the web app needs to know about RiggStudio for Mac (apps/desktop). The
 * app adds RiggStudioDesktop/<version> to its user agent, and since 1.0.3 its
 * bridge says that Google sign-in opens in the browser. Older versions show
 * Google's pages in their own window, where Google breaks the sign-in.
 */
export type DesktopApp = "current" | "outdated" | null;

export function desktopApp(ua = navigator.userAgent, bridge = (globalThis as { riggDesktop?: { browserSignIn?: boolean } }).riggDesktop): DesktopApp {
  if (!ua.includes("RiggStudioDesktop/")) return null;
  return bridge?.browserSignIn ? "current" : "outdated";
}

/** www, because the Mac app keeps rigg.design in its own window and opens this in the browser. */
export const MAC_UPDATE_URL = "https://www.rigg.design/download";

/** The link that hands a finished Google sign-in to the Mac app, or null when there is nothing to hand over. */
export function desktopAuthLink(search: string): string | null {
  const from = new URLSearchParams(search);
  const to = new URLSearchParams();
  for (const k of ["google_code", "auth_error"]) {
    const v = from.get(k);
    if (v) to.set(k, v);
  }
  return to.size ? `riggstudio://auth?${to}` : null;
}
