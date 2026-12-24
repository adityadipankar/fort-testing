import { useMemo } from "react";
import { layersOf } from "./planShapes";
import type { PlanLines } from "./usePlanLines";

/** A CAD drawing's own layers, to switch off the ones a sheet doesn't need. */
export function PlanLayers({ lines }: { lines: PlanLines }) {
  const layers = useMemo(() => (lines.lines ? layersOf(lines.lines, lines.gone) : []), [lines.lines, lines.gone]);
  if (layers.length < 2) return null;
  const all = new Set(layers.map((l) => l.name));
  const any = layers.some((l) => l.on);
  return (
    <aside className="fp-layers" aria-label="Layers">
      <div className="fp-layers-head">
        <h3 className="text-label grow">Layers</h3>
        <button type="button" className="btn" onClick={() => lines.showLayers(all, !any)}>
          {any ? "Hide all" : "Show all"}
        </button>
      </div>
      {layers.map((l) => (
        <label key={l.name} className="check-label fp-layer">
          <input type="checkbox" checked={l.on} onChange={() => lines.showLayers(new Set([l.name]), !l.on)} />
          <span className="grow ellipsis" title={l.name}>
            {l.name}
          </span>
          <span className="faint text-caption">{l.count.toLocaleString()}</span>
        </label>
      ))}
    </aside>
  );
}
