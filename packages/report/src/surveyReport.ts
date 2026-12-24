import {
  cableEndText,
  cableSchedule,
  designLookup,
  formatMoney,
  formatRunLength,
  generateBom,
  getObjectType,
  looseObjects,
  paperMm,
  productLabel,
  signalName,
  taxLabel,
  type DeviceObject,
  type LengthUnit,
  type Pricing,
  type ProductLookup,
  type RoomDesign,
  drawnDesign,
} from "@signal/core";
import { palette, print } from "@signal/tokens";
import { lineDesc, lineMoney } from "./bomLine";
import { docFontCss, type DocFont } from "./docFont";
import { flowSvg } from "./flow";
import { DRAWING_GLYPH, paperCss } from "./proposalDoc";
import { FONT_FACE, formatDate, paginate, iosPageCss, REPORT_PAGE, toPoints } from "./report";
import { esc, sketchSvg } from "./svg";

export interface SurveyReportInput {
  companyName?: string;
  project: { name: string; client?: string; site?: string };
  room: {
    name: string;
    code?: string;
    description?: string;
    surveyedBy?: string;
    assignedTo?: string;
    /** ISO date-time of the survey / submission. */
    date?: string;
  };
  survey: RoomDesign;
  /** When given, the report adds the flowmap, cable schedule and bill of materials of this option. */
  option?: { name: string; design: RoomDesign; /** The project's currency and taxes. */ pricing?: Pricing };
  lookup: ProductLookup;
  locale?: string;
  /**
   * Site photos as image sources the PDF renderer can load (data: URIs on the
   * phone), keyed by media id. Photos missing here are left out of the report.
   */
  photos?: Record<string, string>;
  /** A larger copy of a photo for the cover; else the first of `photos` is used there too. */
  cover?: string;
  /** The team's own typeface, as on its proposals. */
  font?: DocFont | null;
  /**
   * How CSS lengths map to the PDF page. "css" (default): 1in = 96px, as in
   * browsers and Android's WebView. "points": for iOS's print renderer, which
   * shrinks what it lays out; mm and pt are rewritten to px so the page fills A4.
   */
  units?: "css" | "points";
  /** How cable lengths read; unset, the sketch's own unit, else metres. */
  lengthUnit?: LengthUnit;
}

const AREA_KIND_LABEL: Record<string, string> = { wall: "Wall", floor: "Floor", ceiling: "Ceiling", table: "Table", other: "Area" };

const pad2 = (n: number) => String(n).padStart(2, "0");
const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);
const mm = (n: number) => `${Number(n.toFixed(2))}mm`;
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

// What the survey report adds to the proposal's paper CSS: site photos.
const EXTRA_CSS = `
.ph { background: ${palette.print.panel} center / cover no-repeat; }
.fig .ph { width: 100%; height: 100%; }
.thumb { width: 36mm; height: 20mm; }
.dcol p.facts { margin-bottom: ${print.space[8]}mm; }
`;

interface Page {
  /** Running header text; none on the cover. */
  section?: string;
  html: string;
  /** A contents entry starts here. */
  toc?: { title: string; sub?: boolean };
}

/**
 * HTML for the site survey report, shared by Rigg Survey (expo-print on the
 * phone) and RiggStudio's "Survey report (PDF)" (the browser's print). Drawn in
 * the proposal's look, on A4 landscape: a cover, a Contents & Summary page, the
 * room's sketch and one drawing per area (title, kind line, legend column, the
 * drawing across the rest), the equipment schedule with site photos, and, for
 * an option, its flowmap, cable schedule and bill of materials; then notes and sign-off.
 */
