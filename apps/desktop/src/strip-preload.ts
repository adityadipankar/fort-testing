/** The tab strip's bridge (src/strip-client.ts): draws what the shell sends, says what was clicked. */
import { contextBridge, ipcRenderer } from "electron";
import { STATE_CHANNEL, STRIP_CHANNEL } from "./channels";
import type { StripState } from "./tabs";

const bridge = {
  send: (type: string, id?: number, index?: number) => ipcRenderer.send(STRIP_CHANNEL, type, id, index),
  onState: (draw: (s: StripState) => void) => void ipcRenderer.on(STATE_CHANNEL, (_e, s: StripState) => draw(s)),
};
export type StripBridge = typeof bridge;
contextBridge.exposeInMainWorld("strip", bridge);
