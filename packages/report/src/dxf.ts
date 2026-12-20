/**
 * A small DXF writer (AutoCAD R12 / AC1009, ASCII), with no dependencies, for
 * exporting drawings that open in AutoCAD, BricsCAD, LibreCAD, DraftSight,
 * Vectorworks and the like. R12 is the version every CAD program still reads.
 *
 *   const d = new Dxf({ units: "mm" });
 *   d.layer("DEVICES", 7);
 *   d.rect("DEVICES", 0, 0, 200, 80);
 *   d.text("DEVICES", 8, 14, "Display", 8);
 *   d.toString();
 *
 * Coordinates are given the way the app draws them (y grows downwards) and are
 * flipped here, so the drawing is the same way up in CAD.
 */

export type DxfAlign = "left" | "center" | "right";

/**
 * What a drawing is drawn with: the DXF writer here and the Visio writer
 * (vsdx.ts) both take these calls, so flowmap and sketch exports are drawn
 * once (drawFlow, drawSketch) and written to either format.
 */
export interface DrawingPen {
  layer(name: string, color?: number, opts?: { dashed?: boolean }): this;
  line(layer: string, x1: number, y1: number, x2: number, y2: number, opts?: { dashed?: boolean }): this;
  polyline(layer: string, pts: { x: number; y: number }[], opts?: { closed?: boolean; dashed?: boolean }): this;
  rect(layer: string, x: number, y: number, w: number, h: number, opts?: { dashed?: boolean }): this;
  circle(layer: string, cx: number, cy: number, r: number): this;
  arc(layer: string, cx: number, cy: number, r: number, startDeg: number, endDeg: number, opts?: { dashed?: boolean }): this;
  text(layer: string, x: number, y: number, s: string, height: number, opts?: { align?: DxfAlign; rotationDeg?: number }): this;
}
interface Layer {
  name: string;
  /** AutoCAD colour index: 1 red, 2 yellow, 3 green, 4 cyan, 5 blue, 6 magenta, 7 black/white, 8 grey. */
  color: number;
  dashed: boolean;
}

const INSUNITS = { none: 0, mm: 4, m: 6 } as const;
export const DXF_MIME = "application/dxf";

/** A DXF number: short, no exponent, no "-0". */
const num = (n: number) => {
  const r = Math.round(n * 1000) / 1000;
  return Object.is(r, -0) ? "0" : String(r);
};

/** R12 text is plain ANSI: anything else goes as AutoCAD's \U+XXXX escape. Newlines become spaces. */
export function dxfText(s: string): string {
  return [...s.replace(/[\r\n\t]+/g, " ")]
    .map((ch) => {
      const c = ch.codePointAt(0)!;
      if (c >= 32 && c < 127) return ch;
      return c > 0xffff ? "?" : `\\U+${c.toString(16).toUpperCase().padStart(4, "0")}`;
    })
    .join("");
}

/** A layer name CAD accepts: letters, digits, - and _ only. */
const layerName = (s: string) => s.toUpperCase().replace(/[^A-Z0-9_-]+/g, "_").slice(0, 31) || "0";

export class Dxf implements DrawingPen {
  private layers = new Map<string, Layer>();
  private out: string[] = [];
  private units: keyof typeof INSUNITS;

  constructor(opts: { units?: keyof typeof INSUNITS } = {}) {
    this.units = opts.units ?? "none";
  }

  /** Declare a layer (entities on an undeclared layer declare it, white and solid). */
  layer(name: string, color = 7, opts: { dashed?: boolean } = {}): this {
    const n = layerName(name);
    this.layers.set(n, { name: n, color, dashed: !!opts.dashed });
    return this;
  }

  private on(layer: string) {
    const n = layerName(layer);
    if (!this.layers.has(n)) this.layer(n);
    return n;
  }

  private ent(type: string, layer: string, codes: [number, string | number][], dashed?: boolean) {
    this.out.push("0", type, "8", this.on(layer));
    if (dashed) this.out.push("6", "DASHED");
    for (const [code, v] of codes) this.out.push(String(code), typeof v === "number" ? num(v) : v);
  }

