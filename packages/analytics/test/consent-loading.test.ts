import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/** A bare-bones browser: enough for initAnalytics to run and to see which scripts it adds. */
function fakeBrowser(opts: { timeZone: string; cookie?: string; gpc?: boolean }) {
  const scripts: string[] = [];
  let cookie = opts.cookie ?? "";
  const store = new Map<string, string>();
  const el = () => ({ setAttribute() {}, append() {}, appendChild() {}, addEventListener() {}, remove() {}, style: {}, set className(_: string) {}, set textContent(_: string) {} });
  const document = {
    get cookie() {
      return cookie;
    },
    set cookie(v: string) {
      cookie = v.split(";")[0]!;
    },
    head: { appendChild: (s: { src: string }) => scripts.push(s.src) },
    body: { appendChild() {}, append() {} },
    createElement: () => el(),
    getElementById: () => null,
    addEventListener() {},
    title: "Rigg",
  };
  vi.stubGlobal("window", { addEventListener() {} });
  vi.stubGlobal("document", document);
  vi.stubGlobal("location", { hostname: "rigg.design", protocol: "https:", origin: "https://rigg.design", pathname: "/" });
  vi.stubGlobal("navigator", { globalPrivacyControl: opts.gpc ?? false });
  vi.stubGlobal("localStorage", { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v) });
  const realFormat = Intl.DateTimeFormat;
  vi.spyOn(Intl, "DateTimeFormat").mockImplementation(((...a: ConstructorParameters<typeof Intl.DateTimeFormat>) => {
    const f = new realFormat(...a);
    const resolved = f.resolvedOptions();
    return { ...f, resolvedOptions: () => ({ ...resolved, timeZone: opts.timeZone }) };
  }) as unknown as typeof Intl.DateTimeFormat);
  return scripts;
}

const ids = { app: "site" as const, gaId: "G-TEST", clarityId: "clar" };

describe("loading the tags", () => {
  beforeEach(() => vi.resetModules());
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("loads nothing for a visitor in Europe until they accept", async () => {
    const scripts = fakeBrowser({ timeZone: "Europe/Berlin" });
    const a = await import("../src");
    expect(a.initAnalytics(ids)).toBe(true);
    a.identify("u1", { plan: "pro" });
    a.track("sign_up");
    expect(scripts).toEqual([]);
    expect(a.tagsOnPage()).toBe(false);

    a.setConsent("granted");
    expect(a.tagsOnPage()).toBe(true);
    expect(scripts.some((s) => s.includes("googletagmanager.com"))).toBe(true);
    expect(scripts.some((s) => s.includes("clarity.ms"))).toBe(true);
  });

  it("loads nothing for a visitor in Europe who declines", async () => {
    const scripts = fakeBrowser({ timeZone: "Europe/Paris" });
    const a = await import("../src");
    a.initAnalytics(ids);
    a.setConsent("denied");
    expect(scripts).toEqual([]);
  });

  it("loads nothing when the browser sends Global Privacy Control", async () => {
    const scripts = fakeBrowser({ timeZone: "Asia/Kolkata", gpc: true });
    const a = await import("../src");
    a.initAnalytics(ids);
    expect(scripts).toEqual([]);
  });

  it("loads straight away elsewhere, or once accepted earlier", async () => {
    const scripts = fakeBrowser({ timeZone: "Asia/Kolkata" });
    const a = await import("../src");
    a.initAnalytics(ids);
    expect(scripts).toHaveLength(2);
  });

  it("loads straight away in Europe when the visitor accepted on an earlier visit", async () => {
    const scripts = fakeBrowser({ timeZone: "Europe/Berlin", cookie: "rigg_consent=granted" });
    const a = await import("../src");
    a.initAnalytics(ids);
    expect(scripts).toHaveLength(2);
  });

  it("keeps Clarity off pages titled with a file's name, and gives GA the plain title", async () => {
    vi.useFakeTimers();
    try {
      const scripts = fakeBrowser({ timeZone: "Asia/Kolkata" });
      const at = (pathname: string) => vi.stubGlobal("location", { hostname: "rigg.design", protocol: "https:", origin: "https://rigg.design", pathname });
      const clarityTags = () => scripts.filter((s) => s.includes("clarity.ms")).length;
      const a = await import("../src");
      at("/options/o1");
      a.initAnalytics({ ...ids, app: "web", named: (p) => p.startsWith("/options/") });
      a.trackPage("/options/o1", "Flowmap");
      a.nameTab("Acme HQ");
      vi.runAllTimers();
      expect(document.title).toBe("Acme HQ");
      expect(clarityTags()).toBe(0);
      expect(JSON.stringify(window.dataLayer!.map((x) => [...(x as unknown[])]))).not.toContain("Acme");

      at("/projects");
      document.title = "Projects";
      a.trackPage("/projects", "Projects");
      expect(clarityTags()).toBe(1);

      // Clarity is running: it is stopped, and the tab is named only once it has stayed so.
      const calls: unknown[] = [];
      const stub = () => {};
      window.clarity = Object.assign((m: unknown) => (calls.push(m), m === "stop" && (window.clarity = stub)), { v: "1" }) as never;
      a.beforePage("/options/o1");
      at("/options/o1");
      a.nameTab("Acme HQ");
      vi.advanceTimersByTime(300);
      expect(calls).toEqual(["stop"]);
      expect(document.title).toBe("Projects");
      vi.advanceTimersByTime(700);
      expect(document.title).toBe("Acme HQ");
    } finally {
      vi.useRealTimers();
    }
  });
});
