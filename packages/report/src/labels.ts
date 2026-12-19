import { signalName, type CableRow } from "@signal/core";
import { fontWeight, palette, print } from "@signal/tokens";
import { REPORT_FONT_WOFF2 } from "./font";
import { esc } from "./svg";

/**
 * Printable cable label sheets: one label per cable end, laid out on the
 * common sheet-label stock so the PDF lines up with the labels when printed
 * at 100% (no "fit to page"). Black on white: it prints on label stock, not
 * on the report's paper colour.
 */

export interface LabelStock {
  id: string;
  name: string;
  /** Page in millimetres. */
  page: { w: number; h: number };
  cols: number;
  rows: number;
  /** One label, in millimetres. */
  label: { w: number; h: number };
  /** Top-left corner of the first label. */
  margin: { top: number; left: number };
  /** Distance between the left edges of neighbouring labels, and between top edges of rows. */
  pitch: { x: number; y: number };
}

/** Sheets people already have in the drawer. Sizes from the manufacturers' templates. */
export const LABEL_STOCKS: LabelStock[] = [
  {
    id: "l7651",
    name: "A4 · 65 per sheet · 38.1 × 21.2 mm (Avery L7651)",
    page: { w: 210, h: 297 },
    cols: 5,
    rows: 13,
    label: { w: 38.1, h: 21.2 },
    margin: { top: 10.7, left: 4.7 },
    pitch: { x: 40.6, y: 21.2 },
  },
  {
    id: "l7159",
    name: "A4 · 24 per sheet · 63.5 × 33.9 mm (Avery L7159)",
    page: { w: 210, h: 297 },
    cols: 3,
    rows: 8,
    label: { w: 63.5, h: 33.9 },
    margin: { top: 12.9, left: 6.5 },
    pitch: { x: 66, y: 33.9 },
  },
  {
    id: "5160",
    name: "Letter · 30 per sheet · 2⅝ × 1 in (Avery 5160)",
    page: { w: 215.9, h: 279.4 },
    cols: 3,
    rows: 10,
    label: { w: 66.675, h: 25.4 },
    margin: { top: 12.7, left: 4.7625 },
    pitch: { x: 69.85, y: 25.4 },
  },
];

export interface LabelSheetInput {
  cables: readonly CableRow[];
  stock?: LabelStock | string;
  /** Labels per cable: 2 = one for each end (default), 1 = one per cable. */
  perCable?: 1 | 2;
  /** Skip this many labels on the first sheet, to use up a part-used sheet. */
  skip?: number;
  /** Shown small on each label, e.g. the room code. */
  caption?: string;
}

export function labelStock(stock?: LabelStock | string): LabelStock {
  if (stock && typeof stock !== "string") return stock;
  return LABEL_STOCKS.find((s) => s.id === stock) ?? LABEL_STOCKS[0]!;
}

/** How many labels the sheet holds and how many pages a set of cables needs. */
export function labelSheetCount(input: LabelSheetInput): { labels: number; perPage: number; pages: number } {
  const s = labelStock(input.stock);
  const perPage = s.cols * s.rows;
  const labels = input.cables.length * (input.perCable ?? 2);
  const slots = labels + Math.max(0, Math.min(input.skip ?? 0, perPage - 1));
  return { labels, perPage, pages: labels ? Math.ceil(slots / perPage) : 0 };
}

const endText = (e: CableRow["from"]) => `${e.ref}${e.port ? ` ${e.port}` : ""}`;

function labelHtml(c: CableRow, end: "a" | "b" | null, caption: string): string {
  // Each end's label puts its own device first: read at the device, it says where the cable goes.
  const [near, far] = end === "b" ? [c.to, c.from] : [c.from, c.to];
  const route = `${esc(endText(near))} <span class="arrow">→</span> ${esc(endText(far))}`;
  const meta = [signalName(c.signal), c.lengthM ? `${c.lengthM} m` : "", caption].filter(Boolean).map(esc).join(" · ");
  return `<div class="label"><div class="id">${esc(c.id)}</div><div class="route">${route}</div>${meta ? `<div class="meta">${meta}</div>` : ""}</div>`;
}

