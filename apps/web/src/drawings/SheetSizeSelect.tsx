import { SHEET_SIZES, SHEET_SIZE_IDS, type SheetSize } from "@signal/core";
import { Select } from "../ui/Select";

/** Metric sizes say their millimeters; the others carry their inches in the name. */
const text = (p: SheetSize) => {
  const { label, widthMm, heightMm } = SHEET_SIZES[p];
  return label.includes("in)") ? label : `${label} · ${widthMm} × ${heightMm} mm`;
};

export function SheetSizeSelect({ value, disabled, label, onChange }: { value: SheetSize; disabled?: boolean; label: string; onChange: (p: SheetSize) => void }) {
  return (
    <Select value={value} disabled={disabled} aria-label={label} onChange={(e) => onChange(e.target.value as SheetSize)}>
      {SHEET_SIZE_IDS.map((p) => (
        <option key={p} value={p}>
          {text(p)}
        </option>
      ))}
    </Select>
  );
}
