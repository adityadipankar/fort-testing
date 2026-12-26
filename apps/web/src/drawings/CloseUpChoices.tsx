import { chooseCloseUp, closeUpItems, designLookup, type CloseUpChoice, type PackagePart, type RoomDesign } from "@signal/core";
import { DeviceIcon } from "../ui/DeviceIcon";

/** Which of a room's items have a close-up, after its wall elevations. Displays, projection screens and racks do until someone turns theirs off. */
export function CloseUpChoices({ part, design, onChange }: { part: PackagePart; design: RoomDesign | undefined; onChange: (choice: CloseUpChoice | undefined) => void }) {
  const items = design ? closeUpItems(design, designLookup(design), part.closeUps) : [];
  if (!items.length) return null;
  return (
    <div className="section">
      <h3>Close-ups</h3>
      <p className="faint">The front, the side and the mounting details of each item you pick. Identical items at the same height share a sheet.</p>
      <div className="dp-place-list">
        {items.map((i) => (
          <label key={i.id} className="check-label" title={i.name}>
            <input type="checkbox" checked={i.on} onChange={(e) => onChange(chooseCloseUp(part.closeUps, i, e.target.checked))} />
            <DeviceIcon kind={i.icon} size="md" />
            <span className="mono">{i.ref}</span>
            <span className="grow ellipsis">{i.name}</span>
          </label>
        ))}
      </div>
    </div>
  );
}
