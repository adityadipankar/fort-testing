/**
 * Google Analytics 4 and Microsoft Clarity for the website (apps/site) and the
 * web app (apps/web), with one cookie choice shared by both.
 *
 *  - Nothing loads unless a measurement id / project id is configured AND the
 *    page is on a real RiggStudio host (so local dev, tests and Vercel
 *    previews never send data).
 *  - Consent: Google Consent Mode v2 + Clarity's consent API. Visitors in the
 *    EEA, UK and Switzerland (by time zone) see a banner, and neither script
 *    is even loaded until they accept: denied consent would still let GA send
 *    cookieless pings and Clarity record cookieless sessions (GDPR / ePrivacy).
 *    Elsewhere analytics are on by default, unless the browser sends Global
 *    Privacy Control (then nothing loads either); "Cookie settings" in the
 *    footer / account menu changes it any time. Ad storage is always denied.
 *  - The choice lives in a `rigg_consent` cookie on .rigg.design, so it holds
 *    across rigg.design and app.rigg.design.
 *  - Events never carry email addresses: string values with an "@" are dropped.
 */

export type AppName = "site" | "web";
export type Consent = "granted" | "denied";
export type Params = Record<string, string | number | boolean | null | undefined>;

export interface AnalyticsConfig {
  /** GA4 measurement id, "G-XXXXXXX". */
  gaId?: string;
  /** Microsoft Clarity project id. */
  clarityId?: string;
  /** Which surface this is; sent with every event as `app`. */
  app: AppName;
  /** Hosts allowed to send data; default: rigg.design and its subdomains. */
  hosts?: (host: string) => boolean;
  /** Link to the privacy policy shown in the banner. */
  privacyUrl?: string;
  /** Pages whose tab title holds a customer's file name (see nameTab). Clarity never runs on them: it records the title and can't mask it. */
  named?: (path: string) => boolean;
}

type Gtag = (...args: unknown[]) => void;
/** `v` is there only while Clarity is running. */
type Clarity = ((...args: unknown[]) => void) & { q?: unknown[]; v?: string };
declare global {
  interface Window {
    dataLayer?: unknown[];
    gtag?: Gtag;
    clarity?: Clarity;
  }
}

export const CONSENT_COOKIE = "rigg_consent";
const CONSENT_MAX_AGE = 60 * 60 * 24 * 365;

/** rigg.design, its subdomains and the older riggstudio.app domain. */
export const isLiveHost = (host: string) => /(^|\.)rigg\.design$/.test(host) || /(^|\.)riggstudio\.app$/.test(host);

/**
 * Time zones whose visitors must opt in (GDPR / UK GDPR / Swiss FADP). A time
 * zone is a stand-in for location that needs no network call or IP lookup.
 */
export function needsOptIn(timeZone: string | undefined): boolean {
  if (!timeZone) return false;
  if (timeZone.startsWith("Europe/")) return !["Europe/Moscow", "Europe/Minsk", "Europe/Kaliningrad", "Europe/Samara", "Europe/Volgograd", "Europe/Kirov", "Europe/Saratov", "Europe/Ulyanovsk", "Europe/Astrakhan", "Europe/Istanbul", "Europe/Kyiv", "Europe/Kiev", "Europe/Simferopol", "Europe/Chisinau", "Europe/Belgrade", "Europe/Sarajevo", "Europe/Skopje", "Europe/Podgorica", "Europe/Tirane"].includes(timeZone);
  // EEA and UK territories outside Europe/*.
  return /^(Atlantic\/(Reykjavik|Canary|Madeira|Azores|Faroe|Faeroe)|Arctic\/Longyearbyen|Indian\/Reunion|Indian\/Mayotte|America\/(Guadeloupe|Martinique|Cayenne)|Asia\/(Nicosia|Famagusta))$/.test(timeZone);
}

/** The starting consent before the visitor chooses. */
export function defaultConsent(env: { timeZone?: string; gpc?: boolean }): Consent {
  return env.gpc || needsOptIn(env.timeZone) ? "denied" : "granted";
}

/** Drops anything that looks like an email address, trims long strings, and leaves out empty values. */
export function clean(params: Params = {}): Record<string, string | number | boolean> {
  const out: Record<string, string | number | boolean> = {};
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === null || v === "") continue;
    if (typeof v === "string") {
      if (v.includes("@")) continue;
      out[k] = v.slice(0, 100);
    } else out[k] = v;
  }
  return out;
}

