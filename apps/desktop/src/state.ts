/** What the app keeps between launches: the window's place, its tabs, the theme and who was signed in. */
import { app } from "electron";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { readSaved, type SavedTabs } from "./tabs";

export type ThemePreference = "system" | "light" | "dark";
export const isTheme = (v: unknown): v is ThemePreference => v === "system" || v === "light" || v === "dark";

export interface State extends SavedTabs {
  x?: number;
  y?: number;
  width: number;
  height: number;
  maximized?: boolean;
  theme: ThemePreference;
  /** The user and team the tabs belong to ("user/team"). */
  account: string | null;
}

const file = () => join(app.getPath("userData"), "window-state.json");

function load(): State {
  let v: Partial<State> = {};
  try {
    v = (JSON.parse(readFileSync(file(), "utf8")) ?? {}) as Partial<State>;
  } catch {}
  const sized = Number(v.width) > 0 && Number(v.height) > 0;
  return {
    ...(sized ? { x: v.x, y: v.y, width: v.width!, height: v.height!, maximized: v.maximized } : { width: 1440, height: 900 }),
    ...readSaved(v),
    theme: isTheme(v.theme) ? v.theme : "system",
    account: typeof v.account === "string" ? v.account : null,
  };
}

let state: State | null = null;
export const getState = (): State => (state ??= load());

export function saveState(patch: Partial<State>) {
  state = { ...getState(), ...patch };
  try {
    writeFileSync(file(), JSON.stringify(state));
  } catch {}
}