/** The label sheets as one HTML document, ready for the browser's print dialog (Save as PDF). */
export function labelSheetHtml(input: LabelSheetInput): string {
  const s = labelStock(input.stock);
  const perPage = s.cols * s.rows;
  const per = input.perCable ?? 2;
  const caption = input.caption ?? "";
  const skip = Math.max(0, Math.min(input.skip ?? 0, perPage - 1));
  const cells: string[] = Array.from({ length: skip }, () => "");
  for (const c of input.cables) {
    if (per === 2) cells.push(labelHtml(c, "a", caption), labelHtml(c, "b", caption));
    else cells.push(labelHtml(c, null, caption));
  }
  const pages: string[] = [];
  for (let p = 0; p * perPage < cells.length; p++) {
    const slice = cells.slice(p * perPage, (p + 1) * perPage);
    const placed = slice
      .map((html, i) => {
        if (!html) return "";
        const col = i % s.cols;
        const row = Math.floor(i / s.cols);
        return `<div class="slot" style="left:${(s.margin.left + col * s.pitch.x).toFixed(2)}mm;top:${(s.margin.top + row * s.pitch.y).toFixed(2)}mm">${html}</div>`;
      })
      .join("");
    pages.push(`<section class="page">${placed}</section>`);
  }
  // Small labels get smaller type; the ID stays the biggest thing on the label.
  const scale = Math.min(1.3, s.label.h / 25.4, s.label.w / 63.5 + 0.25);
  const pt = (n: number) => `${(n * scale).toFixed(2)}pt`;
  const css = `
@font-face { font-family: "Report Sans"; src: url(data:font/woff2;base64,${REPORT_FONT_WOFF2}) format("woff2"); font-weight: ${fontWeight.light} ${fontWeight.heavy}; font-style: normal; }
@page { size: ${s.page.w}mm ${s.page.h}mm; margin: 0; }
* { box-sizing: border-box; margin: 0; padding: 0; }
html, body { background: ${palette.label.paper}; color: ${palette.label.ink}; font-family: "Report Sans", "Helvetica Neue", Arial, sans-serif; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
.page { position: relative; width: ${s.page.w}mm; height: ${s.page.h}mm; overflow: hidden; page-break-after: always; break-after: page; }
.page:last-child { page-break-after: auto; break-after: auto; }
.slot { position: absolute; width: ${s.label.w}mm; height: ${s.label.h}mm; padding: ${Math.min(2.5, s.label.h * 0.1).toFixed(2)}mm ${Math.min(3, s.label.w * 0.06).toFixed(2)}mm; overflow: hidden; }
.label { height: 100%; display: flex; flex-direction: column; justify-content: center; gap: ${pt(1.5)}; }
.id { font-weight: ${fontWeight.heavy}; font-size: ${pt(print.type["subtitle-lg"])}; line-height: 1; letter-spacing: ${print.tracking.caps}; }
.route { font-weight: ${fontWeight.semibold}; font-size: ${pt(print.type["caption"])}; line-height: ${print.line["snug"]}; overflow: hidden; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; }
.arrow { font-weight: ${fontWeight.regular}; }
.meta { font-size: ${pt(print.type["micro"])}; line-height: ${print.line["snug"]}; color: ${palette.label.meta}; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
`;
  const empty = `<section class="page"><div class="slot" style="left:${s.margin.left}mm;top:${s.margin.top}mm"><div class="label"><div class="route">No cables on this flowmap yet.</div></div></div></section>`;
  return `<!doctype html><html><head><meta charset="utf-8"><title>Cable labels</title><style>${css}</style></head><body>${pages.join("") || empty}</body></html>`;
}