/** Replaces record ids in a path so reports group "/options/opt_123/bom" as "/options/:id/bom". */
export function normalizePath(path: string): string {
  return path
    .split("/")
    .map((s, i, all) => {
      if (!s) return s;
      const prev = all[i - 1];
      // One of a flowmap's other BOMs: /options/:id/bom/:id.
      if (prev === "bom" && all[i - 3] === "options") return ":id";
      if (prev === "items" && all[i - 2] === "library") return ":id";
      if (prev && ["projects", "rooms", "options", "boms", "proposals", "invoices", "drawings", "d", "review", "p", "c", "i", "join"].includes(prev)) return ":id";
      return s;
    })
    .join("/");
}

// ------------------------------------------------------------------ state

let cfg: AnalyticsConfig | null = null;
let enabled = false;
let consent: Consent = "denied";
let errorsSent = 0;
const choiceListeners = new Set<(c: Consent) => void>();

function readCookie(name: string): string | null {
  const m = document.cookie.match(new RegExp(`(?:^|; )${name}=([^;]*)`));
  return m ? decodeURIComponent(m[1]!) : null;
}

/** The visitor's saved choice, if they made one. */
export function savedConsent(): Consent | null {
  try {
    const v = readCookie(CONSENT_COOKIE) ?? localStorage.getItem(CONSENT_COOKIE);
    return v === "granted" || v === "denied" ? v : null;
  } catch {
    return null;
  }
}

function saveConsent(c: Consent) {
  const host = location.hostname;
  const domain = /(^|\.)rigg\.design$/.test(host) ? "; domain=.rigg.design" : "";
  document.cookie = `${CONSENT_COOKIE}=${c}; max-age=${CONSENT_MAX_AGE}; path=/; SameSite=Lax${location.protocol === "https:" ? "; Secure" : ""}${domain}`;
  try {
    localStorage.setItem(CONSENT_COOKIE, c);
  } catch {
    // Private mode: the cookie still holds it.
  }
}

const gtag: Gtag = (...args) => {
  if (cfg?.gaId && window.gtag) window.gtag(...args);
};
/** The standard gtag stub: gtag.js only reads `arguments` objects from the data layer, not arrays. */
function gtagStub() {
  // eslint-disable-next-line prefer-rest-params
  (window.dataLayer ??= []).push(arguments);
}
const clarity = (...args: unknown[]) => {
  if (cfg?.clarityId && window.clarity) window.clarity(...args);
};

function loadScript(src: string) {
  const s = document.createElement("script");
  s.async = true;
  s.src = src;
  document.head.appendChild(s);
}

/** Google Consent Mode v2 state: analytics as chosen, ads always off (RiggStudio runs no ads). */
const googleConsent = (c: Consent) => ({ analytics_storage: c, ad_storage: "denied", ad_user_data: "denied", ad_personalization: "denied" });

function applyConsent(c: Consent) {
  consent = c;
  if (c === "granted" && !tagsLoaded) {
    loadTags();
    // The page they accepted on was never counted.
    trackPage(location.pathname);
    return;
  }
  gtag("consent", "update", googleConsent(c));
  clarity("consentv2", { ad_Storage: "denied", analytics_Storage: c });
}

let tagsLoaded = false;
/** The title Google Analytics is given: never a customer's file name. */
let pageTitle = "";
/** Who identify() last named, replayed when the tags load after a late "Accept". */
let identity: { userId: string | null; traits: Params } | null = null;
let traits: Params = {};

/**
 * Puts the GA and Clarity tags on the page. Only ever called with consent
 * granted: before that, nothing of theirs runs and nothing is sent.
 */
function loadTags() {
  if (tagsLoaded || !cfg) return;
  tagsLoaded = true;
  const config = cfg;
  if (config.gaId) {
    window.dataLayer ??= [];
    window.gtag = gtagStub as Gtag;
    // The default goes in before "js"/"config", so it applies from the first hit.
    window.gtag("consent", "default", googleConsent("granted"));
    window.gtag("js", new Date());
    // Page views are sent by trackPage, with ids taken out of the path.
    window.gtag("config", config.gaId, { send_page_view: false, app: config.app });
    window.gtag("set", { app: config.app, page_title: pageTitle || document.title });
    loadScript(`https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(config.gaId)}`);
  }
  loadClarity();
  if (identity) identify(identity.userId, identity.traits);
  if (Object.keys(traits).length) setTraits(traits);
}

