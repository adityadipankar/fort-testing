/**
 * Which URLs the desktop window may show itself and which go to the user's
 * browser. The app's own hosts stay in the window; Google's sign-in pages may
 * load there too, so "Continue with Google" finishes inside the app. Every
 * other link (Paddle's billing portal, docs, product pages, mail) opens in the
 * default browser.
 */

export const DEFAULT_APP_URL = "https://app.rigg.design/";

/** Hosts whose pages are the app itself. */
export function appHosts(appUrl: string): string[] {
  const host = new URL(appUrl).host;
  // rigg.design serves the API and 308s every app path to app.rigg.design.
  return host === "app.rigg.design" ? [host, "rigg.design"] : [host];
}

/** Sign-in pages that must load in the window and then come back to the app. */
const SIGN_IN_HOSTS = ["accounts.google.com"];

export type LinkTarget = "app" | "sign-in" | "external" | "blocked";

export function classify(url: string, appUrl: string): LinkTarget {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return "blocked";
  }
  if (u.protocol === "mailto:" || u.protocol === "tel:") return "external";
  if (u.protocol !== "https:" && u.protocol !== "http:") return "blocked";
  const app = new URL(appUrl);
  // Plain http only for a local development server.
  if (u.protocol === "http:" && !(app.protocol === "http:" && u.host === app.host)) return "external";
  if (appHosts(appUrl).includes(u.host)) return "app";
  if (SIGN_IN_HOSTS.includes(u.host) && u.protocol === "https:") return "sign-in";
  return "external";
}

/**
 * Electron's user agent names Electron, which Google's sign-in refuses as an
 * embedded browser. The window reports itself as the Chrome it is built on,
 * plus a RiggStudioDesktop token the web app can look for.
 */
export function userAgent(electronUa: string, appVersion: string): string {
  return `${electronUa.replace(/\s(Electron|rigg-desktop|RiggStudio)\/\S+/g, "")} RiggStudioDesktop/${appVersion}`;
}
