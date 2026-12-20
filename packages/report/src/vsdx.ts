import { palette } from "@signal/tokens";
import type { DrawingPen, DxfAlign } from "./dxf";
import { zipStore } from "./sheet";

/**
 * A small Visio writer (.vsdx, the Visio 2013+ file format), with no
 * dependencies. It takes the same drawing calls as the DXF writer, so the
 * flowmap and the sketch are drawn once and saved for either program:
 *
 *   const v = new Vsdx({ units: "mm", title: "Board room" });
 *   v.layer("OBJECTS", 1);
 *   v.rect("OBJECTS", 0, 0, 300, 300);
 *   v.toBytes();
 *
 * Every line, outline, circle and piece of text becomes its own Visio shape on
 * a named layer, so it can be moved, restyled or hidden in Visio. Coordinates
 * are given the way the app draws them (y down) and flipped for Visio (y up).
 * A file in millimetres is drawn to a real-world scale (1:20, 1:50…) chosen so
 * the page fits an A3 sheet; one in the drawing's own units is unscaled.
 */

export const VSDX_MIME = "application/vnd.ms-visio.drawing";

const P = palette.print;
const NS = "http://schemas.microsoft.com/office/visio/2012/main";
const NS_R = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const REL = "http://schemas.microsoft.com/visio/2010/relationships";

/** Inches per drawing unit: Visio keeps every length in inches. */
const UNIT_IN = { none: 1 / 96, mm: 1 / 25.4 } as const;
/** Real-world scales a millimetre drawing may use (1:n), smallest first. */
const SCALES = [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000];
/** The paper a scaled drawing should fit: A3 landscape, in inches. */
const A3 = { w: 420 / 25.4, h: 297 / 25.4 };
/** White space around the drawing, in drawing units (before scaling to inches). */
const MARGIN = { none: 24, mm: 500 } as const;
/** Cap height as a share of the font size. */
const CAP = 0.7;

interface Layer {
  name: string;
  dashed: boolean;
  color: string;
}

type Pt = { x: number; y: number };
type Item =
  | { kind: "path"; layer: string; pts: Pt[]; closed: boolean; dashed: boolean }
  | { kind: "circle"; layer: string; cx: number; cy: number; r: number }
  | { kind: "arc"; layer: string; cx: number; cy: number; r: number; startDeg: number; endDeg: number; dashed: boolean }
  | { kind: "text"; layer: string; x: number; y: number; s: string; height: number; align: DxfAlign; rotationDeg: number };

const xml = (s: string) =>
  s
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
/** A cell value: short, no exponent. */
const num = (n: number) => {
  const r = Math.round(n * 1e6) / 1e6;
  return Object.is(r, -0) ? "0" : String(r);
};
const cell = (n: string, v: number | string, extra = "") => `<Cell N="${n}" V="${typeof v === "number" ? num(v) : xml(v)}"${extra}/>`;

/** A layer name Visio shows as typed: drop only what XML can't hold. */
const layerName = (s: string) => s.trim().slice(0, 60) || "Layer";

export class Vsdx implements DrawingPen {
  private layers = new Map<string, Layer>();
  private items: Item[] = [];
  private units: keyof typeof UNIT_IN;
  private title: string;

  constructor(opts: { units?: keyof typeof UNIT_IN; title?: string } = {}) {
    this.units = opts.units ?? "none";
    this.title = opts.title ?? "";
  }

  /** Declare a layer. The colour index follows DXF's, but every layer is drawn in print ink (dashed ones in grey). */
  layer(name: string, color = 7, opts: { dashed?: boolean } = {}): this {
    const n = layerName(name);
    this.layers.set(n, { name: n, dashed: !!opts.dashed, color: opts.dashed || color === 8 ? P.grey : P.ink });
    return this;
  }

  private on(layer: string) {
    const n = layerName(layer);
    if (!this.layers.has(n)) this.layer(n);
    return n;
  }

