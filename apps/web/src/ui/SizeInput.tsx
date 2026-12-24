import { formatSize, parseSize, SIZE_LABEL, type SizeField } from "@signal/core";
import { TextField } from "../editor/PropertiesPanel";
import { useLengthUnit } from "../survey/unit";

/** One part of a product's real size, as data sheets give it: decimal inches or millimeters. Emptied, it is unset. */
export function SizeInput({ field, value, placeholder, disabled, onCommit }: { field: SizeField; value: number | undefined; placeholder?: string; disabled?: boolean; onCommit: (mm: number | undefined) => void }) {
  const unit = useLengthUnit();
  return (
    <label className="size-field" title={SIZE_LABEL[field]}>
      <span className="faint">{SIZE_LABEL[field][0]}</span>
      <TextField
        mono
        value={value ? formatSize(value, unit) : ""}
        placeholder={placeholder ?? "–"}
        title={SIZE_LABEL[field]}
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
