/**
 * RiggStudio for Mac. The window shows the live web app (app.rigg.design), so
 * the desktop app is always on the latest version: a new deploy shows up as
 * the web app's own "new version, refresh" prompt. The shell adds what a
 * browser tab can't: a Dock icon, tabs for the files that are open, a native
 * menu with the usual shortcuts, windows that remember where they were, and a page for when the Mac is
 * offline. Sign-in cookies live in the app's own persistent session.
 */
import { app, BrowserWindow, ipcMain, Menu, nativeTheme, powerMonitor, session, shell, type MenuItemConstructorOptions, type WebContents } from "electron";
import { join } from "node:path";
import { APP_CHANNEL, STRIP_CHANNEL } from "./channels";
import { createTapper, HAPTIC_CHANNEL, loadNativeHaptics } from "./haptic";
import { classify, DEFAULT_APP_URL, userAgent } from "./links";
import { createGoogleSignIn, isGoogleStart, SCHEME } from "./signin";
import { getState, isTheme, saveState } from "./state";
import { cleanPath } from "./tabs";
import { background, TabbedWindow, type Tab } from "./window";

const APP_URL = process.env.RIGG_APP_URL || DEFAULT_APP_URL;
const SITE_URL = "https://rigg.design/";
const DOWNLOAD_URL = "https://rigg.design/download";
const HELP_EMAIL = "mailto:hey@rigg.design";

app.setName("RiggStudio");
app.setAboutPanelOptions({
  applicationName: "RiggStudio",
  applicationVersion: app.getVersion(),
  copyright: "Design AV systems: survey, flowmap, bill of materials.",
  website: SITE_URL,
});

// ---------------------------------------------------------------------------
// Links: the app's pages stay in the window, the rest go to the browser.

function openExternal(url: string) {
  if (/^(https?|mailto|tel):/i.test(url)) void shell.openExternal(url);
}

function guard(contents: WebContents, win?: TabbedWindow, tab?: Tab) {
  const onNavigate = (e: { preventDefault(): void }, url: string) => {
    if (isGoogleStart(url, APP_URL)) {
      e.preventDefault();
      signInTab = win && tab ? { win, tab } : null;
      openExternal(google.start(url));
      return;
    }
    const target = classify(url, APP_URL);
    if (target === "app") return;
    e.preventDefault();
    if (target === "external") openExternal(url);
  };
  contents.on("will-navigate", (e) => onNavigate(e, e.url));
  contents.on("will-redirect", (e) => onNavigate(e, e.url));
  contents.on("will-frame-navigate", (e) => {
    // Paddle's checkout runs in an iframe on the page; only top-level pages are policed.
    if (e.isMainFrame) onNavigate(e, e.url);
  });

  contents.setWindowOpenHandler(({ url, disposition }) => {
    // The survey report opens a blank window and writes the printable report into it.
    if (url === "" || url === "about:blank") {
      return { action: "allow", overrideBrowserWindowOptions: { width: 900, height: 1100, backgroundColor: background(), autoHideMenuBar: true } };
    }
    if (classify(url, APP_URL) === "app") {
      // "Open in New Tab" and Cmd+click; Shift+click opens a window.
      const u = new URL(url);
      const path = u.pathname + u.search + u.hash;
      const into = win && !win.win.isDestroyed() ? win : current();
      if (disposition === "new-window" || !into) createWindow(path);
      else into.open(path, { after: tab, background: disposition === "background-tab", url });
      return { action: "deny" };
    }
    openExternal(url);
    return { action: "deny" };
  });
  contents.on("did-create-window", (child) => guard(child.webContents));
}

// ---------------------------------------------------------------------------
// Sign in with Google happens in the user's browser (see signin.ts), which
// comes back with a riggstudio://auth link.

const google = createGoogleSignIn(APP_URL, (url, init) => session.defaultSession.fetch(url, init));
/** The tab that asked, so it is the one signed in. */
let signInTab: { win: TabbedWindow; tab: Tab } | null = null;

async function openAppLink(link: string) {
  await app.whenReady();
  const next = await google.finish(link);
  const asked = signInTab && signInTab.win.tabs.includes(signInTab.tab) && !signInTab.win.win.isDestroyed() ? signInTab : null;
  let to = asked?.win ?? current();
  if (next) {
    signInTab = null;
    to ??= createWindow();
    const { pathname, search } = new URL(next);
    const tab = asked?.tab ?? to.home;
    to.show(tab);
    to.reloadAt(tab, pathname + search);
  }
  // Even a link that changes nothing was a click on "Open RiggStudio": show the app.
  if (!to) return;
  if (to.win.isMinimized()) to.win.restore();
  to.win.show();
  app.focus({ steal: true });
}

// ---------------------------------------------------------------------------
// Trackpad haptics: the web app asks for a tap when something snaps into place
// (a door or window onto a wall). Only the app's own pages may ask.

const tap = createTapper(loadNativeHaptics(__dirname));
ipcMain.on(HAPTIC_CHANNEL, (e, kind: unknown) => {
  if (classify(e.senderFrame?.url ?? "", APP_URL) === "app") tap(kind);
});

