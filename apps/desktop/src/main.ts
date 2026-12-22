/**
 * RiggStudio for Mac. The window shows the live web app (app.rigg.design), so
 * the desktop app is always on the latest version: a new deploy shows up as
 * the web app's own "new version, refresh" prompt. The shell adds what a
 * browser tab can't: a Dock icon, a native menu with the usual shortcuts,
 * windows that remember where they were, and a page for when the Mac is
 * offline. Sign-in cookies live in the app's own persistent session.
 */
import { app, BrowserWindow, ipcMain, Menu, nativeTheme, session, shell, systemPreferences, WebContentsView, type MenuItemConstructorOptions, type WebContents } from "electron";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { colors } from "../../../packages/tokens/src/index";
import { createTapper, HAPTIC_CHANNEL, loadNativeHaptics } from "./haptic";
import { classify, DEFAULT_APP_URL, userAgent } from "./links";
import { createGoogleSignIn, isGoogleStart, SCHEME } from "./signin";
import { HOLD, motion, TOTAL } from "./splash-timeline";

const APP_URL = process.env.RIGG_APP_URL || DEFAULT_APP_URL;
const SITE_URL = "https://rigg.design/";
const DOWNLOAD_URL = "https://rigg.design/download";
const HELP_EMAIL = "mailto:hey@rigg.design";
const OFFLINE_PAGE = join(__dirname, "offline.html");
const SPLASH_PAGE = join(__dirname, "splash.html");

app.setName("RiggStudio");
app.setAboutPanelOptions({
  applicationName: "RiggStudio",
  applicationVersion: app.getVersion(),
  copyright: "Design AV systems: survey, flowmap, bill of materials.",
  website: SITE_URL,
});

// ---------------------------------------------------------------------------
// Window size and position, kept between launches.

interface Bounds { x?: number; y?: number; width: number; height: number; maximized?: boolean }
const stateFile = () => join(app.getPath("userData"), "window-state.json");
function loadBounds(): Bounds {
  try {
    const b = JSON.parse(readFileSync(stateFile(), "utf8")) as Bounds;
    if (b.width > 0 && b.height > 0) return b;
  } catch {}
  return { width: 1440, height: 900 };
}
function saveBounds(win: BrowserWindow) {
  try {
    writeFileSync(stateFile(), JSON.stringify({ ...win.getNormalBounds(), maximized: win.isMaximized() }));
  } catch {}
}

// ---------------------------------------------------------------------------
// Links: the app's pages stay in the window, the rest go to the browser.

function openExternal(url: string) {
  if (/^(https?|mailto|tel):/i.test(url)) void shell.openExternal(url);
}

