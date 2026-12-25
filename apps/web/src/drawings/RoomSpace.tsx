import { isImperial, type FloorPlan, type LengthUnit } from "@signal/core";
import { wallThick } from "@signal/report";
import { Field } from "../editor/PropertiesPanel";
import { cropToRooms } from "./crop";
import { LengthField } from "./OpeningTools";

/** How much of the drawing shows around the room, from its outline out. Until it is set, that is its walls. */
export function RoomSpace({ plan, unit, onChange }: { plan: FloorPlan; unit: LengthUnit; onChange: (change: Partial<FloorPlan>) => void }) {
  const mm = plan.mmPerUnit;
  const rooms = [plan, ...(plan.moreRooms ?? [])];
  const now = (plan.around ?? Math.max(...rooms.flatMap((r) => r.room.map((_, i) => wallThick({ walls: r.walls, mmPerUnit: mm }, i))))) * mm;
  const long = (of: "x" | "y") => {
    const all = rooms.flatMap((r) => r.room.map((p) => p[of]));
    return Math.max(...all) - Math.min(...all);
  };
  // Up to as much on both sides together as the room itself.
  const half = (Math.max(long("x"), long("y")) / 2) * mm;
  const step = plan.unscaled ? half / 100 : isImperial(unit) ? 25.4 : 10;
  const set = (to: number) => {
    const around = to / mm;
    onChange({ around, crop: cropToRooms({ ...plan, around }), cropShape: undefined });
  };
  return (
    <Field label="Space around">
      <div className="fp-space">
        <input type="range" className="plan-range" min={0} max={Math.ceil(half / step) * step} step={step} value={now} aria-label="Space around the room" title="How much of the drawing shows around the room" onChange={(e) => set(Number(e.target.value))} />
        {!plan.unscaled && <LengthField mm={now} unit={unit} label="Width of the space around the room" title="How far it goes from the room's outline. You can type the unit too: 300 mm, 1 ft" onSet={set} />}
      </div>
    </Field>
  );
}
