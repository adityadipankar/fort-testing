import { useEffect, useState } from "react";

/** How the sketch canvas helps: snapping and rulers. Kept per browser, like Figma's View menu. */
export interface SketchView {
  snapGrid: boolean;
  snapObjects: boolean;
  rulers: boolean;
}

const KEY = "rigg.sketch.view.v2";
const DEFAULTS: SketchView = { snapGrid: false, snapObjects: true, rulers: true };

function read(): SketchView {
  try {
    return { ...DEFAULTS, ...(JSON.parse(localStorage.getItem(KEY) ?? "{}") as Partial<SketchView>) };
  } catch {
    return DEFAULTS;
  }
}

export function useSketchView(): [SketchView, (patch: Partial<SketchView>) => void] {
  const [view, setView] = useState<SketchView>(read);
  useEffect(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify(view));
    } catch {
      // Private mode: the choice lasts for this visit.
    }
  }, [view]);
  return [view, (patch) => setView((v) => ({ ...v, ...patch }))];
}
