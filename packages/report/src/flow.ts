import { besideName, cableBundles, cableIdRanges, designLookup, isBlankPanel, productLabel, roundedCablePath, routeBundled, trunkText, type CableRoute, type DeviceObject, type Point, type ProductLookup, type Rack, type RouteBox, type RoomDesign } from "@signal/core";
import { fontFamily, palette, space } from "@signal/tokens";
import { Dxf, type DrawingPen } from "./dxf";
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
const PANEL = palette.print.panel;
const PAPER = palette.print.paper;
const SANS = `'Report Sans', 'Merriweather Sans', Arial, sans-serif`;
const MONO = fontFamily.mono.replace(/"/g, "'");

const CARD_W = 200;
/** Room for a connector beside each port's name. */
const CARD_W_CONNECTORS = 256;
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
/** Cable routing at drawing scale: lead out of a port, space from cards, space between parallel cables. */
const ROUTING = { lead: space[5], clearance: space[3], lane: space[4], labelGap: space[2] };
const LABEL_H = 10;
/** Cable numbers print larger than cable names: they are short, and people look cables up by them. */
const NUMBER_H = 14;
/** Space between cables at a rack device when every cable has its own line. */
const RACK_PORT_ROW = 10;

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
  /** The card or rack device the port is on, and the rack it sits in. */
  owner: string;
  within?: string[];
}

const portsIn = (o: DeviceObject) => o.ports.filter((p) => p.direction !== "out");
const portsOut = (o: DeviceObject) => o.ports.filter((p) => p.direction === "out");
const cardHeight = (o: DeviceObject) => CARD_HEAD + PRODUCT_H + Math.max(1, portsIn(o).length, portsOut(o).length) * PORT_ROW + 8;
const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);
const portKey = (objectId: string, portId: string) => `${objectId}~${portId}`;

type Layout = ReturnType<typeof layoutFlow>;
type Connection = RoomDesign["connections"][number];

/** A cable's label on the drawing: its label, else the cable model, and its length. */
function cableLabel(c: Connection, lookup: ProductLookup): string {
  const p = c.cable.productId ? lookup(c.cable.productId) : undefined;
  return (c.cable.label ?? (p ? p.model || p.name : "") ?? "") + (c.cable.lengthM ? ` ${c.cable.lengthM}M` : "");
}

/** Two corners that take in a cable's label, whichever way it runs. */
const labelReach = (l: NonNullable<CableRoute["label"]>, half = 60): Point[] => {
  const [dx, dy] = l.turned ? [LABEL_H, half] : [half, LABEL_H];
  return [{ x: l.x - dx, y: l.y - dy }, { x: l.x + dx, y: l.y + dy }];
};

/** A cable's label on the drawing, as printed on its pill. */
const pillText = (c: Connection, lookup: ProductLookup, numbers?: Map<string, string>) => clip(numbers?.get(c.id) ?? cableLabel(c, lookup).toUpperCase(), 22);
const pillW = (t: string) => t.length * 3.6 + 8;
const numberW = (t: string) => t.length * 5.4 + 8;
/** Cables between the same places share a trunk, as in the editor. */
export interface FlowBundling {
  /** Default on. */
  bundle?: boolean;
  /** Label each trunk with a key (B1, B2…) in place of its cable IDs, for a drawing with a legend (`flowBundleLegend`). */
  keys?: boolean;
  /** Name each cable by its number (by connection id) in place of its type, for a drawing with a cable legend. */
  numbers?: Map<string, string>;
  /** What to write beside a port's name: its connector. */
  connector?: (o: DeviceObject, port: DeviceObject["ports"][number]) => string | undefined;
}
/** A trunk's label: how many cables, their type and their IDs. */
const trunkLabel = (cables: Connection[], lookup: ProductLookup, ids = true) => trunkText(cables, (c) => clip(cableType(c, lookup), 22), { ids }).toUpperCase();
/** A cable's type: its own label, else the product's model or name. */
const cableType = (c: Connection, lookup: ProductLookup) => {
  const p = c.cable.productId ? lookup(c.cable.productId) : undefined;
  return (c.cable.label ?? (p ? p.model || p.name : "")) || "no cable";
};

