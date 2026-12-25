import { DEFAULT_AROUND_FADE, DEFAULT_FADE, formatLength, formatRotation, type FloorPlan, type LengthUnit } from "@signal/core";
import { Field, TextField } from "../editor/PropertiesPanel";
import { Icon } from "../ui/Icon";
import { isClean, planScales, roomSize } from "@signal/report";
import { isCad, type PlanStep } from "./FloorPlanSteps";
import type { PlanTool } from "./PlanEditor";
import { Select } from "../ui/Select";
import { RoomSpace } from "./RoomSpace";
import type { usePlanCrop } from "./usePlanCrop";
import type { usePlanMove } from "./usePlanMove";

/** What can be done to a floor plan's drawing: nothing while it is locked, as it is once added. */
export function PlanTools({ part, noun = "floor plan", plan, unit, cropper, mover, onLock, onEdit, onTool, onReplace, onClean, onSpace, onLengths }: { part: string; noun?: string; plan: FloorPlan; unit: LengthUnit; cropper: ReturnType<typeof usePlanCrop>; mover: ReturnType<typeof usePlanMove>; onLock: (locked: boolean) => void; onEdit: (step: PlanStep) => void; onTool: (tool: PlanTool) => void; onReplace: () => void; onClean: (clean: boolean) => void; onSpace: (change: Partial<FloorPlan>) => void; onLengths: (on: boolean) => void }) {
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
  // An architect's own lines have nothing to trace.
  const drawnAs = plan.room.length >= 3 && !plan.moreRooms?.length && (clean || !isCad(plan.name)) && (
    <div className="seg fp-look" role="group" aria-label={`Draw the ${noun} as`}>
      <button type="button" className={clean ? "" : "on"} aria-pressed={!clean} title="The architect's drawing, in light gray" onClick={() => clean && onClean(false)}>
        Original
      </button>
      <button type="button" className={clean ? "on" : ""} aria-pressed={clean} title="A close copy of the walls, windows and doors, drawn afresh" onClick={() => !clean && onClean(true)}>
        Trace
      </button>
    </div>
  );
  const size = roomSize(plan);
  const sizes = size ? (
    <>
      <Field label={plan.moreRooms?.length ? "Rooms, overall" : "Room size"}>
        <p title="Inside the walls, from its farthest points">
          {formatLength(size.widthMm, unit)} × {formatLength(size.depthMm, unit)}
        </p>
      </Field>
      <label className="check-label">
        <input type="checkbox" role="switch" checked={plan.lengths !== false} onChange={(e) => onLengths(e.target.checked)} /> Wall lengths
      </label>
    </>
  ) : (
    !plan.unscaled && <p className="faint">Pick or trace the room to see its size and wall lengths.</p>
  );
  const spaced = plan.around !== undefined;
  const fade = spaced ? (plan.aroundFade ?? DEFAULT_AROUND_FADE) : (plan.fade ?? DEFAULT_FADE);
  const around = plan.room.length >= 3 && !clean && (
    <>
      <RoomSpace plan={plan} unit={unit} onChange={onSpace} />
      <Field label="Fade around">
        <input type="range" className="plan-range" min={0} max={100} step={5} value={fade} title={spaced ? "How light the space around the room is, beside its walls" : "How far the rooms next door fade"} aria-valuetext={`${fade}%`} aria-label="Fade the rooms around this one" onChange={(e) => onSpace({ [spaced ? "aroundFade" : "fade"]: Number(e.target.value) })} />
      </Field>
    </>
  );
  if (!plan.unlocked)
    return (
      <>
        {drawnAs}
        {sizes}
        {around}
        <button className="btn" onClick={() => onLock(false)}>
          <Icon name="unlock" size="sm" /> Unlock {noun}
        </button>
        <p className="faint">{noun === "drawing" ? "Locked." : "Locked, so only devices move."} Unlock it to move or resize it, or to change {clean ? "its outline, doors and windows" : "its crop or its length"}.</p>
      </>
    );
  // A page of a PDF has tools of its own on the sheet.
  const tools = !!plan.page;
  const scales = planScales(unit);
  const fits = mover.fitLabel(part);
  return (
    <>
      {drawnAs}
      {sizes}
      {around}
      <p className="faint">Drag the drawing to move it, or a corner to resize it, with Alt from its middle. Drag from just outside a corner to turn it.{tools ? " Double-click it to change it." : clean ? "" : " Double-click it to crop."}</p>
      {plan.unscaled && <p className="faint">Not to scale yet: use Scale to say how long something on it is.</p>}
      <Field label="Scale">
        <Select value={plan.sheet ? String(plan.sheet.scale) : ""} aria-label="Scale on the sheet" onChange={(e) => mover.scaleTo(part, e.target.value ? Number(e.target.value) : null)}>
          <option value="">Fit to sheet{fits ? ` (${fits})` : ""}</option>
          {plan.sheet && !scales.some((s) => s.n === plan.sheet!.scale) && <option value={plan.sheet.scale}>{plan.unscaled ? "Not to scale" : `1:${+plan.sheet.scale.toFixed(1)}`}</option>}
          {scales.map((s) => (
            <option key={s.n} value={s.n}>
              {s.label}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="Angle">
        <div className="fp-angle">
          <TextField
            key={plan.angle ?? 0}
            value={formatRotation(plan.angle ?? 0)}
            title="How far it is turned, clockwise"
            mono
            onCommit={(v) => {
              const deg = parseFloat(v.replace(",", "."));
              if (Number.isFinite(deg)) mover.turnTo(part, deg);
            }}
          />
          {!!plan.angle && (
            <button className="btn" title="Back to how it was drawn" onClick={() => mover.turnTo(part, 0)}>
              Back to 0°
            </button>
          )}
        </div>
      </Field>
      {tools ? (
        <div className="btn-row">
          {!plan.picture && (
            <button className="btn" title="Pick a room, or lines to delete" onClick={() => onTool("select")}>
              <Icon name="select" size="sm" /> Select
            </button>
          )}
          <button className="btn" onClick={() => onTool("crop")}>
            <Icon name="crop" size="sm" /> Crop
          </button>
          <button className="btn" title="Draw the room afresh, over the original" onClick={() => onTool("trace")}>
            <Icon name="pen" size="sm" /> Trace
          </button>
          <button className="btn" title="Give the length of something on the plan" onClick={() => onTool("scale")}>
            <Icon name="ruler" size="sm" /> Scale
          </button>
        </div>
      ) : (
        <div className="btn-row">
          {!clean && !plan.picture && (
            <button className="btn" title={isCad(plan.name) ? "Switch layers on or off, or hide what this sheet doesn't need" : "Hide what this sheet doesn't need"} onClick={() => onEdit("lines")}>
              <Icon name="select" size="sm" /> {isCad(plan.name) ? "Layers" : "Clean up"}
            </button>
          )}
          {!clean && (
            <button className="btn" onClick={() => cropper.start(part)}>
              <Icon name="crop" size="sm" /> Crop
            </button>
          )}
          <button className="btn" title="Measure something to check the scale, or type its length to change it" onClick={() => onEdit("scale")}>
            <Icon name="ruler" size="sm" /> Measure
          </button>
          {clean && (
            <button className="btn" title="Mark the doors and windows in the walls" onClick={() => onEdit("openings")}>
              <Icon name="door" size="sm" /> Walls, doors, windows
            </button>
          )}
        </div>
      )}
      <div className="btn-row">
        {!tools && (
          <button className="btn" title="Move, add or remove the room's corners" onClick={() => onEdit("room")}>
            <Icon name="pencil" size="sm" /> Room outline
          </button>
        )}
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
