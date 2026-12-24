import type { PDFPageProxy } from "pdfjs-dist";

/**
 * One PDF page as an SVG of its own lines, so a floor plan stays sharp at any
 * size (Aditya, 2026-12-24). It walks the page's drawing instructions the way
 * pdf.js draws them on a canvas, in shades of gray: on a sheet the plan sits
 * quietly behind the devices.
 *
 * Every point is worked out in page units here, so lines that look the same can
 * share one path, and a sheet with hundreds of thousands of them stays small.
 */

/** Steps to a page unit (1/72 in): points are whole numbers in the file, about 0.007 mm apart on the page. */
const STEP = 50;
/** The thinnest line, in page units, so it still prints. PDFs ask for "as thin as it goes" with 0. */
const HAIRLINE = 0.3;
/** The longest side of a picture kept inside the drawing. */
const MAX_IMAGE_PX = 2400;
/** What stands in for a pattern or a gradient. */
const PATTERN_GRAY = 0.85;

type Matrix = [number, number, number, number, number, number];
type Box = [number, number, number, number];
type Ops = Record<string, number>;
interface OpList {
  fnArray: number[];
  argsArray: unknown[][];
}
interface Lookup {
  get(id: string): unknown;
}
/** Picture data as pdf.js hands it over. */
export interface RawImage {
  width: number;
  height: number;
  data?: Uint8Array | Uint8ClampedArray;
  /** 1: a bit a pixel, 2: RGB, 3: RGBA. */
  kind?: number;
  bitmap?: CanvasImageSource;
}
interface Font {
  loadedName: string;
  fontMatrix?: Matrix;
  isType3Font?: boolean;
  missingFile?: boolean;
  vertical?: boolean;
  bold?: boolean;
  italic?: boolean;
  charProcOperatorList?: Record<string, OpList>;
}
interface Glyph {
  width: number;
  fontChar: string;
  unicode: string;
  isSpace?: boolean;
  isInFont?: boolean;
  vmetric?: [number, number, number];
  accent?: { fontChar: string; offset: { x: number; y: number } };
  operatorListId?: string;
}

interface State {
  ctm: Matrix;
  fill: number | null;
  stroke: number | null;
  fillAlpha: number;
  strokeAlpha: number;
  lineWidth: number;
  cap: number;
  join: number;
  dash: number[];
  dashAt: number;
  /** What the clip leaves, as a box; and the clips that aren't one. */
  box: Box;
  clips: number[];
  font?: Font;
  size: number;
  direction: 1 | -1;
  charSpacing: number;
  wordSpacing: number;
  hScale: number;
  leading: number;
  rise: number;
  mode: number;
  text: Matrix;
  x: number;
  y: number;
  lineX: number;
  lineY: number;
}

const IDENTITY: Matrix = [1, 0, 0, 1, 0, 0];
const times = (m: Matrix, n: readonly number[]): Matrix => [
  m[0] * n[0]! + m[2] * n[1]!,
  m[1] * n[0]! + m[3] * n[1]!,
  m[0] * n[2]! + m[2] * n[3]!,
  m[1] * n[2]! + m[3] * n[3]!,
  m[0] * n[4]! + m[2] * n[5]! + m[4],
  m[1] * n[4]! + m[3] * n[5]! + m[5],
];
const scaleOf = (m: Matrix) => Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2]));
const CAPS = ["butt", "round", "square"];
const JOINS = ["miter", "round", "bevel"];
/** How many numbers follow each path instruction (pdf.js DrawOPS): move, line, curve, quadratic, close. */
const PATH_ARGS = [2, 2, 6, 4, 0];
const PATH_LETTER = "mlcq";

/** How dark a color prints, 0 (black) to 1 (white). */
export function grayOf(color: unknown): number {
  const m = typeof color === "string" ? /^#([\da-f]{2})([\da-f]{2})([\da-f]{2})/i.exec(color) : null;
  if (!m) return 0;
  const [r, g, b] = m.slice(1).map((h) => parseInt(h, 16) / 255) as [number, number, number];
  return 0.299 * r + 0.587 * g + 0.114 * b;
}
const hex = (gray: number) => {
  const v = Math.round(Math.min(1, Math.max(0, gray)) * 255).toString(16).padStart(2, "0");
  return `#${v}${v}${v}`;
};
const xml = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!).replace(/[\u0000-\u001f]/g, "");

