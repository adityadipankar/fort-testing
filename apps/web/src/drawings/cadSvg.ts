import {
  Arc, AttributeDefinition, BlockTypeFlags, Circle, Dimension, DwgReader, DxfReader, Ellipse, Face3D, Hatch, Insert, LayerFlags, Leader, Line, LwPolyline, MLine, MText, MultiLeader, PolyfaceMesh, Polyline, Polyline3D, ProxyCircle, ProxyCircularArc, ProxyPolyline, Solid, Spline, TextEntity,
  type BlockRecord, type CadDocument, type Color, type Entity, type Layer, type LineType,
} from "@node-projects/acad-ts";
import { CAD_LINE } from "./crop";

/**
 * A DWG or DXF drawing as an SVG of its lines, like the one planSvg.ts makes of
 * a PDF page, so it is cleaned up, cropped and placed the same way (Aditya,
 * 2026-12-24). Each shape says which layer it is on, and the parts of a block
 * (a door, a chair) say which one they belong to.
 */

/** The page's longest side, in units, and how many steps each has: under half a millimeter in a 200 m drawing. */
const PAGE = 2400;
const STEP = 200;
/** Clear space around the drawing, as a part of its longest side. */
const MARGIN = 0.02;
/** A block with more shapes than this is a drawing of its own, not a thing in one. */
const BLOCK_SHAPES = 150;
const MAX_DEPTH = 12;
/** A hatch finer than this is a flat gray instead. */
const HATCH_LINES = 4000;
/** Capital letters stand this high in a font of size 1. */
const CAPITALS = 0.716;
const LINE_SPACING = 5 / 3;

/** Millimeters to a drawing unit, by AutoCAD's own numbers for them. No unit says nothing. */
const UNIT_MM: Record<number, number> = { 1: 25.4, 2: 304.8, 3: 1_609_344, 4: 1, 5: 10, 6: 1000, 7: 1_000_000, 9: 0.0254, 10: 914.4, 14: 100, 15: 10_000, 16: 100_000, 21: 304.8006, 22: 25.40005, 23: 914.4018 };
/** A drawing said to be smaller or larger than this has its unit wrong. */
const [LEAST_MM, MOST_MM] = [1000, 20_000_000];

export interface CadSvg {
  svg: string;
  width: number;
  height: number;
  /** Null when the file doesn't say what its units are. */
  mmPerUnit: number | null;
  /** Other drawings it shows that aren't in the file. */
  missing: string[];
}
/** How wide words are in a font of size 1. */
export type Measure = (text: string) => number;

type P = { x: number; y: number; z?: number };
type Matrix = [number, number, number, number, number, number];
type Box = [number, number, number, number];
interface Look {
  layer: string;
  gray: number;
  fill: boolean;
  dash: number[];
  /** In drawing units; 0 for a plain line. */
  wide: number;
  /** One thing, however many parts it has. */
  whole: boolean;
  group?: number;
  block?: string;
}
/** Move, line, curve and close, each followed by its points, in drawing units. */
interface Drawn {
  look: Look;
  path: number[];
  box: Box;
}
interface Words {
  look: Look;
  text: string;
  /** From the words' own space, size 1 and standing on the line, to the drawing's. */
  at: Matrix;
  width: number;
  box: Box;
}
interface Around {
  layer?: string;
  color?: Color;
  lineType?: LineType;
  group?: number;
  block?: string;
  depth: number;
}
const [MOVE, LINE, CURVE, CLOSE] = [0, 1, 2, 4];

const IDENTITY: Matrix = [1, 0, 0, 1, 0, 0];
const times = (m: Matrix, n: Matrix): Matrix => [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3], m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]];
const move = (x: number, y: number): Matrix => [1, 0, 0, 1, x, y];
const turn = (a: number): Matrix => [Math.cos(a), Math.sin(a), -Math.sin(a), Math.cos(a), 0, 0];
const size = (x: number, y = x): Matrix => [x, 0, 0, y, 0, 0];
const on = (m: Matrix, x: number, y: number): [number, number] => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
const scaleOf = (m: Matrix) => Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2]));

/** From an entity's own flat plane to the drawing's, seen from above. Most lie in it already; a mirrored one faces down. */
function plane(m: Matrix, normal: P | undefined, z = 0): Matrix {
  const [nx, ny, nz] = [normal?.x ?? 0, normal?.y ?? 0, normal?.z ?? 1];
  if (!nx && !ny && nz >= 0) return m;
  // AutoCAD's "arbitrary axis" rule.
  let ax = Math.abs(nx) < 1 / 64 && Math.abs(ny) < 1 / 64 ? [nz, 0, -nx] : [-ny, nx, 0];
  const len = Math.hypot(...ax) || 1;
  ax = ax.map((v) => v / len);
  const ay = [ny * ax[2]! - nz * ax[1]!, nz * ax[0]! - nx * ax[2]!];
  return times(m, [ax[0]!, ax[1]!, ay[0]!, ay[1]!, nx * z, ny * z]);
}

