/**
 * The bridge the web app sees as `window.riggDesktop` in the Mac app. It only
 * asks the main process to tap the trackpad (apps/web ui/desktopHaptic.ts);
 * nothing else of Electron or Node reaches the page.
 */
import { contextBridge, ipcRenderer } from "electron";
import { HAPTIC_CHANNEL } from "./haptic";

contextBridge.exposeInMainWorld("riggDesktop", {
  haptic: (kind?: unknown) => ipcRenderer.send(HAPTIC_CHANNEL, kind),
});
