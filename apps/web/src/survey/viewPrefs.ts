import { useEffect, useRef, useState } from "react";

/** How the sketch canvas helps: snapping and rulers. Kept per browser, like Figma's View menu. */
export interface SketchView {
  snapGrid: boolean;
  /** The dots of the grid, where a canvas can go without them. */
  showGrid: boolean;
  snapObjects: boolean;
  rulers: boolean;
  /** Arrow keys move the selection this many of the sketch's units; Shift+arrow the big amount. */
  nudgeSmall: number;
  nudgeBig: number;
}

const KEY = "rigg.sketch.view.v2";
const DEFAULTS: SketchView = { snapGrid: false, showGrid: true, snapObjects: true, rulers: true, nudgeSmall: 1, nudgeBig: 10 };

function read(): SketchView {
  try {
    return { ...DEFAULTS, ...(JSON.parse(localStorage.getItem(KEY) ?? "{}") as Partial<SketchView>) };
  } catch {
    return DEFAULTS;
  }
}

/** Everywhere it is in use on the page, so a switch in one place shows in the other. */
const inUse = new Set<(view: SketchView) => void>();

export function useSketchView(): [SketchView, (patch: Partial<SketchView>) => void] {
  const [view, setView] = useState<SketchView>(read);
  const now = useRef(view);
  now.current = view;
  useEffect(() => {
    inUse.add(setView);
    return () => void inUse.delete(setView);
  }, []);
  const change = (patch: Partial<SketchView>) => {
    const next = { ...now.current, ...patch };
    now.current = next;
    for (const set of inUse) set(next);
    try {
      localStorage.setItem(KEY, JSON.stringify(next));
    } catch {
      // Private mode: the choice lasts for this visit.
    }
  };
  return [view, change];
}
