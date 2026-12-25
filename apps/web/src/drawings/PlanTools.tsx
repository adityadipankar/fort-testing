import { DEFAULT_AROUND_FADE, DEFAULT_FADE, formatLength, hasWalls, type FloorPlan, type LengthUnit } from "@signal/core";
import { Field } from "../editor/PropertiesPanel";
import { Icon } from "../ui/Icon";
import { isClean, planScales, roomSize } from "@signal/report";
import { isCad, type PlanStep } from "./FloorPlanSteps";
import { Select } from "../ui/Select";
import { AngleField } from "./AngleField";
import { RoomSpace } from "./RoomSpace";
import type { PlanLayer, usePlanCrop } from "./usePlanCrop";
import type { usePlanMove } from "./usePlanMove";
import type { useSheetOpenings } from "./useSheetOpenings";
import type { useSheetRooms } from "./useSheetRooms";
import { LengthField } from "./OpeningTools";
import { OPENING_KINDS, type OpeningKind } from "./useOpenings";

/** What can be done to a floor plan's drawing: nothing while it is locked, as it is once added. */
export function PlanTools({ part, noun = "floor plan", plan, unit, cropper, mover, openings, rooms, layer, onPickLayer, onLock, onDrawingLock, onEdit, onReplace, onClean, onDrawing, onSpace, onLengths }: { part: string; noun?: string; plan: FloorPlan; unit: LengthUnit; cropper: ReturnType<typeof usePlanCrop>; mover: ReturnType<typeof usePlanMove>; openings: ReturnType<typeof useSheetOpenings>; rooms: ReturnType<typeof useSheetRooms>; /** Which layer of this drawing is picked on the sheet, if one is. */ layer: PlanLayer | null; onPickLayer: (layer: PlanLayer) => void; onLock: (locked: boolean) => void; /** Lock or unlock the room drawn over the picture. */ onDrawingLock: (locked: boolean) => void; onEdit: (step: PlanStep) => void; onReplace: () => void; onClean: (clean: boolean) => void; /** Show or hide the room drawn over the picture. */ onDrawing: (shown: boolean) => void; onSpace: (change: Partial<FloorPlan>) => void; onLengths: (on: boolean) => void }) {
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
  // Two layers on the sheet, the picture under the room drawn from its corners, each shown or hidden with an eye and locked at the end of its row, as in Figma (Aditya, 2026-12-25). An architect's own lines have no room over them.
  const drawn = hasWalls(plan) && !plan.moreRooms?.length && (clean || !isCad(plan.name));
  const file = plan.picture ? "Picture" : "Page";
  const drawnAs = (
    <div className="fp-layers-list" role="group" aria-label="Layers">
      <h4 className="text-label">Layers</h4>
      {[
        ...(drawn ? [{ id: "drawing" as const, name: "Drawing", on: !plan.drawingHidden, set: onDrawing, cant: clean, why: "Show the picture first", locked: !!plan.drawingLocked, lock: onDrawingLock, keeps: "its corners, walls, doors and windows" }] : []),
        { id: "picture" as const, name: file, on: !clean, set: (on: boolean) => onClean(!on), cant: !drawn || !!plan.drawingHidden, why: drawn ? "Show the drawing first" : "There is nothing else to show", locked: !plan.unlocked, lock: onLock, keeps: "its place, size and crop" },
      ].map((l) => (
        <div key={l.name} className={`fp-layer-row${layer === l.id ? " on" : ""}`}>
          <button type="button" className="fp-layer-name" aria-pressed={layer === l.id} title={`Select the ${l.name.toLowerCase()} on the sheet`} onClick={() => onPickLayer(l.id)}>
            {l.name}
          </button>
          <span className="fp-layer-btns">
            <button type="button" className="icon-btn" aria-pressed={l.on} aria-label={`${l.on ? "Hide" : "Show"} ${l.name.toLowerCase()}`} title={l.cant ? l.why : `${l.on ? "Hide" : "Show"} the ${l.name.toLowerCase()}, on the sheet and in the PDF`} disabled={l.cant} onClick={() => l.set(!l.on)}>
              <Icon name={l.on ? "eye" : "eyeOff"} size="sm" />
            </button>
            <button type="button" className="icon-btn" aria-pressed={l.locked} aria-label={`${l.locked ? "Unlock" : "Lock"} ${l.name.toLowerCase()}`} title={l.locked ? `Unlock the ${l.name.toLowerCase()}, to change ${l.keeps}` : `Lock the ${l.name.toLowerCase()}, so ${l.keeps} stay as they are`} onClick={() => l.lock(!l.locked)}>
              <Icon name={l.locked ? "lock" : "unlock"} size="sm" />
            </button>
          </span>
        </div>
      ))}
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
  // With the drawing picked, the pane is about the room: the picture's place, scale and file are the picture's.
  if (layer === "drawing")
    return (
      <>
        {drawnAs}
        {sizes}
        <p className="faint">Drag a corner, or click a wall, a door or a window to change it. Click the picture to move or crop it.</p>
      </>
    );
  if (!plan.unlocked)
    return (
      <>
        {drawnAs}
        {sizes}
        {around}
        <p className="faint">{noun === "drawing" ? "Locked." : "Locked, so only devices move."} Unlock it in Layers to move or resize it, or to change {clean ? "its outline, doors and windows" : "its crop or its length"}.</p>
      </>
    );
  const scales = planScales(unit);
  const fits = mover.fitLabel(part);
  return (
    <>
      {drawnAs}
      {sizes}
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
        {!tools && !clean && !plan.picture && (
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
      </div>
    </>
  );
}
