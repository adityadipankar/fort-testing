import { designLookup, formatLength, formatSize, PLAN_WAYS, setPlanFront, takePlanLengths, placeOnWall, planElevations, unitKey, WALL_SIDES, wallClashes, type DeviceSize, type LengthUnit, type PlanWay, type WallSide } from "@signal/core";
import { Field } from "../editor/PropertiesPanel";
import { UnitProvider } from "../survey/unit";
import { DeviceIcon } from "../ui/DeviceIcon";
import { Icon } from "../ui/Icon";
import { LengthField } from "../ui/LengthField";
import { Select } from "../ui/Select";
import { AngleField, deviceAngleId } from "./AngleField";
import type { usePlanPlacing } from "./usePlanPlacing";

const lower = (label: string) => label[0]!.toLowerCase() + label.slice(1);
const wallLabel = (side: WallSide) => WALL_SIDES.find((w) => w.id === side)!.label;
const sizeText = (s: DeviceSize, unit: LengthUnit) => (s.round ? `${formatSize(s.widthMm, unit)} round` : `${formatSize(s.widthMm, unit)} wide, ${formatSize(s.depthMm, unit)} deep`);

/** A floor plan or ceiling plan sheet's settings: what is still to go on it, which wall is the front, and the device picked on it. */
export function FloorDevices({ part, unit, placing }: { part: string; unit: LengthUnit; placing: ReturnType<typeof usePlanPlacing> }) {
  const sheet = placing.sheetOf(part);
  if (!sheet?.devices) return null;
  const { devices, plan, design, team } = sheet;
  const ceiling = sheet.layer === "ceiling";
  const lookup = designLookup(design);
  const outlined = plan.room.length > 0 && !ceiling;
  const clashes = ceiling ? [] : wallClashes(plan, design);
  const left = devices.items.filter((i) => i.left.length);
  const now = placing.picked?.sheet.part.id === part ? placing.picked.device : null;
  const wall = now && planElevations(plan, design, lookup, team).walls.find((w) => w.on && w.devices.some((d) => d.xSet && unitKey(d.id, d.unit) === now.key));
  const onWall = wall?.devices.find((d) => unitKey(d.id, d.unit) === now!.key);
  return (
    <UnitProvider value={unit}>
      {now && (
        <div className="section">
          <h3>
            <DeviceIcon kind={now.icon} size="md" />
            <span className="grow ellipsis" title={now.name}>
              <span className="mono">{now.ref}</span> {now.name}
            </span>
            <button className="icon-btn" title="Done (Esc)" aria-label="Done with this device" onClick={() => placing.setDevice(null)}>
              <Icon name="close" size="sm" />
            </button>
          </h3>
          <p className="faint">
            {sizeText(now.size, unit)}.{now.size.typical ? " That's the typical size for its type. Fill in the product's own in the catalog and every drawing follows." : ""}
          </p>
          {wall?.on && (
            <Field label="From left">
              <LengthField
                value={onWall!.xMm}
                zero
                title={`From the left corner of the ${lower(wall.label)} to the device's center, as you face the wall`}
                onCommit={(alongWallMm) => alongWallMm !== undefined && placing.commit(sheet, placeOnWall({ plan, design }, wall.on!, now.key, { alongWallMm }, lookup, team))}
              />
            </Field>
          )}
          {wall && <p className="faint">{onWall!.awayMm === undefined ? "On" : "Nearest to"} the {lower(wall.label)}. Its elevation {onWall!.awayMm === undefined ? "moves with it" : "shows it"}.</p>}
          {!now.side && <AngleField id={deviceAngleId({ part, key: now.key })} value={now.angle} title="How far it is turned in the room, clockwise" back="Back to how it was placed" onTurn={(deg) => placing.turn({ part, key: now.key }, deg)} />}
          <div className="btn-row">
            {!now.side && (
              <button className="btn" title="Turn a quarter (R)" onClick={() => placing.turn({ part, key: now.key })}>
                <Icon name="rotate" size="sm" /> Turn
              </button>
            )}
            <button className="btn" title="Take it off the plan (⌫)" onClick={() => placing.remove({ part, key: now.key })}>
              <Icon name="undo" size="sm" /> Back to the list
            </button>
          </div>
        </div>
      )}
      {devices.items.length > 0 && (
        <div className="section">
          <h3>To place</h3>
          <p className="faint">{left.length ? `Drag a device onto the plan, or press it to put it in the middle.${ceiling ? "" : outlined ? " Near a wall it goes against it." : " Unlock the floor plan and outline the room, and they line up with its walls."}` : "Everything is on the plan. Drag a device there to move it."}</p>
          {left.length > 0 && (
            <div className="dp-place-list">
              {left.map((i) => (
                <button key={i.id} type="button" className="dp-place" {...placing.fromList(part, { key: i.left[0]!, ref: i.ref, icon: i.icon, size: i.size })}>
                  <DeviceIcon kind={i.icon} size="md" />
                  <span className="mono">{i.ref}</span>
                  <span className="grow ellipsis">{i.name}</span>
                  {i.quantity > 1 && <span className="faint">{i.left.length} left</span>}
                </button>
              ))}
            </div>
          )}
          {devices.ceiling > 0 && <p className="faint">{devices.ceiling === 1 ? "One device is on the ceiling. It goes on the ceiling plan." : `${devices.ceiling} devices are on the ceiling. They go on the ceiling plan.`}</p>}
        </div>
      )}
      {outlined && devices.items.length > 0 && (
        <div className="section">
          <Field label="Front wall">
            <Select value={plan.front ?? ""} aria-label="Front wall" title="Which wall of the drawing is the front, where the display is. The elevations are named after it." onChange={(e) => e.target.value !== "" && placing.commit(sheet, setPlanFront({ plan, design }, Number(e.target.value) as PlanWay, lookup, team))}>
              {plan.front === undefined && <option value="">Not set</option>}
              {PLAN_WAYS.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.label} of the drawing
                </option>
              ))}
            </Select>
          </Field>
          {plan.front === undefined && <p className="faint">Set by itself when you place the display.</p>}
          {clashes.length > 0 && (
            <>
              {clashes.map((c) => (
                <p key={c.side} className="faint">
                  The {wallLabel(c.side).toLowerCase()} is {formatLength(c.flowmapMm, unit)} on the flowmap and {formatLength(c.planMm, unit)} on this plan.
                </p>
              ))}
              <button className="btn" title="The elevations are then drawn at the plan's lengths. Devices stay where they are on the plan." onClick={() => placing.commit(sheet, takePlanLengths({ plan, design }, lookup))}>
                Use the plan's {clashes.length === 1 ? "length" : "lengths"}
              </button>
            </>
          )}
        </div>
      )}
    </UnitProvider>
  );
}
