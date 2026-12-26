import { formatSize, parseSize, SIZE_LABEL, type SizeField } from "@signal/core";
import { TextField } from "../editor/PropertiesPanel";
import { useLengthUnit } from "../survey/unit";

/** One part of a product's real size, as data sheets give it: decimal inches or millimeters. Emptied, it is unset. */
export function SizeInput({ field, value, ...rest }: Omit<Parameters<typeof LengthInput>[0], "label" | "short"> & { field: SizeField }) {
  return <LengthInput label={SIZE_LABEL[field]} short={SIZE_LABEL[field][0]!} value={value} {...rest} />;
}

/** How far apart a product's mounting holes are, across and down, center to center. */
export function HolesInput({ across, down, disabled, onChange }: { across: number | undefined; down: number | undefined; disabled?: boolean; onChange: (patch: { holesWidthMm?: number; holesHeightMm?: number }) => void }) {
  return (
    <div className="size-fields">
      <LengthInput label="Across, center to center" short="W" value={across} disabled={disabled} onCommit={(holesWidthMm) => onChange({ holesWidthMm })} />
      <LengthInput label="Down, center to center" short="H" value={down} disabled={disabled} onCommit={(holesHeightMm) => onChange({ holesHeightMm })} />
    </div>
  );
}

function LengthInput({ label, short, value, placeholder, disabled, onCommit }: { label: string; short: string; value: number | undefined; placeholder?: string; disabled?: boolean; onCommit: (mm: number | undefined) => void }) {
  const unit = useLengthUnit();
  return (
    <label className="size-field" title={label}>
      <span className="faint">{short}</span>
      <TextField
        mono
        value={value ? formatSize(value, unit) : ""}
        placeholder={placeholder ?? "–"}
        title={label}
        disabled={disabled}
        onCommit={(text) => {
          if (!text.trim()) return onCommit(undefined);
          const mm = parseSize(text, unit);
          if (mm !== null) onCommit(mm);
        }}
      />
    </label>
  );
}
