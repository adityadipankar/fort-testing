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
import { colors, fontFamily, palette } from "@signal/tokens";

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
  /** An area's outline, where it differs from a plain object's. */
  area?: { stroke: string; line: number; dash: string };
  /** Outline width of the objects placed on the plan. */
  object: number;
}
const TONES: Record<"app" | "print", Tone> = {
  app: { ink: palette.info[600], marker: C["bg-marker"], hatch: C["line-subtle"], paper: C["bg-surface-raised"], fill: C["bg-canvas"], floor: "none", line: 1.5, object: 1 },
  // Proposals, reports and exported drawings: areas look as they do on the app's sketch canvas
  // (pale teal floor, quiet hatch, dashed outline), with the report pages' dark ink for everything else.
  print: {
    ink: palette.print.ink,
    marker: palette.print.ink,
    hatch: palette.neutral[300],
    paper: palette.print.white,
    fill: palette.print.white,
    floor: palette.neutral[200],
    line: 1.2,
    area: { stroke: palette.neutral[400], line: 1, dash: "4 2.5" },
    object: 1.5,
  },
};

function unionBounds(list: Bounds[]): Bounds | null {
  if (list.length === 0) return null;
  return boundsOf(list.flatMap((b) => [{ x: b.minX, y: b.minY }, { x: b.maxX, y: b.maxY }]));
}

/** A drawn outline. Areas are hatched over the floor tint; a plain object (a table, a pillar) is just its outline. */
function shapePath(s: Shape, map: (p: Point) => Point, t: Tone, hatch: string, area = true): string {
  const edge = area && t.area && isClosedShape(s) ? t.area : undefined;
  const outline = edge
    ? `stroke="${edge.stroke}" stroke-width="${edge.line}" stroke-dasharray="${edge.dash}"`
    : `stroke="${t.ink}" stroke-width="${t.line}"`;
  if (s.kind === "circle") {
    const [c, e] = s.points as [Point, Point];
    const cc = map(c);
    const r = Math.hypot(map(e).x - cc.x, map(e).y - cc.y);
    const under = !area || t.floor === "none" ? "" : `<circle cx="${cc.x}" cy="${cc.y}" r="${r}" fill="${t.floor}"/>`;
    return `${under}<circle class="sv-shape" cx="${cc.x}" cy="${cc.y}" r="${r}" fill="${area ? `url(#${hatch})` : "none"}" ${outline}/>`;
  }
  const pts = shapeVertices(s).map(map);
  const closed = isClosedShape(s) && area;
  const d = pts.map((p, i) => `${i ? "L" : "M"}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ") + (isClosedShape(s) ? " Z" : "");
  const under = closed && t.floor !== "none" ? `<path d="${d}" fill="${t.floor}"/>` : "";
  return `${under}<path class="sv-shape" d="${d}" fill="${closed ? `url(#${hatch})` : "none"}" ${outline}/>`;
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
  for (const s of shapes) parts.push(shapePath(s, map, t, hatch, design.areas.some((a) => a.shapeId === s.id)));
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
    parts.push(
      `<g class="sv-obj" data-id="${esc(o.id)}">`,
      square
        ? `<rect class="sv-object" x="${p.x - 8}" y="${p.y - 8}" width="16" height="16" fill="${t.fill}" stroke="${t.marker}" stroke-width="${t.object}"/>`
        : `<circle class="sv-object" cx="${p.x}" cy="${p.y}" r="8" fill="${t.fill}" stroke="${t.marker}" stroke-width="${t.object}"/>`,
      `<text class="sv-label" x="${p.x}" y="${p.y + 2.5}" font-size="6.5" text-anchor="middle" font-family="${MONO}" fill="${t.marker}">${label}</text>`,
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
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">${parts.join("")}</svg>`;
}
