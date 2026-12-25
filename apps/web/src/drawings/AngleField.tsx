import { useSyncExternalStore } from "react";
import { formatRotation } from "@signal/core";
import { Field, TextField } from "../editor/PropertiesPanel";

/*
 * What is being turned on the sheet right now, and how far. The panel's angle
 * goes along (Aditya, 2026-12-25). It is kept out of the page's state, as the
 * sheets would otherwise be gone over again at every degree.
 */
let live: { id: string; deg: number } | null = null;
const heard = new Set<() => void>();
export function showAngle(next: typeof live) {
  if (live?.id === next?.id && live?.deg === next?.deg) return;
  live = next;
  for (const tell of heard) tell();
}
const listen = (tell: () => void) => {
  heard.add(tell);
  return () => void heard.delete(tell);
};
/** The id a device goes by here: its key is only its own on its sheet. */
export const deviceAngleId = (d: { part: string; key: string }) => `${d.part}/${d.key}`;

/** How far something is turned: typed, or followed while it is turned on the sheet. */
export function AngleField({ id, value, title, back, onTurn }: { id: string; value: number; title: string; /** What the button that undoes all turning says when pointed at. */ back: string; onTurn: (deg: number) => void }) {
  const turning = useSyncExternalStore(listen, () => (live?.id === id ? live.deg : null));
  const deg = turning ?? value;
  return (
    <Field label="Angle">
      <div className="fp-angle">
        <TextField
          key={value}
          value={formatRotation(deg)}
          title={title}
          mono
          onCommit={(v) => {
            const typed = parseFloat(v.replace(",", "."));
            if (Number.isFinite(typed)) onTurn(typed);
          }}
        />
        {!!deg && (
          <button className="btn" title={back} onClick={() => onTurn(0)}>
            Back to 0°
          </button>
        )}
      </div>
    </Field>
  );
}
