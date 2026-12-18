import { useId } from "react";
import { Icon } from "./Icon";

/**
 * The connection-state vocabulary (Figma "Connection Glyph", 8290:4701).
 * - made: a success-green disc with an arrow; `in` points left (signal comes
 *   in), `out` points right. Used in link rows (layers tree, connection lists).
 * - open: a soft grey dot with a fading stub: a port with nothing attached.
 * The compact 8px dot of card columns is the `.dot` in the canvas.
 */
export function ConnectionGlyph({ state, direction = "in" }: { state: "made" | "open"; direction?: "in" | "out" | "down" }) {
  const id = `stub${useId().replace(/:/g, "")}`;
  if (state === "open")
    return (
      <svg className="glyph-open" width={18} height={10} viewBox="0 0 18 10" aria-hidden>
        <defs>
          <linearGradient id={id} x1={0} x2={8.2} y1={5} y2={5} gradientUnits="userSpaceOnUse">
            <stop className="fade" offset={0} />
            <stop className="full" offset={0.37} />
          </linearGradient>
        </defs>
        <rect x={0} y={4.375} width={8.2} height={1.25} fill={`url(#${id})`} />
        <circle className="soft" cx={13} cy={5} r={5} />
      </svg>
    );
  return (
    <span className="glyph-made" aria-hidden>
      <Icon name={direction === "out" ? "arrowRight" : direction === "down" ? "arrowDown" : "arrowLeft"} size="3xs" weight="bold" />
    </span>
  );
}
