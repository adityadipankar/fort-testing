import { DEFAULT_FADE, formatLength, type FloorPlan, type LengthUnit } from "@signal/core";
import { Field } from "../editor/PropertiesPanel";
import { Icon } from "../ui/Icon";
import { isClean } from "@signal/report";
import type { PlanStep } from "./FloorPlanDialog";
import type { usePlanCrop } from "./usePlanCrop";

/** What can be done to a floor plan's drawing: nothing while it is locked, as it is once added. */
export function PlanTools({ part, plan, unit, cropper, onLock, onEdit, onReplace, onClean, onFade }: { part: string; plan: FloorPlan; unit: LengthUnit; cropper: ReturnType<typeof usePlanCrop>; onLock: (locked: boolean) => void; onEdit: (step: PlanStep) => void; onReplace: () => void; onClean: (clean: boolean) => void; onFade: (fade: number) => void }) {
  const now = cropper.cropping?.part === part ? cropper.cropping.crop : null;
  if (now)
    return (
      <>
        <p className="faint">Pull the frame's sides, or drag inside it to slide the drawing. Your devices and the scale stay as they are.</p>
        <p>
          {formatLength(now.width * plan.mmPerUnit, unit)} wide, {formatLength(now.height * plan.mmPerUnit, unit)} high
        </p>
        <div className="btn-row">
          <button className="btn primary" title="Keep this crop (Enter)" onClick={() => cropper.finish(true)}>
            Done
          </button>
          <button className="btn" title="Show the whole page" onClick={cropper.wholePage}>
            Whole page
          </button>
          <button className="btn" title="Leave it as it was (Esc)" onClick={() => cropper.finish(false)}>
            Cancel
          </button>
        </div>
      </>
    );
  const clean = isClean(plan);
  const drawnAs = plan.room.length >= 3 && (
    <div className="seg fp-look" role="group" aria-label="Draw the floor plan as">
      <button type="button" className={clean ? "" : "on"} aria-pressed={!clean} title="The architect's drawing, in light gray" onClick={() => clean && onClean(false)}>
        Original
      </button>
      <button type="button" className={clean ? "on" : ""} aria-pressed={clean} title="A close copy of the walls, windows and doors, drawn afresh" onClick={() => !clean && onClean(true)}>
        Trace
      </button>
    </div>
  );
  const fade = plan.fade ?? DEFAULT_FADE;
  const around = plan.room.length >= 3 && !clean && (
    <Field label="Fade around">
      <input type="range" className="plan-range" min={0} max={100} step={5} value={fade} title="How far the rooms next door fade" aria-valuetext={`${fade}%`} aria-label="Fade the rooms around this one" onChange={(e) => onFade(Number(e.target.value))} />
    </Field>
  );
  if (!plan.unlocked)
    return (
      <>
        {drawnAs}
        {around}
        <button className="btn" onClick={() => onLock(false)}>
          <Icon name="unlock" size="sm" /> Unlock floor plan
        </button>
        <p className="faint">Locked, so only devices move. Unlock it to {clean ? "change its outline, doors and windows" : "crop it or change its scale"}.</p>
      </>
    );
  return (
    <>
      {drawnAs}
      {around}
      <p className="faint">{clean ? "Drawn from the room's corners. Change its outline and it is drawn again." : "Press the drawing on the sheet to crop it."}</p>
      <div className="btn-row">
        {!clean && !plan.picture && (
          <button className="btn" title="Delete the lines this sheet doesn't need" onClick={() => onEdit("lines")}>
            <Icon name="eraser" size="sm" /> Clean up
          </button>
        )}
        {!clean && (
          <button className="btn" onClick={() => cropper.start(part)}>
            <Icon name="crop" size="sm" /> Crop
          </button>
        )}
        <button className="btn" title="Change the length between two points, which sets the scale" onClick={() => onEdit("scale")}>
          <Icon name="ruler" size="sm" /> Set length
        </button>
        {clean && (
          <button className="btn" title="Mark the doors and windows in the walls" onClick={() => onEdit("openings")}>
            <Icon name="door" size="sm" /> Doors and windows
          </button>
        )}
      </div>
      <div className="btn-row">
        <button className="btn" title="Move, add or remove the room's corners" onClick={() => onEdit("room")}>
          <Icon name="pencil" size="sm" /> Room outline
        </button>
        <button className="btn" onClick={onReplace}>
          <Icon name="upload" size="sm" /> Replace file
        </button>
        <button className="btn" onClick={() => onLock(true)}>
          <Icon name="lock" size="sm" /> Lock
        </button>
      </div>
    </>
  );
}
