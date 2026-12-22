import { space } from "@signal/tokens";

/** The dash and gap of an area's outline in screen px, shared by the flowmap and the sketch so areas look alike in both. */
export const AREA_DASH = [space[2], space[1] * 1.25] as const;

/** An area's diagonal hatch in screen px: line spacing and line width, the same in the flowmap and the sketch. */
export const AREA_HATCH = { spacing: space[3], stroke: space[1] * 1.5, angleDeg: 45 } as const;

/** An area's outline width in screen px, in both canvases. */
export const AREA_STROKE = 1;

/**
 * Everything else an area shares between the sketch and the flowmap lives in
 * styles.css under "Areas, shared": outline colour (--border-strong, --border-canvas
 * on hover; a selected area is --border-canvas on the flowmap and, as in Rigg
 * Survey, --border-selected on the sketch), the faint fill and hatch opacity (--opacity-faint),
 * square corners, and the name label (caption-size caps, a 16 px area icon,
 * --bg-inverse, no fill).
 */
