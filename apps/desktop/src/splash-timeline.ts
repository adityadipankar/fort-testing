/**
 * The loading screen's timeline, the same as Rigg Survey's splash
 * (apps/mobile/src/components/Splash.tsx): dots arrive row by row, four guide
 * lines are ruled, the R is traced along them and filled, the guides and dots
 * go and the wordmark appears. Every beat is a step of the motion ramp.
 */
import { motion as ramp, opacity, size, space } from "../../../packages/tokens/src/index";

const ms = (v: string) => (v.endsWith("ms") ? parseFloat(v) : parseFloat(v) * 1000);
export const motion = Object.fromEntries(Object.entries(ramp).map(([k, v]) => [k, ms(v)])) as { [K in keyof typeof ramp]: number };
const m = motion;

export type Beat = readonly [number, number];
export const BEAT = {
  rows: [0, m.spin],
  guides: [m.spin - m.normal, m.spin + m.normal * 2],
  trace: [m.spin + m.slow * 2 + m.normal, m.spin + m.slow * 2 + m.normal + m.draw],
  guidesOut: [m.spin + m.slow * 2 + m.normal + m.draw, m.spin + m.slow * 3 + m.normal + m.draw],
  fill: [m.spin + m.slow * 2 + m.normal + m.draw, m.spin * 2 + m.slow * 2 + m.normal + m.draw],
  gridOut: [m.spin + m.slow * 3 + m.normal + m.draw, m.spin * 2 + m.slow * 3 + m.normal + m.draw],
  word: [m.spin * 2 + m.slow * 2 + m.normal + m.draw, m.spin * 3 + m.slow * 2 + m.normal + m.draw],
} as const satisfies Record<string, Beat>;
export const TOTAL = BEAT.word[1];
/** The mark and wordmark stay a moment before the app fades in (about 4.5 s in all). */
export const HOLD = m.slow;
/** A small spinner appears only if the app is still loading this long after. */
export const LOADER_AFTER_MS = TOTAL + HOLD + 600;

/** The mark's size, its 24-unit box, and where the R starts in those units. */
export const MARK = 144;
export const UNIT = MARK / 24;
export const EDGE = 3;
/** The R's full height (and the bar's full length), in the mark's units: 3 to 21. */
export const SPAN = 21 - EDGE;
/**
 * Grid pitch: a third of the R's height, close to its stem width, with a dot on
 * the R's top-left corner, so the R's top, bottom, left and right edges all run
 * along lines of dots.
 */
export const PITCH = (SPAN / 3) * UNIT;
const OUTER_R = 12.2842 - 3;
const INNER_R = 12.2842 - 9.44141;
export const OUTLINE = `M3 21 V12.2842 A${OUTER_R} ${OUTER_R} 0 0 1 12.2842 3 H21 V9.44141 H12.2842 A${INNER_R} ${INNER_R} 0 0 0 9.44141 12.2842 V21 Z`;
export const OUTLINE_LEN = 4 * (21 - 12.2842) + 2 * (9.44141 - 3) + (Math.PI / 2) * (OUTER_R + INNER_R);

/** The wordmark: a little wider than the mark, one gap below it. */
export const WORD_W = MARK * 1.4;
export const WORD_GAP = space[7];
export const WORD_RISE = space[3];
export const DOT_R = size["status-dot"] / 4; // as on mobile
export { opacity };