  line(layer: string, x1: number, y1: number, x2: number, y2: number, opts: { dashed?: boolean } = {}): this {
    return this.polyline(layer, [{ x: x1, y: y1 }, { x: x2, y: y2 }], opts);
  }

  polyline(layer: string, pts: Pt[], opts: { closed?: boolean; dashed?: boolean } = {}): this {
    if (pts.length < 2) return this;
    this.items.push({ kind: "path", layer: this.on(layer), pts: pts.map((p) => ({ x: p.x, y: p.y })), closed: !!opts.closed, dashed: !!opts.dashed });
    return this;
  }

  rect(layer: string, x: number, y: number, w: number, h: number, opts: { dashed?: boolean } = {}): this {
    return this.polyline(layer, [{ x, y }, { x: x + w, y }, { x: x + w, y: y + h }, { x, y: y + h }], { closed: true, dashed: opts.dashed });
  }

  circle(layer: string, cx: number, cy: number, r: number): this {
    if (r > 0) this.items.push({ kind: "circle", layer: this.on(layer), cx, cy, r });
    return this;
  }

  /** An arc, angles in degrees as drawn on screen (0 = right, clockwise, y down). */
  arc(layer: string, cx: number, cy: number, r: number, startDeg: number, endDeg: number, opts: { dashed?: boolean } = {}): this {
    if (r > 0) this.items.push({ kind: "arc", layer: this.on(layer), cx, cy, r, startDeg, endDeg, dashed: !!opts.dashed });
    return this;
  }

  /** Text with its baseline at (x, y). `height` is the cap height in drawing units. */
  text(layer: string, x: number, y: number, s: string, height: number, opts: { align?: DxfAlign; rotationDeg?: number } = {}): this {
    const t = s.replace(/[\r\n\t]+/g, " ").trim();
    if (t) this.items.push({ kind: "text", layer: this.on(layer), x, y, s: t, height, align: opts.align ?? "left", rotationDeg: opts.rotationDeg ?? 0 });
    return this;
  }

  /** Everything drawn, in drawing units (y down). */
  private extent() {
    let minX = Infinity,
      minY = Infinity,
      maxX = -Infinity,
      maxY = -Infinity;
    const add = (x: number, y: number) => {
      minX = Math.min(minX, x);
      minY = Math.min(minY, y);
      maxX = Math.max(maxX, x);
      maxY = Math.max(maxY, y);
    };
    for (const it of this.items) {
      if (it.kind === "path") it.pts.forEach((p) => add(p.x, p.y));
      else if (it.kind === "circle" || it.kind === "arc") (add(it.cx - it.r, it.cy - it.r), add(it.cx + it.r, it.cy + it.r));
      else {
        const w = textWidth(it.s, it.height);
        const x0 = it.align === "left" ? it.x : it.align === "center" ? it.x - w / 2 : it.x - w;
        add(x0, it.y - it.height * 1.4);
        add(x0 + w, it.y + it.height * 0.4);
      }
    }
    return Number.isFinite(minX) ? { minX, minY, maxX, maxY } : { minX: 0, minY: 0, maxX: 100, maxY: 100 };
  }