// ---------------------------------------------------------------------------
// Windows and tabs (window.ts).

/** The tabbed window in front, or the last one that was. */
const current = () => TabbedWindow.last;

let quitting = false;
function createWindow(path?: string): TabbedWindow {
  return new TabbedWindow(
    {
      appUrl: APP_URL,
      guard,
      afterWindowClose: (closed) => {
        // Waiting for tabs to save held up Cmd+Q; go on with it, unless the user chose to stay.
        if (!closed) quitting = false;
        else if (quitting) app.quit();
      },
    },
    path,
  );
}

// What the web app says about its tab (src/preload.ts).
ipcMain.on(APP_CHANNEL, (e, type: unknown, a: unknown, b: unknown) => {
  const from = TabbedWindow.find(e.sender);
  if (!from || e.senderFrame !== e.sender.mainFrame || classify(e.senderFrame?.url ?? "", APP_URL) !== "app") return;
  const { win, tab } = from;
  const path = cleanPath(a);
  if (type === "ready") tab.ready = true;
  else if (type === "open" && path) win.follow(tab, path);
  else if (type === "title" && path && typeof b === "string" && b.trim()) win.setTitle(tab, path, b.trim().slice(0, 200));
  else if (type === "theme" && isTheme(a)) {
    if (a === nativeTheme.themeSource) return;
    nativeTheme.themeSource = a;
    saveState({ theme: a });
  } else if (type === "account" && (a === null || (typeof a === "string" && a.length < 200))) signedIn(tab, a);
  else if (type === "signedOut") {
    saveState({ account: null });
    for (const w of [...TabbedWindow.all]) w.reset(tab);
  }
});

/** Tabs belong to one account and team: another one starts again with Home. */
function signedIn(tab: Tab, account: string | null) {
  tab.account = account;
  if (account === null) return; // offline or expired: nothing closes for that
  const before = getState().account;
  if (before === account) {
    // Signed back in here: the other tabs still show the sign-in page.
    for (const w of TabbedWindow.all) for (const t of w.tabs) if (t !== tab && t.account === null) (delete t.account, w.reloadAt(t, t.path));
    return;
  }
  saveState({ account });
  if (before !== null) for (const w of [...TabbedWindow.all]) w.reset(tab);
  else signedIn(tab, account);
}

// What was clicked in a tab strip (src/strip-preload.ts).
ipcMain.on(STRIP_CHANNEL, (e, type: unknown, id: unknown, index: unknown) => {
  const win = [...TabbedWindow.all].find((w) => w.win.webContents === e.sender);
  if (!win) return;
  if (type === "ready") return win.draw();
  if (type === "new") return void win.open("/");
  const tab = win.tabs.find((t) => t.id === id);
  if (!tab) return;
  if (type === "show") win.show(tab);
  else if (type === "close") void win.closeTab(tab);
  else if (type === "move" && typeof index === "number") win.move(tab, index);
  else if (type === "menu") win.menu(tab);
});

// ---------------------------------------------------------------------------
// Menu.

/** The page the menu acts on: the tab in front, or a report window's own page. */
function page(): WebContents | undefined {
  const w = BrowserWindow.getFocusedWindow();
  if (w && ![...TabbedWindow.all].some((t) => t.win === w)) return w.webContents;
  return current()?.active.view?.webContents;
}
const zoom = (by: number) => {
  const wc = page();
  if (wc) wc.zoomLevel = by === 0 ? 0 : wc.zoomLevel + by;
};
function closeFront() {
  const w = BrowserWindow.getFocusedWindow();
  const tabbed = [...TabbedWindow.all].find((t) => t.win === w);
  if (tabbed) void tabbed.closeTab(tabbed.active);
  else w?.close();
}
/** A shortcut that works without showing in the menu. */
const hidden = (accelerator: string, click: () => void): MenuItemConstructorOptions => ({ label: accelerator, accelerator, click, visible: false, acceleratorWorksWhenHidden: true });

