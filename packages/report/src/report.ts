import { fadeSteps, fontWeight } from "@signal/tokens";
import { REPORT_FONT_WOFF2 } from "./font";

// Shared print helpers for the survey report, proposals and invoices.

/**
 * WebKit prints on iOS by laying the page out 1.25 times as wide as the paper
 * and shrinking it to fit, so 1px comes out as 0.8pt.
 */
const IOS_PRINT_SHRINK = 1.25;

/** Rewrites mm and pt to the px that come out at that size from iOS's print renderer. */
export function toPoints(css: string): string {
  return css.replace(/(-?\d*\.?\d+)(mm|pt)\b/g, (_, n: string, u: string) => {
    const pt = u === "mm" ? (Number(n) * 72) / 25.4 : Number(n);
    const px = pt * IOS_PRINT_SHRINK;
    return `${Number(px.toFixed(2))}px`;
  });
}

/**
 * A see-through gradient as flat layers (tokens' fadeSteps): iOS prints the gradient as solid colour,
 * but keeps flat see-through fills.
 */
export const fadeLayers = (gradient: string) =>
  fadeSteps(gradient)
    .map((s) => `<i style="position:absolute;left:0;right:0;${s.edge}:0;height:${s.height}%;background:${s.color}"></i>`)
    .join("");

/** The cover's shade is drawn in fadeLayers instead of its gradient. */
export const IOS_SHADE_CSS = `.cover-full .shade, .cover-full.cover-sketch .shade { background: none; }`;

/** Page size: A4 landscape, in millimetres and in PDF points (for expo-print). */
export const REPORT_PAGE = { widthMm: 297, heightMm: 210, widthPt: 842, heightPt: 595 } as const;

/** Each page in whole px, just inside the paper: a fraction over would spill onto an extra, blank page. */
export function iosPageCss(widthMm: number, heightMm: number): string {
  // The phone prints on paper of whole points.
  const px = (mm: number) => Math.floor(Math.round((mm * 72) / 25.4) * IOS_PRINT_SHRINK);
  return `.page { width: ${px(widthMm)}px; height: ${px(heightMm)}px; }`;
}

// Editorial look (Aditya's reference deck, 2026-12-18; white since 2026-12-22): white paper,
// deep navy ink, grey body copy, hairline rules, large uppercase headings.
export const FONT_FACE = `@font-face { font-family: "Report Sans"; src: url(data:font/woff2;base64,${REPORT_FONT_WOFF2}) format("woff2"); font-weight: ${fontWeight.light} ${fontWeight.heavy}; font-style: normal; }`;

export function formatDate(iso: string | undefined, locale: string): { date: string; time: string; year: string } {
  if (!iso) return { date: "—", time: "", year: String(new Date().getFullYear()) };
  const d = new Date(iso);
  return {
    date: d.toLocaleDateString(locale, { day: "numeric", month: "short", year: "numeric" }),
    time: d.toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit" }),
    year: String(d.getFullYear()),
  };
}

/**
 * Split rows into pages by estimated height (mm). The first page has less room
 * because it carries the section heading.
 */
export function paginate<T>(rows: T[], height: (r: T) => number, first: number, rest: number): T[][] {
  const out: T[][] = [];
  let cur: T[] = [];
  let used = 0;
  for (const r of rows) {
    const h = height(r);
    const room = out.length === 0 ? first : rest;
    if (cur.length && used + h > room) {
      out.push(cur);
      cur = [];
      used = 0;
    }
    cur.push(r);
    used += h;
  }
  if (cur.length || out.length === 0) out.push(cur);
  return out;
}