const grow = (b: Box, x: number, y: number) => {
  if (x < b[0]) b[0] = x;
  if (y < b[1]) b[1] = y;
  if (x > b[2]) b[2] = x;
  if (y > b[3]) b[3] = y;
};
const NOWHERE = (): Box => [Infinity, Infinity, -Infinity, -Infinity];

/** Draws in an entity's own space. */
class Pen {
  readonly path: number[] = [];
  readonly box = NOWHERE();
  constructor(private m: Matrix) {}
  private put(x: number, y: number) {
    const [u, v] = on(this.m, x, y);
    this.path.push(u, v);
    grow(this.box, u, v);
  }
  move(p: P) {
    this.path.push(MOVE);
    this.put(p.x, p.y);
  }
  line(p: P) {
    this.path.push(LINE);
    this.put(p.x, p.y);
  }
  close() {
    this.path.push(CLOSE);
  }
  run(points: readonly P[], closed = false) {
    points.forEach((p, i) => (i ? this.line(p) : this.move(p)));
    if (closed) this.close();
  }
  /** Part of an ellipse around c, with u and v its half axes. */
  arc(c: P, u: P, v: P, from: number, sweep: number, start = true) {
    const at = (a: number, du = Math.cos(a), dv = Math.sin(a)): P => ({ x: c.x + u.x * du + v.x * dv, y: c.y + u.y * du + v.y * dv });
    if (start) this.move(at(from));
    const n = Math.max(1, Math.ceil(Math.abs(sweep) / (Math.PI / 2) - 1e-9));
    const step = sweep / n;
    const k = (4 / 3) * Math.tan(step / 4);
    for (let i = 0; i < n; i++) {
      const [a, b] = [from + i * step, from + (i + 1) * step];
      this.path.push(CURVE);
      for (const p of [at(a, Math.cos(a) - k * Math.sin(a), Math.sin(a) + k * Math.cos(a)), at(b, Math.cos(b) + k * Math.sin(b), Math.sin(b) - k * Math.cos(b)), at(b)]) this.put(p.x, p.y);
    }
  }
  /** On to the next corner of a polyline; a bulge is a quarter of the arc's angle, as a tangent. */
  bulge(a: P, b: P, bulge: number) {
    if (!bulge) return this.line(b);
    const sweep = 4 * Math.atan(bulge);
    const [dx, dy] = [b.x - a.x, b.y - a.y];
    const h = (1 / bulge - bulge) / 4;
    const c = { x: (a.x + b.x) / 2 - dy * h, y: (a.y + b.y) / 2 + dx * h };
    const r = Math.hypot(a.x - c.x, a.y - c.y);
    this.arc(c, { x: r, y: 0 }, { x: 0, y: r }, Math.atan2(a.y - c.y, a.x - c.x), sweep, false);
  }
}