function guard(contents: WebContents) {
  const onNavigate = (e: { preventDefault(): void }, url: string) => {
    if (isGoogleStart(url, APP_URL)) {
      e.preventDefault();
      signInWindow = BrowserWindow.fromWebContents(contents);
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

  contents.setWindowOpenHandler(({ url }) => {
    // The survey report opens a blank window and writes the printable report into it.
    if (url === "" || url === "about:blank") {
      return { action: "allow", overrideBrowserWindowOptions: { width: 900, height: 1100, backgroundColor: background(), autoHideMenuBar: true } };
    }
    if (classify(url, APP_URL) === "app") {
      return { action: "allow", overrideBrowserWindowOptions: windowOptions() };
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
/** The window that asked, so it is the one signed in. */
let signInWindow: BrowserWindow | null = null;

async function openAppLink(link: string) {
  await app.whenReady();
  const next = await google.finish(link);
  let win = signInWindow && !signInWindow.isDestroyed() ? signInWindow : focused();
  if (next) {
    signInWindow = null;
    if (win) void win.loadURL(next);
    else win = createWindow(next);
  }
  // Even a link that changes nothing was a click on "Open RiggStudio": show the app.
  if (!win) return;
  if (win.isMinimized()) win.restore();
  win.show();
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
// Windows.

const background = () => colors(nativeTheme.shouldUseDarkColors ? "dark" : "light")["bg-canvas"];
const brand = () => colors("light")["logo-tile"];

function windowOptions(): Electron.BrowserWindowConstructorOptions {
  return {
    minWidth: 1024,
    minHeight: 640,
    show: false,
    backgroundColor: brand(),
    title: "RiggStudio",
    tabbingIdentifier: "riggstudio",
    webPreferences: {
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      spellcheck: true,
      preload: join(__dirname, "preload.js"),
    },
  };
}

function createWindow(url = APP_URL): BrowserWindow {
  const first = BrowserWindow.getAllWindows().length === 0;
  const b = loadBounds();
  const win = new BrowserWindow({
    ...windowOptions(),
    width: b.width,
    height: b.height,
    ...(first && b.x !== undefined && b.y !== undefined ? { x: b.x, y: b.y } : {}),
  });
  if (first && b.maximized) win.maximize();
  win.on("close", () => saveBounds(win));

  const wc = win.webContents;
  guard(wc);
  showSplash(win);
  // If the app can't load (offline, DNS, server down), show the offline page; it retries on its own.
  wc.on("did-fail-load", (_e, code, _desc, failedUrl, isMainFrame) => {
    if (!isMainFrame || code === -3 /* aborted, e.g. a redirect */) return;
    if (classify(failedUrl, APP_URL) !== "app") return;
    void win.loadFile(OFFLINE_PAGE, { query: { retry: failedUrl } });
  });
  void win.loadURL(url);
  return win;
}

// ---------------------------------------------------------------------------
// Loading screen: the Rigg mark on the brand green (like Rigg Survey's splash)
// covers the window while the R is drawn from a dot grid (src/splash-client.ts),
// until the web app has drawn its first screen. Its spinner only shows when
// loading is slow.

// The R is drawn in full before the app appears; with Reduce Motion the mark just shows briefly.
const splashMinMs = () => (systemPreferences.getAnimationSettings().prefersReducedMotion ? motion.spin : TOTAL + HOLD);
const SPLASH_SETTLE_MS = 150; // lets React paint after the page has loaded
const SPLASH_FADE_MS = 300; // --motion-slow, the page's own fade

function showSplash(win: BrowserWindow) {
  const view = new WebContentsView({ webPreferences: { sandbox: true, contextIsolation: true } });
  view.setBackgroundColor(brand());
  const fit = () => {
    const { width, height } = win.getContentBounds();
    view.setBounds({ x: 0, y: 0, width, height });
  };
  fit();
  win.on("resize", fit);
  win.contentView.addChildView(view);
  view.webContents.once("did-finish-load", () => win.show());
  void view.webContents.loadFile(SPLASH_PAGE);
  // Never keep the window hidden if the splash page itself fails.
  setTimeout(() => !win.isDestroyed() && !win.isVisible() && win.show(), 2000);

  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    win.off("resize", fit);
    if (!win.isDestroyed()) win.contentView.removeChildView(view);
    view.webContents.close();
  };
  win.on("closed", close);

  const started = Date.now();
  let gone = false;
  const hide = () => {
    if (gone || win.isDestroyed()) return;
    gone = true;
    const wait = Math.max(SPLASH_SETTLE_MS, splashMinMs() - (Date.now() - started));
    setTimeout(async () => {
      if (win.isDestroyed()) return;
      await view.webContents.executeJavaScript('document.body.classList.add("out")').catch(() => {});
      setTimeout(close, SPLASH_FADE_MS);
    }, wait);
  };
  // The first page to finish (the app, or the offline page) ends the splash.
  win.webContents.on("did-finish-load", hide);
}

// ---------------------------------------------------------------------------
// Menu.

const focused = () => BrowserWindow.getFocusedWindow() ?? BrowserWindow.getAllWindows()[0];

function buildMenu() {
  const template: MenuItemConstructorOptions[] = [
    {
      label: "RiggStudio",
      submenu: [
        { role: "about", label: "About RiggStudio" },
        { label: "Check for Updates…", click: () => openExternal(DOWNLOAD_URL) },
        { type: "separator" },
        { label: "Team Settings…", accelerator: "Cmd+,", click: () => void focused()?.loadURL(new URL("/team", APP_URL).toString()) },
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
        { label: "New Window", accelerator: "Cmd+N", click: () => createWindow() },
        { type: "separator" },
        { role: "close" },
      ],
    },
    { role: "editMenu" },
    {
      label: "View",
      submenu: [
        { role: "reload" },
        { role: "forceReload" },
        ...(app.isPackaged ? [] : [{ role: "toggleDevTools" } as MenuItemConstructorOptions]),
        { type: "separator" },
        { role: "resetZoom" },
        { role: "zoomIn" },
        { role: "zoomOut" },
        { type: "separator" },
        { role: "togglefullscreen" },
      ],
    },
    {
      label: "Go",
      submenu: [
        { label: "Back", accelerator: "Cmd+[", click: () => focused()?.webContents.navigationHistory.goBack() },
        { label: "Forward", accelerator: "Cmd+]", click: () => focused()?.webContents.navigationHistory.goForward() },
        { type: "separator" },
        { label: "Home", accelerator: "Cmd+Shift+H", click: () => void focused()?.loadURL(APP_URL) },
      ],
    },
    { role: "windowMenu" },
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
    const win = focused();
    if (!win) return void createWindow();
    if (win.isMinimized()) win.restore();
    win.focus();
  });

  app.whenReady().then(() => {
    const ses = session.defaultSession;
    ses.setUserAgent(userAgent(ses.getUserAgent(), app.getVersion()));
    // The app needs the clipboard (copy/paste of objects) and full screen; nothing else.
    const allowed = new Set(["clipboard-read", "clipboard-sanitized-write", "fullscreen"]);
    ses.setPermissionRequestHandler((_wc, permission, done) => done(allowed.has(permission)));
    ses.setPermissionCheckHandler((_wc, permission) => allowed.has(permission));

    buildMenu();
    createWindow();
    app.on("activate", () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  });

  // Mac apps stay open with no windows; the Dock icon brings one back.
  app.on("window-all-closed", () => {
    if (process.platform !== "darwin") app.quit();
  });
}
