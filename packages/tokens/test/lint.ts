/**
 * The ramp guard: finds values that don't come from the design tokens.
 *
 * Each function returns one line per problem ("file:line what"), so a test can
 * expect an empty list and the failure message reads as a to-do list.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { breakpoint, fontWeight, opacity, radius, size, space, textStyle } from "../src";

export const ROOT = join(__dirname, "../../..");

/** Every file under `dir` (relative to the repo root) whose name passes `keep`. */
export function filesIn(dir: string, keep: (f: string) => boolean): string[] {
  const walk = (d: string): string[] =>
    readdirSync(d).flatMap((name) => {
      if (name === "node_modules" || name.startsWith(".")) return [];
      const p = join(d, name);
      return statSync(p).isDirectory() ? walk(p) : keep(p) ? [p] : [];
    });
  return walk(join(ROOT, dir));
}

export const rel = (f: string) => relative(ROOT, f);
const lineOf = (src: string, index: number) => src.slice(0, index).split("\n").length;

/**
 * A line is exempt when it, or the line above it, says `ramp-exempt: <reason>`
 * (for example third-party brand colours, or an SVG drawing viewport).
 */
const EXEMPT = "ramp-exempt:";
const exempt = (src: string, line: number) => {
  const lines = src.split("\n");
  return [lines[line - 1], lines[line - 2]].some((l) => l?.includes(EXEMPT));
};

export const RAW_COLOUR = /(?<![&\w])#[0-9a-fA-F]{3,8}\b|\b(rgba?|hsla?|oklch|lab|lch)\(/;

/** Hairlines: borders, outlines, strokes and 1-3px nudges may stay literal. */
const HAIRLINE_MAX = 3;

// ------------------------------------------------------------------- CSS

/**
 * Lints a stylesheet. After `var(--token)` references are taken out, a
 * declaration may not contain a colour, a length over 3px, an em/rem/ch
 * length, a duration, a numeric weight or family, an opacity or z-index other
 * than 0/1, or a line height other than 1. Media queries must use a
 * `breakpoint` token. @font-face blocks are skipped (they describe font files).
 */
export function lintCss(file: string, source: string): string[] {
  const out: string[] = [];
  // Blank comments and @font-face blocks but keep their newlines, so line numbers hold.
  const blank = (s: string) => s.replace(/[^\n]/g, " ");
  const css = source.replace(/\/\*[\s\S]*?\*\//g, blank).replace(/@font-face\s*\{[^}]*\}/g, blank);
  const bp = new Set(Object.values(breakpoint).map(String));
  for (const m of css.matchAll(/@media[^{]*\((?:max|min)-width:\s*(\d+)px\)/g)) {
    if (!bp.has(m[1]!)) out.push(`${rel(file)}:${lineOf(css, m.index!)} @media ${m[1]}px is not a breakpoint token`);
  }
  for (const m of css.matchAll(/([a-z-]+)\s*:\s*([^;{}]+?)\s*(?:!important\s*)?(?=;|\})/g)) {
    const prop = m[1]!;
    const value = m[2]!.trim();
    const rest = value.replace(/var\(--[\w-]+(,[^)]*)?\)/g, "");
    const why = cssProblem(prop, value, rest);
    if (why) out.push(`${rel(file)}:${lineOf(css, m.index!)} ${prop}: ${value} (${why})`);
  }
  return out;
}

