/**
 * The bridge the web app sees as `window.riggDesktop` in the Mac app. It asks
 * the main process to tap the trackpad (apps/web ui/desktopHaptic.ts), says
 * that Google sign-in opens in the browser (apps/web desktopApp.ts) and works
 * the tabs (apps/web desktopTabs.ts);
 * nothing else of Electron or Node reaches the page.
 */
import { contextBridge, ipcRenderer } from "electron";
import { APP_CHANNEL, GO_CHANNEL } from "./channels";
import { HAPTIC_CHANNEL } from "./haptic";

const tell = (type: string, ...args: unknown[]) => ipcRenderer.send(APP_CHANNEL, type, ...args);

contextBridge.exposeInMainWorld("riggDesktop", {
  browserSignIn: true,
  haptic: (kind?: unknown) => ipcRenderer.send(HAPTIC_CHANNEL, kind),
  tabs: {
    /** A link leaves this file or page: the shell picks the tab (src/tabs.ts). */
    open: (path: unknown) => tell("open", path),
    /** The name of what `path` shows. */
    title: (path: unknown, title: unknown) => tell("title", path, title),
    /** "system", "light" or "dark". */
    theme: (preference: unknown) => tell("theme", preference),
    /** Who is signed in on this page, or null. */
    account: (id: unknown) => tell("account", id),
    signedOut: () => tell("signedOut"),
    /** The shell moves this tab to another address. */
    onGo: (go: (path: string) => void) => {
      ipcRenderer.on(GO_CHANNEL, (_e, path: string) => go(path));
      tell("ready");
    },
  },
});