  line(layer: string, x1: number, y1: number, x2: number, y2: number, opts: { dashed?: boolean } = {}): this {
    this.ent("LINE", layer, [[10, x1], [20, -y1], [30, 0], [11, x2], [21, -y2], [31, 0]], opts.dashed);
    return this;
  }

  polyline(layer: string, pts: { x: number; y: number }[], opts: { closed?: boolean; dashed?: boolean } = {}): this {
    if (pts.length < 2) return this;
    this.ent("POLYLINE", layer, [[66, 1], [70, opts.closed ? 1 : 0], [10, 0], [20, 0], [30, 0]], opts.dashed);
    for (const p of pts) this.ent("VERTEX", layer, [[10, p.x], [20, -p.y], [30, 0]]);
    this.out.push("0", "SEQEND", "8", this.on(layer));
    return this;
  }

  rect(layer: string, x: number, y: number, w: number, h: number, opts: { dashed?: boolean } = {}): this {
    return this.polyline(layer, [{ x, y }, { x: x + w, y }, { x: x + w, y: y + h }, { x, y: y + h }], { closed: true, dashed: opts.dashed });
  }

  circle(layer: string, cx: number, cy: number, r: number): this {
    this.ent("CIRCLE", layer, [[10, cx], [20, -cy], [30, 0], [40, r]]);
    return this;
  }

  /** An arc, angles in degrees as drawn on screen (0 = right, clockwise, y down). */
  arc(layer: string, cx: number, cy: number, r: number, startDeg: number, endDeg: number, opts: { dashed?: boolean } = {}): this {
    // Flipping y turns clockwise into counter-clockwise: swap and negate.
    this.ent("ARC", layer, [[10, cx], [20, -cy], [30, 0], [40, r], [50, -endDeg], [51, -startDeg]], opts.dashed);
    return this;
  }

  /** Text with its baseline at (x, y). `height` is the cap height in drawing units. */
  text(layer: string, x: number, y: number, s: string, height: number, opts: { align?: DxfAlign; rotationDeg?: number } = {}): this {
    if (!s.trim()) return this;
    const codes: [number, string | number][] = [[10, x], [20, -y], [30, 0], [40, height], [1, dxfText(s)]];
    if (opts.rotationDeg) codes.push([50, -opts.rotationDeg]);
    if (opts.align && opts.align !== "left") codes.push([72, opts.align === "center" ? 1 : 2], [11, x], [21, -y], [31, 0]);
    this.ent("TEXT", layer, codes);
    return this;
  }

  toString(): string {
    const head = ["0", "SECTION", "2", "HEADER", "9", "$ACADVER", "1", "AC1009", "9", "$INSUNITS", "70", String(INSUNITS[this.units]), "0", "ENDSEC"];
    const ltypes = [
      "0", "TABLE", "2", "LTYPE", "70", "2",
      "0", "LTYPE", "2", "CONTINUOUS", "70", "0", "3", "Solid line", "72", "65", "73", "0", "40", "0.0",
      "0", "LTYPE", "2", "DASHED", "70", "0", "3", "Dashed __ __ __", "72", "65", "73", "2", "40", "6.0", "49", "4.0", "49", "-2.0",
      "0", "ENDTAB",
    ];
    const layers = ["0", "TABLE", "2", "LAYER", "70", String(this.layers.size + 1), "0", "LAYER", "2", "0", "70", "0", "62", "7", "6", "CONTINUOUS"];
    for (const l of this.layers.values()) {
      if (l.name === "0") continue;
      layers.push("0", "LAYER", "2", l.name, "70", "0", "62", String(l.color), "6", l.dashed ? "DASHED" : "CONTINUOUS");
    }
    layers.push("0", "ENDTAB");
    const tables = ["0", "SECTION", "2", "TABLES", ...ltypes, ...layers, "0", "ENDSEC"];
    const entities = ["0", "SECTION", "2", "ENTITIES", ...this.out, "0", "ENDSEC"];
    // CRLF: the line ending every CAD program accepts.
    return [...head, ...tables, ...entities, "0", "EOF"].join("\r\n") + "\r\n";
  }
}
