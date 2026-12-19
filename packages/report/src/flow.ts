import { designLookup, productLabel, type DeviceObject, type Point, type ProductLookup, type Rack, type RoomDesign } from "@signal/core";
import { fontFamily, palette } from "@signal/tokens";
import { Dxf } from "./dxf";
import { esc } from "./svg";

/*
 * The signal flow map as a print drawing (for the proposal PDF): each area is a
 * column of device cards with their IN ports on the left and OUT ports on the
 * right, devices in no area sit in their own column, racks stand on the right,
 * and every cable is drawn port to port with its label. Same arrangement as the
 * web editor, drawn in the report's ink-on-paper look so it prints crisply.
 */

const INK = palette.print.ink;
const GREY = palette.print.grey;
const SAND = palette.print.sand;
const PAPER = palette.print.paper;
const SANS = `'Report Sans', 'Merriweather Sans', Arial, sans-serif`;
const MONO = fontFamily.mono.replace(/"/g, "'");

const CARD_W = 200;
const PAD = 12;
const GAP = 12;
const AREA_HEAD = 22;
const COL_GAP = 64;
const CARD_HEAD = 22;
const PRODUCT_H = 15;
const PORT_ROW = 12;
const RACK_W = 230;
const RACK_HEAD = 30;
const U_H = 18;
const RADIUS = 6;

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}
type Side = "l" | "r";
interface Anchor {
  x: number;
  y: number;
  side: Side;
}

const portsIn = (o: DeviceObject) => o.ports.filter((p) => p.direction !== "out");
const portsOut = (o: DeviceObject) => o.ports.filter((p) => p.direction === "out");
const cardHeight = (o: DeviceObject) => CARD_HEAD + PRODUCT_H + Math.max(1, portsIn(o).length, portsOut(o).length) * PORT_ROW + 8;
const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);
const portKey = (objectId: string, portId: string) => `${objectId}~${portId}`;

function roundedPath(pts: Point[], r: number): string {
  let d = `M${pts[0]!.x.toFixed(1)},${pts[0]!.y.toFixed(1)}`;
  for (let i = 1; i < pts.length - 1; i++) {
    const p = pts[i - 1]!;
    const c = pts[i]!;
    const n = pts[i + 1]!;
    const r1 = Math.min(r, Math.hypot(c.x - p.x, c.y - p.y) / 2, Math.hypot(n.x - c.x, n.y - c.y) / 2);
    const ux = Math.sign(c.x - p.x);
    const uy = Math.sign(c.y - p.y);
    const vx = Math.sign(n.x - c.x);
    const vy = Math.sign(n.y - c.y);
    d += ` L${(c.x - ux * r1).toFixed(1)},${(c.y - uy * r1).toFixed(1)} Q${c.x.toFixed(1)},${c.y.toFixed(1)} ${(c.x + vx * r1).toFixed(1)},${(c.y + vy * r1).toFixed(1)}`;
  }
  const last = pts[pts.length - 1]!;
  return `${d} L${last.x.toFixed(1)},${last.y.toFixed(1)}`;
}

type Layout = ReturnType<typeof layoutFlow>;
type Connection = RoomDesign["connections"][number];

/** A cable's label on the drawing: its label, else the cable model, and its length. */
function cableLabel(c: Connection, lookup: ProductLookup): string {
  const p = c.cable.productId ? lookup(c.cable.productId) : undefined;
  return (c.cable.label ?? (p ? p.model || p.name : "") ?? "") + (c.cable.lengthM ? ` ${c.cable.lengthM}M` : "");
}

