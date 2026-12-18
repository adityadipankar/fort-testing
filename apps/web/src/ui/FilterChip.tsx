import { Icon } from "./Icon";

/**
 * Filter Chip (Figma 8278:19689): a pill with a caret that opens a list of
 * choices. A native select sits over the pill so the list is the system
 * one (keyboard and screen readers work); with a value chosen the chip
 * shows it and turns selected.
 */
export function FilterChip({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: { value: string; label: string }[];
  onChange: (v: string) => void;
}) {
  const current = options.find((o) => o.value === value);
  return (
    <label className={`filter-chip ${current ? "on" : ""}`}>
      <span className="ellipsis">{current?.label ?? label}</span>
      <Icon name="chevron" size="2xs" />
      <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">Any {label.toLowerCase()}</option>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
}
