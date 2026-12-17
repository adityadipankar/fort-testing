import type { SelectHTMLAttributes } from "react";
import { Icon } from "./Icon";

/**
 * A native select with the browser's arrow replaced by the Phosphor caret, so
 * every dropdown has the same padding and the arrow sits one inset from the
 * right edge. `inline` sizes it to its text (the option picker in the header).
 */
export function Select({ inline, className = "", ...rest }: SelectHTMLAttributes<HTMLSelectElement> & { inline?: boolean }) {
  return (
    <span className={`select-wrap ${inline ? "inline" : ""}`}>
      <select {...rest} className={`select ${inline ? "inline" : ""} ${className}`.trim()} />
      <span className="select-caret">
        <Icon name="chevron" size="xs" />
      </span>
    </span>
  );
}