/** How a cable runs port to port: straight across when it can, else under-routed in a lane below. */
function cableRoute(lay: Layout, c: Connection, i: number): { pts: Point[]; mid: Point } | null {
  const a = lay.anchors.get(portKey(c.from.objectId, c.from.portId));
  const b = lay.anchors.get(portKey(c.to.objectId, c.to.portId));
  if (!a || !b) return null;
  const sa = a.side === "r" ? 1 : -1;
  const sb = b.side === "r" ? 1 : -1;
  const stub = 12 + (i % 6) * 4;
  if ((sa === 1 && sb === -1 && b.x - a.x > 2 * stub) || (sa === -1 && sb === 1 && a.x - b.x > 2 * stub)) {
    const mx = (a.x + b.x) / 2 + ((i % 5) - 2) * 6;
    return { pts: [a, { x: mx, y: a.y }, { x: mx, y: b.y }, b], mid: { x: mx, y: (a.y + b.y) / 2 } };
  }
  const yc = lay.contentH + 20 + (i % 8) * 7;
  const ax = a.x + sa * stub;
  const bx = b.x + sb * stub;
  return { pts: [a, { x: ax, y: a.y }, { x: ax, y: yc }, { x: bx, y: yc }, { x: bx, y: b.y }, b], mid: { x: (ax + bx) / 2, y: yc } };
}

/** Size of the flow drawing before scaling, so callers can pick a page layout. */
export function flowSize(design: RoomDesign, lookup: ProductLookup, aspect?: number): { w: number; h: number } {
  const { w, h } = layoutFlow(design, lookup, aspect);
  return { w, h };
}