function buildMenu() {
  const template: MenuItemConstructorOptions[] = [
    {
      label: "RiggStudio",
      submenu: [
        { role: "about", label: "About RiggStudio" },
        { label: "Check for Updates…", click: () => openExternal(DOWNLOAD_URL) },
        { type: "separator" },
        { label: "Team Settings…", accelerator: "Cmd+,", click: () => (current() ?? createWindow()).goHome("/team") },
        { type: "separator" },
        { role: "services" },
        { type: "separator" },
        { role: "hide", label: "Hide RiggStudio" },
        { role: "hideOthers" },
        { role: "unhide" },
        { type: "separator" },
        { role: "quit", label: "Quit RiggStudio" },
      ],
    },
    {
      label: "File",
      submenu: [
        { label: "New Tab", accelerator: "CmdOrCtrl+T", click: () => void (current()?.open("/") ?? createWindow()) },
        { label: "New Window", accelerator: "CmdOrCtrl+N", click: () => void createWindow() },
        { label: "Reopen Closed Tab", accelerator: "CmdOrCtrl+Shift+T", click: () => current()?.reopen() },
        { type: "separator" },
        { label: "Close Tab", accelerator: "CmdOrCtrl+W", click: closeFront },
        { label: "Close Window", accelerator: "CmdOrCtrl+Shift+W", click: () => BrowserWindow.getFocusedWindow()?.close() },
      ],
    },
    { role: "editMenu" },
    {
      label: "View",
      submenu: [
        { label: "Reload", accelerator: "CmdOrCtrl+R", click: () => page()?.reload() },
        { label: "Force Reload", accelerator: "CmdOrCtrl+Shift+R", click: () => page()?.reloadIgnoringCache() },
        ...(app.isPackaged ? [] : [{ label: "Toggle Developer Tools", accelerator: "Alt+Cmd+I", click: () => page()?.toggleDevTools() }]),
        { type: "separator" },
        { label: "Actual Size", accelerator: "CmdOrCtrl+0", click: () => zoom(0) },
        { label: "Zoom In", accelerator: "CmdOrCtrl+Plus", click: () => zoom(0.5) },
        hidden("CmdOrCtrl+=", () => zoom(0.5)),
        { label: "Zoom Out", accelerator: "CmdOrCtrl+-", click: () => zoom(-0.5) },
        { type: "separator" },
        { role: "togglefullscreen" },
      ],
    },
    {
      label: "Go",
      submenu: [
        { label: "Back", accelerator: "Cmd+[", click: () => page()?.navigationHistory.goBack() },
        { label: "Forward", accelerator: "Cmd+]", click: () => page()?.navigationHistory.goForward() },
        { type: "separator" },
        { label: "Home", accelerator: "Cmd+Shift+H", click: () => (current() ?? createWindow()).goHome() },
      ],
    },
    {
      role: "window",
      submenu: [
        { role: "minimize" },
        { role: "zoom" },
        { type: "separator" },
        { label: "Show Next Tab", accelerator: "Ctrl+Tab", click: () => current()?.step(1) },
        { label: "Show Previous Tab", accelerator: "Ctrl+Shift+Tab", click: () => current()?.step(-1) },
        hidden("CmdOrCtrl+Shift+]", () => current()?.step(1)),
        hidden("CmdOrCtrl+Shift+[", () => current()?.step(-1)),
        // Cmd+1 is Home, Cmd+2 to Cmd+8 the tabs after it, Cmd+9 the last.
        ...Array.from({ length: 9 }, (_, i) =>
          hidden(`CmdOrCtrl+${i + 1}`, () => {
            const win = current();
            const tab = i === 8 ? win?.tabs.at(-1) : win?.tabs[i];
            if (tab) win!.show(tab);
          }),
        ),
        { type: "separator" },
        { role: "front" },
      ],
    },
    {
      role: "help",
      submenu: [
        { label: "RiggStudio Website", click: () => openExternal(SITE_URL) },
        { label: "Contact Support", click: () => openExternal(HELP_EMAIL) },
        { label: "Privacy Policy", click: () => openExternal(new URL("/privacy", SITE_URL).toString()) },
      ],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

// ---------------------------------------------------------------------------
// Start.

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.setAsDefaultProtocolClient(SCHEME);
  // Mac: links arrive as an event, which can come before "ready".
  app.on("open-url", (e, url) => {
    e.preventDefault();
    void openAppLink(url);
  });

  app.on("second-instance", (_e, argv) => {
    // Elsewhere (running from source on Linux or Windows) the link is an argument.
    const link = argv.find((a) => a.startsWith(`${SCHEME}://`));
    if (link) return void openAppLink(link);
    const front = current();
    if (!front) return void createWindow();
    if (front.win.isMinimized()) front.win.restore();
    front.win.focus();
  });

  app.whenReady().then(() => {
    const ses = session.defaultSession;
    ses.setUserAgent(userAgent(ses.getUserAgent(), app.getVersion()));
    // The app needs the clipboard (copy/paste of objects) and full screen; nothing else.
    const allowed = new Set(["clipboard-read", "clipboard-sanitized-write", "fullscreen"]);
    ses.setPermissionRequestHandler((_wc, permission, done) => done(allowed.has(permission)));
    ses.setPermissionCheckHandler((_wc, permission) => allowed.has(permission));

    // The theme picked in the app, so the tab strip and menus match it.
    nativeTheme.themeSource = getState().theme;
    nativeTheme.on("updated", () => TabbedWindow.all.forEach((w) => w.recolour()));
    app.on("before-quit", () => void (quitting = true));
    // Never hold up a Mac that is shutting down or logging out.
    powerMonitor.on("shutdown", () => [...TabbedWindow.all].forEach((w) => w.forceClose()));

    buildMenu();
    createWindow();
    app.on("activate", () => {
      if (!current()) createWindow();
    });
  });

  // Mac apps stay open with no windows; the Dock icon brings one back.
  app.on("window-all-closed", () => {
    if (process.platform !== "darwin") app.quit();
  });
}
