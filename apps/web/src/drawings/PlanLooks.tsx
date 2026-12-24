import { useMemo, useState } from "react";
import type { FloorPlan, LengthUnit } from "@signal/core";
import { planLooks } from "@signal/report";

type Drawn = Pick<FloorPlan, "width" | "height" | "crop" | "mmPerUnit" | "room" | "walls" | "openings">;

/**
 * The architect's drawing and the room traced from its corners, side by side at
 * the same size, to pick what the sheet shows (Aditya, 2026-12-24). The trace
 * can also be laid over the original, to see how closely it follows the walls.
 */
export function PlanLooks({ plan, url, unit, clean, onClean }: { plan: Drawn; url: string; unit: LengthUnit; clean: boolean; onClean: (clean: boolean) => void }) {
  const [over, setOver] = useState(false);
  const { original, traced, both } = useMemo(() => planLooks(plan, unit, url), [plan.crop, plan.mmPerUnit, plan.room, plan.walls, plan.openings, unit, url]);
  const card = (value: boolean, label: string, svg: string) => (
    <div className={`fp-look-card${clean === value ? " on" : ""}`} onClick={() => onClean(value)}>
      <div className="fp-look-head">
        <label>
          <input type="radio" name="fp-look" checked={clean === value} onChange={() => onClean(value)} /> {label}
        </label>
        {!value && (
          <label className="trace" onClick={(e) => e.stopPropagation()}>
            <input type="checkbox" checked={over} onChange={(e) => setOver(e.target.checked)} /> Show the trace on it
          </label>
        )}
      </div>
      <div className="fp-look-paper" dangerouslySetInnerHTML={{ __html: svg }} />
    </div>
  );
  return (
    <div className="fp-looks" role="radiogroup" aria-label="How the sheet shows the room">
      {card(false, "Original drawing", over ? both : original)}
      {card(true, "Trace", traced)}
    </div>
  );
}