/** The route of a cable on the drawing (as the editor routes it), or none when a port is missing. */
function cableRoute(lay: Layout, c: Connection): CableRoute | undefined {
  return lay.routes.get(c.id);
}

/** Size of the flow drawing before scaling, so callers can pick a page layout. */
export function flowSize(design: RoomDesign, lookup: ProductLookup, aspect?: number, bundling: FlowBundling = {}): { w: number; h: number } {
  const { w, h } = layoutFlow(design, lookup, aspect, bundling);
  return { w, h };
}

function layoutFlow(design: RoomDesign, fallback: ProductLookup, aspect?: number, { bundle = true, keys = false, numbers, connector }: FlowBundling = {}) {
  const cardW = connector ? CARD_W_CONNECTORS : CARD_W;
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
      cards.push({ o, box: { x: PAD, y, w: cardW, h } });
      y += h + GAP;
    }
    const h = Math.max(y - GAP + PAD, AREA_HEAD + PAD + 30);
    areaFrames.push({ id, name, box: { x: 0, y: 0, w: cardW + 2 * PAD, h }, cards });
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

  // With a line for every cable, a rack device is as tall as its cables need, and its units stretch with it.
  const cabled = new Set(numbers ? design.connections.flatMap((c) => [portKey(c.from.objectId, c.from.portId), portKey(c.to.objectId, c.to.portId)]) : []);
  const rackPorts = (o: DeviceObject, ports: DeviceObject["ports"]) => (numbers ? ports.filter((p) => cabled.has(portKey(o.id, p.id))) : ports);

  // `rows` holds the top of each unit from the rack's top down, and the bottom of the last.
  const racks: { rack: Rack; box: Box; rows: number[]; devices: { o: DeviceObject; box: Box }[] }[] = [];
  let ry = 0;
  for (const rack of order(design.racks, "y")) {
    const mounted = design.objects
      .filter((o) => o.placement.kind === "rack" && o.placement.rackId === rack.id)
      .map((o) => {
        const pl = o.placement as { startU: number; bay?: "left" | "right" };
        const units = (o.productId && lookup(o.productId)?.rackUnits) || 1;
        return { o, pl, topU: Math.min(rack.sizeU, pl.startU + units - 1) };
      });
    const heights = Array.from({ length: rack.sizeU }, () => U_H);
    if (numbers)
      for (const { o, pl, topU } of mounted) {
        const span = Math.max(1, topU - pl.startU + 1);
        const need = (Math.max(rackPorts(o, portsIn(o)).length, rackPorts(o, portsOut(o)).length) * RACK_PORT_ROW + 2) / span;
        for (let u = topU; u > topU - span; u--) if (heights[rack.sizeU - u] !== undefined) heights[rack.sizeU - u] = Math.max(heights[rack.sizeU - u]!, need);
      }
    const rows = heights.reduce((at, h) => [...at, at[at.length - 1]! + h], [ry + RACK_HEAD]);
    const box = { x: 0, y: ry, w: RACK_W, h: rows[rows.length - 1]! - ry + PAD };
    const devices = mounted
      .map(({ o, pl, topU }) => {
        const inner = RACK_W - 2 * PAD - 18;
        const half = pl.bay ? inner / 2 : inner;
        const dx = PAD + 18 + (pl.bay === "right" ? inner / 2 : 0);
        const dy = rows[rack.sizeU - topU] ?? rows[0]!;
        const end = rows[rack.sizeU - topU + Math.max(1, topU - pl.startU + 1)] ?? dy + U_H;
        return { o, box: { x: dx, y: dy + 1, w: half - (pl.bay ? 1 : 0), h: end - dy - 2 } };
      });
    racks.push({ rack, box, rows, devices });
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
          r.rows = r.rows.map((at) => at + dy);
          for (const d of r.devices) shift(d.box, dx, dy);
        }
      },
    });
  }
  const rowsFor = (k: number) => {
    const rows: Block[][] = [];
    for (let i = 0; i < blocks.length; i += k) rows.push(blocks.slice(i, i + k));
    const w = Math.max(...rows.map((r) => r.reduce((s, b) => s + b.w, 0) + (r.length - 1) * COL_GAP));
    // Cables route round the outside: leave them a margin on every side.
    const h = rows.reduce((s, r) => s + Math.max(...r.map((b) => b.h)), 0) + (rows.length - 1) * COL_GAP + 2 * (ROUTING.lead + ROUTING.clearance);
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
      portsIn(o).forEach((p, i) => anchors.set(portKey(o.id, p.id), { x: box.x, y: top + i * PORT_ROW, side: "l", owner: o.id }));
      portsOut(o).forEach((p, i) => anchors.set(portKey(o.id, p.id), { x: box.x + box.w, y: top + i * PORT_ROW, side: "r", owner: o.id }));
    }
  }
  for (const r of racks) {
    for (const { o, box } of r.devices) {
      const spread = (list: typeof o.ports, side: Side, ax: number) =>
        list.forEach((p, i) => {
          const step = numbers ? Math.min(RACK_PORT_ROW, box.h / Math.max(1, list.length)) : Math.min(4, (box.h - 6) / Math.max(1, list.length));
          const y = box.y + box.h / 2 + (i - (list.length - 1) / 2) * step;
          anchors.set(portKey(o.id, p.id), { x: ax, y, side, owner: o.id, within: [r.rack.id] });
        });
      spread(rackPorts(o, portsIn(o)), "l", box.x);
      spread(rackPorts(o, portsOut(o)), "r", box.x + box.w);
    }
  }

  // Cables: routed round cards (and, at a cost, through racks they don't belong to), as in the editor.
  const boxes: RouteBox[] = [
    ...areaFrames.flatMap((f) => f.cards.map(({ o, box }) => ({ id: o.id, ...box }))),
    // A number is large enough to hide an area's name, so cables and numbers keep off it.
    ...(numbers ? areaFrames.map((f) => ({ id: `name:${f.id}`, x: f.box.x + 6, y: f.box.y + 2, w: Math.min(f.box.w - 12, f.name.length * 5.6 + 12), h: 16, name: true })) : []),
    ...racks.flatMap((r) => [{ id: r.rack.id, ...r.box, soft: true }, ...r.devices.map(({ o, box }) => ({ id: o.id, ...box }))]),
  ];
  const bundles = bundle ? cableBundles(design) : null;
  const wanted = design.connections.flatMap((c) => {
    const a = anchors.get(portKey(c.from.objectId, c.from.portId));
    const b = anchors.get(portKey(c.to.objectId, c.to.portId));
    const t = pillText(c, lookup, numbers);
    return a && b ? [{ id: c.id, a, b, label: t ? (numbers ? { w: numberW(t), h: NUMBER_H } : { w: pillW(t), h: LABEL_H }) : undefined, bundle: bundles?.get(c.id) }] : [];
  });
  const byId = new Map(design.connections.map((c) => [c.id, c]));
  // With a key, the label counts every cable the legend lists under it; without, the ones running right there.
  const textOf = (here: string[], all: string[], key: string) => {
    const cables = (keys ? all : here).map((id) => byId.get(id)!);
    return keys ? `${key} · ${trunkLabel(cables, lookup, false)}` : trunkLabel(cables, lookup);
  };
  const routed = routeBundled(wanted, boxes, ROUTING, (here, all) => ({
    w: pillW(textOf(here, all, "B00")),
    h: LABEL_H,
    // Every bundle in the legend has to be found on the drawing, so a short one shows just its key.
    short: keys ? { w: pillW("B00"), h: LABEL_H } : undefined,
  }));
  const routes = new Map(routed.routes.map((r) => [r.id, r]));
  const trunks = routed.trunks.map((t, i) => ({ ...t, key: `B${i + 1}`, text: t.short ? `B${i + 1}` : textOf(t.labelled, t.cables, `B${i + 1}`) }));
  // A trunk's label speaks for its cables.
  const inTrunk = new Set(trunks.flatMap((t) => t.cables));

  // The drawing's extent: everything, plus cables and labels routed round the outside.
  const contentW = Math.max(x - COL_GAP, 200);
  const contentH = Math.max(0, ...areaFrames.map((f) => f.box.y + f.box.h), ...racks.map((r) => r.box.y + r.box.h));
  let x0 = 0;
  let y0 = 0;
  let x1 = contentW;
  let y1 = Math.max(contentH, 120);
  for (const r of routes.values())
    for (const p of [...r.points, ...(r.label ? labelReach(r.label) : [])]) {
      x0 = Math.min(x0, p.x);
      y0 = Math.min(y0, p.y);
      x1 = Math.max(x1, p.x);
      y1 = Math.max(y1, p.y);
    }
  for (const t of trunks)
    for (const p of t.label ? labelReach(t.label, pillW(t.text) / 2) : []) {
      x0 = Math.min(x0, p.x);
      y0 = Math.min(y0, p.y);
      x1 = Math.max(x1, p.x);
      y1 = Math.max(y1, p.y);
    }
  return { areaFrames, racks, anchors, routes, trunks, inTrunk, x0, y0, w: x1 - x0, h: y1 - y0, contentH };
}

