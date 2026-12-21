import {
  boundsOf,
  getObjectType,
  isClosedShape,
  shapeBounds,
  shapeVertices,
  type Bounds,
  type Point,
  type RoomDesign,
  type Shape,
  fixtureTransform,
} from "@signal/core";
import { colors, fontFamily, opacity, palette } from "@signal/tokens";

export const esc = (s: string | number) =>
  String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

// Sketch colours from the design tokens (resolved to hex: these SVGs also go into PDFs).
const C = colors("light");
const MONO = fontFamily.mono.replace(/"/g, "'");
const SANS = `'Report Sans', 'Merriweather Sans', Arial, sans-serif`;

interface Tone {
  ink: string;
  marker: string;
  hatch: string;
  paper: string;
  fill: string;
  /** Solid fill under the hatch of closed shapes. */
  floor: string;
  line: number;
}
const TONES: Record<"app" | "print", Tone> = {
  app: { ink: palette.info[600], marker: C["bg-marker"], hatch: C["line-subtle"], paper: C["bg-surface-raised"], fill: C["bg-canvas"], floor: "none", line: 1.5 },
  // Exported PDFs: architectural drawing look (dark ink, warm sand floor) to match the report pages.
  print: { ink: palette.print.ink, marker: palette.print.ink, hatch: palette.print.hatch, paper: palette.print.paper, fill: palette.print.paper, floor: palette.print.sand, line: 1.2 },
};

function unionBounds(list: Bounds[]): Bounds | null {
  if (list.length === 0) return null;
  return boundsOf(list.flatMap((b) => [{ x: b.minX, y: b.minY }, { x: b.maxX, y: b.maxY }]));
}

/** A drawn outline. Areas are hatched over the floor tint; a plain object (a table, a pillar) is just its outline. */
function shapePath(s: Shape, map: (p: Point) => Point, t: Tone, hatch: string, area = true, wash = false): string {
  // A washed area is a faint flat tint of the ink instead of the hatch over the floor tint.
  const fill = wash ? `${t.ink}" fill-opacity="${opacity.wash}` : `url(#${hatch})`;
  if (s.kind === "circle") {
    const [c, e] = s.points as [Point, Point];
    const cc = map(c);
    const r = Math.hypot(map(e).x - cc.x, map(e).y - cc.y);
    const under = !area || wash || t.floor === "none" ? "" : `<circle cx="${cc.x}" cy="${cc.y}" r="${r}" fill="${t.floor}"/>`;
    return `${under}<circle class="sv-shape" cx="${cc.x}" cy="${cc.y}" r="${r}" fill="${area ? fill : "none"}" stroke="${t.ink}" stroke-width="${t.line}"/>`;
  }
  const pts = shapeVertices(s).map(map);
  const closed = isClosedShape(s) && area;
  const d = pts.map((p, i) => `${i ? "L" : "M"}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ") + (isClosedShape(s) ? " Z" : "");
  const under = closed && !wash && t.floor !== "none" ? `<path d="${d}" fill="${t.floor}"/>` : "";
  return `${under}<path class="sv-shape" d="${d}" fill="${closed ? fill : "none"}" stroke="${t.ink}" stroke-width="${t.line}"/>`;
}

/**
 * Plan view of a survey as an SVG string (for the PDF report).
 * Each part carries an `sv-*` class, so the web app can restyle it with the canvas's theme tokens.
 * When `areaId` is given only that area's shape and objects are drawn.
 */
export function sketchSvg(
  design: RoomDesign,
  opts: {
    areaId?: string;
    width?: number;
    height?: number;
    tone?: "app" | "print";
    /** Name each area and write each object's full reference beside it (exported drawings). */
    labels?: boolean;
    /**
     * Proposal sketch pages: object symbols and their type labels drawn this many times larger,
     * each area named in its own case where its name clears the objects, and areas washed
     * with a faint tint instead of hatched. The editor and the other drawings leave it out.
     */
    page?: { objectScale: number };
  } = {},
): string {
  const tone = opts.tone ?? "app";
  const t = TONES[tone];
  const hatch = `hatch-${tone}`;
  const width = opts.width ?? 480;
  const height = opts.height ?? 220;
  const area = opts.areaId ? design.areas.find((a) => a.id === opts.areaId) : undefined;
  const shapes = area ? design.sketch.shapes.filter((s) => s.id === area.shapeId) : design.sketch.shapes;
  const objects = design.objects.filter(
    (o) =>
      o.placement.kind !== "rack" &&
      o.placement.position &&
      (!area || (o.placement.kind === "area" && o.placement.areaId === area.id)),
  );
  const bounds = unionBounds([
    ...shapes.map(shapeBounds),
    ...objects.map((o) => {
      const p = (o.placement as { position: Point }).position;
      return { minX: p.x, minY: p.y, maxX: p.x, maxY: p.y };
    }),
  ]);
  if (!bounds) return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"></svg>`;
  const pad = 20;
  const w = Math.max(bounds.maxX - bounds.minX, 500);
  const h = Math.max(bounds.maxY - bounds.minY, 500);
  const scale = Math.min((width - 2 * pad) / w, (height - 2 * pad) / h);
  const ox = (width - w * scale) / 2 - bounds.minX * scale;
  const oy = (height - h * scale) / 2 - bounds.minY * scale;
  const map = (p: Point): Point => ({ x: p.x * scale + ox, y: p.y * scale + oy });
  const inArea = (p: Point) => !area || shapes.some((s) => {
    const b = shapeBounds(s);
    return p.x >= b.minX && p.x <= b.maxX && p.y >= b.minY && p.y <= b.maxY;
  });

  const parts: string[] = [];
  parts.push(
    `<defs><pattern id="${hatch}" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line class="sv-hatch" x1="0" y1="0" x2="0" y2="6" stroke="${t.hatch}" stroke-width="1"/></pattern></defs>`,
  );
  for (const s of shapes) parts.push(shapePath(s, map, t, hatch, design.areas.some((a) => a.shapeId === s.id), !!opts.page));
  for (const f of design.sketch.fixtures.filter((f) => inArea(f.position))) {
    const p = map(f.position);
    parts.push(
      f.kind === "door"
        ? `<g class="sv-door" fill="none" stroke="${t.marker}" transform="${fixtureTransform(f, p, 12)}"><path d="M${p.x},${p.y - 2} v4 M${p.x + 12},${p.y - 2} v4" stroke-width="1"/><path d="M${p.x + 12},${p.y} a12,12 0 0,1 -12,12" stroke-width=".5"/><rect x="${p.x - 2}" y="${p.y}" width="2" height="12" fill="${t.paper}" stroke-width="1"/></g>`
        : `<g class="sv-window" fill="none" stroke="${t.marker}" transform="${fixtureTransform(f, p, 18)}"><path d="M${p.x - 9},${p.y - 2} v4 M${p.x + 9},${p.y - 2} v4" stroke-width="1"/><path d="M${p.x - 9},${p.y - 2} h18 M${p.x - 9},${p.y + 2} h18 M${p.x - 9},${p.y} h18" stroke-width=".5"/></g>`,
    );
  }
  for (const o of objects) {
    const p = map((o.placement as { position: Point }).position);
    const label = esc(getObjectType(o.objectType)?.refPrefix ?? o.ref.split("-")[0] ?? "");
    const square = o.mount === "floor";
    const k = opts.page?.objectScale ?? 1;
    const r = 8 * k;
    parts.push(
      `<g class="sv-obj" data-id="${esc(o.id)}">`,
      square
        ? `<rect class="sv-object" x="${p.x - r}" y="${p.y - r}" width="${2 * r}" height="${2 * r}" fill="${t.fill}" stroke="${t.marker}"/>`
        : `<circle class="sv-object" cx="${p.x}" cy="${p.y}" r="${r}" fill="${t.fill}" stroke="${t.marker}"/>`,
      `<text class="sv-label" x="${p.x}" y="${p.y + 2.5 * k}" font-size="${6.5 * k}" text-anchor="middle" font-family="${MONO}" fill="${t.marker}">${label}</text>`,
      opts.labels ? `<text class="sv-ref" x="${p.x}" y="${p.y + 17}" font-size="6" text-anchor="middle" font-family="${MONO}" fill="${t.ink}">${esc(o.ref)}</text>` : "",
      `</g>`,
    );
  }
  if (opts.labels) {
    for (const a of design.areas) {
      const s = a.shapeId ? shapes.find((x) => x.id === a.shapeId) : undefined;
      if (!s) continue;
      const b = shapeBounds(s);
      const c = map({ x: (b.minX + b.maxX) / 2, y: b.minY });
      parts.push(
        `<text class="sv-area" x="${c.x.toFixed(1)}" y="${(c.y + 13).toFixed(1)}" font-size="8" font-weight="500" letter-spacing=".04em" text-anchor="middle" font-family="${SANS}" fill="${t.ink}">${esc(
          a.name.toUpperCase(),
        )}</text>`,
      );
    }
  }
  if (opts.page && !opts.labels) parts.push(...areaNames(design, shapes, objects.map((o) => map((o.placement as { position: Point }).position)), map, t, 8 * opts.page.objectScale));
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">${parts.join("")}</svg>`;
}

/**
 * Area names for proposal sketch pages. Each name goes inside its area, near the top edge, the bottom
 * edge or the middle, whichever spot clears the object symbols (radius `r`) best.
 */
function areaNames(design: RoomDesign, shapes: Shape[], objects: Point[], map: (p: Point) => Point, t: Tone, r: number): string[] {
  const size = 11;
  const out: string[] = [];
  for (const a of design.areas) {
    const s = a.shapeId ? shapes.find((x) => x.id === a.shapeId) : undefined;
    if (!s) continue;
    const b = shapeBounds(s);
    const tl = map({ x: b.minX, y: b.minY });
    const br = map({ x: b.maxX, y: b.maxY });
    const cx = (tl.x + br.x) / 2;
    const half = (a.name.length * size * 0.56) / 2;
    const spots = [tl.y + size + 6, br.y - 7, (tl.y + br.y) / 2 + size / 3];
    const clash = (y: number) =>
      objects.filter((p) => Math.abs(p.x - cx) < half + r + 2 && p.y > y - size - r - 2 && p.y < y + r + 3).length;
    const y = spots.reduce((best, y) => (clash(y) < clash(best) ? y : best), spots[0]!);
    out.push(
      `<text class="sv-area" x="${cx.toFixed(1)}" y="${y.toFixed(1)}" font-size="${size}" font-weight="500" text-anchor="middle" font-family="${SANS}" fill="${t.ink}">${esc(a.name)}</text>`,
    );
  }
  return out;
}
