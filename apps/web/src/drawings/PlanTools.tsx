import { DEFAULT_AROUND_FADE, DEFAULT_FADE, formatLength, type FloorPlan, type LengthUnit } from "@signal/core";
import { Field } from "../editor/PropertiesPanel";
import { Icon } from "../ui/Icon";
import { drawsRoom, isClean, planScales, roomSize } from "@signal/report";
import { isCad, type PlanStep } from "./FloorPlanSteps";
import { Select } from "../ui/Select";
import { AngleField } from "./AngleField";
import { RoomSpace } from "./RoomSpace";
import type { usePlanCrop } from "./usePlanCrop";
import type { usePlanMove } from "./usePlanMove";
import type { useSheetOpenings } from "./useSheetOpenings";
import type { useSheetRooms } from "./useSheetRooms";
import { LengthField } from "./OpeningTools";
import { OPENING_KINDS, type OpeningKind } from "./useOpenings";

/** What can be done to a floor plan's drawing: nothing while it is locked, as it is once added. */
export function PlanTools({ part, noun = "floor plan", plan, unit, cropper, mover, openings, rooms, tracing, onLock, onEdit, onReplace, onClean, onSpace, onDimension, undimensioned }: { part: string; noun?: string; plan: FloorPlan; unit: LengthUnit; cropper: ReturnType<typeof usePlanCrop>; mover: ReturnType<typeof usePlanMove>; openings: ReturnType<typeof useSheetOpenings>; rooms: ReturnType<typeof useSheetRooms>; /** Whether this picture is being traced on its sheet. */ tracing: boolean; onLock: (locked: boolean) => void; onEdit: (step: PlanStep) => void; onReplace: () => void; onClean: (clean: boolean) => void; onSpace: (change: Partial<FloorPlan>) => void; /** Puts a dimension on every wall that has none. */ onDimension?: () => void; /** How many walls that is. */ undimensioned?: number }) {
  // A door or window picked on the sheet (Aditya, 2026-12-25).
  const picked = openings.picked?.part === part ? openings.picked : null;
  if (picked) {
    const { opening } = picked;
    return (
      <>
        <Field label="Opening">
          <Select value={opening.kind} aria-label="What this opening is" onChange={(e) => openings.become(e.target.value as OpeningKind)}>
            {OPENING_KINDS.map((k) => (
              <option key={k.id} value={k.id}>
                {k.label}
              </option>
            ))}
          </Select>
        </Field>
        {!plan.unscaled && (
          <Field label="Width">
            <LengthField mm={openings.widthMm} unit={unit} label="Width of this opening" title="Its width. You can type the unit too: 900 mm, 3 ft" onSet={openings.setWidth} />
          </Field>
        )}
        {opening.kind === "door" && (
          <div className="btn-row">
            <button type="button" className="btn" title="Put the hinge at the other edge" onClick={() => openings.flip("flipX")}>
              <Icon name="flipH" size="sm" /> Swap hinge
            </button>
            <button type="button" className="btn" title="Open to the other side of the wall" onClick={() => openings.flip("flipY")}>
              <Icon name="flipV" size="sm" /> {opening.flipY ? "Open in" : "Open out"}
            </button>
          </div>
        )}
        <button type="button" className="btn" title="Delete (⌫)" onClick={openings.remove}>
          <Icon name="trash" size="sm" /> Delete
        </button>
        <p className="faint">Drag either end along the wall to resize it, or drag it from its middle to move it. Esc leaves it.</p>
      </>
    );
  }
  // A wall picked on the sheet, to set its width (Aditya, 2026-12-25).
  const wall = rooms.wall?.part === part ? rooms.wall : null;
  if (wall)
    return (
      <>
        <Field label="Wall width">
          {plan.unscaled ? <p className="faint">Set the scale to type it. Drag its outer edge meanwhile.</p> : <LengthField mm={wall.thick * plan.mmPerUnit} unit={unit} label="Width of this wall" title="How thick the wall is. You can type the unit too: 230 mm, 9 in" onSet={(mm) => rooms.setWall(mm / plan.mmPerUnit)} />}
        </Field>
        <p className="faint">Drag its outer edge to set it by eye. Esc leaves it.</p>
      </>
    );
  if (openings.adding?.part === part)
    return (
      <>
        <p>{openings.hint}</p>
        <p className="faint">Press Esc to put the tool down.</p>
      </>
    );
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
  // The room traced from a picture hides it; the picture can be shown again under the room, on the sheet and in the PDF alike (Aditya, 2026-12-25).
  const traced = drawsRoom(plan) && !!plan.page;
  const source = traced && (
    <label className="check-label">
      <input type="checkbox" role="switch" checked={!clean} title="The picture the room was traced from, under it. It shows in the PDF too" onChange={(e) => onClean(!e.target.checked)} /> Show source image
    </label>
  );
  const size = roomSize(plan);
  const sizes = size ? (
    <>
      <Field label={plan.moreRooms?.length ? "Rooms, overall" : "Room size"}>
        <p title="Inside the walls, from its farthest points">
          {formatLength(size.widthMm, unit)} × {formatLength(size.depthMm, unit)}
        </p>
      </Field>
      {onDimension && !tracing && (
        <div className="btn-row">
          <button className="btn" disabled={!undimensioned} title={undimensioned ? "Puts a dimension beside every wall. Move or delete each one like those you add yourself" : "Every wall long enough for one has its dimension"} onClick={onDimension}>
            <Icon name="ruler" size="sm" /> Add all room dimensions
          </button>
        </div>
      )}
    </>
  ) : (
    !plan.unscaled && <p className="faint">Pick or trace the room to see its size.</p>
  );
  const spaced = plan.around !== undefined;
  const fade = spaced ? (plan.aroundFade ?? DEFAULT_AROUND_FADE) : (plan.fade ?? DEFAULT_FADE);
  // What can be done to the drawing, behind an "i" beside the sliders rather than under them (Aditya, 2026-12-25).
  const tools = !!plan.page;
  const help = plan.unlocked ? `Drag the drawing to move it, or a corner to resize it, with Alt from its middle. Drag from just outside a corner to turn it. Click it for Crop, Trace and Scale.${tools ? (plan.picture ? " Double-click it to change it." : " Double-click it to select lines and delete them.") : clean ? "" : " Double-click it to crop."}` : undefined;
  const around = plan.room.length >= 3 && !clean && (
    <>
      <RoomSpace plan={plan} unit={unit} onChange={onSpace} />
      <Field label="Fade around">
        <div className="row">
          <input type="range" className="plan-range" min={0} max={100} step={5} value={fade} title={spaced ? "How light the space around the room is, beside its walls" : "How far the rooms next door fade"} aria-valuetext={`${fade}%`} aria-label="Fade the rooms around this one" onChange={(e) => onSpace({ [spaced ? "aroundFade" : "fade"]: Number(e.target.value) })} />
          {help && (
            <span className="field-help" title={help} aria-label="How to work with the drawing" role="img">
              <Icon name="info" size="sm" />
            </span>
          )}
        </div>
      </Field>
    </>
  );
  // Being traced, the pane is about the room; the picture's place, scale and file wait until Done.
  if (tracing)
    return (
      <>
        {sizes}
        <p className="faint">Draw walls, doors and windows in any order. Drag a corner, or click a wall, a door or a window to change it. Press Done when you're finished.</p>
      </>
    );
  if (!plan.unlocked)
    return (
      <>
        {sizes}
        {source}
        {around}
        <p className="faint">{noun === "drawing" ? "Locked." : "Locked, so only devices move."} Unlock it to move or resize it, or to change {clean ? "its outline, doors and windows" : "its crop or its length"}.</p>
        <button className="btn" onClick={() => onLock(false)}>
          <Icon name="unlock" size="sm" /> Unlock {noun}
        </button>
      </>
    );
  const scales = planScales(unit);
  const fits = mover.fitLabel(part);
  return (
    <>
      {sizes}
      {source}
      {around}
      {!around && <p className="faint">{help}</p>}
      {plan.unscaled && <p className="faint">Not to scale yet: click the drawing, then Set scale, to say how long something on it is.</p>}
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
      <AngleField id={part} value={plan.angle ?? 0} title="How far it is turned, clockwise" back="Back to how it was drawn" onTurn={(deg) => mover.turnTo(part, deg)} />
      {/* Crop, Trace and Scale are in the toolbar above the drawing (Aditya, 2026-12-25). */}
      <div className="btn-row">
        {(!tools || isCad(plan.name)) && !clean && !plan.picture && (
          <button className="btn" title={isCad(plan.name) ? "Switch layers on or off, or hide what this sheet doesn't need" : "Hide what this sheet doesn't need"} onClick={() => onEdit("lines")}>
            <Icon name="select" size="sm" /> {isCad(plan.name) ? "Layers" : "Clean up"}
          </button>
        )}
        {!tools && clean && (
          <button className="btn" title="Mark the doors and windows in the walls" onClick={() => onEdit("openings")}>
            <Icon name="door" size="sm" /> Walls, doors, windows
          </button>
        )}
        <button className="btn" onClick={onReplace}>
          <Icon name="upload" size="sm" /> Replace file
        </button>
        <button className="btn" title={`Lock the ${noun}, so only devices move`} onClick={() => onLock(true)}>
          <Icon name="lock" size="sm" /> Lock {noun}
        </button>
      </div>
    </>
  );
}