export interface PlanSvg {
  svg: string;
  /** Lines, shapes and letters drawn. Next to none means the page is a picture of a drawing. */
  shapes: number;
  images: number;
}

export interface PlanSvgInput {
  list: OpList;
  ops: Ops;
  /** The page's size and the matrix from its own units to it, y down. */
  width: number;
  height: number;
  transform: readonly number[];
  objs: Lookup;
  commonObjs: Lookup;
  /** Whether a layer (optional content) is shown. */
  visible?: (group: unknown) => boolean;
  /** A picture as a data URL, in gray; null leaves it out. */
  image?: (img: RawImage, mask: number | null) => string | null;
}

export function planSvg(input: PlanSvgInput): PlanSvg {
  const { ops: O, width, height } = input;
  const out: string[] = [];
  const defs: string[] = [];
  let shapes = 0;
  let images = 0;

  // ── Writing ─────────────────────────────────────────────────────────────
  // Shapes drawn one after another in the same style go in one path.
  let style = "";
  let d: string[] = [];
  const flush = () => {
    if (d.length) out.push(`<path ${style} d="${d.join("")}"/>`);
    d = [];
  };
  const add = (s: string, path: string) => {
    if (s !== style) (flush(), (style = s));
    d.push(path);
  };
  const clipped = (clips: number[], box: Box | null) => {
    const all = [...clips.map((c) => `c${c}`), ...(box ? [boxClip(box)] : [])];
    return all.length ? all.map((c) => `url(#${c})`) : [];
  };
  const boxes = new Map<string, string>();
  const boxClip = (b: Box) => {
    const [x0, y0, x1, y1] = b.map((v) => Math.round(v * STEP)) as Box;
    const key = `${x0} ${y0} ${x1} ${y1}`;
    if (!boxes.has(key)) {
      boxes.set(key, `b${boxes.size}`);
      defs.push(`<clipPath id="b${boxes.size - 1}"><path d="M${x0} ${y0}H${x1}V${y1}H${x0}z"/></clipPath>`);
    }
    return boxes.get(key)!;
  };

  /** A path's instructions as SVG, in whole steps from point to point, with the box it fills. */
  const pathOf = (data: ArrayLike<number> | null | undefined, m: Matrix): { d: string; box: Box; rect: boolean } | null => {
    if (!data?.length) return null;
    const box: Box = [Infinity, Infinity, -Infinity, -Infinity];
    let s = "";
    let [px, py, sx, sy] = [0, 0, 0, 0];
    let first = true;
    // A box: only sideways and upright lines, between two values each way.
    const [xs, ys] = [new Set<number>(), new Set<number>()];
    let straight = true;
    let corners = 0;
    for (let i = 0; i < data.length; ) {
      const op = data[i++]!;
      const n = PATH_ARGS[op];
      if (n === undefined) break;
      if (op === 4) {
        s += "z";
        [px, py] = [sx, sy];
        continue;
      }
      const rel: number[] = [];
      const [fx, fy] = [px, py];
      for (let k = 0; k < n; k += 2) {
        const [x, y] = [data[i + k]!, data[i + k + 1]!];
        const [u, v] = [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
        if (u < box[0]) box[0] = u;
        if (v < box[1]) box[1] = v;
        if (u > box[2]) box[2] = u;
        if (v > box[3]) box[3] = v;
        const [a, b] = [Math.round(u * STEP), Math.round(v * STEP)];
        rel.push(a - fx, b - fy);
        if (k + 2 === n) [px, py] = [a, b];
      }
      i += n;
      if (op === 0) {
        [sx, sy] = [px, py];
        if (!first) straight = false;
        // From nothing, the first point is where it is.
        s += first ? `M${px} ${py}` : `m${rel[0]} ${rel[1]}`;
        first = false;
      } else {
        if (op > 1 || (px !== fx && py !== fy)) straight = false;
        s += PATH_LETTER[op] + rel.join(" ").replace(/ -/g, "-");
      }
      if (straight && corners < 8) (xs.add(px), ys.add(py), corners++);
    }
    if (!s || !Number.isFinite(box[0] + box[1] + box[2] + box[3])) return null;
    return { d: s, box, rect: straight && corners >= 4 && xs.size === 2 && ys.size === 2 };
  };

  const meet = (a: Box, b: Box): Box => [Math.max(a[0], b[0]), Math.max(a[1], b[1]), Math.min(a[2], b[2]), Math.min(a[3], b[3])];
  const within = (a: Box, b: Box) => a[0] >= b[0] - 0.05 && a[1] >= b[1] - 0.05 && a[2] <= b[2] + 0.05 && a[3] <= b[3] + 0.05;
  const page: Box = [0, 0, width, height];

  const base: State = {
    ctm: input.transform.slice(0, 6) as Matrix, fill: 0, stroke: 0, fillAlpha: 1, strokeAlpha: 1, lineWidth: 1, cap: 0, join: 0, dash: [], dashAt: 0,
    box: page, clips: [], size: 0, direction: 1, charSpacing: 0, wordSpacing: 0, hScale: 1, leading: 0, rise: 0, mode: 0, text: IDENTITY, x: 0, y: 0, lineX: 0, lineY: 0,
  };
  let st: State = { ...base };
  const stack: State[] = [];

  const draw = (path: ReturnType<typeof pathOf>, how: { fill?: boolean; stroke?: boolean; evenOdd?: boolean; words?: boolean }) => {
    if (!path) return;
    const lw = Math.max(HAIRLINE, st.lineWidth * scaleOf(st.ctm));
    const grow = how.stroke ? lw / 2 : 0;
    const b: Box = [path.box[0] - grow, path.box[1] - grow, path.box[2] + grow, path.box[3] + grow];
    const seen = meet(b, st.box);
    if (seen[0] > seen[2] || seen[1] > seen[3]) return;
    const attrs: string[] = [];
    if (how.fill && st.fill !== null && st.fillAlpha > 0) {
      if (st.fill !== 0) attrs.push(`fill="${hex(st.fill)}"`);
      if (st.fillAlpha < 1) attrs.push(`fill-opacity="${+st.fillAlpha.toFixed(3)}"`);
      if (how.evenOdd) attrs.push(`fill-rule="evenodd"`);
    } else attrs.push(`fill="none"`);
    const stroked = how.stroke && st.stroke !== null && st.strokeAlpha > 0;
    if (stroked) {
      attrs.push(`stroke="${hex(st.stroke!)}" stroke-width="${Math.round(lw * STEP)}"`);
      if (st.strokeAlpha < 1) attrs.push(`stroke-opacity="${+st.strokeAlpha.toFixed(3)}"`);
      if (st.cap) attrs.push(`stroke-linecap="${CAPS[st.cap]}"`);
      if (st.join) attrs.push(`stroke-linejoin="${JOINS[st.join]}"`);
      const dash = st.dash.map((v) => Math.round(v * scaleOf(st.ctm) * STEP));
      if (dash.some((v) => v > 0)) attrs.push(`stroke-dasharray="${dash.join(" ")}"${st.dashAt ? ` stroke-dashoffset="${Math.round(st.dashAt * scaleOf(st.ctm) * STEP)}"` : ""}`);
    } else if (attrs[0] === `fill="none"`) return;
    if (how.words) attrs.push(`class="t"`);
    shapes++;
    const clip = clipped(st.clips, within(b, st.box) || within(page, st.box) ? null : st.box);
    if (!clip.length) return add(attrs.join(" "), path.d);
    if (clip.length === 1) return add(`${attrs.join(" ")} clip-path="${clip[0]}"`, path.d);
    flush();
    out.push(clip.slice(1).map((c) => `<g clip-path="${c}">`).join("") + `<path ${attrs.join(" ")} clip-path="${clip[0]}" d="${path.d}"/>` + "</g>".repeat(clip.length - 1));
  };

  let clips = 0;
  const clipTo = (path: ReturnType<typeof pathOf>, evenOdd: boolean) => {
    if (!path) return void (st.box = [0, 0, -1, -1]);
    st.box = meet(st.box, path.box);
    if (path.rect) return;
    defs.push(`<clipPath id="c${clips}"><path${evenOdd ? ` clip-rule="evenodd"` : ""} d="${path.d}"/></clipPath>`);
    st.clips = [...st.clips, clips++];
  };

  const image = (img: RawImage | null | undefined, mask: boolean) => {
    if (!img) return;
    images++;
    const url = input.image?.(img, mask ? (st.fill ?? 0) : null);
    if (!url) return;
    flush();
    const m = st.ctm;
    const seen = clipped(st.clips, st.box);
    // A picture fills the unit square, standing on its foot.
    const t = times(m, [1 / img.width, 0, 0, -1 / img.height, 0, 1]).map((v) => +(v * STEP).toFixed(4));
    out.push(
      seen.map((c) => `<g clip-path="${c}">`).join("") +
        `<image width="${img.width}" height="${img.height}" preserveAspectRatio="none" transform="matrix(${t.join(" ")})"${st.fillAlpha < 1 ? ` opacity="${+st.fillAlpha.toFixed(3)}"` : ""} href="${url}"/>` +
        "</g>".repeat(seen.length),
    );
  };

  // ── Text ────────────────────────────────────────────────────────────────
  const glyphs = new Map<string, ArrayLike<number> | null>();
  const outline = (font: Font, char: string) => {
    const id = `${font.loadedName}_path_${char}`;
    if (!glyphs.has(id)) {
      let path: ArrayLike<number> | null = null;
      try {
        path = (input.commonObjs.get(id) as { path?: ArrayLike<number> } | null)?.path ?? null;
      } catch {
        // A letter the font has no shape for.
      }
      glyphs.set(id, path);
    }
    return glyphs.get(id);
  };
  const showText = (items: (Glyph | number | null)[]) => {
    const { font, size } = st;
    if (!font || !size) return;
    const fm = font.fontMatrix ?? [0.001, 0, 0, 0.001, 0, 0];
    const per = font.isType3Font ? size : size * fm[0]!;
    const h = st.hScale * st.direction;
    const hidden = (st.mode & 3) === 3;
    const how = { fill: (st.mode & 3) === 0 || (st.mode & 3) === 2, stroke: (st.mode & 3) === 1 || (st.mode & 3) === 2, words: true };
    // Words are a path of their own, so they can be picked and deleted as one.
    flush();
    style = "";
    // Type 3 letters are little drawings of their own.
    const at = times(times(st.ctm, st.text), [h, 0, 0, st.direction, st.x, st.y + st.rise]);
    let x = 0;
    let plain = "";
    for (const g of items) {
      if (g === null) continue;
      if (typeof g === "number") {
        x += ((font.vertical ? 1 : -1) * g * size) / 1000;
        continue;
      }
      const spacing = (g.isSpace ? st.wordSpacing : 0) + st.charSpacing;
      let width = g.width * per;
      let [gx, gy] = [x, 0];
      if (font.isType3Font) {
        width = g.width * fm[0]! * size;
        const list = g.operatorListId ? font.charProcOperatorList?.[g.operatorListId] : undefined;
        if (list && !hidden) {
          stack.push(st);
          st = { ...st, ctm: times(times(at, [size, 0, 0, size, x, 0]), fm) };
          const depth = stack.length;
          run(list);
          stack.length = depth;
          st = stack.pop()!;
        }
      } else {
        if (font.vertical && g.vmetric) {
          width = -g.vmetric[0] * per;
          [gx, gy] = [-g.vmetric[1] * per, -(x + g.vmetric[2] * per)];
        }
        if (!hidden) {
          const letter = (char: string, dx: number, dy: number) => {
            const keep = st.ctm;
            const lw = st.lineWidth;
            const m = times(at, [size, 0, 0, size, dx, dy]);
            const p = pathOf(outline(font, char), m);
            draw(p, how);
            st.ctm = keep;
            st.lineWidth = lw;
          };
          if (font.missingFile) plain += g.unicode;
          else if (g.isInFont !== false) {
            letter(g.fontChar, gx, gy);
            if (g.accent) letter(g.accent.fontChar, gx + size * g.accent.offset.x, gy + size * g.accent.offset.y);
          }
        }
      }
      x += font.vertical ? width - spacing * st.direction : width + spacing * st.direction;
    }
    if (plain.trim() && !hidden && st.fill !== null) {
      // The file leaves its font out: write the words in one that is always there, as wide as they should be.
      flush();
      shapes++;
      const t = times(at, [1, 0, 0, -1, 0, 0]).map((v) => +(v * STEP).toFixed(3));
      out.push(`<text transform="matrix(${t.join(" ")})" font-family="Arial, sans-serif" font-size="${size}"${font.bold ? ` font-weight="bold"` : ""}${font.italic ? ` font-style="italic"` : ""} fill="${hex(st.fill)}" textLength="${+Math.abs(x).toFixed(2)}" lengthAdjust="spacingAndGlyphs">${xml(plain)}</text>`);
    }
    flush();
    style = "";
    if (font.vertical) st.y -= x;
    else st.x += x * h;
  };

  // ── Instructions ────────────────────────────────────────────────────────
  let clip: "nonzero" | "evenodd" | null = null;
  /** Layers begun, and whether each is shown. */
  const layers: boolean[] = [];
  const shown = () => layers.every(Boolean);
  const object = (id: unknown): RawImage | null => {
    if (typeof id !== "string") return id as RawImage | null;
    try {
      return (id.startsWith("g_") ? input.commonObjs : input.objs).get(id) as RawImage | null;
    } catch {
      return null;
    }
  };

  function run({ fnArray, argsArray }: OpList) {
    for (let i = 0; i < fnArray.length; i++) {
      const a = (argsArray[i] ?? []) as never[];
      const n = a as unknown as number[];
      switch (fnArray[i]) {
        case O.save: stack.push({ ...st }); break;
        case O.restore: st = stack.pop() ?? st; break;
        case O.transform: st.ctm = times(st.ctm, n); break;
        case O.setLineWidth: st.lineWidth = n[0]!; break;
        case O.setLineCap: st.cap = n[0]!; break;
        case O.setLineJoin: st.join = n[0]!; break;
        case O.setDash: [st.dash, st.dashAt] = [[...(a[0] as unknown as number[])], n[1]!]; break;
        case O.setGState:
          for (const [k, v] of a[0] as unknown as [string, never][]) {
            if (k === "LW") st.lineWidth = v;
            else if (k === "LC") st.cap = v;
            else if (k === "LJ") st.join = v;
            else if (k === "D") [st.dash, st.dashAt] = [[...(v[0] as number[])], v[1]];
            else if (k === "CA") st.strokeAlpha = v;
            else if (k === "ca") st.fillAlpha = v;
            else if (k === "Font") setFont(v[0], v[1]);
          }
          break;
        case O.setFillRGBColor: st.fill = grayOf(a[0]); break;
        case O.setStrokeRGBColor: st.stroke = grayOf(a[0]); break;
        case O.setFillTransparent: st.fill = null; break;
        case O.setStrokeTransparent: st.stroke = null; break;
        case O.setFillColorN: st.fill = PATTERN_GRAY; break;
        case O.setStrokeColorN: st.stroke = PATTERN_GRAY; break;
        case O.clip: clip = "nonzero"; break;
        case O.eoClip: clip = "evenodd"; break;
        case O.constructPath: {
          const [op, data] = a as unknown as [number, [ArrayLike<number> | null]];
          const p = pathOf(data?.[0], st.ctm);
          if (shown() && op !== O.endPath)
            draw(p, {
              fill: op !== O.stroke && op !== O.closeStroke,
              stroke: op === O.stroke || op === O.closeStroke || op === O.fillStroke || op === O.eoFillStroke || op === O.closeFillStroke || op === O.closeEOFillStroke,
              evenOdd: op === O.eoFill || op === O.eoFillStroke || op === O.closeEOFillStroke,
            });
          if (clip) clipTo(p, clip === "evenodd");
          clip = null;
          break;
        }
        case O.paintFormXObjectBegin: {
          stack.push({ ...st });
          const [m, box] = a as unknown as [Matrix | null, Box | null];
          if (m) st.ctm = times(st.ctm, m);
          if (box) clipTo(pathOf([0, box[0], box[1], 1, box[2], box[1], 1, box[2], box[3], 1, box[0], box[3], 4], st.ctm), false);
          break;
        }
        case O.paintFormXObjectEnd: st = stack.pop() ?? st; break;
        case O.beginGroup: stack.push({ ...st }); break;
        case O.endGroup: st = stack.pop() ?? st; break;
        case O.beginMarkedContent: layers.push(true); break;
        case O.beginMarkedContentProps: layers.push((a[0] as unknown) !== "OC" || (input.visible?.(a[1]) ?? true)); break;
        case O.endMarkedContent: layers.pop(); break;
        case O.beginText: Object.assign(st, { text: IDENTITY, x: 0, y: 0, lineX: 0, lineY: 0 }); break;
        case O.setCharSpacing: st.charSpacing = n[0]!; break;
        case O.setWordSpacing: st.wordSpacing = n[0]!; break;
        case O.setHScale: st.hScale = n[0]! / 100; break;
        case O.setLeading: st.leading = -n[0]!; break;
        case O.setTextRise: st.rise = n[0]!; break;
        case O.setTextRenderingMode: st.mode = n[0]!; break;
        case O.setFont: setFont(a[0], n[1]!); break;
        case O.setTextMatrix: Object.assign(st, { text: (Array.isArray(a[0]) || ArrayBuffer.isView(a[0]) ? Array.from(a[0] as number[]) : [...n]) as Matrix, x: 0, y: 0, lineX: 0, lineY: 0 }); break;
        case O.moveText: move(n[0]!, n[1]!); break;
        case O.setLeadingMoveText: st.leading = n[1]!; move(n[0]!, n[1]!); break;
        case O.nextLine: move(0, st.leading); break;
        case O.showText: case O.showSpacedText: if (shown()) showText(a[0] as never); break;
        case O.paintImageXObject: if (shown()) image(object(a[0]), false); break;
        case O.paintInlineImageXObject: if (shown()) image(a[0] as unknown as RawImage, false); break;
        case O.paintImageMaskXObject: {
          const img = a[0] as unknown as RawImage & { data?: unknown };
          if (shown()) image(typeof img.data === "string" ? object(img.data) : img, true);
          break;
        }
        case O.paintImageMaskXObjectRepeat: case O.paintImageXObjectRepeat: {
          const masks = fnArray[i] === O.paintImageMaskXObjectRepeat;
          const [src, sx, kx, ky, sy, at] = (masks ? a : [a[0], a[1], 0, 0, a[2], a[3]]) as unknown as [string | (RawImage & { data?: unknown }), number, number, number, number, number[]];
          const img = object(typeof src === "string" ? src : typeof src?.data === "string" ? src.data : src);
          if (!shown()) break;
          for (let k = 0; k + 1 < at.length; k += 2) {
            const keep = st.ctm;
            st.ctm = times(keep, [sx, kx, ky, sy, at[k]!, at[k + 1]!]);
            image(img, masks);
            st.ctm = keep;
          }
          break;
        }
        case O.paintImageMaskXObjectGroup: case O.paintInlineImageXObjectGroup:
          if (!shown()) break;
          for (const g of (fnArray[i] === O.paintImageMaskXObjectGroup ? a[0] : a[1]) as unknown as (RawImage & { transform: Matrix; data?: unknown; x: number; y: number; w: number; h: number })[]) {
            const keep = st.ctm;
            st.ctm = times(keep, g.transform);
            if (fnArray[i] === O.paintImageMaskXObjectGroup) image(typeof g.data === "string" ? object(g.data) : g, true);
            st.ctm = keep;
          }
          break;
      }
    }
  }
  const move = (x: number, y: number) => {
    st.x = st.lineX += x;
    st.y = st.lineY += y;
  };
  const setFont = (name: unknown, size: number) => {
    try {
      st.font = input.commonObjs.get(name as string) as Font;
    } catch {
      st.font = undefined;
    }
    st.size = Math.abs(size);
    st.direction = size < 0 ? -1 : 1;
  };

  run(input.list);
  flush();
  const [w, h] = [Math.round(width * STEP), Math.round(height * STEP)];
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${+width.toFixed(2)}" height="${+height.toFixed(2)}" viewBox="0 0 ${w} ${h}">${defs.length ? `<defs>${defs.join("")}</defs>` : ""}${out.join("")}</svg>`;
  return { svg, shapes, images };
}

// ---------------------------------------------------------------------------
// In the browser
// ---------------------------------------------------------------------------

/** A picture inside the page, in gray, as a data URL. `mask` is the gray a one-color stencil is printed in. */
export function imageDataUrl(img: RawImage, mask: number | null): string | null {
  const { width: w, height: h } = img;
  if (!w || !h) return null;
  const canvas = document.createElement("canvas");
  [canvas.width, canvas.height] = [w, h];
  const ctx = canvas.getContext("2d")!;
  let clear = mask !== null;
  if (img.bitmap) ctx.drawImage(img.bitmap, 0, 0);
  const pixels = img.bitmap ? ctx.getImageData(0, 0, w, h) : ctx.createImageData(w, h);
  const px = pixels.data;
  const src = img.data;
  if (img.bitmap || src) {
    const ink = Math.round((mask ?? 0) * 255);
    const row = (w + 7) >> 3;
    for (let y = 0, p = 0; y < h; y++)
      for (let x = 0; x < w; x++, p += 4) {
        const i = y * w + x;
        let [v, alpha] = [0, 255];
        if (img.bitmap || !src) {
          v = 0.299 * px[p]! + 0.587 * px[p + 1]! + 0.114 * px[p + 2]!;
          alpha = px[p + 3]!;
          if (mask !== null) v = ink;
        } else if (mask !== null || img.kind === 1) {
          const bit = (src[y * row + (x >> 3)]! >> (7 - (x & 7))) & 1;
          if (mask !== null) [v, alpha] = [ink, bit ? 0 : 255];
          else v = bit * 255;
        } else {
          const n = img.kind === 2 ? 3 : 4;
          v = 0.299 * src[i * n]! + 0.587 * src[i * n + 1]! + 0.114 * src[i * n + 2]!;
          if (n === 4) alpha = src[i * n + 3]!;
        }
        px[p] = px[p + 1] = px[p + 2] = v;
        px[p + 3] = alpha;
        if (alpha < 255) clear = true;
      }
    ctx.putImageData(pixels, 0, 0);
  } else return null;
  const k = Math.min(1, MAX_IMAGE_PX / Math.max(w, h));
  if (k === 1) return clear ? canvas.toDataURL("image/png") : canvas.toDataURL("image/jpeg", 0.85);
  const small = document.createElement("canvas");
  [small.width, small.height] = [Math.round(w * k), Math.round(h * k)];
  const s = small.getContext("2d")!;
  s.imageSmoothingQuality = "high";
  s.drawImage(canvas, 0, 0, small.width, small.height);
  return clear ? small.toDataURL("image/png") : small.toDataURL("image/jpeg", 0.85);
}

/** A page of an open PDF as an SVG. Open it with `disableFontFace`, or its letters have no shapes to draw. */
export async function pageSvg(page: PDFPageProxy, ops: Ops, layers: { isVisible(group: unknown): boolean } | null): Promise<PlanSvg> {
  const { width, height, transform } = page.getViewport({ scale: 1 });
  const list = (await page.getOperatorList()) as OpList;
  // Fonts and pictures arrive on their own: wait for all of them, or they would be left out.
  const needed = new Set(list.fnArray.flatMap((fn, i) => (fn === ops.dependency ? (list.argsArray[i] as string[]) : [])));
  await Promise.all([...needed].map((id) => new Promise((done) => (id.startsWith("g_") ? page.commonObjs : page.objs).get(id, done))));
  return planSvg({ list, ops, width, height, transform, objs: page.objs as Lookup, commonObjs: page.commonObjs as Lookup, visible: layers ? (g) => layers.isVisible(g) : undefined, image: imageDataUrl });
}
