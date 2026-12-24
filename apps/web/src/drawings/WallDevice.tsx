import { formatLength, WALL_SIDES, type LengthUnit, type WallSide } from "@signal/core";
import { Field } from "../editor/PropertiesPanel";
import { UnitProvider } from "../survey/unit";
import { DeviceIcon } from "../ui/DeviceIcon";
import { Icon } from "../ui/Icon";
import { LengthField } from "../ui/LengthField";
import { Select } from "../ui/Select";
import type { useWallPlacing } from "./useWallPlacing";

/** An elevation sheet's settings: the device picked on it, with its measurements to type. */
export function WallDevice({ part, unit, hanging }: { part: string; unit: LengthUnit; hanging: ReturnType<typeof useWallPlacing> }) {
  const now = hanging.picked?.part.id === part ? hanging.picked : null;
  if (!now)
    return (
      <div className="section">
        <p className="faint">Drag a device on the drawing to move it along its wall or change its height. It moves on the floor plan too.</p>
      </div>
    );
  const { device: d, wall } = now;
  return (
    <UnitProvider value={unit}>
      <div className="section">
        <h3>
          <DeviceIcon kind={d.icon} size="md" />
          <span className="grow ellipsis" title={d.name}>
            <span className="mono">{d.ref}</span> {d.name}
          </span>
          <button className="icon-btn" title="Done (Esc)" aria-label="Done with this device" onClick={() => hanging.setDevice(null)}>
            <Icon name="close" size="sm" />
          </button>
        </h3>
        <Field label="Wall">
          <Select value={wall.side} aria-label={`Wall for ${d.ref}`} onChange={(e) => hanging.toWall(e.target.value as WallSide)}>
            {WALL_SIDES.map((w) => (
              <option key={w.id} value={w.id}>
                {w.label}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Height">
          <LengthField
            value={d.height === "set" ? d.heightMm : undefined}
            placeholder={d.height === "usual" ? `${formatLength(d.heightMm, unit)} usual` : "Not set"}
            title="From the finished floor to the device's center"
            onCommit={(heightAffMm) => hanging.move({ heightAffMm })}
          />
        </Field>
        <Field label="From left">
          <LengthField
            value={d.xSet ? d.xMm : undefined}
            placeholder="Not set"
            zero
            title={`From the left corner of the ${wall.label.toLowerCase()} to the device's center, as you face the wall`}
            onCommit={(alongWallMm) => alongWallMm !== undefined && hanging.move({ alongWallMm })}
          />
        </Field>
        <p className="faint">It moves on the floor plan too. Hold Shift to drag in one direction only.</p>
      </div>
    </UnitProvider>
  );
}