/** One bundle in a drawing's legend: its key on the drawing, where it runs, and every cable in it by type. */
export interface BundleLegendRow {
  key: string;
  /** "Stage to RK-01", or "Within RK-01". */
  where: string;
  count: number;
  /** "C-001–C-004 · Cat6A", or "4 × Cat6A" for cables without IDs yet. */
  cables: string[];
}

/** What each trunk on a drawing contains, for the same `aspect` the drawing is made with (`flowSvg` with `keys`). */
export function flowBundleLegend(design: RoomDesign, fallback: ProductLookup, aspect?: number): BundleLegendRow[] {
  const lookup = designLookup(design, fallback);
  const byId = new Map(design.connections.map((c) => [c.id, c]));
  const place = (objectId: string) => {
    const o = design.objects.find((x) => x.id === objectId);
    const at = o?.placement;
    if (at?.kind === "area") return design.areas.find((a) => a.id === at.areaId)?.name ?? o!.ref;
    if (at?.kind === "rack") return design.racks.find((r) => r.id === at.rackId)?.ref ?? o!.ref;
    return o?.ref ?? "";
  };
  return layoutFlow(design, fallback, aspect, { keys: true }).trunks.map((t) => {
    const cables = t.cables.map((id) => byId.get(id)!);
    const [from, to] = [place(cables[0]!.from.objectId), place(cables[0]!.to.objectId)];
    const types = new Map<string, Connection[]>();
    for (const c of cables) types.set(cableType(c, lookup), [...(types.get(cableType(c, lookup)) ?? []), c]);
    return {
      key: t.key,
      where: from === to ? `Within ${from}` : `${from} to ${to}`,
      count: cables.length,
      cables: [...types].flatMap(([type, list]) => {
        const tags = list.flatMap((c) => (c.cable.tag ? [c.cable.tag] : []));
        const untagged = list.length - tags.length;
        return [...(tags.length ? [`${cableIdRanges(tags, Infinity)} · ${type}`] : []), ...(untagged ? [`${untagged} × ${type}`] : [])];
      }),
    };
  });
}