/** The Clarity tag, unless this is a page it must not run on: then trackPage loads it on the first page it may. */
function loadClarity() {
  const config = cfg;
  if (!config?.clarityId || clarityLoaded || config.named?.(location.pathname)) return;
  clarityLoaded = true;
  // Clarity's own stub: calls queue as `arguments` until the tag loads.
  window.clarity ??= function clarityStub() {
    // eslint-disable-next-line prefer-rest-params
    (window.clarity!.q ??= []).push(arguments);
  } as Clarity;
  loadScript(`https://www.clarity.ms/tag/${encodeURIComponent(config.clarityId)}`);
  clarity("consentv2", { ad_Storage: "denied", analytics_Storage: "granted" });
  clarity("set", "app", config.app);
}

let clarityLoaded = false;
/** Clarity has been seen running, so once it is stopped only we start it again. */
let claritySeen = false;
let clarityStopped = false;
function stopClarity() {
  if (!window.clarity?.v) return;
  claritySeen = clarityStopped = true;
  clarity("stop");
}

/**
 * Call just before the address changes to `path`. Clarity restarts itself on
 * an address change, so it has to be stopped before one, not after.
 */
export function beforePage(path: string) {
  if (enabled && cfg?.named?.(path)) stopClarity();
}

const QUIET_CHECK_MS = 100;
/** Clarity restarts 250 ms after an address change; stopped for longer than that, it stays stopped. */
const QUIET_CHECKS = 6;
let naming = 0;
/**
 * Puts a customer's file name in the browser tab (on a `named` page), once
 * Clarity can no longer read it. Google Analytics is given the title from
 * trackPage instead. Never names the tab if Clarity may still be starting.
 */
export function nameTab(title: string) {
  const run = ++naming;
  const path = location.pathname;
  let quiet = 0;
  const step = () => {
    if (run !== naming || location.pathname !== path) return;
    if (clarityLoaded) {
      quiet = window.clarity?.v ? 0 : quiet + 1;
      stopClarity();
      if (!claritySeen || quiet < QUIET_CHECKS) return void setTimeout(step, QUIET_CHECK_MS);
    }
    document.title = title;
  };
  // After this render, which may still set the page's plain title.
  setTimeout(step, 0);
}

/** True once the GA / Clarity scripts were put on the page (consent was given). */
export const tagsOnPage = () => tagsLoaded;

/**
 * Starts GA and Clarity for this page. Safe to call when ids are missing or
 * on a dev host: then every other function here does nothing.
 */
export function initAnalytics(config: AnalyticsConfig): boolean {
  if (typeof window === "undefined" || enabled) return enabled;
  const allowed = (config.hosts ?? isLiveHost)(location.hostname);
  if (!allowed || (!config.gaId && !config.clarityId)) return false;
  cfg = config;
  enabled = true;

  const nav = navigator as Navigator & { globalPrivacyControl?: boolean };
  let tz: string | undefined;
  try {
    tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
  } catch {
    tz = undefined;
  }
  const saved = savedConsent();
  const initial = saved ?? defaultConsent({ timeZone: tz, gpc: nav.globalPrivacyControl === true });

  consent = initial;
  if (initial === "granted") loadTags();

  // Uncaught errors, as GA "exception" events (a few per page at most).
  window.addEventListener("error", (e) => reportError(e.message || "error"));
  window.addEventListener("unhandledrejection", (e) => reportError(String((e.reason as Error | undefined)?.message ?? e.reason ?? "rejection")));

  // Any element with data-consent-settings opens the banner again.
  document.addEventListener("click", (e) => {
    const t = (e.target as Element | null)?.closest?.("[data-consent-settings]");
    if (!t) return;
    e.preventDefault();
    showConsentBanner(true);
  });

  if (!saved && needsOptIn(tz)) showConsentBanner(false);
  return true;
}

function reportError(message: string) {
  if (errorsSent >= 5) return;
  errorsSent += 1;
  track("exception", { description: message, fatal: false });
}

