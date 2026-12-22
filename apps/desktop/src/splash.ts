/**
 * Loading screen: the Rigg mark on the brand green (like Rigg Survey's splash)
 * covers the window while the R is drawn from a dot grid (src/splash-client.ts),
 * until the web app has drawn its first screen. Its spinner only shows when
 * loading is slow.
 */
import { systemPreferences, WebContentsView, type BrowserWindow, type WebContents } from "electron";
import { join } from "node:path";
import { colors } from "../../../packages/tokens/src/index";
import { HOLD, motion, TOTAL } from "./splash-timeline";

const SPLASH_PAGE = join(__dirname, "splash.html");
export const brand = () => colors("light")["logo-tile"];

// The R is drawn in full before the app appears; with Reduce Motion the mark just shows briefly.
const splashMinMs = () => (systemPreferences.getAnimationSettings().prefersReducedMotion ? motion.spin : TOTAL + HOLD);
const SPLASH_SETTLE_MS = 150; // lets React paint after the page has loaded
const SPLASH_FADE_MS = 300; // --motion-slow, the page's own fade

/** Covers `win` until `page` has loaded. `onGone` runs once the app can be used. */
export function showSplash(win: BrowserWindow, page: WebContents, onGone: () => void) {
  const view = new WebContentsView({ webPreferences: { sandbox: true, contextIsolation: true } });
  view.setBackgroundColor(brand());
  const fit = () => {
    const { width, height } = win.getContentBounds();
    view.setBounds({ x: 0, y: 0, width, height });
  };
  fit();
  win.on("resize", fit);
  win.contentView.addChildView(view);
  view.webContents.once("did-finish-load", () => !win.isDestroyed() && win.show());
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
    if (!win.isDestroyed()) onGone();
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
  page.on("did-finish-load", hide);
}