export function surveyReportHtml(input: SurveyReportInput): string {
  const { project, room, survey, option } = input;
  const locale = input.locale ?? "en-US";
  const company = input.companyName || "RiggStudio";
  const photos = input.photos ?? {};
  const when = formatDate(room.date, locale);
  const brand = (project.name || company).toUpperCase();
  const { widthMm: W, heightMm: H } = paperMm("A4", "landscape");
  const title = `${room.name}${room.code ? ` · ${room.code}` : ""} · Site Survey Report`;

  const design = option?.design ?? survey;
  // Products kept in the design first, then the caller's lookup (the retired catalog, for older designs).
  const lookup = designLookup(design, input.lookup);
  const connCount = (objectId: string) => design.connections.filter((c) => c.from.objectId === objectId || c.to.objectId === objectId).length;
  const productLine = (productId?: string) => {
    const p = productId ? lookup(productId) : undefined;
    return p ? [p.brand, p.model].filter(Boolean).join(" ") || p.name : "";
  };
  const photoOf = (o: DeviceObject): string | undefined => {
    for (const m of o.media) if (m.kind === "photo" && photos[m.id]) return photos[m.id];
    return undefined;
  };
  const allPhotos = design.objects.map(photoOf).filter((p): p is string => !!p);
  const areaName = (o: DeviceObject) =>
    o.placement.kind === "area"
      ? (design.areas.find((a) => a.id === (o.placement as { areaId: string }).areaId)?.name ?? "")
      : o.placement.kind === "rack"
        ? (design.racks.find((r) => r.id === (o.placement as { rackId: string }).rackId)?.name ?? "Rack")
        : "Room";
  // Photos become classes in their own style block, so the iOS unit rewrite never touches image data.
  const photoClasses = new Map<string, string>();
  const ph = (src: string) => {
    let c = photoClasses.get(src);
    if (!c) photoClasses.set(src, (c = `ph${photoClasses.size}`));
    return `ph ${c}`;
  };

  const media = survey.objects.flatMap((o) => o.media);
  const count = (k: string) => media.filter((m) => m.kind === k).length;
  const surveyObjects = survey.objects.filter((o) => o.placement.kind !== "rack");
  const pages: Page[] = [];

  // ── Cover (the proposal's cover: picture or sketch above, title and three facts below) ──
  const hero = input.cover ?? allPhotos[0];
  const ART_TOP = 26;
  const artBottom = 0.37 * H;
  const artW = W - 14;
  const artH = H - ART_TOP - artBottom;
  const art = hero ? `<div class="${ph(hero)}"></div>` : sketchSvg(survey, { width: 1000, height: Math.round((1000 * artH) / artW), tone: "print" });
  const subLines = [[project.client, project.site].filter(Boolean).join(" · ") || project.name, "", "SITE SURVEY", when.date]
    .map((l) => (l ? `<div>${esc(l)}</div>` : `<div class="gap"></div>`))
    .join("");
  const scope = `${plural(survey.areas.length, "area", "areas")}, ${plural(surveyObjects.length, "object", "objects")}`;
  pages.push({
    html: `<div class="hd"><span>${esc(brand)}</span><span></span><span>${esc(when.year)}</span></div>
      <div class="cover-sub">${subLines}</div>
      <div class="fig" style="left:7mm;right:7mm;top:${ART_TOP}mm;bottom:${mm(artBottom)}">${art}</div>
      <div class="cover-title">
        <div class="code">${esc(["Site survey", option?.name ?? room.code].filter(Boolean).join(" · "))}</div>
        <h1>${esc(room.name)}</h1>
        <div class="cover-meta">
          <div>Surveyed by<span>${esc(room.surveyedBy || "—")}</span></div>
          <div>Date<span>${esc([when.date, when.time].filter(Boolean).join(", "))}</span></div>
          <div>Scope<span>${esc(scope)}</span></div>
        </div>
      </div>`,
  });
  // The contents page goes in here once page numbers are known.
  const CONTENTS_AT = pages.length;

  // ── Drawing pages: the room's name, the drawing's kind under it, a legend column, the drawing ──
  const DRAW_TOP = 32;
  const LINE = (print.type.caption * print.line.loose * 25.4) / 72; // one caption line in mm
  const NOTE_RESERVE = 24; // room kept under the legend for the short note
  const COL_W = Math.min(50, Math.max(36, W * 0.2));
  const drawingTitle = (kind: keyof typeof DRAWING_GLYPH, label: string) =>
    `<div class="abs dtitle" style="left:7mm;right:7mm;top:12mm"><h2 class="mid-title">${esc(room.name)}</h2><div class="dkind"><svg viewBox="0 0 256 256" aria-hidden="true"><path d="${DRAWING_GLYPH[kind]}"/></svg><span>${esc(label)}</span></div></div>`;
  const drawingPage = (o: { kind: keyof typeof DRAWING_GLYPH; label: string; section: string; toc?: Page["toc"]; column: string; cols: number; draw: (w: number, h: number) => string }) => {
    const w = COL_W * o.cols;
    const drawLeft = 7 + w + print.space[10];
    const drawW = W - drawLeft - 7;
    const drawH = H - DRAW_TOP - 10;
    pages.push({
      section: o.section,
      toc: o.toc,
      html: `${drawingTitle(o.kind, o.label)}<div class="abs side dcol" style="left:7mm;width:${mm(w)};top:${DRAW_TOP}mm;bottom:10mm">${o.column}</div>
        <div class="fig" style="left:${mm(drawLeft)};right:7mm;top:${DRAW_TOP}mm;height:${mm(drawH)}">${o.draw(drawW, drawH)}</div>`,
    });
  };
  // A legend of objects, in one column or two when it's long.
  const legendOf = (objs: DeviceObject[], reservedLines: number) => {
    const fit = Math.max(4, Math.floor((H - DRAW_TOP - 12 - NOTE_RESERVE) / LINE) - 1 - reservedLines);
    const cols = objs.length > fit ? 2 : 1;
    const shown = objs.length > fit * cols ? objs.slice(0, fit * cols - 1) : objs;
    const rows =
      shown.map((o) => `<span class="ref">${esc(o.ref)}</span><span>${esc(clip(o.name, 24))}</span>`).join("") +
      (objs.length > shown.length ? `<span></span><span>+${objs.length - shown.length} more, see schedule</span>` : "");
    return { cols, html: `<h3>Legend</h3><div class="legend${cols === 2 ? " two" : ""}">${rows || `<span></span><span>No objects</span>`}</div>` };
  };
  const DEFAULT_NOTE = "Approximate positions for design intent, not to scale. Verify dimensions, mounting heights and site conditions before installation.";
  const sketchBox = (areaId?: string) => (w: number, h: number) => sketchSvg(survey, { areaId, width: Math.round(w * 5), height: Math.round(h * 5), tone: "print" });

  // The whole room.
  const roomLegend = legendOf(surveyObjects, 0);
  drawingPage({
    kind: "sketch",
    label: room.code ? `Sketch · ${room.code}` : "Sketch",
    section: `${room.name} · Sketch`,
    toc: { title: `${room.name} · Sketch` },
    column: `${roomLegend.html}<p class="dnote">${esc(clip(room.description || DEFAULT_NOTE, 240))}</p>`,
    cols: roomLegend.cols,
    draw: sketchBox(),
  });

  // One drawing per area, and one more for objects placed in no area.
  const loose = looseObjects(design);
  const zones = [
    ...survey.areas.map((area) => ({
      objs: design.objects.filter((o) => o.placement.kind === "area" && o.placement.areaId === area.id),
      name: area.name,
      kind: AREA_KIND_LABEL[area.kind] ?? "Area",
      notes: area.notes,
      areaId: area.id as string | undefined,
    })),
    ...(loose.length ? [{ objs: loose, name: "No area", kind: "Room", notes: "", areaId: undefined }] : []),
  ];
  zones.forEach((zone, i) => {
    const conns = zone.objs.reduce((n, o) => n + connCount(o.id), 0);
    const photoCount = zone.objs.reduce((n, o) => n + o.media.filter((m) => m.kind === "photo").length, 0);
    const legend = legendOf(zone.objs, 3);
    // "Floor · Floor" says it twice: an area named after its kind shows the name alone.
    const label = zone.name.trim().toLowerCase() === zone.kind.toLowerCase() ? zone.name : `${zone.kind} · ${zone.name}`;
    const facts = [plural(zone.objs.length, "object", "objects"), plural(photoCount, "photo", "photos"), plural(conns, "connection", "connections")].join(" · ");
    drawingPage({
      kind: "sketch",
      label,
      section: `${room.name} · ${zone.name}`,
      toc: { title: label, sub: true },
      column: `<h3>Area ${i + 1} of ${zones.length}</h3><p class="ink facts">${esc(facts)}</p>${legend.html}<p class="dnote">${esc(clip(zone.notes || DEFAULT_NOTE, 240))}</p>`,
      cols: legend.cols,
      draw: sketchBox(zone.areaId),
    });
  });

  // ── Table pages: heading on the left, a short intro on the right, the table running on ──
  const schedule = <T,>(o: {
    section: string;
    heading: string;
    sub?: string;
    intro: string;
    head: string;
    rows: T[];
    row: (r: T, n: number) => string;
    height: (r: T) => number;
    empty: string;
    after?: string;
    afterH?: number;
  }) => {
    const FIRST_TOP = 62;
    const REST_TOP = 16;
    const BOTTOM = 10;
    const chunks = paginate(o.rows, o.height, H - FIRST_TOP - BOTTOM - 10 - (o.afterH ?? 0), H - REST_TOP - BOTTOM - 10 - (o.afterH ?? 0));
    let n = 0;
    chunks.forEach((chunk, ci) => {
      const first = ci === 0;
      const last = ci === chunks.length - 1;
      const body = chunk.length ? chunk.map((r) => o.row(r, ++n)).join("") : `<tr><td colspan="12">${esc(o.empty)}</td></tr>`;
      const head = `<div class="abs" style="left:7mm;width:${mm(W / 2 - 14)};top:16mm"><h2 class="big">${esc(o.heading)}${o.sub ? `<span class="sub">${esc(o.sub)}</span>` : ""}</h2></div>
           <div class="abs" style="left:50%;right:7mm;top:16mm"><p>${esc(o.intro)}</p></div>`;
      pages.push({
        section: o.section,
        toc: first ? { title: o.section } : undefined,
        html: `${first ? head : ""}<div class="abs" style="left:7mm;right:7mm;top:${first ? FIRST_TOP : REST_TOP}mm"><table>${o.head}<tbody>${body}</tbody></table>${last ? (o.after ?? "") : ""}</div>`,
      });
    });
  };

  // ── Equipment schedule ───────────────────────────────────────────────────
  const scheduled = design.objects.filter((o) => o.placement.kind !== "rack");
  const anyPhoto = scheduled.some((o) => photoOf(o));
  schedule({
    section: "Equipment schedule",
    heading: "Equipment schedule",
    sub: room.name,
    intro: `Every device recorded on site, by area. References match the drawings; product selections are made by the engineering team${option ? ` for ${option.name}` : ""}.`,
    head: `<colgroup><col style="width:7%"><col style="width:9%"><col style="width:18%"><col style="width:${anyPhoto ? 29 : 44}%">${
      anyPhoto ? `<col style="width:15%">` : ""
    }<col style="width:14%"><col style="width:8%"></colgroup><thead><tr><th>No.</th><th>Ref</th><th>Item</th><th>Desc.</th>${anyPhoto ? "<th>Photo</th>" : ""}<th>Location</th><th class="num">Conn.</th></tr></thead>`,
    rows: scheduled,
    row: (o, n) => {
      const photo = photoOf(o);
      const desc = [productLine(o.productId), o.notes ? clip(o.notes, 110) : (getObjectType(o.objectType)?.label ?? "")].filter(Boolean);
      return `<tr><td>${pad2(n)}</td><td class="ink">${esc(o.ref)}</td><td class="ink">${esc(o.name)}</td><td>${desc.map(esc).join("<br>")}</td>${
        anyPhoto ? `<td>${photo ? `<div class="thumb ${ph(photo)}"></div>` : ""}</td>` : ""
      }<td>${esc(areaName(o))}</td><td class="num">${connCount(o.id)}</td></tr>`;
    },
    height: (o) => (photoOf(o) ? 28 : o.notes || o.productId ? 14 : 11),
    empty: "No objects recorded yet.",
  });

  if (option) {
    const d = option.design;
    // ── Flowmap ──────────────────────────────────────────────────────────
    const racks = d.racks.map((r) => `${r.ref} ${r.name}`).join(", ") || "None";
    drawingPage({
      kind: "flowmap",
      label: `Flowmap · ${option.name}`,
      section: `${room.name} · Flowmap`,
      toc: { title: `Flowmap · ${option.name}` },
      column: `<h3>Racks</h3><p class="ink">${esc(clip(racks, 160))}</p><p>${esc(
        [plural(d.objects.length, "device", "devices"), plural(d.connections.length, "cable run", "cable runs")].join(" · "),
      )}</p><p class="dnote">Each area is a column of devices, inputs on the left and outputs on the right. Lines are cable runs, labeled with the cable and its length; dashed lines have no cable chosen yet.</p>`,
      cols: 1,
      draw: (w, h) => flowSvg(drawnDesign(d, lookup, option.pricing), lookup, { aspect: w / h }),
    });

    // ── Cable schedule ───────────────────────────────────────────────────
    const cables = cableSchedule(d, lookup);
    schedule({
      section: "Cable schedule",
      heading: "Cable schedule",
      sub: option.name,
      intro: `${plural(cables.length, "cable run", "cable runs")} on ${option.name}, from device and port to device and port, with the cable and its length.`,
      head: `<colgroup><col style="width:9%"><col style="width:26%"><col style="width:26%"><col style="width:11%"><col style="width:20%"><col style="width:8%"></colgroup><thead><tr><th>Cable</th><th>From</th><th>To</th><th>Signal</th><th>Cable type</th><th class="num">Length</th></tr></thead>`,
      rows: cables,
      row: (r) => {
        const end = (e: typeof r.from) => `${esc(clip(cableEndText(e), 46))}${e.location ? `<br>${esc(clip(e.location, 40))}` : ""}`;
        return `<tr><td class="ink">${esc(r.id)}</td><td>${end(r.from)}</td><td>${end(r.to)}</td><td>${esc(signalName(r.signal))}</td><td>${esc(
          clip(r.cableType || "Not chosen", 34),
        )}</td><td class="num">${r.lengthM ? formatRunLength(r.lengthM, input.lengthUnit ?? survey.sketch.unit ?? "m") : "—"}</td></tr>`;
      },
      height: () => 12,
      empty: "No cable runs yet.",
    });

    // ── Bill of materials ────────────────────────────────────────────────
    const bom = generateBom(d, lookup, option.pricing);
    const taxRows =
      bom.subtotal && bom.taxes.length
        ? `<tr><td style="width:70%">Subtotal</td><td class="num">${esc(formatMoney(bom.subtotal, locale))}</td></tr>${bom.taxes
            .map((t) => `<tr><td>${esc(taxLabel(t))}</td><td class="num">${esc(formatMoney(t.amount, locale))}</td></tr>`)
            .join("")}`
        : "";
    const after = `<table><tbody>${taxRows}<tr class="total"><td style="width:70%">Total, ${esc(option.name)}</td><td class="num">${
      bom.grandTotal ? esc(formatMoney(bom.grandTotal, locale)) : "Mixed currencies"
    }</td></tr></tbody></table>${bom.gaps.length ? `<p class="gaps">Not priced yet: ${esc(clip(bom.gaps.map((g) => g.label).join(", "), 300))}</p>` : ""}`;
    schedule({
      section: "Bill of materials",
      heading: "Bill of materials",
      sub: option.name,
      intro: `${plural(bom.lines.length, "line item", "line items")} for ${option.name}, from its flowmap. Prices are indicative until quoted by the supplier.`,
      head: `<colgroup><col style="width:7%"><col style="width:23%"><col style="width:22%"><col style="width:18%"><col style="width:8%"><col style="width:11%"><col style="width:11%"></colgroup><thead><tr><th>No.</th><th>Item</th><th>Desc.</th><th>Location</th><th class="num">Qty</th><th class="num">Unit</th><th class="num">Total</th></tr></thead>`,
      rows: bom.lines,
      row: (l, n) =>
        `<tr><td>${pad2(n)}</td><td class="ink">${esc(clip(productLabel(l), 44))}</td><td>${esc(clip(lineDesc(l), 44))}</td><td>${esc(clip(l.location, 30))}</td><td class="num">${l.quantity}${
          l.priceUnit === "meter" ? " m" : l.priceUnit === "hour" ? " h" : ""
        }</td><td class="num">${lineMoney(l, l.unitPrice, locale)}</td><td class="num ink">${lineMoney(l, l.total, locale)}</td></tr>`,
      height: (l) => {
        const lines = (text: string, chars: number) => Math.max(1, Math.ceil(text.length / chars));
        const n = Math.max(lines(clip(lineDesc(l), 44), 33), lines(clip(l.location, 30), 26), lines(clip(productLabel(l), 44), 35));
        return 7 + (n - 1) * 3.8;
      },
      empty: "No line items yet.",
      after,
      afterH: (bom.gaps.length ? 24 : 14) + (taxRows ? 7 * (1 + bom.taxes.length) : 0),
    });
  }

  // ── Notes ────────────────────────────────────────────────────────────────
  const notes: [string, string][] = [
    ...survey.sketch.annotations.map((a): [string, string] => ["Sketch", a.text]),
    ...survey.areas.filter((a) => a.notes).map((a): [string, string] => [a.name, a.notes!]),
    ...survey.objects.filter((o) => o.notes).map((o): [string, string] => [`${o.ref} ${o.name}`, o.notes!]),
  ];
  if (notes.length)
    schedule({
      section: "Notes",
      heading: "Notes",
      sub: room.name,
      intro: "Everything noted on site: on the sketch, on each area and on each object.",
      head: `<colgroup><col style="width:7%"><col style="width:25%"><col style="width:68%"></colgroup><thead><tr><th>No.</th><th>Where</th><th>Note</th></tr></thead>`,
      rows: notes,
      row: ([where, text], n) => `<tr><td>${pad2(n)}</td><td class="ink">${esc(clip(where, 40))}</td><td>${esc(text)}</td></tr>`,
      height: ([, text]) => 7 + Math.floor(text.length / 110) * 3.8,
      empty: "",
    });

  // ── Sign-off (the proposal's acceptance page) ───────────────────────────
  const sign = (label: string, name?: string) =>
    `<div class="sign"><div class="lbl">${esc(label)}</div><div class="name">${name ? esc(name) : "&nbsp;"}</div><div class="lines"><span>Signature</span><span>Date</span></div></div>`;
  const fig = (n: number, one: string, many: string) => `<div><b>${n}</b>${n === 1 ? one : many}</div>`;
  pages.push({
    section: "Sign-off",
    toc: { title: "Sign-off" },
    html: `<div class="abs accept" style="left:7mm;width:${mm(W / 2 - 14)};top:16mm;bottom:${mm(H * 0.1)}">
        <h2 class="big">Sign-off</h2>
        <p>Review the survey above. Once signed off, the engineering team details the signal flow, ports and rack, and prepares the bill of materials for approval.</p>
        <div class="signs">${sign("Surveyed by", room.surveyedBy)}${sign("Reviewed & approved by", room.assignedTo)}</div>
      </div>
      <div class="abs" style="left:50%;right:7mm;top:${mm(30 + 14)}"><div class="stats">${fig(count("photo"), "Site photo", "Site photos")}${fig(count("video"), "Video", "Videos")}${fig(
        count("audio"),
        "Audio clip",
        "Audio clips",
      )}${fig(notes.length, "Note", "Notes")}</div></div>
      <div class="abs wordmark" style="right:7mm;bottom:12mm">${esc(company)}</div>`,
  });

  // ── Contents & Summary (page 2), now that page numbers are known ─────────
  const LIST_TOP = 30 + 14;
  const tocFits = Math.max(2, Math.floor((H - LIST_TOP - 22 - 14) / 9));
  let entries = pages.flatMap((p, i) => (p.toc ? [{ ...p.toc, page: i + 2 }] : [])); // +1 for 1-based, +1 for the contents page
  // Too many areas to list one by one: one "Areas" entry at the first.
  if (entries.length > tocFits) {
    const firstSub = entries.find((e) => e.sub);
    entries = entries.flatMap((e) => (!e.sub ? [e] : e === firstSub ? [{ title: `Areas (${zones.length})`, sub: true, page: e.page }] : []));
  }
  const toc = `<div class="toc">${entries
    .slice(0, tocFits)
    .map((e) => `<div${e.sub ? ' class="sub"' : ""}><span>${esc(e.title)}</span><span>${pad2(e.page)}</span></div>`)
    .join("")}</div>`;
  const summaryText =
    room.description ||
    `Site survey of ${room.name}${project.site ? ` at ${project.site}` : ""}: ${plural(survey.areas.length, "area", "areas")} and the equipment needed on the floor, walls and ceiling, for the engineering team to detail into a flowmap and bill of materials.`;
  const fields: [string, string][] = [
    ["Client", project.client ?? ""],
    ["Site", project.site ?? ""],
    ["Reference", room.code ?? ""],
    ["Date", [when.date, when.time].filter(Boolean).join(", ")],
    ["Surveyed by", room.surveyedBy ?? ""],
    ["Assigned to", room.assignedTo ?? ""],
    ...(option ? ([["Option", option.name]] as [string, string][]) : []),
  ];
  const stats = `<div class="stats toc-stats">${fig(survey.areas.length, "Area", "Areas")}${fig(surveyObjects.length, "Object", "Objects")}${fig(count("photo"), "Photo", "Photos")}${fig(
    design.connections.length,
    "Connection",
    "Connections",
  )}</div>`;
  pages.splice(CONTENTS_AT, 0, {
    section: "Contents & Summary",
    html: `<div class="abs" style="left:7mm;width:${mm(W / 2 - 14)};top:16mm"><h2 class="big">Contents &amp; Summary</h2></div>
      <div class="abs" style="left:7mm;width:${mm(W / 2 - 14)};top:${mm(LIST_TOP)}"><p>${esc(clip(summaryText, 600))}</p></div>
      <div class="abs" style="left:7mm;width:${mm(W / 2 - 14)};bottom:14mm"><div class="fields">${fields
        .map(([k, v]) => `<div><span>${esc(k)}</span><span>${esc(v || "—")}</span></div>`)
        .join("")}</div></div>
      <div class="abs" style="left:50%;right:7mm;top:${mm(LIST_TOP)}">${stats}${toc}</div>`,
  });

  // ── Assemble ─────────────────────────────────────────────────────────────
  const total = pages.length;
  const body = pages
    .map((p, i) => {
      const header = p.section ? `<div class="hd"><span>${esc(brand)}</span><span class="mid">${esc(clip(p.section, 60))} - ${i + 1}</span><span>${esc(when.year)}</span></div>` : "";
      return `<section class="page" data-page="${i + 1}" data-pages="${total}">${header}${p.html}</section>`;
    })
    .join("\n");
  const fix = input.units === "points" ? toPoints : (s: string) => s;
  const photoCss = [...photoClasses].map(([src, c]) => `.${c}{background-image:url("${src.replace(/["\\\n]/g, encodeURIComponent)}")}`).join("");
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(title)}</title><style>${FONT_FACE}${fix(
    paperCss({ paper: "A4", orientation: "landscape" }) + EXTRA_CSS,
  )}${input.units === "points" ? iosPageCss(REPORT_PAGE.widthMm, REPORT_PAGE.heightMm) : ""}${docFontCss(input.font)}${photoCss}</style></head><body>${fix(body)}</body></html>`;
}