  /** The .vsdx file. */
  toBytes(): Uint8Array {
    const k = UNIT_IN[this.units];
    const e = this.extent();
    const m = MARGIN[this.units];
    // Drawing size in inches (real-world for a millimetre drawing).
    const W = (e.maxX - e.minX + 2 * m) * k;
    const H = (e.maxY - e.minY + 2 * m) * k;
    // 1:n so the page fits A3 landscape; unscaled drawings are 1:1.
    const scale = this.units === "mm" ? (SCALES.find((s) => W / s <= A3.w && H / s <= A3.h) ?? SCALES[SCALES.length - 1]!) : 1;
    const X = (x: number) => (x - e.minX + m) * k;
    const Y = (y: number) => H - (y - e.minY + m) * k;
    const layerIx = new Map([...this.layers.keys()].map((n, i) => [n, i]));
    const lineWeight = 0.5 / 72; // 0.5 pt, in inches of paper

    let id = 0;
    const shapes = this.items.map((it) => {
      id++;
      const layer = this.layers.get(it.layer)!;
      const member = cell("LayerMember", String(layerIx.get(it.layer)));
      if (it.kind === "text") {
        // Font size is on paper (it doesn't grow with the drawing scale).
        const size = (it.height * k) / scale / CAP;
        const w = textWidth(it.s, it.height) * k;
        const h = it.height * 1.8 * k;
        const locX = it.align === "left" ? 0 : it.align === "center" ? w / 2 : w;
        // The box's bottom sits a little under the baseline, so the baseline lands on (x, y).
        const locY = it.height * 0.45 * k;
        return (
          `<Shape ID="${id}" NameU="Text.${id}" Type="Shape" LineStyle="0" FillStyle="0" TextStyle="0">` +
          cell("PinX", X(it.x)) +
          cell("PinY", Y(it.y)) +
          cell("Width", w) +
          cell("Height", h) +
          cell("LocPinX", locX) +
          cell("LocPinY", locY) +
          cell("Angle", (-it.rotationDeg * Math.PI) / 180) +
          cell("LinePattern", 0) +
          cell("FillPattern", 0) +
          cell("LeftMargin", 0) +
          cell("RightMargin", 0) +
          cell("TopMargin", 0) +
          cell("BottomMargin", 0) +
          cell("VerticalAlign", 2) +
          member +
          `<Section N="Character"><Row IX="0">${cell("Size", size, ' U="PT"')}${cell("Color", layer.color)}</Row></Section>` +
          `<Section N="Paragraph"><Row IX="0">${cell("HorzAlign", it.align === "left" ? 0 : it.align === "center" ? 1 : 2)}</Row></Section>` +
          `<Text>${xml(it.s)}</Text></Shape>`
        );
      }
      // Outline shapes: a box around the geometry, with the geometry relative to its bottom-left corner.
      const pts: Pt[] =
        it.kind === "path"
          ? it.pts.map((p) => ({ x: X(p.x), y: Y(p.y) }))
          : [
              { x: X(it.cx - it.r), y: Y(it.cy - it.r) },
              { x: X(it.cx + it.r), y: Y(it.cy + it.r) },
            ];
      const x0 = Math.min(...pts.map((p) => p.x));
      const y0 = Math.min(...pts.map((p) => p.y));
      const w = Math.max(Math.max(...pts.map((p) => p.x)) - x0, 1e-4);
      const h = Math.max(Math.max(...pts.map((p) => p.y)) - y0, 1e-4);
      const rx = (x: number) => x - x0;
      const ry = (y: number) => y - y0;
      const row = (t: string, ix: number, cells: [string, number][]) => `<Row T="${t}" IX="${ix}">${cells.map(([n, v]) => cell(n, v)).join("")}</Row>`;
      let geom = "";
      if (it.kind === "path") {
        const rows = it.pts.map((p, i) => row(i === 0 ? "MoveTo" : "LineTo", i + 1, [["X", rx(X(p.x))], ["Y", ry(Y(p.y))]]));
        if (it.closed) rows.push(row("LineTo", rows.length + 1, [["X", rx(X(it.pts[0]!.x))], ["Y", ry(Y(it.pts[0]!.y))]]));
        geom = rows.join("");
      } else if (it.kind === "circle") {
        const cx = rx(X(it.cx));
        const cy = ry(Y(it.cy));
        const r = it.r * k;
        geom = row("Ellipse", 1, [["X", cx], ["Y", cy], ["A", cx + r], ["B", cy], ["C", cx], ["D", cy + r]]);
      } else {
        // Start, a point half-way round, and the end, as drawn on screen; then flipped like everything else.
        const at = (deg: number) => {
          const a = (deg * Math.PI) / 180;
          return { x: rx(X(it.cx + it.r * Math.cos(a))), y: ry(Y(it.cy + it.r * Math.sin(a))) };
        };
        const s = at(it.startDeg);
        const mid = at((it.startDeg + it.endDeg) / 2);
        const end = at(it.endDeg);
        geom = row("MoveTo", 1, [["X", s.x], ["Y", s.y]]) + row("EllipticalArcTo", 2, [["X", end.x], ["Y", end.y], ["A", mid.x], ["B", mid.y], ["C", 0], ["D", 1]]);
      }
      const dashed = (it.kind !== "circle" && it.dashed) || layer.dashed;
      return (
        `<Shape ID="${id}" NameU="${it.kind === "path" ? (it.closed ? "Outline" : "Line") : it.kind === "circle" ? "Circle" : "Arc"}.${id}" Type="Shape" LineStyle="0" FillStyle="0" TextStyle="0">` +
        cell("PinX", x0 + w / 2) +
        cell("PinY", y0 + h / 2) +
        cell("Width", w) +
        cell("Height", h) +
        cell("LocPinX", w / 2) +
        cell("LocPinY", h / 2) +
        cell("Angle", 0) +
        cell("LineWeight", lineWeight, ' U="PT"') +
        cell("LineColor", layer.color) +
        cell("LinePattern", dashed ? 2 : 1) +
        cell("FillPattern", 0) +
        member +
        `<Section N="Geometry" IX="0">${cell("NoFill", 1)}${cell("NoLine", 0)}${cell("NoShow", 0)}${geom}</Section>` +
        `</Shape>`
      );
    });

    const layersXml = [...this.layers.values()]
      .map(
        (l, i) =>
          `<Row IX="${i}">${cell("Name", l.name)}${cell("NameUniv", l.name)}${cell("Color", 255)}${cell("Status", 0)}${cell("Visible", 1)}${cell("Print", 1)}${cell("Active", 0)}${cell("Lock", 0)}${cell("Snap", 1)}${cell("Glue", 1)}${cell("ColorTrans", 0)}</Row>`,
      )
      .join("");
    const unit = this.units === "mm" ? "MM" : "IN";
    const pageSheet =
      `<PageSheet LineStyle="0" FillStyle="0" TextStyle="0">` +
      cell("PageWidth", W, ` U="${unit}"`) +
      cell("PageHeight", H, ` U="${unit}"`) +
      cell("PageScale", 1, ` U="${unit}"`) +
      cell("DrawingScale", scale, ` U="${unit}"`) +
      cell("DrawingSizeType", 0) +
      cell("DrawingScaleType", this.units === "mm" ? 3 : 0) +
      cell("InhibitSnap", 0) +
      cell("PageLockReplace", 0) +
      cell("ShdwOffsetX", 0.125) +
      cell("ShdwOffsetY", -0.125) +
      cell("PrintPageOrientation", W >= H ? 2 : 1) +
      (layersXml ? `<Section N="Layer">${layersXml}</Section>` : "") +
      `</PageSheet>`;

    const name = xml(this.title || "Page-1");
    const files: [string, string][] = [
      [
        "[Content_Types].xml",
        `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">` +
          `<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>` +
          `<Default Extension="xml" ContentType="application/xml"/>` +
          `<Override PartName="/visio/document.xml" ContentType="application/vnd.ms-visio.drawing.main+xml"/>` +
          `<Override PartName="/visio/pages/pages.xml" ContentType="application/vnd.ms-visio.pages+xml"/>` +
          `<Override PartName="/visio/pages/page1.xml" ContentType="application/vnd.ms-visio.page+xml"/>` +
          `<Override PartName="/visio/windows.xml" ContentType="application/vnd.ms-visio.windows+xml"/>` +
          `<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>` +
          `<Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/>` +
          `</Types>`,
      ],
      [
        "_rels/.rels",
        `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
          `<Relationship Id="rId1" Type="${REL}/document" Target="visio/document.xml"/>` +
          `<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>` +
          `<Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties" Target="docProps/app.xml"/>` +
          `</Relationships>`,
      ],
      [
        "docProps/core.xml",
        `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">` +
          `<dc:title>${xml(this.title)}</dc:title><dc:creator>Rigg</dc:creator>` +
          `</cp:coreProperties>`,
      ],
      [
        "docProps/app.xml",
        `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties"><Application>Rigg</Application><Template></Template></Properties>`,
      ],
      [
        "visio/_rels/document.xml.rels",
        `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
          `<Relationship Id="rId1" Type="${REL}/pages" Target="pages/pages.xml"/>` +
          `<Relationship Id="rId2" Type="${REL}/windows" Target="windows.xml"/>` +
          `</Relationships>`,
      ],
      ["visio/document.xml", documentXml()],
      [
        "visio/windows.xml",
        `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Windows ClientWidth="1600" ClientHeight="900" xmlns="${NS}" xmlns:r="${NS_R}" xml:space="preserve">` +
          `<Window ID="0" WindowType="Drawing" WindowState="1073741824" ViewScale="-1" ViewCenterX="${num(W / 2)}" ViewCenterY="${num(H / 2)}" Page="0"><ShowRulers>1</ShowRulers><ShowGrid>0</ShowGrid><ShowPageBreaks>0</ShowPageBreaks><ShowGuides>1</ShowGuides><ShowConnectionPoints>1</ShowConnectionPoints><GlueSettings>9</GlueSettings><SnapSettings>65847</SnapSettings><SnapExtensions>34</SnapExtensions><DynamicGridEnabled>1</DynamicGridEnabled><TabSplitterPos>0.5</TabSplitterPos></Window>` +
          `</Windows>`,
      ],
      [
        "visio/pages/pages.xml",
        `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Pages xmlns="${NS}" xmlns:r="${NS_R}" xml:space="preserve">` +
          `<Page ID="0" NameU="${name}" Name="${name}" ViewScale="-1" ViewCenterX="${num(W / 2)}" ViewCenterY="${num(H / 2)}">${pageSheet}<Rel r:id="rId1"/></Page>` +
          `</Pages>`,
      ],
      [
        "visio/pages/_rels/pages.xml.rels",
        `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
          `<Relationship Id="rId1" Type="${REL}/page" Target="page1.xml"/>` +
          `</Relationships>`,
      ],
      [
        "visio/pages/page1.xml",
        `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<PageContents xmlns="${NS}" xmlns:r="${NS_R}" xml:space="preserve"><Shapes>${shapes.join("")}</Shapes></PageContents>`,
      ],
    ];
    const enc = new TextEncoder();
    return zipStore(files.map(([n, text]) => ({ name: n, data: enc.encode(text) })));
  }
}

