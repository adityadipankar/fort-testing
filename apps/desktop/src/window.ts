/**
 * A window with tabs. The window's own page is the tab strip (strip.html) where
 * the title bar would be; each tab is a view of the web app below it, so a
 * file keeps its place, zoom and undo while another tab is in front. The rules
 * for what opens where are in tabs.ts.
 */
import { BrowserWindow, clipboard, dialog, Menu, nativeTheme, WebContentsView, type WebContents } from "electron";
import { join } from "node:path";
import { colors, size } from "../../../packages/tokens/src/index";
import { GO_CHANNEL, STATE_CHANNEL } from "./channels";
import { classify } from "./links";
import { brand, showSplash } from "./splash";
import { getState, saveState } from "./state";
import { afterClose, moveTab, placeOf, route, type StripState } from "./tabs";

const STRIP_H = size["tab-strip"];
const OFFLINE_PAGE = join(__dirname, "offline.html");
const STRIP_PAGE = join(__dirname, "strip.html");
/** How long a tab gets to finish saving before the user is asked. */
const SAVE_WAIT_MS = 3000;

export interface Tab {
  id: number;
  home: boolean;
  path: string;
  /** The name the page gave, and the address it was for. */
  title: string | null;
  titlePath: string;
  /** Made when the tab is first shown, so tabs from last time cost nothing until then. */
  view: WebContentsView | null;
  /** The web app is running in it and can move without a reload. */
  ready: boolean;
  /** Who the page says is signed in: undefined until it knows, null when nobody is. */
  account?: string | null;
  closing?: boolean;
}

