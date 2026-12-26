import type { PackageContent, PackagePart } from "@signal/core";
import { bestCorner, coverNeeds, coverViewsOf, roomViewInput, VIEW_CORNERS } from "@signal/report";
import { useMemo } from "react";
import { Field } from "../editor/PropertiesPanel";
import { Select } from "../ui/Select";

/** The corner a room's 3D view is seen from, a quarter turn at a time. Until one is picked it is the one that shows the most devices. */
export function CornerChoice({ part, content, onChange }: { part: PackagePart; content: PackageContent; onChange: (corner: number | undefined) => void }) {
  const best = useMemo(() => {
    const input = roomViewInput(content, part.optionId);
    return input && bestCorner(input);
  }, [content, part.optionId]);
  if (best === null) return null;
  const now = part.corner ?? best;
  const turn = (by: number) => onChange((now + by + VIEW_CORNERS.length) % VIEW_CORNERS.length);
  return (
    <div className="section">
      <h3>Seen from</h3>
      <p className="faint">{part.corner === undefined ? "The corner that shows the most devices. Turn the view to see the room from another one." : "The corner you picked."} Move devices on the floor plan or the elevations.</p>
      <div className="btn-row">
        <button className="btn" onClick={() => turn(-1)}>
          Turn left
        </button>
        <button className="btn" onClick={() => turn(1)}>
          Turn right
        </button>
        {part.corner !== undefined && (
          <button className="btn" onClick={() => onChange(undefined)}>
            Best corner
          </button>
        )}
      </div>
    </div>
  );
}

const NONE = "none";

/** Which room is on the cover in 3D. Until one can be, the room whose next step the cover asks for. */
export function CoverPicture({ content, nameOf, onChange }: { content: PackageContent; nameOf: (optionId: string) => string; onChange: (coverView: string | null) => void }) {
  const next = coverNeeds(content);
  const can = next ? [next.optionId] : coverViewsOf(content);
  if (!can.length) return null;
  const { coverView } = content.doc;
  return (
    <Field label="Cover picture">
      <Select value={coverView === null ? NONE : (can.find((o) => o === coverView) ?? can[0])} aria-label="Cover picture" onChange={(e) => onChange(e.target.value === NONE ? null : e.target.value)}>
        {can.map((o) => (
          <option key={o} value={o}>
            {nameOf(o)}
          </option>
        ))}
        <option value={NONE}>None</option>
      </Select>
    </Field>
  );
}