function cssProblem(prop: string, value: string, rest: string): string | null {
  if (RAW_COLOUR.test(rest)) return "raw colour";
  // A stylesheet's own custom properties: only colours and lengths are checked (their uses are checked where they land).
  if (prop.startsWith("--")) return lengthProblem(rest);
  if (prop === "font-weight") return /^var\(--weight-|^inherit$/.test(value) ? null : "weight not from --weight-*";
  if (prop === "font-family") return /^var\(--font-|^inherit$/.test(value) ? null : "family not from --font-*";
  if (prop === "opacity") return /^(0|1|var\(--opacity-[\w-]+\))$/.test(value) ? null : "opacity not from --opacity-*";
  if (prop === "z-index") return /^(0|auto|var\(--layer-[\w-]+\))$/.test(value) ? null : "z-index not from --layer-*";
  if (prop === "line-height" && /^\d/.test(rest.trim()) && !/^(1|0)$/.test(rest.trim())) return "line height not from a text style";
  if (/^(transition|animation)/.test(prop) && /(^|[\s,(])(?!0m?s\b)\d*\.?\d+m?s\b/.test(rest)) return "duration not from --motion-*";
  return lengthProblem(rest);
}

function lengthProblem(rest: string): string | null {
  for (const n of rest.matchAll(/(-?\d*\.?\d+)(px|em|rem|ch)\b/g)) {
    if (n[2] === "px" && Math.abs(Number(n[1])) <= HAIRLINE_MAX) continue;
    return `${n[1]}${n[2]} is off the ramps`;
  }
  return null;
}

// ------------------------------------------------------- TSX (web, site)

/** Raw colours anywhere in a component file. */
export function lintColours(file: string, source: string): string[] {
  return source
    .split("\n")
    .map((line, i) => ({ line, i }))
    .filter(({ line, i }) => RAW_COLOUR.test(line.replace(/\/\/.*$/, "")) && !exempt(source, i + 1))
    .map(({ line, i }) => `${rel(file)}:${i + 1} ${line.trim()} (raw colour)`);
}

// ----------------------------------------------------- React Native styles

const ramp = {
  space: new Set<number>(Object.values(space)),
  radius: new Set<number>(Object.values(radius).filter((r) => r < 9999)),
  size: new Set<number>([...Object.values(space), ...Object.values(size)]),
  fontSize: new Set<number>(Object.values(textStyle).map((t) => t.size)),
  lineHeight: new Set<number>(Object.values(textStyle).map((t) => t.lineHeight)),
  opacity: new Set<number>([0, 1, ...Object.values(opacity)]),
  weight: new Set<string>(Object.values(fontWeight).map(String)),
};

const RN_KEYS: [RegExp, keyof typeof ramp | "token-only", string][] = [
  [/^(padding|margin)(Top|Bottom|Left|Right|Horizontal|Vertical|Start|End)?$|^(gap|rowGap|columnGap|top|left|right|bottom)$/, "space", "spacing"],
  [/^border(Top|Bottom)?(Left|Right)?Radius$/, "radius", "radius"],
  [/^(width|height|minWidth|minHeight|maxWidth|maxHeight)$/, "size", "size"],
  [/^fontSize$/, "fontSize", "font size"],
  [/^lineHeight$/, "lineHeight", "line height"],
  [/^opacity$/, "opacity", "opacity"],
  [/^fontWeight$/, "weight", "font weight"],
  [/^letterSpacing$/, "token-only", "letter spacing"],
];

/**
 * Lints React Native style literals (`key: 12` in StyleSheets and style
 * props). Type, weight, tracking and opacity must name a token (theme.ts:
 * `type.body`, `weight.semibold`, `opacity.disabled`); spacing, sizes and
 * radii must too (`space[4]`, `size["m-cta"]`, `radius.lg`), except 0 and
 * 1-3pt hairlines. Computed values are not checked.
 */
export function lintRnStyles(file: string, source: string): string[] {
  const out: string[] = [];
  for (const m of source.matchAll(/\b([a-zA-Z]+)\s*:\s*(-?\d*\.?\d+|"\d+")(?=\s*[,}\n])/g)) {
    const key = m[1]!;
    const rule = RN_KEYS.find(([re]) => re.test(key));
    if (!rule) continue;
    const line = lineOf(source, m.index!);
    if (exempt(source, line)) continue;
    const [, kind, label] = rule;
    const n = Math.abs(Number(m[2]!.replace(/"/g, "")));
    const ok = kind === "opacity" ? n === 0 || n === 1 : kind === "space" || kind === "size" || kind === "radius" ? n <= HAIRLINE_MAX : n === 0;
    if (!ok) out.push(`${rel(file)}:${line} ${key}: ${m[2]} (${label} must name a token)`);
  }
  return out;
}

// ------------------------------------------------------ print (PDF) CSS

/**
 * Lints the CSS that packages/report writes into template strings. Type,
 * line height, tracking, weight and spacing must interpolate a token
 * (`${print.type.body}pt`, `${print.space[5]}mm`); only 0 and a line height
 * of 1 may be literal. Page geometry (positions, widths, the grid) isn't
 * checked: the PDFs lay out on a fixed A4 grid.
 */
export function lintPrintCss(file: string, source: string): string[] {
  const out: string[] = [];
  const re = /(?<![\w-])(font-size|line-height|letter-spacing|font-weight|padding(?:-[a-z]+)?|margin(?:-[a-z]+)?|gap|row-gap|column-gap)\s*:\s*((?:\$\{[^}]*\}|[^;"}{$])+)/g;
  for (const m of source.matchAll(re)) {
    const line = lineOf(source, m.index!);
    if (exempt(source, line)) continue;
    const rest = m[2]!.replace(/\$\{[^}]*\}(mm|pt|px)?/g, "").trim();
    if (m[1] === "line-height" && rest === "1") continue;
    if (/\d/.test(rest.replace(/(^|\s)0(?=\s|$)/g, ""))) out.push(`${rel(file)}:${line} ${m[1]}: ${m[2]!.trim()} (not from the print ramp)`);
  }
  return out;
}
