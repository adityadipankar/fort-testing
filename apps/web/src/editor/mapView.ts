import { useSyncExternalStore } from "react";
import type { CableMode } from "./cableView";

/** What the flowmap canvas shows. Kept per browser, like the sketch's View menu; exports always show every cable, bundled or not as here. */
export interface MapView {
  /** Show every cable, only stubs that open on hover (Hint), or none. */
  cables: CableMode;
  cableIds: boolean;
  /** Cables between the same places share a trunk line (core bundles.ts). */
  bundle: boolean;
}

const KEY = "rigg.flowmap.view.v1";
const DEFAULTS: MapView = { cables: "show", cableIds: true, bundle: true };

function read(): MapView {
  try {
    const v = { ...DEFAULTS, ...(JSON.parse(localStorage.getItem(KEY) ?? "{}") as Partial<MapView>) };
    return ["show", "hint", "hide"].includes(v.cables) ? v : DEFAULTS;
  } catch {
    return DEFAULTS;
  }
}

let current = read();
const listeners = new Set<() => void>();

export const getMapView = () => current;

export function setMapView(patch: Partial<MapView>) {
  current = { ...current, ...patch };
  try {
    localStorage.setItem(KEY, JSON.stringify(current));
  } catch {
    // Private mode: the choice lasts for this visit.
  }
  listeners.forEach((l) => l());
}

export function useMapView(): MapView {
  return useSyncExternalStore(
    (l) => (listeners.add(l), () => listeners.delete(l)),
    () => current,
  );
}
