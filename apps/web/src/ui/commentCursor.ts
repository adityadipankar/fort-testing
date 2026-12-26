import { palette } from "@signal/tokens";

/** The Comment tool's cursor, like Figma's: a speech bubble whose square corner (bottom left) is the point that drops the pin. */
export const COMMENT_CURSOR = `url("data:image/svg+xml,${encodeURIComponent(
  `<svg xmlns='http://www.w3.org/2000/svg' width='24' height='24' viewBox='0 0 24 24'><path d='M3 21V12a9 9 0 1 1 9 9Z' fill='${palette.neutral[0]}' stroke='${palette.neutral[950]}' stroke-width='1.5' stroke-linejoin='round'/></svg>`,
)}") 3 21, crosshair`;
