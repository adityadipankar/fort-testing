import { useState } from "react";
import { designLookup, deviceIcon, formatLength, setCeilingHeight, setWallLength, type LengthUnit, type RoomDesign } from "@signal/core";
import { Field } from "../editor/PropertiesPanel";
import { UnitProvider } from "../survey/unit";
import { ContextMenu } from "../ui/ContextMenu";
import { DeviceIcon } from "../ui/DeviceIcon";
import { Icon } from "../ui/Icon";
import { LengthField } from "../ui/LengthField";
import { Select } from "../ui/Select";
import type { useWallPlacing } from "./useWallPlacing";
import { WallDevice } from "./WallDevice";

type Hanging = ReturnType<typeof useWallPlacing>;

/** A room's elevation sheets' settings: the device picked on them, what is still to go on a wall, and how big the walls are. */
export function WallSheets({ part, unit, hanging, onChange }: { part: string; unit: LengthUnit; hanging: Hanging; onChange: (optionId: string, next: RoomDesign) => void }) {
  const now = hanging.partOf(part);
  if (!now) return null;
  const { design, walls, unplaced, choices } = now;
  const lookup = designLookup(design);
  const change = (next: RoomDesign) => onChange(now.part.optionId, next);
  return (
    <UnitProvider value={unit}>
      {walls.length > 0 && <WallDevice part={part} unit={unit} hanging={hanging} />}
      {unplaced.length > 0 && (
        <div className="section">
          <h3>To place</h3>
          <p className="faint">{walls.length ? "Drag a device onto a wall's sheet, or pick its wall." : "Pick each device's wall, and that wall gets its sheet."}</p>
          <div className="dp-place-list">
            {unplaced.map((o) => {
              const icon = deviceIcon(o.productId ? lookup(o.productId) : undefined, o.objectType);
              return (
                <div key={o.id} className="dp-hang">
                  <button type="button" className="dp-place" title={o.name} {...hanging.fromList(part, { id: o.id, ref: o.ref, icon })}>
                    <DeviceIcon kind={icon} size="md" />
                    <span className="mono">{o.ref}</span>
                    <span className="grow ellipsis">{o.name}</span>
                    {o.bomQuantity > 1 && <span className="faint">×{o.bomQuantity}</span>}
                  </button>
                  <Select value="" aria-label={`Wall for ${o.ref}`} onChange={(e) => e.target.value && hanging.putOn(part, o.id, e.target.value)}>
                    <option value="">Wall</option>
                    {choices.map((w) => (
                      <option key={w.key} value={w.key}>
                        {w.label}
                      </option>
                    ))}
                  </Select>
                </div>
              );
            })}
          </div>
        </div>
      )}
      <div className="section">
        <h3>Wall sizes</h3>
        {walls.map((w) =>
          w.on && !w.on.whole ? (
            <Field key={w.key} label={w.label}>
              <output title="Measured on the floor plan. Change the room there to change it.">{formatLength(w.lengthMm, unit)}</output>
            </Field>
          ) : (
            <Field key={w.key} label={w.label}>
              <LengthField
                value={design.sketch.wallLengthsMm?.[w.side] && w.lengthMm}
                placeholder={w.length === "none" ? "Not set" : formatLength(w.lengthMm, unit)}
                title={w.length === "opposite" ? "Taken from the wall across. Type this wall's own length to change it." : `How long the wall is. Left empty, it is measured from the ${w.on ? "floor plan" : "sketch"}.`}
                onCommit={(mm) => change(setWallLength(design, w.side, mm && mm / (w.on?.per ?? 1)))}
              />
            </Field>
          ),
        )}
        <Field label="Ceiling">
          <LengthField value={design.sketch.ceilingHeightMm} placeholder="Not set" title="Finished floor to ceiling, for the whole room" onCommit={(mm) => change(setCeilingHeight(design, mm))} />
        </Field>
      </div>
    </UnitProvider>
  );
}

/** The room's walls as files of their own. */
export function ExportElevations({ onExport }: { onExport: (format: "pdf" | "dxf") => void }) {
  const [at, setAt] = useState<{ x: number; y: number } | null>(null);
  return (
    <>
      <button
        className="btn"
        aria-haspopup="menu"
        aria-expanded={!!at}
        onClick={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          setAt({ x: r.left, y: r.bottom });
        }}
      >
        <Icon name="download" size="sm" /> Export elevations
      </button>
      {at && (
        <ContextMenu
          at={at}
          label="Export elevations"
          items={[
            { label: "PDF, these sheets only", onSelect: () => onExport("pdf") },
            { label: "DXF for CAD, at full size", onSelect: () => onExport("dxf") },
          ]}
          onClose={() => setAt(null)}
        />
      )}
    </>
  );
}