export const background = () => colors(nativeTheme.shouldUseDarkColors ? "dark" : "light")["bg-canvas"];
const sameThing = (a: string, b: string) => (placeOf(a).key ?? a.replace(/[?#].*$/, "")) === (placeOf(b).key ?? b.replace(/[?#].*$/, ""));
const wait = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));

/** Asks a page whether it still has something to save (which also makes it save): the answer it would give a closing browser tab. */
async function isBusy(t: Tab): Promise<boolean> {
  const wc = t.view?.webContents;
  if (!wc || wc.isDestroyed() || wc.isCrashed() || !t.ready) return false;
  const ask = wc.executeJavaScript('!window.dispatchEvent(new Event("beforeunload", { cancelable: true }))') as Promise<boolean>;
  return Promise.race([ask.catch(() => false), wait(1000).then(() => false)]);
}

export interface Shell {
  appUrl: string;
  /** Link rules for a page (main.ts). */
  guard: (contents: WebContents, win: TabbedWindow, tab: Tab) => void;
  /** Closing was cancelled, or done: carry on with quitting or don't. */
  afterWindowClose: (closed: boolean) => void;
}

export class TabbedWindow {
  static readonly all = new Set<TabbedWindow>();
  /** The window in front, or the last one that was. */
  static last: TabbedWindow | null = null;
  static find(wc: WebContents): { win: TabbedWindow; tab: Tab } | null {
    for (const win of TabbedWindow.all) {
      const tab = win.tabs.find((t) => t.view?.webContents === wc);
      if (tab) return { win, tab };
    }
    return null;
  }

  private static nextId = 1;
  readonly win: BrowserWindow;
  tabs: Tab[] = [];
  active: Tab;
  private closed: { path: string; title: string | null }[] = [];
  private closing = false;
  private mayClose = false;
  private splash = true;
  private saveTimer: ReturnType<typeof setTimeout> | undefined;

  /** The first window comes back where it was with its tabs; others start with Home, and `path` if given. */
  constructor(private shell: Shell, path?: string) {
    const first = TabbedWindow.all.size === 0;
    const s = getState();
    this.win = new BrowserWindow({
      width: s.width,
      height: s.height,
      ...(first && s.x !== undefined && s.y !== undefined ? { x: s.x, y: s.y } : {}),
      minWidth: 1024,
      minHeight: 640,
      show: false,
      backgroundColor: brand(),
      title: "RiggStudio",
      ...(process.platform === "darwin" ? { titleBarStyle: "hidden" as const, trafficLightPosition: { x: size["icon-sm"], y: (STRIP_H - size["icon-xs"]) / 2 - 1 } } : {}),
      webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false, preload: join(__dirname, "strip-preload.js") },
    });
    if (first && s.maximized) this.win.maximize();
    TabbedWindow.all.add(this);
    TabbedWindow.last = this;

    const strip = this.win.webContents;
    strip.on("will-navigate", (e) => e.preventDefault());
    strip.setWindowOpenHandler(() => ({ action: "deny" }));
    strip.on("page-title-updated", (e) => e.preventDefault());
    void this.win.loadFile(STRIP_PAGE);

    this.active = this.add("/", null, true);
    if (first) for (const t of s.tabs) this.add(t.path, t.title);
    let start = this.tabs[first ? s.active : 0] ?? this.active;
    if (path) start = placeOf(path).file ? this.add(path, null) : Object.assign(this.tabs[0]!, { path });
    this.show(start);
    showSplash(this.win, start.view!.webContents, () => {
      this.splash = false;
      this.focusPage();
    });

    this.win.on("resize", () => this.fit());
    this.win.on("focus", () => {
      TabbedWindow.last = this;
      this.focusPage();
    });
    this.win.on("enter-full-screen", () => this.draw());
    this.win.on("leave-full-screen", () => this.draw());
    this.win.on("close", (e) => {
      if (this.mayClose) return;
      e.preventDefault();
      void this.close();
    });
    this.win.on("closed", () => {
      clearTimeout(this.saveTimer);
      TabbedWindow.all.delete(this);
      if (TabbedWindow.last === this) TabbedWindow.last = [...TabbedWindow.all].at(-1) ?? null;
      for (const t of this.tabs) t.view?.webContents.close();
    });
  }

  get home() {
    return this.tabs[0]!;
  }

  // ------------------------------------------------------------ tabs

  private add(path: string, title: string | null, home = false, at = this.tabs.length): Tab {
    const tab: Tab = { id: TabbedWindow.nextId++, home, path, title, titlePath: path, view: null, ready: false };
    this.tabs.splice(at, 0, tab);
    return tab;
  }

  /** Opens a new tab beside the one in front. */
  open(path: string, opts: { title?: string | null; background?: boolean; after?: Tab; url?: string } = {}): Tab {
    const at = this.tabs.indexOf(opts.after ?? this.active);
    // From Home new tabs go to the end, from a file right beside it.
    const tab = this.add(path, opts.title ?? null, false, at > 0 ? at + 1 : this.tabs.length);
    if (opts.background) this.load(tab, opts.url);
    else this.show(tab, opts.url);
    this.changed();
    return tab;
  }

  private load(tab: Tab, url = new URL(tab.path, this.shell.appUrl).toString()): WebContentsView {
    const view = new WebContentsView({
      webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: true, preload: join(__dirname, "preload.js") },
    });
    tab.view = view;
    view.setBackgroundColor(background());
    view.setVisible(false);
    // Under the loading screen, which stays on top.
    this.win.contentView.addChildView(view, 0);
    const wc = view.webContents;
    this.shell.guard(wc, this, tab);
    wc.on("did-start-navigation", (e) => {
      if (e.isMainFrame && !e.isSameDocument) tab.ready = false;
    });
    const at = (to: string) => {
      if (classify(to, this.shell.appUrl) !== "app") return; // the offline page
      const u = new URL(to);
      tab.path = u.pathname + u.search + u.hash;
      this.changed();
    };
    wc.on("did-navigate", (_e, to) => at(to));
    wc.on("did-navigate-in-page", (_e, to, isMainFrame) => isMainFrame && at(to));
    // If the app can't load (offline, DNS, server down), show the offline page; it retries on its own.
    wc.on("did-fail-load", (_e, code, _desc, failedUrl, isMainFrame) => {
      if (!isMainFrame || code === -3 /* aborted, e.g. a redirect */) return;
      if (classify(failedUrl, this.shell.appUrl) !== "app") return;
      void wc.loadFile(OFFLINE_PAGE, { query: { retry: failedUrl } });
    });
    void wc.loadURL(url).catch(() => {}); // did-fail-load deals with it
    return view;
  }

  show(tab: Tab, url?: string) {
    const before = this.active;
    this.active = tab;
    if (!tab.view) this.load(tab, url);
    this.fit();
    tab.view!.setVisible(true);
    if (before !== tab) before.view?.setVisible(false);
    this.focusPage();
    this.changed();
  }

  /** Moves a tab to an address, without a reload when the web app is running in it. */
  go(tab: Tab, path: string) {
    if (!tab.view) tab.path = path;
    else if (tab.ready) tab.view.webContents.send(GO_CHANNEL, path);
    else this.reloadAt(tab, path);
  }

  reloadAt(tab: Tab, path: string) {
    tab.path = path;
    void tab.view?.webContents.loadURL(new URL(path, this.shell.appUrl).toString()).catch(() => {});
  }

  /** A link in `from` leaves the file or page it shows. */
  follow(from: Tab, path: string) {
    const move = route(this.tabs, from.id, path);
    if (move.do === "here") this.go(from, path);
    else if (move.do === "open") this.open(path, { after: from });
    else {
      const tab = this.tabs.find((t) => t.id === move.id)!;
      if (move.go) this.go(tab, path);
      this.show(tab);
    }
  }

  goHome(path = "/") {
    this.go(this.home, path);
    this.show(this.home);
  }

  async closeTab(tab: Tab) {
    // Home stays: closing it closes the window, whose tabs come back next time.
    if (tab.home) return this.win.close();
    if (tab.closing) return;
    tab.closing = true;
    if (!(await this.saved([tab]))) {
      tab.closing = false;
      return;
    }
    this.drop(tab);
  }

  async closeMany(tabs: Tab[]) {
    for (const t of tabs) if (!t.home) await this.closeTab(t);
  }

  private drop(tab: Tab, remember = true) {
    if (!this.tabs.includes(tab) || this.win.isDestroyed()) return;
    if (remember) this.closed.push({ path: tab.path, title: tab.title });
    const next = afterClose(this.tabs.map((t) => t.id), tab.id);
    this.tabs = this.tabs.filter((t) => t !== tab);
    if (this.active === tab) this.show(this.tabs.find((t) => t.id === next) ?? this.home);
    if (tab.view) {
      this.win.contentView.removeChildView(tab.view);
      tab.view.webContents.close();
    }
    this.changed();
  }

  reopen() {
    const t = this.closed.pop();
    if (t) this.open(t.path, { title: t.title, after: this.tabs.at(-1) });
  }

  /** Another account or team, or signed out: only Home is left, started afresh. `by` is the page that did it. */
  reset(by: Tab) {
    this.closed = [];
    const stays = this.tabs.includes(by) && !placeOf(by.path).file ? by : null;
    for (const t of this.tabs.filter((t) => !t.home && t !== stays)) this.drop(t, false);
    if (stays !== this.home) this.reloadAt(this.home, "/");
  }

  move(tab: Tab, index: number) {
    this.tabs = moveTab(this.tabs, tab.id, index);
    this.changed();
  }

  step(by: number) {
    const n = this.tabs.length;
    this.show(this.tabs[(this.tabs.indexOf(this.active) + by + n) % n]!);
  }

  menu(tab: Tab) {
    if (tab.home) return;
    const right = this.tabs.slice(this.tabs.indexOf(tab) + 1);
    const others = this.tabs.filter((t) => t !== tab && !t.home);
    Menu.buildFromTemplate([
      { label: "Duplicate Tab", click: () => this.open(tab.path, { title: tab.title, after: tab }) },
      { label: "Copy Link", click: () => clipboard.writeText(new URL(tab.path, this.shell.appUrl).toString()) },
      { type: "separator" },
      { label: "Close Tab", click: () => void this.closeTab(tab) },
      { label: "Close Other Tabs", enabled: others.length > 0, click: () => void this.closeMany(others) },
      { label: "Close Tabs to the Right", enabled: right.length > 0, click: () => void this.closeMany(right) },
      { type: "separator" },
      { label: "Reopen Closed Tab", enabled: this.closed.length > 0, click: () => this.reopen() },
    ]).popup({ window: this.win });
  }

  // ---------------------------------------------------------- closing

  /** Gives tabs a moment to finish saving; if some can't, asks. True when they may close. */
  private async saved(tabs: Tab[]): Promise<boolean> {
    const until = Date.now() + SAVE_WAIT_MS;
    let left = tabs;
    for (;;) {
      const busy = await Promise.all(left.map(isBusy));
      left = left.filter((_t, i) => busy[i]);
      if (!left.length) return true;
      if (Date.now() > until) break;
      await wait(250);
    }
    if (this.win.isDestroyed()) return true;
    this.show(left[0]!);
    const names = left.map((t) => this.titleOf(t));
    const { response } = await dialog.showMessageBox(this.win, {
      type: "warning",
      message: names.length === 1 ? `"${names[0]}" has changes that aren't saved yet` : `${names.length} files have changes that aren't saved yet`,
      detail: "RiggStudio can't reach the server. Keep it open to save them when the connection is back, or close and lose them.",
      buttons: ["Keep Open", "Close Anyway"],
      defaultId: 0,
      cancelId: 0,
    });
    return response === 1;
  }

  private async close() {
    if (this.closing) return;
    this.closing = true;
    this.save();
    const ok = await this.saved(this.tabs.filter((t) => t.view));
    this.closing = false;
    if (ok && !this.win.isDestroyed()) this.forceClose();
    this.shell.afterWindowClose(ok);
  }

  forceClose() {
    this.save();
    this.mayClose = true;
    this.win.close();
  }

  // ---------------------------------------------------------- drawing

  private titleOf(tab: Tab) {
    return (tab.title && sameThing(tab.titlePath, tab.path) && tab.title) || placeOf(tab.path).label;
  }

  setTitle(tab: Tab, path: string, title: string) {
    tab.title = title;
    tab.titlePath = path;
    this.changed();
  }

  private changed() {
    this.draw();
    // Typing in a proposal's name changes the title at every key; the file can wait.
    clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => this.save(), 500);
  }

  draw() {
    if (this.win.isDestroyed()) return;
    const state: StripState = {
      tabs: this.tabs.map((t) => ({ id: t.id, title: this.titleOf(t), kind: placeOf(t.path).kind, home: t.home })),
      active: this.active.id,
      fullScreen: this.win.isFullScreen(),
    };
    this.win.webContents.send(STATE_CHANNEL, state);
    this.win.setTitle(this.active.home ? "RiggStudio" : this.titleOf(this.active));
  }

  /** Colours that show before a page has drawn, after the theme changed. */
  recolour() {
    this.win.setBackgroundColor(background());
    for (const t of this.tabs) t.view?.setBackgroundColor(background());
  }

  private save() {
    // The window used last is the one that comes back.
    if (this.win.isDestroyed() || TabbedWindow.last !== this) return;
    const tabs = this.tabs.filter((t) => !t.home);
    saveState({
      ...this.win.getNormalBounds(),
      maximized: this.win.isMaximized(),
      tabs: tabs.map((t) => ({ path: t.path, title: t.title && sameThing(t.titlePath, t.path) ? t.title : null })),
      active: this.active.home ? 0 : tabs.indexOf(this.active) + 1,
    });
  }

  private fit() {
    const { width, height } = this.win.getContentBounds();
    this.active.view?.setBounds({ x: 0, y: STRIP_H, width, height: Math.max(0, height - STRIP_H) });
  }

  private focusPage() {
    if (!this.splash && this.win.isFocused()) this.active.view?.webContents.focus();
  }
}
