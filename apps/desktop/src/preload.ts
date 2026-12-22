/**
 * The bridge the web app sees as `window.riggDesktop` in the Mac app. It asks
 * the main process to tap the trackpad (apps/web ui/desktopHaptic.ts) and says
 * that Google sign-in opens in the browser (apps/web desktopApp.ts);
 * nothing else of Electron or Node reaches the page.
 */
import { contextBridge, ipcRenderer } from "electron";
import { HAPTIC_CHANNEL } from "./haptic";

contextBridge.exposeInMainWorld("riggDesktop", {
  browserSignIn: true,
  haptic: (kind?: unknown) => ipcRenderer.send(HAPTIC_CHANNEL, kind),
});