/** How dark a color prints. Screens show drawings on black, so most of their colors only tell lines apart. */
function lineGray(c: Color): number {
  if (c.isTrueColor) {
    const [r = 0, g = 0, b = 0] = c.getRgb();
    return Math.max(r, g, b) - Math.min(r, g, b) < 16 && r < 224 ? Math.min(0.7, r / 255) : 0;
  }
  return ({ 8: 0.5, 9: 0.7, 251: 0.3, 252: 0.45, 253: 0.6, 254: 0.75 } as Record<number, number>)[c.index] ?? 0;
}
function fillGray(c: Color): number {
  if (c.isTrueColor) {
    const [r = 0, g = 0, b = 0] = c.getRgb();
    return Math.max(0.4, (0.299 * r + 0.587 * g + 0.114 * b) / 255);
  }
  return ({ 0: 0.5, 7: 0.5, 8: 0.6, 9: 0.8, 250: 0.4, 251: 0.5, 252: 0.6, 253: 0.75, 254: 0.9, 255: 1 } as Record<number, number>)[c.index] ?? 0.8;
}
const hex = (gray: number) => `#${Math.round(gray * 255).toString(16).padStart(2, "0").repeat(3)}`;
const xml = (s: string) => s.replace(/[\u0000-\u001f]/g, "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

/** AutoCAD's codes for signs a keyboard doesn't have, and for underlining. */
const signs = (s: string) => s.replace(/%%([cdp%])/gi, (_, c: string) => ({ c: "Ø", d: "°", p: "±", "%": "%" })[c.toLowerCase()]!).replace(/%%[uok]/gi, "");

/** How high each paragraph of formatted words is, as a part of the text's own height: \\H0.7x makes what follows smaller. */
export function heightsOf(value: string, own: number): number[] {
  const out: number[] = [];
  const outer: number[] = [];
  let now = 1;
  let first: number | null = null;
  for (const [all, code, rest] of value.matchAll(/\\([PNXpACcFfHhQTWS])([^;\\{}]*;)?|\\.|[{}]|[^\\{}]/gs)) {
    if (code === "P" || code === "N") (out.push(first ?? now), (first = null));
    else if (code === "H") {
      const n = parseFloat(rest ?? "");
      if (n > 0) now = /x;$/i.test(rest!) ? now * n : own > 0 ? n / own : now;
    } else if (all === "{") outer.push(now);
    else if (all === "}") now = outer.pop() ?? now;
    else if ((!code || code === "S") && all.trim()) first ??= now;
  }
  out.push(first ?? now);
  return out;
}

/** A line type as lengths of line and gap, in drawing units. */
function dashOf(t: LineType, scale: number): number[] {
  const out: number[] = [];
  for (const { length } of t.segments) {
    const gap = length < 0;
    if (gap === (out.length % 2 === 1)) out.push(Math.abs(length) * scale);
    else if (out.length) out[out.length - 1]! += Math.abs(length) * scale;
  }
  return out.length % 2 ? [] : out;
}

/**
 * The reader takes a leader's pointer to one of its block's fields for the
 * block the leader is in, and then gives up on the file. Those pointers aren't
 * needed, so they become remarks (999), in place, before it reads them.
 */
export function plainLeaders(file: Uint8Array): Uint8Array {
  const text = new TextDecoder("latin1");
  const BINARY = "AutoCAD Binary DXF";
  if (text.decode(file.subarray(0, BINARY.length)) === BINARY) return file;
  let at = 0;
  const line = (): [number, number] => {
    let end = file.indexOf(10, at);
    if (end < 0) end = file.length;
    const found: [number, number] = [at, end];
    at = end + 1;
    return found;
  };
  let [leader, inside] = [false, false];
  while (at < file.length) {
    const [a, b] = line();
    const [c, d] = line();
    // Anything longer isn't a code, and codes 0, 100 and 330 are all that matter here.
    if (b - a > 8) continue;
    const code = text.decode(file.subarray(a, b)).trim();
    if (code === "0") [leader, inside] = [d - c < 16 && /^(MULTI|M)LEADER$/.test(text.decode(file.subarray(c, d)).trim()), false];
    else if (leader && code === "100") inside ||= text.decode(file.subarray(c, d)).trim() !== "AcDbEntity";
    else if (leader && inside && code === "330") file.fill(57, file.indexOf(51, a), file.indexOf(48, a) + 1);
  }
  return file;
}

const bytes = (b: Uint8Array) => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
export function readCad(file: Uint8Array, name: string): CadDocument {
  const dwg = String.fromCharCode(...file.subarray(0, 4)) === "AC10";
  if (!dwg && !/\.dxf$/i.test(name)) throw new Error("That file isn't a DWG or DXF drawing.");
  try {
    if (dwg) return new DwgReader(bytes(file)).read();
    // A DXF says a layer is off with a color below 0. The reader takes that for one far above any there is, and says so.
    const off = new Set<string>();
    const doc = new DxfReader(plainLeaders(file), (_, e) => {
      const m = /^Wrong index (\d+) for layer (.*)$/.exec(e.message);
      if (m && Number(m[1]) > 0x7fff) off.add(m[2]!);
    }).read();
    for (const l of doc.layers ?? []) if (off.has(l.name)) l.isOn = false;
    return doc;
  } catch {
    throw new Error("That drawing couldn't be read. In AutoCAD, save it as a DXF or as an AutoCAD 2018 DWG, and try again.");
  }
}

export function cadSvg(doc: CadDocument, measure: Measure = (t) => t.length * 0.55): CadSvg {
  const items: (Drawn | Words)[] = [];
  const missing = new Set<string>();
  const byName = new Map([...(doc.layers ?? [])].map((l) => [l.name, l]));
  const seen = (l: Layer) => l.isOn && !(l.layerFlags & LayerFlags.Frozen) && l.plotFlag && l.name.toLowerCase() !== "defpoints";
  const ltScale = doc.header?.lineTypeScale || 1;
  let groups = 0;

  const sizes = new Map<BlockRecord, number>();
  const shapesOf = (b: BlockRecord | null, depth = 0): number => {
    if (!b || depth > MAX_DEPTH) return 0;
    if (!sizes.has(b)) {
      sizes.set(b, 0);
      let n = 0;
      for (const e of b.entities) n += e instanceof Insert ? 1 + shapesOf(e.block, depth + 1) : 1;
      sizes.set(b, n);
    }
    return sizes.get(b)!;
  };

  const block = (b: BlockRecord | null | undefined, m: Matrix, inside: Around) => {
    if (!b || inside.depth > MAX_DEPTH) return;
    for (const e of b.getSortedEntities()) draw(e, m, inside);
  };

  const draw = (e: Entity, m: Matrix, inside: Around): void => {
    if (e.isInvisible) return;
    // What a block has on layer 0 goes on the layer the block is on.
    const layer = (e.layer.name === "0" && inside.layer && byName.get(inside.layer)) || e.layer;
    if (e instanceof Insert ? layer.layerFlags & LayerFlags.Frozen : !seen(layer)) return;
    const color = e.color.isByLayer ? layer.color : e.color.isByBlock ? (inside.color ?? layer.color) : e.color;
    const byLayer = e.lineType.name.toLowerCase() === "bylayer";
    const lineType = byLayer ? layer.lineType : e.lineType.name.toLowerCase() === "byblock" ? (inside.lineType ?? layer.lineType) : e.lineType;
    const look = (over: Partial<Look> = {}): Look => ({
      layer: layer.name,
      gray: over.fill ? fillGray(color) : lineGray(color),
      fill: false,
      dash: over.fill ? [] : dashOf(lineType, ltScale * (e.lineTypeScale || 1) * scaleOf(m)),
      wide: 0,
      whole: inside.group !== undefined,
      group: inside.group,
      block: inside.block,
      ...over,
    });
    const put = (pen: Pen, over?: Partial<Look>) => {
      if (pen.path.length && pen.box.every(Number.isFinite)) items.push({ look: look(over), path: pen.path, box: pen.box });
    };
    /** Words from where they start, `down` the lines, in the entity's space. */
    const words = (text: string, at: Matrix, height: number, along: number, wide = 1, fit?: number) => {
      const t = signs(text).replace(/\s+/g, " ").trimEnd();
      const width = measure(t);
      if (!t.trim() || !(height > 0) || !(width > 0)) return;
      const font = height / CAPITALS;
      const stretch = fit ? fit / (width * font) : wide;
      const box = NOWHERE();
      const put = times(at, times([font * stretch, 0, 0, font, 0, 0], move(-along * width, 0)));
      for (const [x, y] of [[0, -0.2], [width, -0.2], [0, 0.8], [width, 0.8]]) grow(box, ...on(put, x!, y!));
      if (box.every(Number.isFinite)) items.push({ look: look({ gray: Math.min(0.5, lineGray(color)) }), text: t, at: put, width, box });
    };
    const lines = (label: MText, at: Matrix, height: number, attach: number, width: number, spacing = 1) => {
      const out: { t: string; h: number }[] = [];
      const heights = heightsOf(label.value, height);
      for (const [i, line] of label.getPlainTextLines().entries()) {
        const h = height * (heights[i] ?? 1);
        const font = h / CAPITALS;
        let now = "";
        for (const word of line.split(" ")) {
          const next = now ? `${now} ${word}` : word;
          if (now && width > 0 && measure(signs(next)) * font > width * 1.02) (out.push({ t: now, h }), (now = word));
          else now = next;
        }
        out.push({ t: now, h });
      }
      const down = (i: number) => out[i]!.h * LINE_SPACING * (spacing || 1);
      const tall = out.reduce((sum, { h }, i) => sum + (i ? down(i) : h), 0);
      const [row, col] = [Math.floor((attach - 1) / 3), (attach - 1) % 3];
      let y = (row * tall) / 2;
      out.forEach(({ t, h }, i) => {
        y -= i ? down(i) : h;
        words(t, times(at, move(0, y)), h, col / 2);
      });
    };
    const arrow = (tip: P, from: P, len: number, flat = m) => {
      const d = Math.hypot(tip.x - from.x, tip.y - from.y);
      if (!(len > 0) || !d) return;
      const [x, y] = [((from.x - tip.x) / d) * len, ((from.y - tip.y) / d) * len];
      const pen = new Pen(flat);
      pen.run([tip, { x: tip.x + x - y / 6, y: tip.y + y + x / 6 }, { x: tip.x + x + y / 6, y: tip.y + y - x / 6 }], true);
      put(pen, { fill: true, gray: lineGray(color) });
    };

    if (e instanceof Insert) {
      const b = e.block;
      if (b && b.blockFlags & (BlockTypeFlags.XRef | BlockTypeFlags.XRefOverlay) && ![...b.entities].length) missing.add(b.name);
      const flat = plane(m, e.normal, e.insertPoint.z);
      const base = b?.blockEntity?.basePoint ?? { x: 0, y: 0 };
      // Small ones are one thing. In a larger one, each thing in it is.
      const group = inside.group ?? (shapesOf(b) <= BLOCK_SHAPES ? groups++ : undefined);
      const name = inside.block ?? (group === undefined ? undefined : (b?.source?.name ?? b?.name));
      const next: Around = { layer: layer.name, color, lineType, group, block: name, depth: inside.depth + 1 };
      const frame = times(flat, times(move(e.insertPoint.x, e.insertPoint.y), turn(e.rotation)));
      for (let r = 0; r < Math.max(1, e.rowCount); r++)
        for (let c = 0; c < Math.max(1, e.columnCount); c++) block(b, times(times(frame, move(c * e.columnSpacing, r * e.rowSpacing)), times(size(e.xScale, e.yScale), move(-base.x, -base.y))), next);
      for (const a of e.attributes ?? []) if (!(Number(a.flags) & 1)) draw(a, m, { ...next, layer: layer.name });
      return;
    }
    if (e instanceof Dimension) {
      if (!e.block)
        try {
          e.updateBlock();
        } catch {
          return;
        }
      return block(e.block, m, { layer: layer.name, color, lineType, group: inside.group ?? groups++, block: inside.block, depth: inside.depth + 1 });
    }
    if (e instanceof Line) {
      const pen = new Pen(m);
      pen.run([e.startPoint, e.endPoint]);
      return put(pen);
    }
    if (e instanceof Circle) {
      const pen = new Pen(plane(m, e.normal, e.center.z));
      const sweep = e instanceof Arc ? (((e.endAngle - e.startAngle) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI) || 2 * Math.PI : 2 * Math.PI;
      pen.arc(e.center, { x: e.radius, y: 0 }, { x: 0, y: e.radius }, e instanceof Arc ? e.startAngle : 0, sweep);
      return put(pen);
    }
    if (e instanceof Ellipse) {
      const pen = new Pen(m);
      const [u, n] = [e.majorAxisEndPoint, e.normal];
      const r = e.radiusRatio;
      const v = { x: (n.y * u.z - n.z * u.y) * r, y: (n.z * u.x - n.x * u.z) * r };
      const sweep = (((e.endParameter - e.startParameter) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
      pen.arc(e.center, u, v, e.startParameter, sweep < 1e-6 ? 2 * Math.PI : sweep);
      return put(pen);
    }
    if (e instanceof PolyfaceMesh) {
      const at = [...e.vertices].map((v) => (v as unknown as { location: P }).location);
      const pen = new Pen(m);
      for (const f of e.faces) {
        const corners = [f.index1, f.index2, f.index3, f.index4].flatMap((i) => (i ? [at[Math.abs(i) - 1]] : [])).filter((p) => !!p);
        if (corners.length > 1) pen.run(corners, corners.length > 2);
      }
      return put(pen);
    }
    if (e instanceof LwPolyline || e instanceof Polyline) {
      type Corner = { location: P; bulge: number; startWidth: number; endWidth: number; flags: number };
      // What a smoothed polyline was drawn from isn't part of it.
      const corners = ([...e.vertices] as unknown as Corner[]).filter((v) => v.location && !(e instanceof Polyline && v.flags & 16));
      if (corners.length < 2) return;
      const flat = e instanceof Polyline3D ? m : plane(m, e.normal, e.elevation);
      const same = e instanceof LwPolyline ? e.constantWidth : 0;
      const wide = same || Math.max(0, ...corners.map((c) => Math.min(c.startWidth, c.endWidth)));
      const pen = new Pen(flat);
      pen.move(corners[0]!.location);
      const count = corners.length - (e.isClosed ? 0 : 1);
      for (let i = 0; i < count; i++) {
        const [a, b] = [corners[i]!, corners[(i + 1) % corners.length]!];
        if (!same && a.startWidth !== a.endWidth && !a.bulge) {
          // It narrows: an arrowhead, usually.
          const [dx, dy] = [b.location.x - a.location.x, b.location.y - a.location.y];
          const len = Math.hypot(dx, dy) || 1;
          const side = (p: P, w: number): P => ({ x: p.x - (dy / len) * (w / 2), y: p.y + (dx / len) * (w / 2) });
          const head = new Pen(flat);
          head.run([side(a.location, a.startWidth), side(b.location, a.endWidth), side(b.location, -a.endWidth), side(a.location, -a.startWidth)], true);
          put(head, { fill: true, gray: lineGray(color) });
        }
        if (e.isClosed && i === count - 1 && !a.bulge) pen.close();
        else pen.bulge(a.location, b.location, a.bulge);
      }
      return put(pen, { wide: wide * scaleOf(flat), whole: inside.group !== undefined });
    }
    if (e instanceof Spline) {
      if (!e.controlPoints.length && e.fitPoints.length > 1) e.updateFromFitPoints();
      const { success, points } = e.tryPolygonalVertexes(Math.min(400, Math.max(24, e.controlPoints.length * 8)));
      const pen = new Pen(m);
      pen.run(success ? points : e.fitPoints.length > 1 ? e.fitPoints : e.controlPoints, e.isClosed);
      return put(pen);
    }
    if (e instanceof Hatch) {
      const flat = plane(m, e.normal, e.elevation);
      const loops = e.paths.map((p) => p.getPoints(48)).filter((l) => l.length > 2);
      if (!loops.length) return;
      const filled = (gray?: number) => {
        const pen = new Pen(flat);
        loops.forEach((l) => pen.run(l, true));
        put(pen, { fill: true, whole: true, ...(gray === undefined ? {} : { gray }) });
      };
      if (e.isSolid || !e.pattern?.lines.length) return filled();
      const pen = new Pen(flat);
      if (!hatch(pen, loops, e.pattern.lines)) return filled(0.9);
      return put(pen, { whole: true, dash: [] });
    }
    if (e instanceof MText) {
      return lines(e, times(m, times(move(e.insertPoint.x, e.insertPoint.y), turn(e.rotation))), e.height, e.attachmentPoint || 1, e.rectangleWidth, e.lineSpacing);
    }
    if (e instanceof TextEntity) {
      // A block's own fields: each place it is used has its values.
      if (e instanceof AttributeDefinition) return;
      const [h, v] = [Number(e.horizontalAlignment), Number(e.verticalAlignment)];
      const fitted = h === 3 || h === 5;
      const from = (h || v) && !fitted ? e.alignmentPoint : e.insertPoint;
      const flat = plane(m, e.normal, from.z);
      const [dx, dy] = [e.alignmentPoint.x - from.x, e.alignmentPoint.y - from.y];
      const fit = fitted ? Math.hypot(dx, dy) : 0;
      const down = h === 4 ? 0.5 : [0, -0.2, 0.5, 1][v]!;
      return words(e.value, times(times(flat, times(move(from.x, from.y), turn(fit ? Math.atan2(dy, dx) : e.rotation))), move(0, -down * e.height)), e.height, h === 1 || h === 4 ? 0.5 : h === 2 ? 1 : 0, e.widthFactor || 1, fit || undefined);
    }
    if (e instanceof Solid || e instanceof Face3D) {
      const solid = e instanceof Solid;
      const pen = new Pen(solid ? plane(m, e.normal, e.firstCorner.z) : m);
      // A solid's corners go across, not around.
      pen.run(solid ? [e.firstCorner, e.secondCorner, e.fourthCorner, e.thirdCorner] : [e.firstCorner, e.secondCorner, e.thirdCorner, e.fourthCorner], true);
      return put(pen, solid ? { fill: true } : {});
    }
    if (e instanceof MLine) {
      const count = Math.max(0, ...e.vertices.map((v) => v.segments.length));
      const pen = new Pen(m);
      for (let i = 0; i < count; i++)
        pen.run(e.vertices.map((v) => ({ x: v.position.x + v.miter.x * (v.segments[i]?.parameters[0] ?? 0), y: v.position.y + v.miter.y * (v.segments[i]?.parameters[0] ?? 0) })), !!(Number(e.flags) & 2));
      return put(pen);
    }
    if (e instanceof Leader) {
      const pen = new Pen(m);
      pen.run(e.vertices);
      put(pen);
      if (e.arrowHeadEnabled && e.vertices.length > 1) arrow(e.vertices[0]!, e.vertices[1]!, (e.style?.arrowSize ?? 0) * (e.style?.scaleFactor || 1));
      return;
    }
    if (e instanceof MultiLeader) {
      const c = e.contextData;
      const label = c.hasTextContents && c.textLabel ? new MText(c.textLabel) : null;
      const attach = Math.min(3, Math.max(1, Number(c.textAttachmentPoint) || 1));
      // Where a leader meets its words doesn't come out of a DXF: then it is the end nearest its tip.
      const meets = (tip: P): P => {
        const wide = label ? Math.max(...label.getPlainTextLines().map((t) => measure(signs(t)))) * (c.textHeight / CAPITALS) : 0;
        const left = c.textLocation.x - ((attach - 1) / 2) * wide;
        return { x: Math.abs(tip.x - left) < Math.abs(tip.x - left - wide) ? left - c.landingGap : left + wide + c.landingGap, y: c.textLocation.y - c.textHeight / 2 };
      };
      inside = { ...inside, group: inside.group ?? groups++ };
      const pen = new Pen(m);
      for (const root of c.leaderRoots) {
        const [end, d] = [root.connectionPoint, root.direction];
        const lost = !end.x && !end.y && !d.x && !d.y;
        for (const line of root.lines) {
          if (!line.points.length || (lost && !label)) continue;
          const points = [...line.points, lost ? meets(line.points[line.points.length - 1]!) : end];
          pen.run(points);
          if (points.length > 1) arrow(points[0]!, points[1]!, c.arrowheadSize);
        }
        if (!lost && e.enableDogleg && root.landingDistance) pen.run([end, { x: end.x + d.x * root.landingDistance, y: end.y + d.y * root.landingDistance }]);
      }
      put(pen);
      if (label) {
        lines(label, times(m, times(move(c.textLocation.x, c.textLocation.y), turn(c.textRotation))), c.textHeight, attach, c.boundaryWidth, c.lineSpacingFactor);
      } else if (c.hasContentsBlock && c.blockContent) {
        const [p, s] = [c.blockContentLocation, c.blockContentScale];
        // Its place doesn't always come out of a DXF either.
        if (p.x || p.y) block(c.blockContent, times(m, times(move(p.x, p.y), times(turn(c.blockContentRotation), size(s.x || 1, s.y || 1)))), { layer: layer.name, color, lineType, group: inside.group, block: inside.block, depth: inside.depth + 1 });
      }
      return;
    }
    // What AutoCAD Architecture and the like add comes with a picture of itself.
    const pen = new Pen(m);
    for (const g of e.proxyGeometries ?? []) {
      if (g instanceof ProxyPolyline) pen.run(g.points);
      else if (g instanceof ProxyCircle) pen.arc(g.center, { x: g.radius, y: 0 }, { x: 0, y: g.radius }, 0, 2 * Math.PI);
      else if (g instanceof ProxyCircularArc) {
        const [d, up] = [g.startVectorDirection, g.normal.z < 0 ? -1 : 1];
        pen.arc(g.center, { x: d.x * g.radius, y: d.y * g.radius }, { x: -d.y * g.radius * up, y: d.x * g.radius * up }, 0, g.sweepAngle);
      }
    }
    put(pen, { whole: true });
  };

  block(doc.modelSpace, IDENTITY, { depth: 0 });
  // Some keep the whole drawing on a sheet.
  const sheet = !items.length;
  if (sheet) block(doc.paperSpace, IDENTITY, { depth: 0 });
  const shown = nearby(items);
  if (!shown.length) throw new Error(missing.size ? `This file only points to other drawings (${[...missing].join(", ")}). Ask for one with them bound in.` : "There is nothing in this drawing to show.");

  // ── The page ────────────────────────────────────────────────────────────
  const all = NOWHERE();
  for (const { box } of shown) (grow(all, box[0], box[1]), grow(all, box[2], box[3]));
  const longest = Math.max(all[2] - all[0], all[3] - all[1]) || 1;
  const pad = longest * MARGIN;
  const k = PAGE / (longest + 2 * pad);
  const [width, height] = [(all[2] - all[0] + 2 * pad) * k, (all[3] - all[1] + 2 * pad) * k];
  const page: Matrix = [k * STEP, 0, 0, -k * STEP, (pad - all[0]) * k * STEP, (all[3] + pad) * k * STEP];
  const thin = Math.round(PAGE * CAD_LINE * STEP);

  const out: string[] = [];
  let style = "";
  let d: string[] = [];
  const flush = () => {
    if (d.length) out.push(`<path ${style} d="${d.join("")}"/>`);
    d = [];
  };
  const names = new Map<string, string>();
  const named = (s: string) => names.get(s) ?? (names.set(s, xml(s)), names.get(s)!);
  for (const item of shown) {
    const { look: l } = item;
    const own = `data-l="${named(l.layer)}"${l.group === undefined ? "" : ` data-g="${l.group}"`}${l.block === undefined ? "" : ` data-b="${named(l.block)}"`}`;
    if ("text" in item) {
      flush();
      // A size of its own, as browsers don't draw letters a pixel high well.
      const at = times(times(page, item.at), [0.01, 0, 0, -0.01, 0, 0]).map((v) => +v.toFixed(3));
      out.push(`<text transform="matrix(${at.join(" ")})" font-family="Arial, sans-serif" font-size="100" fill="${hex(l.gray)}" textLength="${+(item.width * 100).toFixed(2)}" lengthAdjust="spacingAndGlyphs" ${own}>${xml(item.text)}</text>`);
      continue;
    }
    const dash = l.dash.map((v) => Math.max(thin, Math.round(v * k * STEP)));
    const dashed = l.dash.reduce((a, b) => a + b, 0) * k * STEP > 3 * thin;
    const s = l.fill
      ? `fill="${hex(l.gray)}" fill-rule="evenodd"${l.whole ? ` class="g"` : ""} ${own}`
      : `fill="none" stroke="${hex(l.gray)}"${l.wide * k * STEP > thin ? ` stroke-width="${Math.round(l.wide * k * STEP)}"` : ""}${dashed ? ` stroke-dasharray="${dash.join(" ")}"` : ""}${l.whole ? ` class="g"` : ""} ${own}`;
    // Things that are one stay a path each; a block's parts share one.
    if (s !== style || (l.whole && l.group === undefined)) (flush(), (style = s));
    d.push(written(item.path, page));
  }
  flush();
  const mm = sheet ? undefined : UNIT_MM[Number(doc.header?.insUnits ?? 0)];
  const plausible = mm && longest * mm >= LEAST_MM && longest * mm <= MOST_MM;
  return {
    svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${+width.toFixed(2)}" height="${+height.toFixed(2)}" viewBox="0 0 ${Math.round(width * STEP)} ${Math.round(height * STEP)}" stroke-width="${thin}">${out.join("")}</svg>`,
    width,
    height,
    mmPerUnit: plausible ? mm / k : null,
    missing: [...missing],
  };
}

/** A path in whole steps, from point to point. */
function written(path: number[], m: Matrix): string {
  let s = "";
  let [px, py, sx, sy] = [0, 0, 0, 0];
  for (let i = 0; i < path.length; ) {
    const op = path[i++]!;
    if (op === CLOSE) {
      s += "z";
      [px, py] = [sx, sy];
      continue;
    }
    const n = op === CURVE ? 3 : 1;
    const rel: number[] = [];
    const [fx, fy] = [px, py];
    for (let j = 0; j < n; j++, i += 2) {
      const [x, y] = on(m, path[i]!, path[i + 1]!).map(Math.round) as [number, number];
      rel.push(x - fx, y - fy);
      [px, py] = [x, y];
    }
    if (op === MOVE) {
      s += s ? `m${rel[0]} ${rel[1]}` : `M${px} ${py}`;
      [sx, sy] = [px, py];
    } else s += (op === CURVE ? "c" : "l") + rel.join(" ").replace(/ -/g, "-");
  }
  return s;
}

/** Without the odd thing left far from the drawing, which would make all of it a speck. */
function nearby<T extends { box: Box }>(items: T[]): T[] {
  let kept = items;
  for (let round = 0; round < 8; round++) {
    const was = kept.length;
    for (const axis of [0, 1] as const) {
      const by = [...kept].sort((a, b) => a.box[axis] - b.box[axis]);
      let end = -Infinity;
      for (const [i, { box }] of by.entries()) {
        const gap = box[axis] - end;
        const few = Math.min(i, by.length - i);
        if (i && few <= by.length * 0.02) {
          const first = by[0]!.box[axis];
          const last = by.reduce((m, b) => Math.max(m, b.box[axis + 2]!), -Infinity);
          const main = i > by.length / 2 ? end - first : last - box[axis];
          if (gap > main) {
            kept = i > by.length / 2 ? by.slice(0, i) : by.slice(i);
            break;
          }
        }
        end = Math.max(end, box[axis + 2]!);
      }
    }
    if (kept.length === was) break;
  }
  // In the order they are drawn.
  if (kept.length === items.length) return items;
  const keep = new Set(kept);
  return items.filter((i) => keep.has(i));
}

/** A pattern's lines inside the loops. False when there are too many to be worth drawing. */
function hatch(pen: Pen, loops: P[][], lines: readonly { angle: number; basePoint: P; offset: P; dashLengths: number[] }[]): boolean {
  let count = 0;
  for (const { angle, basePoint, offset, dashLengths } of lines) {
    const [c, s] = [Math.cos(angle), Math.sin(angle)];
    // Along the lines, and across them.
    const turned = loops.map((l) => l.map((p) => [(p.x - basePoint.x) * c + (p.y - basePoint.y) * s, (p.y - basePoint.y) * c - (p.x - basePoint.x) * s] as const));
    const shift = offset.x * c + offset.y * s;
    const apart = offset.y * c - offset.x * s;
    if (Math.abs(apart) < 1e-9) continue;
    const across = turned.flat().map((p) => p[1]);
    const [lo, hi] = [across.reduce((a, b) => Math.min(a, b)), across.reduce((a, b) => Math.max(a, b))].map((v) => v / apart).sort((a, b) => a - b) as [number, number];
    if (hi - lo > HATCH_LINES) return false;
    const period = dashLengths.reduce((a, b) => a + Math.abs(b), 0);
    for (let i = Math.ceil(lo); i <= hi; i++) {
      const y = i * apart;
      const cuts: number[] = [];
      for (const l of turned)
        for (let j = 0; j < l.length; j++) {
          const [a, b] = [l[j]!, l[(j + 1) % l.length]!];
          if (a[1] <= y !== b[1] <= y) cuts.push(a[0] + ((y - a[1]) / (b[1] - a[1])) * (b[0] - a[0]));
        }
      cuts.sort((a, b) => a - b);
      const line = (x0: number, x1: number) => {
        count++;
        pen.run([x0, x1].map((x) => ({ x: basePoint.x + x * c - y * s, y: basePoint.y + x * s + y * c })));
      };
      for (let j = 0; j + 1 < cuts.length; j += 2) {
        const [x0, x1] = [cuts[j]!, cuts[j + 1]!];
        if (!period) line(x0, x1);
        else {
          if ((x1 - x0) / period > HATCH_LINES) return false;
          let x = i * shift + Math.floor((x0 - i * shift) / period) * period;
          while (x < x1 && count <= HATCH_LINES)
            for (const len of dashLengths) {
              const [a, b] = [Math.max(x0, x), Math.min(x1, x + Math.abs(len))];
              // A dot is as long as it is wide.
              if (len >= 0 && b >= a) line(a, len ? b : a + period / 200);
              x += Math.abs(len);
            }
        }
        if (count > HATCH_LINES) return false;
      }
    }
  }
  return true;
}