function layoutFlow(design: RoomDesign, fallback: ProductLookup, aspect?: number) {
  // Products kept in the design first, then the caller's lookup (the retired catalog, for older designs).
  const lookup = designLookup(design, fallback);
  const L = design.layout ?? {};
  const order = <T extends { id: string }>(list: T[], axis: "x" | "y") =>
    list
      .map((it, i) => ({ it, i }))
      .sort((a, b) => (L[a.it.id]?.[axis] ?? Infinity) - (L[b.it.id]?.[axis] ?? Infinity) || a.i - b.i)
      .map((x) => x.it);

  // Each area (and the racks) is a block laid out at the origin, then placed.
  const areaFrames: { id: string; name: string; box: Box; cards: { o: DeviceObject; box: Box }[] }[] = [];
  const column = (id: string, name: string, objs: DeviceObject[]) => {
    const cards: { o: DeviceObject; box: Box }[] = [];
    let y = AREA_HEAD + PAD;
    for (const o of order(objs, "y")) {
      const h = cardHeight(o);
      cards.push({ o, box: { x: PAD, y, w: CARD_W, h } });
      y += h + GAP;
    }
    const h = Math.max(y - GAP + PAD, AREA_HEAD + PAD + 30);
    areaFrames.push({ id, name, box: { x: 0, y: 0, w: CARD_W + 2 * PAD, h }, cards });
  };
  for (const a of order(design.areas, "x")) {
    column(
      a.id,
      a.name,
      design.objects.filter((o) => o.placement.kind === "area" && o.placement.areaId === a.id),
    );
  }
  const areaIds = new Set(design.areas.map((a) => a.id));
  const loose = design.objects.filter((o) => o.placement.kind === "room" || (o.placement.kind === "area" && !areaIds.has(o.placement.areaId)));
  if (loose.length) column("room", "Room (no area)", loose);

  const racks: { rack: Rack; box: Box; devices: { o: DeviceObject; box: Box }[] }[] = [];
  let ry = 0;
  for (const rack of order(design.racks, "y")) {
    const box = { x: 0, y: ry, w: RACK_W, h: RACK_HEAD + rack.sizeU * U_H + PAD };
    const devices = design.objects
      .filter((o) => o.placement.kind === "rack" && o.placement.rackId === rack.id)
      .map((o) => {
        const pl = o.placement as { startU: number; bay?: "left" | "right" };
        const units = (o.productId && lookup(o.productId)?.rackUnits) || 1;
        const topU = Math.min(rack.sizeU, pl.startU + units - 1);
        const inner = RACK_W - 2 * PAD - 18;
        const half = pl.bay ? inner / 2 : inner;
        const dx = PAD + 18 + (pl.bay === "right" ? inner / 2 : 0);
        const dy = box.y + RACK_HEAD + (rack.sizeU - topU) * U_H;
        return { o, box: { x: dx, y: dy + 1, w: half - (pl.bay ? 1 : 0), h: Math.max(1, topU - pl.startU + 1) * U_H - 2 } };
      });
    racks.push({ rack, box, devices });
    ry += box.h + GAP * 3;
  }

  // Blocks: each area column, then the rack stack. Wrap them into rows when that fits the page better.
  type Block = { w: number; h: number; move: (dx: number, dy: number) => void };
  const shift = (b: Box, dx: number, dy: number) => ((b.x += dx), (b.y += dy));
  const blocks: Block[] = areaFrames.map((f) => ({
    w: f.box.w,
    h: f.box.h,
    move: (dx, dy) => {
      shift(f.box, dx, dy);
      for (const c of f.cards) shift(c.box, dx, dy);
    },
  }));
  if (racks.length) {
    blocks.push({
      w: RACK_W,
      h: ry - GAP * 3,
      move: (dx, dy) => {
        for (const r of racks) {
          shift(r.box, dx, dy);
          for (const d of r.devices) shift(d.box, dx, dy);
        }
      },
    });
  }
  const lanes = design.connections.length ? 24 + Math.min(8, design.connections.length) * 7 : 0;
  const rowsFor = (k: number) => {
    const rows: Block[][] = [];
    for (let i = 0; i < blocks.length; i += k) rows.push(blocks.slice(i, i + k));
    const w = Math.max(...rows.map((r) => r.reduce((s, b) => s + b.w, 0) + (r.length - 1) * COL_GAP));
    const h = rows.reduce((s, r) => s + Math.max(...r.map((b) => b.h)), 0) + (rows.length - 1) * COL_GAP + lanes;
    return { rows, w, h };
  };
  let best = rowsFor(Math.max(1, blocks.length));
  if (aspect && blocks.length > 1) {
    // Largest scale in a box of the given aspect ratio wins.
    const fit = (o: { w: number; h: number }) => Math.min(aspect / o.w, 1 / o.h);
    for (let k = blocks.length - 1; k >= 1; k--) {
      const c = rowsFor(k);
      if (fit(c) > fit(best) * 1.05) best = c;
    }
  }
  let y = 0;
  for (const row of best.rows) {
    let x = 0;
    for (const b of row) {
      b.move(x, y);
      x += b.w + COL_GAP;
    }
    y += Math.max(...row.map((b) => b.h)) + COL_GAP;
  }
  const x = best.w + COL_GAP;

  // Port anchors.
  const anchors = new Map<string, Anchor>();
  for (const f of areaFrames) {
    for (const { o, box } of f.cards) {
      const top = box.y + CARD_HEAD + PRODUCT_H + PORT_ROW / 2 + 2;
      portsIn(o).forEach((p, i) => anchors.set(portKey(o.id, p.id), { x: box.x, y: top + i * PORT_ROW, side: "l" }));
      portsOut(o).forEach((p, i) => anchors.set(portKey(o.id, p.id), { x: box.x + box.w, y: top + i * PORT_ROW, side: "r" }));
    }
  }
  for (const r of racks) {
    for (const { o, box } of r.devices) {
      const spread = (list: typeof o.ports, side: Side, ax: number) =>
        list.forEach((p, i) => {
          const step = Math.min(4, (box.h - 6) / Math.max(1, list.length));
          const y = box.y + box.h / 2 + (i - (list.length - 1) / 2) * step;
          anchors.set(portKey(o.id, p.id), { x: ax, y, side });
        });
      spread(portsIn(o), "l", box.x);
      spread(portsOut(o), "r", box.x + box.w);
    }
  }

  const w = Math.max(x - COL_GAP, 200);
  const contentH = Math.max(0, ...areaFrames.map((f) => f.box.y + f.box.h), ...racks.map((r) => r.box.y + r.box.h));
  return { areaFrames, racks, anchors, w, h: Math.max(contentH + lanes, 120), contentH };
}

/**
 * The flowmap of a design as an SVG string. The drawing scales to fit the box it is put in
 * (width and height 100%); `width`/`height` only set its default size.
 */