/** Rough width of a line of text: report sans averages a little over half its size per character. */
function textWidth(s: string, capHeight: number): number {
  return Math.max(1, s.length) * (capHeight / CAP) * 0.56;
}

/** The document part: one "No Style" style sheet every shape uses, with the print font and ink. */
function documentXml(): string {
  const styleCells =
    cell("EnableLineProps", 1) +
    cell("EnableFillProps", 1) +
    cell("EnableTextProps", 1) +
    cell("HideForApply", 0) +
    cell("LineWeight", 0.75 / 72, ' U="PT"') +
    cell("LineColor", P.ink) +
    cell("LinePattern", 1) +
    cell("Rounding", 0) +
    cell("EndArrowSize", 2) +
    cell("BeginArrow", 0) +
    cell("EndArrow", 0) +
    cell("LineCap", 0) +
    cell("BeginArrowSize", 2) +
    cell("LineColorTrans", 0) +
    cell("CompoundType", 0) +
    cell("FillForegnd", P.white) +
    cell("FillBkgnd", P.white) +
    cell("FillPattern", 1) +
    cell("ShdwForegnd", P.ink) +
    cell("ShdwPattern", 0) +
    cell("FillForegndTrans", 0) +
    cell("FillBkgndTrans", 0) +
    cell("ShdwForegndTrans", 0) +
    cell("ShapeShdwType", 0) +
    cell("ShapeShdwOffsetX", 0) +
    cell("ShapeShdwOffsetY", 0) +
    cell("ShapeShdwObliqueAngle", 0) +
    cell("ShapeShdwScaleFactor", 1) +
    cell("ShapeShdwBlur", 0) +
    cell("ShapeShdwShow", 0) +
    cell("LeftMargin", 0) +
    cell("RightMargin", 0) +
    cell("TopMargin", 0) +
    cell("BottomMargin", 0) +
    cell("VerticalAlign", 1) +
    cell("TextBkgnd", 0) +
    cell("DefaultTabStop", 0.5) +
    cell("TextDirection", 0) +
    cell("TextBkgndTrans", 0) +
    `<Section N="Character"><Row IX="0">${cell("Font", "Calibri")}${cell("Color", P.ink)}${cell("Style", 0)}${cell("Case", 0)}${cell("Pos", 0)}${cell("FontScale", 1)}${cell("Size", 8 / 72, ' U="PT"')}${cell("Letterspace", 0)}</Row></Section>` +
    `<Section N="Paragraph"><Row IX="0">${cell("IndFirst", 0)}${cell("IndLeft", 0)}${cell("IndRight", 0)}${cell("SpLine", -1.2)}${cell("SpBefore", 0)}${cell("SpAfter", 0)}${cell("HorzAlign", 0)}${cell("Bullet", 0)}</Row></Section>`;
  return (
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<VisioDocument xmlns="${NS}" xmlns:r="${NS_R}" xml:space="preserve">` +
    `<DocumentSettings TopPage="0" DefaultTextStyle="0" DefaultLineStyle="0" DefaultFillStyle="0" DefaultGuideStyle="0"><GlueSettings>9</GlueSettings><SnapSettings>65847</SnapSettings><SnapExtensions>34</SnapExtensions><SnapAngles/><DynamicGridEnabled>1</DynamicGridEnabled><ProtectStyles>0</ProtectStyles><ProtectShapes>0</ProtectShapes><ProtectMasters>0</ProtectMasters><ProtectBkgnds>0</ProtectBkgnds></DocumentSettings>` +
    `<Colors><ColorEntry IX="0" RGB="${P.ink.toUpperCase()}"/><ColorEntry IX="1" RGB="${P.white.toUpperCase()}"/></Colors>` +
    `<FaceNames><FaceName NameU="Calibri" UnicodeRanges="-536859905 -1073732485 9 0" CharSets="536871423 0" Panose="2 15 5 2 2 2 4 3 2 4" Flags="325"/></FaceNames>` +
    `<StyleSheets><StyleSheet ID="0" NameU="No Style" IsCustomNameU="1" Name="No Style" IsCustomName="1">${styleCells}</StyleSheet></StyleSheets>` +
    `<DocumentSheet NameU="TheDoc" IsCustomNameU="1" Name="TheDoc" IsCustomName="1" LineStyle="0" FillStyle="0" TextStyle="0">${cell("OutputFormat", 0)}${cell("LockPreview", 0)}${cell("AddMarkup", 0)}${cell("ViewMarkup", 0)}${cell("DocLockReplace", 0)}${cell("NoCoauth", 0)}${cell("DocLockDuplicatePage", 0)}${cell("PreviewQuality", 0)}${cell("PreviewScope", 0)}${cell("DocLangID", 1033)}</DocumentSheet>` +
    `</VisioDocument>`
  );
}

/** The flowmap/sketch exports: Visio files from the same drawing as the DXF. */
export function vsdxFrom(draw: (v: Vsdx) => void, opts: { units: "none" | "mm"; title?: string }): Uint8Array {
  const v = new Vsdx(opts);
  draw(v);
  return v.toBytes();
}