/**
 * The flowmap of a design as an SVG string. The drawing scales to fit the box it is put in
 * (width and height 100%); `width`/`height` only set its default size.
 */
export function flowSvg(
  design: RoomDesign,
  fallback: ProductLookup,
  opts: { width?: number; height?: number; /** Width ÷ height of the box it goes in: wide maps wrap into rows to fill it. */ aspect?: number } & FlowBundling = {},
): string {
  const lookup = designLookup(design, fallback);
  const lay = layoutFlow(design, lookup, opts.aspect, opts);
  const M = 40;
  const vw = lay.w + 2 * M;
  const vh = lay.h + 2 * M;
  const vx = lay.x0 - M;
  const vy = lay.y0 - M;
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
        `<rect x="${box.x}" y="${box.y}" width="${box.w}" height="${CARD_HEAD}" fill="${PANEL}" rx="3"/>`,
        `<line x1="${box.x}" y1="${box.y + CARD_HEAD}" x2="${box.x + box.w}" y2="${box.y + CARD_HEAD}" stroke="${INK}" stroke-width=".6"/>`,
        text(box.x + 8, box.y + 14.5, clip(o.name, 28), { size: 8.5, weight: 500 }),
        text(box.x + box.w - 8, box.y + 14.5, o.ref, { size: 7, mono: true, anchor: "end", fill: GREY }),
        text(box.x + 8, box.y + CARD_HEAD + 11, clip(productLine(o), 38), { size: 7, fill: o.productId ? INK : GREY }),
      );
      const top = box.y + CARD_HEAD + PRODUCT_H + PORT_ROW / 2 + 2;
      if (!o.ports.length) parts.push(text(box.x + 8, top + 3, "No ports", { size: 6.5, fill: GREY }));
      // The connector stands beside the name, towards the middle of the card.
      const connector = (p: (typeof o.ports)[number], y: number, out: boolean) => {
        const t = clip(besideName(p.name, opts.connector?.(o, p)), 14);
        const dx = 7 + clip(p.name, 16).length * 3.9 + 6;
        if (t) parts.push(text(out ? box.x + box.w - dx : box.x + dx, y + 2.4, t, { size: 6, mono: true, fill: GREY, anchor: out ? "end" : undefined }));
      };
      portsIn(o).forEach((p, i) => {
        const y = top + i * PORT_ROW;
        connector(p, y, false);
        parts.push(`<circle cx="${box.x}" cy="${y}" r="2.2" fill="${PAPER}" stroke="${INK}" stroke-width=".8"/>`, text(box.x + 7, y + 2.4, clip(p.name, 16), { size: 6.5, mono: true }));
      });
      portsOut(o).forEach((p, i) => {
        const y = top + i * PORT_ROW;
        connector(p, y, true);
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
      text(b.x + 8, b.y + 22, clip(product ? `${productLabel(product)} · ${r.rack.sizeU}U` : `${r.rack.sizeU}U rack`, 40), { size: 6.5, fill: PANEL }),
    );
    for (let u = 0; u < r.rack.sizeU; u++) {
      const y = r.rows[u]!;
      parts.push(
        `<line x1="${b.x + PAD}" y1="${y}" x2="${b.x + b.w - PAD}" y2="${y}" stroke="${PANEL}" stroke-width=".7"/>`,
        text(b.x + PAD + 2, (y + r.rows[u + 1]!) / 2 + 2.5, String(r.rack.sizeU - u), { size: 6, mono: true, fill: GREY }),
      );
    }
    for (const { o, box } of r.devices) {
      if (isBlankPanel(o)) {
        parts.push(`<rect x="${box.x}" y="${box.y}" width="${box.w}" height="${box.h}" fill="${PAPER}" stroke="${GREY}" stroke-width=".4" rx="2"/>`, text(box.x + box.w / 2, box.y + box.h / 2 + 2.3, "Blank", { size: 6, fill: GREY, anchor: "middle" }));
        continue;
      }
      parts.push(
        `<rect x="${box.x}" y="${box.y}" width="${box.w}" height="${box.h}" fill="${PANEL}" stroke="${INK}" stroke-width=".8" rx="2"/>`,
        text(box.x + 6, box.y + Math.min(box.h / 2 + 3, 12), clip(`${o.ref} ${o.name}`, box.w > 120 ? 34 : 16), { size: 7 }),
      );
    }
  }

  // Cables, routed as in the editor, labels where they don't collide.
  const labels: string[] = [];
  const label = (t: string, mid: CableRoute["label"]) => {
    if (!t || !mid) return;
    const [w, h, size] = opts.numbers ? [numberW(t), NUMBER_H, 9] : [pillW(t), LABEL_H, 6];
    labels.push(
      mid.turned ? `<g transform="rotate(-90 ${mid.x.toFixed(1)} ${mid.y.toFixed(1)})">` : "<g>",
      `<rect x="${(mid.x - w / 2).toFixed(1)}" y="${(mid.y - h / 2).toFixed(1)}" width="${w.toFixed(1)}" height="${h}" rx="${h / 2}" fill="${PAPER}" stroke="${INK}" stroke-width=".5"/>`,
      text(mid.x, mid.y + (opts.numbers ? 3.2 : 2.2), t, { size, mono: true, anchor: "middle" }),
      "</g>",
    );
  };
  design.connections.forEach((c) => {
    const route = cableRoute(lay, c);
    if (!route) return;
    const done = !!c.cable.productId;
    cables.push(
      `<path d="${roundedCablePath(route.points, RADIUS)}" fill="none" stroke="${INK}" stroke-width="${done ? 0.9 : 0.8}"${done ? "" : ` stroke-dasharray="3 2"`}/>`,
    );
    if (!lay.inTrunk.has(c.id)) label(pillText(c, lookup, opts.numbers), route.label);
  });
  for (const t of lay.trunks) {
    for (const p of t.paths) cables.push(`<path d="${roundedCablePath(p, RADIUS)}" fill="none" stroke="${INK}" stroke-width="2.4"/>`);
    label(t.text, t.label);
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${opts.width ?? vw}" height="${opts.height ?? vh}" viewBox="${vx} ${vy} ${vw} ${vh}" preserveAspectRatio="xMidYMid meet">${frames.join("")}${cables.join("")}${parts.join("")}${labels.join(
    "",
  )}</svg>`;
}

/**
 * The flowmap as a DXF drawing for CAD: the same arrangement as flowSvg, one layer
 * per kind of thing (areas, devices, ports, racks, cables, cable labels) so they
 * can be switched on and off. Drawing units are the drawing's own (not to scale).
 */
export function flowDxf(design: RoomDesign, fallback: ProductLookup, opts: { title?: string } & FlowBundling = {}): string {
  return drawFlow(new Dxf({ units: "none" }), design, fallback, opts).toString();
}

/** Draw the flowmap with a pen (DXF or Visio): one layer per kind of thing, in the map's own units. */
export function drawFlow<P extends DrawingPen>(d: P, design: RoomDesign, fallback: ProductLookup, opts: { title?: string } & FlowBundling = {}): P {
  const lookup = designLookup(design, fallback);
  const lay = layoutFlow(design, lookup, undefined, opts);
  d.layer("AREAS", 8, { dashed: true })
    .layer("DEVICES", 7)
    .layer("PORTS", 5)
    .layer("RACKS", 7)
    .layer("CABLES", 3)
    .layer("CABLES-UNSPECIFIED", 2, { dashed: true })
    .layer("CABLE-TRUNKS", 3)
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
      const y = r.rows[u]!;
      d.line("RACKS", b.x + PAD, y, b.x + b.w - PAD, y);
      d.text("RACKS", b.x + PAD + 2, (y + r.rows[u + 1]!) / 2 + 2.5, String(r.rack.sizeU - u), 4);
    }
    for (const { o, box } of r.devices) {
      d.rect("DEVICES", box.x, box.y, box.w, box.h);
      d.text("DEVICES", box.x + 6, box.y + Math.min(box.h / 2 + 3, 12), isBlankPanel(o) ? "Blank" : `${o.ref} ${o.name}`, 5);
    }
  }

  const label = (t: string, at: CableRoute["label"]) => {
    if (!t || !at) return;
    // Just above a level run, or just left of an upright one, reading up it.
    if (at.turned) d.text("CABLE-LABELS", at.x - 2, at.y, t.toUpperCase(), 4, { align: "center", rotationDeg: -90 });
    else d.text("CABLE-LABELS", at.x, at.y - 2, t.toUpperCase(), 4, { align: "center" });
  };
  design.connections.forEach((c) => {
    const route = cableRoute(lay, c);
    if (!route) return;
    const done = !!c.cable.productId;
    d.polyline(done ? "CABLES" : "CABLES-UNSPECIFIED", route.points);
    if (!lay.inTrunk.has(c.id)) label([c.cable.tag, cableLabel(c, lookup)].filter(Boolean).join(" "), route.label);
  });
  // Every cable keeps its own line; the shared stretches are marked on a layer of their own.
  for (const t of lay.trunks) {
    for (const p of t.paths) d.polyline("CABLE-TRUNKS", p);
    label(t.text, t.label);
  }
  return d;
}
