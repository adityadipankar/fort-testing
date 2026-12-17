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
} from "@signal/core";
import { colors, fontFamily, palette } from "@signal/tokens";

export const esc = (s: string | number) =>
  String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

// Sketch colours from the design tokens (resolved to hex: these SVGs also go into PDFs).
const C = colors("light");
const INK = palette.info[600];
const MARKER = C["bg-marker"];
const HATCH = C["line-subtle"];
const PAPER = C["bg-surface-raised"];
const FILL = C["bg-canvas"];
const MONO = fontFamily.mono.replace(/"/g, "'");

function unionBounds(list: Bounds[]): Bounds | null {
  if (list.length === 0) return null;
  return boundsOf(list.flatMap((b) => [{ x: b.minX, y: b.minY }, { x: b.maxX, y: b.maxY }]));
}

function shapePath(s: Shape, map: (p: Point) => Point): string {
  if (s.kind === "circle") {
    const [c, e] = s.points as [Point, Point];
    const cc = map(c);
    const r = Math.hypot(map(e).x - cc.x, map(e).y - cc.y);
    return `<circle cx="${cc.x}" cy="${cc.y}" r="${r}" fill="url(#hatch)" stroke="${INK}" stroke-width="1.5"/>`;
  }
  const pts = shapeVertices(s).map(map);
  const d = pts.map((p, i) => `${i ? "L" : "M"}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ") + (isClosedShape(s) ? " Z" : "");
  return `<path d="${d}" fill="${isClosedShape(s) ? "url(#hatch)" : "none"}" stroke="${INK}" stroke-width="1.5"/>`;
}

/**
 * Plan view of a survey as an SVG string (for the PDF report).
 * When `areaId` is given only that area's shape and objects are drawn.
 */
export function sketchSvg(design: RoomDesign, opts: { areaId?: string; width?: number; height?: number } = {}): string {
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
    `<defs><pattern id="hatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="6" stroke="${HATCH}" stroke-width="1"/></pattern></defs>`,
  );
  for (const s of shapes) parts.push(shapePath(s, map));
  for (const f of design.sketch.fixtures.filter((f) => inArea(f.position))) {
    const p = map(f.position);
    parts.push(
      f.kind === "door"
        ? `<path d="M${p.x},${p.y} h12 a12,12 0 0,1 -12,12" fill="none" stroke="${MARKER}" stroke-dasharray="2 2" transform="rotate(${f.rotationDeg} ${p.x} ${p.y})"/>`
        : `<rect x="${p.x - 9}" y="${p.y - 3}" width="18" height="6" fill="${PAPER}" stroke="${MARKER}" transform="rotate(${f.rotationDeg} ${p.x} ${p.y})"/>`,
    );
  }
  for (const o of objects) {
    const p = map((o.placement as { position: Point }).position);
    const label = esc(getObjectType(o.objectType)?.refPrefix ?? o.ref.split("-")[0] ?? "");
    const square = o.mount === "floor";
    parts.push(
      square
        ? `<rect x="${p.x - 8}" y="${p.y - 8}" width="16" height="16" fill="${FILL}" stroke="${MARKER}"/>`
        : `<circle cx="${p.x}" cy="${p.y}" r="8" fill="${FILL}" stroke="${MARKER}"/>`,
      `<text x="${p.x}" y="${p.y + 2.5}" font-size="6.5" text-anchor="middle" font-family="${MONO}" fill="${MARKER}">${label}</text>`,
    );
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">${parts.join("")}</svg>`;
}
