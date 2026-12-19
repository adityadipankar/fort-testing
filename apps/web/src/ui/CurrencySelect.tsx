import { CURRENCIES } from "@signal/core";
import { Select } from "./Select";

/**
 * A currency picker: the common ones by name, plus whatever code is already
 * set. `inline` sizes it to the code (next to a price).
 */
export function CurrencySelect({
  value,
  onChange,
  disabled,
  inline,
  label = "Currency",
  extra,
}: {
  value: string;
  onChange: (code: string) => void;
  disabled?: boolean;
  inline?: boolean;
  label?: string;
  /** A first option such as "Team currency (USD)", with value "". */
  extra?: string;
}) {
  const known = CURRENCIES.some((c) => c.code === value) || value === "";
  return (
    <Select inline={inline} className={inline ? "mono" : ""} value={value} disabled={disabled} aria-label={label} onChange={(e) => onChange(e.target.value)}>
      {extra !== undefined && <option value="">{extra}</option>}
      {!known && <option value={value}>{value}</option>}
      {CURRENCIES.map((c) => (
        <option key={c.code} value={c.code}>
          {inline ? c.code : `${c.code} · ${c.name}`}
        </option>
      ))}
    </Select>
  );
}
