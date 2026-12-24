import type { TeamSettings } from "@signal/client";
import { DEFAULT_SHEET_SIZE, type SheetSize } from "@signal/core";
import { api } from "../api";
import { SheetSizeSelect } from "./SheetSizeSelect";

/** Team › the sheet size new drawing packages start with. Packages already made keep theirs. */
export function DrawingSheetBlock({ settings, canEdit, run }: { settings?: TeamSettings; canEdit: boolean; run: (f: () => Promise<unknown>) => Promise<void> }) {
  return (
    <div className="card-block">
      <h3>Drawing packages</h3>
      <p className="muted text-caption">New drawing packages start on this sheet size, and each one can change its own.</p>
      <SheetSizeSelect
        value={settings?.drawingPaper ?? DEFAULT_SHEET_SIZE}
        disabled={!canEdit}
        label="Sheet size for new drawing packages"
        onChange={(paper: SheetSize) => void run(() => api.updateTeamSettings({ drawingPaper: paper === DEFAULT_SHEET_SIZE ? null : paper }))}
      />
    </div>
  );
}