export function flowSvg(
  design: RoomDesign,
  fallback: ProductLookup,
  opts: { width?: number; height?: number; /** Width ÷ height of the box it goes in: wide maps wrap into rows to fill it. */ aspect?: number } = {},
): string {
  const lookup = designLookup(design, fallback);
  const lay = layoutFlow(design, lookup, opts.aspect);
  const M = 40;
  const vw = lay.w + 2 * M;
  const vh = lay.h + 2 * M;
  const parts: string[] = [];
  const frames: string[] = [];
  const cables: string[] = [];
  const text = (x: number, y: number, s: string, o: { size?: number; fill?: string; anchor?: string; mono?: boolean; weight?: number } = {}) =>
    `<text x="${x.toFixed(1)}" y="${y.toFixed(1)}" font-size="${o.size ?? 8}" fill="${o.fill ?? INK}"${o.anchor ? ` text-anchor="${o.anchor}"` : ""} font-family="${
      o.mono ? MONO : SANS
    }"${o.weight ? ` font-weight="${o.weight}"` : ""}>${esc(s)}</text>`;

  if (!design.objects.length && !design.racks.length) {
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${opts.width ?? 600}" height="${opts.height ?? 300}" viewBox="0 0 600 300"><rect x="20" y="20" width="560" height="260" fill="none" stroke="${GREY}" stroke-dasharray="3 3"/>${text(
      300,
      154,
      "No devices on this flowmap yet",
      { anchor: "middle", fill: GREY, size: 11 },
    )}</svg>`;
  }

  const productLine = (o: DeviceObject) => {
    const p = o.productId ? lookup(o.productId) : undefined;
    return p ? productLabel(p) : "No device yet";
  };

  // Areas and cards.
  for (const f of lay.areaFrames) {
    const b = f.box;
    frames.push(
      `<rect x="${b.x}" y="${b.y + AREA_HEAD / 2}" width="${b.w}" height="${b.h - AREA_HEAD / 2}" fill="none" stroke="${GREY}" stroke-width=".7" stroke-dasharray="3 2" rx="4"/>`,
      `<rect x="${b.x + 6}" y="${b.y + 2}" width="${Math.min(b.w - 12, f.name.length * 5.6 + 12)}" height="16" fill="${PAPER}"/>`,
      text(b.x + 12, b.y + 14, clip(f.name.toUpperCase(), 30), { size: 9, weight: 500 }),
    );
    if (!f.cards.length) frames.push(text(b.x + PAD, b.y + AREA_HEAD + PAD + 12, "No objects here", { fill: GREY, size: 7.5 }));
    for (const { o, box } of f.cards) {
      parts.push(
        `<rect x="${box.x}" y="${box.y}" width="${box.w}" height="${box.h}" fill="${PAPER}" stroke="${INK}" stroke-width=".9" rx="3"/>`,
        `<rect x="${box.x}" y="${box.y}" width="${box.w}" height="${CARD_HEAD}" fill="${SAND}" rx="3"/>`,
        `<line x1="${box.x}" y1="${box.y + CARD_HEAD}" x2="${box.x + box.w}" y2="${box.y + CARD_HEAD}" stroke="${INK}" stroke-width=".6"/>`,
        text(box.x + 8, box.y + 14.5, clip(o.name, 28), { size: 8.5, weight: 500 }),
        text(box.x + box.w - 8, box.y + 14.5, o.ref, { size: 7, mono: true, anchor: "end", fill: GREY }),
        text(box.x + 8, box.y + CARD_HEAD + 11, clip(productLine(o), 38), { size: 7, fill: o.productId ? INK : GREY }),
      );
      const top = box.y + CARD_HEAD + PRODUCT_H + PORT_ROW / 2 + 2;
      if (!o.ports.length) parts.push(text(box.x + 8, top + 3, "No ports", { size: 6.5, fill: GREY }));
      portsIn(o).forEach((p, i) => {
        const y = top + i * PORT_ROW;
        parts.push(`<circle cx="${box.x}" cy="${y}" r="2.2" fill="${PAPER}" stroke="${INK}" stroke-width=".8"/>`, text(box.x + 7, y + 2.4, clip(p.name, 16), { size: 6.5, mono: true }));
      });
      portsOut(o).forEach((p, i) => {
        const y = top + i * PORT_ROW;
        parts.push(
          `<circle cx="${box.x + box.w}" cy="${y}" r="2.2" fill="${PAPER}" stroke="${INK}" stroke-width=".8"/>`,
          text(box.x + box.w - 7, y + 2.4, clip(p.name, 16), { size: 6.5, mono: true, anchor: "end" }),
        );
      });
    }
  }

  // Racks.
  for (const r of lay.racks) {
    const b = r.box;
    const product = r.rack.productId ? lookup(r.rack.productId) : undefined;
    parts.push(
      `<rect x="${b.x}" y="${b.y}" width="${b.w}" height="${b.h}" fill="${PAPER}" stroke="${INK}" stroke-width="1.1" rx="3"/>`,
      `<rect x="${b.x}" y="${b.y}" width="${b.w}" height="${RACK_HEAD - 4}" fill="${INK}" rx="3"/>`,
      text(b.x + 8, b.y + 12, clip(`${r.rack.name}`.toUpperCase(), 26), { size: 8.5, fill: PAPER, weight: 500 }),
      text(b.x + b.w - 8, b.y + 12, r.rack.ref, { size: 7, mono: true, fill: PAPER, anchor: "end" }),
      text(b.x + 8, b.y + 22, clip(product ? `${productLabel(product)} · ${r.rack.sizeU}U` : `${r.rack.sizeU}U rack`, 40), { size: 6.5, fill: SAND }),
    );
    for (let u = 0; u < r.rack.sizeU; u++) {
      const y = b.y + RACK_HEAD + u * U_H;
      parts.push(
        `<line x1="${b.x + PAD}" y1="${y}" x2="${b.x + b.w - PAD}" y2="${y}" stroke="${SAND}" stroke-width=".7"/>`,
        text(b.x + PAD + 2, y + U_H / 2 + 2.5, String(r.rack.sizeU - u), { size: 6, mono: true, fill: GREY }),
      );
    }
    for (const { o, box } of r.devices) {
      parts.push(
        `<rect x="${box.x}" y="${box.y}" width="${box.w}" height="${box.h}" fill="${SAND}" stroke="${INK}" stroke-width=".8" rx="2"/>`,
        text(box.x + 6, box.y + Math.min(box.h / 2 + 3, 12), clip(`${o.ref} ${o.name}`, box.w > 120 ? 34 : 16), { size: 7 }),
      );
    }
  }

  // Cables, under-routed in lanes when they can't go straight across.
  const labels: string[] = [];
  design.connections.forEach((c, i) => {
    const route = cableRoute(lay, c, i);
    if (!route) return;
    const { pts, mid } = route;
    const done = !!c.cable.productId;
    cables.push(
      `<path d="${roundedPath(pts, RADIUS)}" fill="none" stroke="${INK}" stroke-width="${done ? 0.9 : 0.8}"${done ? "" : ` stroke-dasharray="3 2"`}/>`,
    );
    const label = cableLabel(c, lookup);
    if (label) {
      const t = clip(label.toUpperCase(), 22);
      const w = t.length * 3.6 + 8;
      labels.push(
        `<rect x="${(mid.x - w / 2).toFixed(1)}" y="${(mid.y - 5).toFixed(1)}" width="${w.toFixed(1)}" height="10" rx="5" fill="${PAPER}" stroke="${INK}" stroke-width=".5"/>`,
        text(mid.x, mid.y + 2.2, t, { size: 6, mono: true, anchor: "middle" }),
      );
    }
  });

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${opts.width ?? vw}" height="${opts.height ?? vh}" viewBox="${-M} ${-M} ${vw} ${vh}" preserveAspectRatio="xMidYMid meet">${frames.join("")}${cables.join("")}${parts.join("")}${labels.join(
    "",
  )}</svg>`;
}

