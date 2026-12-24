import { parseSpecValue, type DeviceSpec, type SpecValue } from "@signal/core";
import { TextField } from "../editor/PropertiesPanel";
import { Select } from "../ui/Select";
import { toast } from "../ui/Toast";

/** A spec's value on a product or a device: typed, or one of its choices. */
export function SpecInput({ spec, value, disabled, onChange }: { spec: DeviceSpec; value: SpecValue | undefined; disabled?: boolean; onChange: (v: SpecValue | undefined) => void }) {
  if (spec.kind === "choice") {
    const options = spec.options ?? [];
    return (
      <Select value={value === undefined ? "" : String(value)} disabled={disabled} aria-label={spec.name} onChange={(e) => onChange(e.target.value || undefined)}>
        <option value="">Not set</option>
        {value !== undefined && !options.includes(String(value)) && <option>{value}</option>}
        {options.map((o) => (
          <option key={o}>{o}</option>
        ))}
      </Select>
    );
  }
  return (
    <TextField
      value={value === undefined ? "" : String(value)}
      type={spec.kind === "number" ? "number" : "text"}
      mono={spec.kind === "number"}
      disabled={disabled}
      placeholder="Not set"
      onCommit={(text) => {
        const v = parseSpecValue(spec, text);
        if (v === null) toast(`"${text}" can't be a ${spec.name.toLowerCase()}`);
        else onChange(v);
      }}
    />
  );
}
