import { lengthFieldValue, parseLength } from "@signal/core";
import { TextField } from "../editor/PropertiesPanel";
import { useLengthUnit } from "../survey/unit";

/** A length, typed in any unit and read in the sketch's. Emptied, it is unset; something that isn't a length changes nothing. */
export function LengthField({ value, onCommit, zero = false, ...rest }: { value: number | null | undefined; onCommit: (mm: number | undefined) => void; /** Whether 0 is a length here. */ zero?: boolean; placeholder?: string; title?: string; disabled?: boolean }) {
  const unit = useLengthUnit();
  return (
    <TextField
      {...rest}
      mono
      value={value == null ? "" : lengthFieldValue(value, unit)}
      onCommit={(text) => {
        if (!text.trim()) return onCommit(undefined);
        const mm = parseLength(text, unit);
        if (mm !== null && (zero ? mm >= 0 : mm > 0)) onCommit(Math.round(mm));
      }}
    />
  );
}