/**
 * The flowmap as a DXF drawing for CAD: the same arrangement as flowSvg, one layer
 * per kind of thing (areas, devices, ports, racks, cables, cable labels) so they
 * can be switched on and off. Drawing units are the drawing's own (not to scale).
 */
export function flowDxf(design: RoomDesign, fallback: ProductLookup, opts: { title?: string } = {}): string {
  const lookup = designLookup(design, fallback);
  const lay = layoutFlow(design, lookup);
  const d = new Dxf({ units: "none" })
    .layer("AREAS", 8, { dashed: true })
    .layer("DEVICES", 7)
    .layer("PORTS", 5)
    .layer("RACKS", 7)
    .layer("CABLES", 3)
    .layer("CABLES-UNSPECIFIED", 2, { dashed: true })
    .layer("CABLE-LABELS", 3)
    .layer("TEXT", 7);
  const productLine = (o: DeviceObject) => {
    const p = o.productId ? lookup(o.productId) : undefined;
    return p ? productLabel(p) : "No device yet";
  };
  if (opts.title) d.text("TEXT", 0, -24, opts.title, 12);

  for (const f of lay.areaFrames) {
    const b = f.box;
    d.rect("AREAS", b.x, b.y + AREA_HEAD / 2, b.w, b.h - AREA_HEAD / 2);
    d.text("AREAS", b.x + 12, b.y + 8, f.name.toUpperCase(), 7);
    for (const { o, box } of f.cards) {
      d.rect("DEVICES", box.x, box.y, box.w, box.h);
      d.line("DEVICES", box.x, box.y + CARD_HEAD, box.x + box.w, box.y + CARD_HEAD);
      d.text("DEVICES", box.x + 8, box.y + 14.5, o.name, 6.5);
      d.text("DEVICES", box.x + box.w - 8, box.y + 14.5, o.ref, 5, { align: "right" });
      d.text("DEVICES", box.x + 8, box.y + CARD_HEAD + 11, productLine(o), 5);
      const top = box.y + CARD_HEAD + PRODUCT_H + PORT_ROW / 2 + 2;
      portsIn(o).forEach((p, i) => {
        d.circle("PORTS", box.x, top + i * PORT_ROW, 2.2);
        d.text("PORTS", box.x + 7, top + i * PORT_ROW + 2.4, p.name, 4.5);
      });
      portsOut(o).forEach((p, i) => {
        d.circle("PORTS", box.x + box.w, top + i * PORT_ROW, 2.2);
        d.text("PORTS", box.x + box.w - 7, top + i * PORT_ROW + 2.4, p.name, 4.5, { align: "right" });
      });
    }
  }

  for (const r of lay.racks) {
    const b = r.box;
    const product = r.rack.productId ? lookup(r.rack.productId) : undefined;
    d.rect("RACKS", b.x, b.y, b.w, b.h);
    d.line("RACKS", b.x, b.y + RACK_HEAD - 4, b.x + b.w, b.y + RACK_HEAD - 4);
    d.text("RACKS", b.x + 8, b.y + 12, r.rack.name.toUpperCase(), 6.5);
    d.text("RACKS", b.x + b.w - 8, b.y + 12, r.rack.ref, 5, { align: "right" });
    d.text("RACKS", b.x + 8, b.y + 22, product ? `${productLabel(product)} · ${r.rack.sizeU}U` : `${r.rack.sizeU}U rack`, 4.5);
    for (let u = 0; u < r.rack.sizeU; u++) {
      const y = b.y + RACK_HEAD + u * U_H;
      d.line("RACKS", b.x + PAD, y, b.x + b.w - PAD, y);
      d.text("RACKS", b.x + PAD + 2, y + U_H / 2 + 2.5, String(r.rack.sizeU - u), 4);
    }
    for (const { o, box } of r.devices) {
      d.rect("DEVICES", box.x, box.y, box.w, box.h);
      d.text("DEVICES", box.x + 6, box.y + Math.min(box.h / 2 + 3, 12), `${o.ref} ${o.name}`, 5);
    }
  }

  design.connections.forEach((c, i) => {
    const route = cableRoute(lay, c, i);
    if (!route) return;
    const done = !!c.cable.productId;
    d.polyline(done ? "CABLES" : "CABLES-UNSPECIFIED", route.pts);
    const label = [c.cable.tag, cableLabel(c, lookup)].filter(Boolean).join(" ");
    if (label) d.text("CABLE-LABELS", route.mid.x, route.mid.y - 2, label.toUpperCase(), 4, { align: "center" });
  });
  return d.toString();
}