export const analyticsEnabled = () => enabled;
export const currentConsent = () => consent;

/** Record the visitor's choice and apply it now. */
export function setConsent(c: Consent) {
  saveConsent(c);
  if (enabled) {
    const changed = c !== consent;
    applyConsent(c);
    if (changed) track("consent_update", { analytics: c });
  }
  choiceListeners.forEach((l) => l(c));
}

export function onConsentChoice(l: (c: Consent) => void) {
  choiceListeners.add(l);
  return () => choiceListeners.delete(l);
}

/** A named event to GA, and to Clarity as a custom event (so recordings can be filtered by it). */
export function track(name: string, params?: Params) {
  if (!enabled) return;
  gtag("event", name, clean(params));
  clarity("event", name);
}

/** A page view. Ids in the path are replaced, so pages group by kind. */
export function trackPage(path: string, title?: string, params?: Params) {
  if (!enabled) return;
  pageTitle = title ?? (pageTitle || document.title);
  const p = normalizePath(path);
  // Every later event too: without this GA reads the tab's title, which can be a file's name.
  gtag("set", { page_title: pageTitle });
  gtag("event", "page_view", clean({ page_location: `${location.origin}${p}`, page_path: p, page_title: pageTitle, ...params }));
  if (cfg?.named?.(path)) stopClarity();
  else if (consent === "granted") {
    if (!clarityLoaded) {
      loadClarity();
      if (clarityLoaded && identity) identify(identity.userId, { ...identity.traits, ...traits });
    } else if (clarityStopped) {
      clarityStopped = false;
      clarity("start");
    }
  }
}

/**
 * Who is signed in, as an opaque id (never the email or name), plus traits
 * for segmenting: role, plan, team size, staff. null signs out.
 */
export function identify(userId: string | null, traits: Params = {}) {
  if (!enabled) return;
  identity = { userId, traits };
  const t = clean(traits);
  if (cfg?.gaId) {
    gtag("set", { user_id: userId ?? undefined });
    gtag("set", "user_properties", userId ? t : { signed_in: false });
  }
  if (userId) {
    clarity("identify", userId);
    for (const [k, v] of Object.entries(t)) clarity("set", k, String(v));
  }
}

/** Extra traits for later events (e.g. the plan, once billing has loaded). */
export function setTraits(extra: Params) {
  if (!enabled) return;
  traits = { ...traits, ...extra };
  const t = clean(extra);
  gtag("set", "user_properties", t);
  for (const [k, v] of Object.entries(t)) clarity("set", k, String(v));
}

// ------------------------------------------------------------------ banner

const BANNER_ID = "rigg-consent";

/**
 * The cookie banner. Styled by `.consent` rules in each app's stylesheet
 * (tokens only). `settings`: opened from "Cookie settings", so it says what
 * is on now.
 */
export function showConsentBanner(settings: boolean) {
  if (typeof document === "undefined") return;
  document.getElementById(BANNER_ID)?.remove();
  const box = document.createElement("div");
  box.id = BANNER_ID;
  box.className = "consent";
  box.setAttribute("role", "dialog");
  box.setAttribute("aria-label", "Cookie settings");
  box.setAttribute("data-clarity-mask", "false");
  const p = document.createElement("p");
  p.className = "consent-text";
  p.textContent = settings
    ? `Analytics cookies are ${consent === "granted" ? "on" : "off"}. They help us see which features get used and where people get stuck. No ads, and we never sell data. `
    : "We use analytics cookies (Google Analytics and Microsoft Clarity) to see which features get used and where people get stuck. No ads, and we never sell data. ";
  const link = document.createElement("a");
  link.href = cfg?.privacyUrl ?? "https://rigg.design/privacy";
  link.textContent = "Privacy policy";
  p.appendChild(link);
  const row = document.createElement("div");
  row.className = "consent-actions";
  const button = (label: string, kind: string, c: Consent) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = `consent-btn ${kind}`;
    b.textContent = label;
    b.addEventListener("click", () => {
      setConsent(c);
      box.remove();
    });
    return b;
  };
  row.append(button("Decline", "consent-quiet", "denied"), button("Accept", "consent-primary", "granted"));
  box.append(p, row);
  document.body.appendChild(box);
}
