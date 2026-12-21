/**
 * Technical objects' outline in screen px, shared by the web sketch's markers,
 * the flowmap's card symbols and Rigg Survey's sketch: it follows the zoom but
 * stays between 1 and 3 px, so it never turns hairline zoomed out or heavy
 * zoomed in.
 */
export const OBJECT_STROKE_MIN = 1;
export const OBJECT_STROKE_MAX = 3;
export const clampObjectStroke = (px: number) => Math.min(OBJECT_STROKE_MAX, Math.max(OBJECT_STROKE_MIN, px));
