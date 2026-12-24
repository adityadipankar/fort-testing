import { designLookup, isBlankPanel, productLabel, type DeviceObject, type ProductLookup, type RoomDesign } from "@signal/core";
import { palette } from "@signal/tokens";
import { esc } from "./svg";

/*
 * A flowmap's racks as front elevations, side by side: each rack a column of
 * numbered units (1 at the bottom), its devices drawn across the units they
 * fill (half width in a split unit), with their reference and name. For the
 * proposal's rack layout page, in the same ink-on-paper look as the flow drawing.
 */

const INK = palette.print.ink;
const GREY = palette.print.grey;
const PANEL = palette.print.panel;
const PAPER = palette.print.paper;
const SANS = `'Report Sans', 'Merriweather Sans', Arial, sans-serif`;

const U_H = 16;
const RAIL = 18;
const RACK_W = 220;
const HEAD = 34;
const GAP = 40;
const M = 20;

const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);

/** One row of the rack schedule: a device in a rack. */
export interface RackRow {
  rack: string;
  ref: string;
  name: string;
  product: string;
  /** "U12–U13", "U4 L". */
  units: string;
}

/** Devices in racks, rack by rack from the top unit down. */
export function rackRows(design: RoomDesign, fallback: ProductLookup): RackRow[] {
  const lookup = designLookup(design, fallback);
  const rows: RackRow[] = [];
  for (const r of design.racks) {
    const inRack = design.objects.flatMap((o) => (o.placement.kind === "rack" && o.placement.rackId === r.id ? [{ o, p: o.placement }] : []));
    inRack.sort((a, b) => b.p.startU - a.p.startU);
    for (const { o, p } of inRack) {
      const h = heightOf(o, lookup);
      const product = o.productId ? lookup(o.productId) : undefined;
      rows.push({
        rack: `${r.ref} ${r.name}`,
        ref: o.ref,
        name: o.name,
        product: product ? productLabel(product) : "",
        units: `${h > 1 ? `U${p.startU}–U${p.startU + h - 1}` : `U${p.startU}`}${p.bay ? (p.bay === "left" ? " L" : " R") : ""}`,
      });
    }
  }
  return rows;
}

const heightOf = (o: DeviceObject, lookup: ProductLookup) => (o.productId && lookup(o.productId)?.rackUnits) || 1;

/** The racks drawn as elevations, scaled to fit the box it goes in. */
export function rackSvg(design: RoomDesign, fallback: ProductLookup): string {
  const lookup = designLookup(design, fallback);
  const text = (x: number, y: number, s: string, o: { size?: number; fill?: string; anchor?: string; weight?: number } = {}) =>
    `<text x="${x.toFixed(1)}" y="${y.toFixed(1)}" font-size="${o.size ?? 8}" fill="${o.fill ?? INK}"${o.anchor ? ` text-anchor="${o.anchor}"` : ""} font-family="${SANS}"${
      o.weight ? ` font-weight="${o.weight}"` : ""
    }>${esc(s)}</text>`;
  if (!design.racks.length) {
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 300"><rect x="20" y="20" width="560" height="260" fill="none" stroke="${GREY}" stroke-dasharray="3 3"/>${text(300, 154, "No racks on this flowmap yet", {
      anchor: "middle",
      fill: GREY,
      size: 11,
    })}</svg>`;
  }
  const tallest = Math.max(...design.racks.map((r) => r.sizeU));
  const w = design.racks.length * (RACK_W + 2 * RAIL) + (design.racks.length - 1) * GAP + 2 * M;
  const h = HEAD + tallest * U_H + 2 * M;
  const parts: string[] = [];
  design.racks.forEach((r, i) => {
    const x = M + i * (RACK_W + 2 * RAIL + GAP);
    // Racks stand on the same floor line.
    const top = M + HEAD + (tallest - r.sizeU) * U_H;
    const inner = x + RAIL;
    parts.push(
      text(x, top - 18, clip(`${r.ref} ${r.name}`, 40), { size: 10, weight: 500 }),
      text(x, top - 6, `${r.sizeU}U${r.location ? ` · ${clip(r.location, 30)}` : ""}`, { size: 7.5, fill: GREY }),
      `<rect x="${x}" y="${top}" width="${RACK_W + 2 * RAIL}" height="${r.sizeU * U_H}" fill="${PANEL}" stroke="${INK}" stroke-width=".9"/>`,
      `<rect x="${inner}" y="${top}" width="${RACK_W}" height="${r.sizeU * U_H}" fill="${PAPER}" stroke="${INK}" stroke-width=".6"/>`,
    );
    const yOf = (u: number) => top + (r.sizeU - u) * U_H; // top edge of unit u
    for (let u = 1; u <= r.sizeU; u++) {
      parts.push(text(x + RAIL / 2, yOf(u) + U_H / 2 + 2.5, String(u), { size: 6, fill: GREY, anchor: "middle" }));
      if (u < r.sizeU) parts.push(`<line x1="${inner}" y1="${yOf(u)}" x2="${inner + RACK_W}" y2="${yOf(u)}" stroke="${GREY}" stroke-width=".3" stroke-dasharray="2 2"/>`);
    }
    for (const o of design.objects) {
      const p = o.placement;
      if (p.kind !== "rack" || p.rackId !== r.id) continue;
      const units = Math.min(heightOf(o, lookup), r.sizeU - p.startU + 1);
      if (units < 1) continue;
      const half = p.bay ? RACK_W / 2 : RACK_W;
      const bx = inner + (p.bay === "right" ? RACK_W / 2 : 0) + 2;
      const by = yOf(p.startU + units - 1) + 1.5;
      const bw = half - 4;
      const bh = units * U_H - 3;
      if (isBlankPanel(o)) {
        parts.push(`<rect x="${bx}" y="${by}" width="${bw}" height="${bh}" fill="${PANEL}" stroke="${GREY}" stroke-width=".5" rx="2"/>`, text(bx + bw / 2, by + bh / 2 + 2.5, "Blank", { size: 6.5, fill: GREY, anchor: "middle" }));
        continue;
      }
      const product = o.productId ? lookup(o.productId) : undefined;
      const chars = Math.floor(bw / 4.4);
      parts.push(
        `<rect x="${bx}" y="${by}" width="${bw}" height="${bh}" fill="${PAPER}" stroke="${INK}" stroke-width=".9" rx="2"/>`,
        text(bx + 5, by + Math.min(bh / 2 + 3, 10), clip(`${o.ref} ${o.name}`, chars), { size: 7.5, weight: 500 }),
      );
      if (units > 1 && product) parts.push(text(bx + 5, by + 20, clip(productLabel(product), chars), { size: 6.5, fill: GREY }));
    }
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" preserveAspectRatio="xMidYMid meet">${parts.join("")}</svg>`;
}
