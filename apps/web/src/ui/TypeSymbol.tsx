import { getObjectType, type DeviceObject } from "@signal/core";
import { size } from "@signal/tokens";
import { clampObjectStroke } from "./objectStroke";
import { techContext } from "./TechIcon";

/** The symbol's outline in its 28 px frame (Figma's 1.75). */
const SYMBOL_STROKE = 1.75;

/**
 * The type symbol in an object card's header: the technical object marker
 * with its two-letter code (Figma "TObj24/…", 7874:2240). The outline says
 * where the object is mounted, as on the survey plan: a circle with a wall
 * tick for walls, a plain circle for ceilings and a square for floors.
 * Geometry is the Figma marker's, on its 28px frame.
 */
export function TypeSymbol({ object, px = size["map-symbol"], zoom }: { object: Pick<DeviceObject, "objectType" | "mount">; px?: number; zoom?: number }) {
  // On the flowmap (`zoom` given) the outline follows the sketch's rule: it scales with the zoom, kept within 1–3 px on screen.
  const unit = px / 28;
  const sw = zoom ? clampObjectStroke(SYMBOL_STROKE * unit * zoom) / (unit * zoom) : SYMBOL_STROKE;
  const type = getObjectType(object.objectType);
  const code = (type?.refPrefix ?? "EQ").slice(0, 2);
  const where = techContext(object.mount ?? type?.defaultMount ?? "wall");
  // The wall marker's circle sits left of centre to make room for the tick.
  const cx = where === "wall" ? 11.67 : 14;
  return (
    <svg className="type-symbol" width={px} height={px} viewBox="0 0 28 28" aria-hidden>
      {where === "floor" ? (
        <rect className="shape" x={4.375} y={4.375} width={19.25} height={19.25} style={{ strokeWidth: sw }} />
      ) : (
        <circle className="shape" cx={cx} cy={14} r={9.625} style={{ strokeWidth: sw }} />
      )}
      {where === "wall" && (
        <g className="tick">
          <rect x={21.58} y={13.71 - sw / 2} width={25.08 - 21.58 + sw / 2} height={sw} />
          <rect x={25.95 - sw / 2} y={7} width={sw} height={14} />
        </g>
      )}
      <text className="code" x={cx} y={14.4} textAnchor="middle" dominantBaseline="central">
        {code}
      </text>
    </svg>
  );
}
