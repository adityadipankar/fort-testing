import {
  generateBom,
  formatMoney,
  taxLabel,
  type Pricing,
  getObjectType,
  type DeviceObject,
  designLookup,
  type ProductLookup,
  type RoomDesign,
  looseObjects,
} from "@signal/core";
import { fontWeight, palette, print } from "@signal/tokens";
import { REPORT_FONT_WOFF2 } from "./font";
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
  /** When given, the report adds the signal flow and bill of materials of this option. */
  option?: { name: string; design: RoomDesign; /** The project's currency and taxes. */ pricing?: Pricing };
  lookup: ProductLookup;
  locale?: string;
  /**
   * Site photos as image sources the PDF renderer can load (data: URIs on the
   * phone), keyed by media id. Photos missing here are left out of the report.
   */
  photos?: Record<string, string>;
  /**
   * How CSS lengths map to the PDF page. "css" (default): 1in = 96px, as in
   * browsers and Android's WebView. "points": 1px = 1pt, as iOS's print renderer
   * lays out HTML; mm and pt are rewritten to px so the page still fills A4.
   */
  units?: "css" | "points";
}

/** Rewrite mm and pt lengths to px for renderers where 1px is one PDF point. */
export function toPoints(css: string): string {
  return css.replace(/(-?\d*\.?\d+)(mm|pt)\b/g, (_, n: string, u: string) => {
    const px = u === "mm" ? (Number(n) * 72) / 25.4 : Number(n);
    return `${Number(px.toFixed(2))}px`;
  });
}

const AREA_KIND_LABEL: Record<string, string> = { wall: "Wall", floor: "Floor", ceiling: "Ceiling", table: "Table", other: "Area" };

/** Page size: A4 landscape, in millimetres and in PDF points (for expo-print). */
export const REPORT_PAGE = { widthMm: 297, heightMm: 210, widthPt: 842, heightPt: 595 } as const;

// Editorial look (Aditya's reference deck, 2026-12-18): warm off-white paper,
// deep navy ink, grey body copy, hairline rules, large uppercase headings.
export const FONT_FACE = `@font-face { font-family: "Report Sans"; src: url(data:font/woff2;base64,${REPORT_FONT_WOFF2}) format("woff2"); font-weight: ${fontWeight.light} ${fontWeight.heavy}; font-style: normal; }`;

const CSS = `
@page { size: 297mm 210mm; margin: 0; }
* { box-sizing: border-box; }
html, body { margin: 0; padding: 0; background: ${palette.print.paper}; }
body { font-family: "Report Sans", "Merriweather Sans", -apple-system, "Helvetica Neue", Arial, sans-serif; color: ${palette.print.ink}; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
.page { width: 297mm; height: 210mm; position: relative; overflow: hidden; background: ${palette.print.paper}; page-break-after: always; break-after: page; }
.page:last-child { page-break-after: auto; break-after: auto; }
.hd { position: absolute; top: 5mm; left: 7mm; right: 7mm; display: grid; grid-template-columns: calc(50% - 7mm) 1fr auto; font-size: ${print.type["caption"]}pt; letter-spacing: ${print.tracking.caps}; z-index: 2; }
.hd .mid { text-transform: uppercase; }
.hd.light { color: ${palette.print.white}; }
p, .body { font-size: ${print.type["body"]}pt; line-height: ${print.line["body"]}; color: ${palette.print.grey}; margin: 0; }
.muted { color: ${palette.print.grey}; }
.up { text-transform: uppercase; }
.big { font-size: ${print.type["display-lg"]}pt; line-height: 1; font-weight: ${fontWeight.regular}; text-transform: uppercase; letter-spacing: ${print.tracking.display}; margin: 0; }
.rule { border-top: ${print.rule}pt solid ${palette.print.ink}; }
.col-r { position: absolute; left: 50%; right: 7mm; }
.col-l { position: absolute; left: 7mm; width: calc(50% - 14mm); }

/* Cover */
.cover-hero { position: absolute; inset: 0; background: ${palette.print.sand} center / cover no-repeat; }
.cover-hero::after { content: ""; position: absolute; inset: 0; background: ${print["cover-shade"]}; }
.cover-plan { position: absolute; left: 7mm; right: 7mm; top: 26mm; bottom: 62mm; display: flex; align-items: center; justify-content: center; }
.cover-plan svg { width: 100%; height: 100%; }
.cover-sub { position: absolute; top: 5mm; left: 50%; transform: translateX(-50%); text-align: center; font-size: ${print.type["caption"]}pt; line-height: ${print.line["normal"]}; z-index: 2; }
.cover-sub .gap { height: 3mm; }
.cover-title { position: absolute; left: 7mm; right: 7mm; bottom: 9mm; z-index: 2; }
.cover-title .code { font-size: ${print.type["subtitle"]}pt; letter-spacing: ${print.tracking.code}; margin-bottom: ${print.space[3]}mm; }
.cover-title h1 { font-size: ${print.type["cover-lg"]}pt; line-height: ${print.line["cover"]}; font-weight: ${fontWeight.regular}; text-transform: uppercase; margin: 0; letter-spacing: ${print.tracking.cover}; }
.on-photo { color: ${palette.print.white}; }

/* Contents */
.contents-art { position: absolute; left: 0; top: 0; bottom: 0; width: 50%; background: ${palette.print.sand} center / cover no-repeat; display: flex; align-items: center; justify-content: center; }
.contents-art svg { width: 90%; height: 80%; }
.toc { position: absolute; left: 75%; right: 7mm; top: 13mm; }
.toc div { display: flex; justify-content: space-between; font-size: ${print.type["caption"]}pt; padding: ${print.space[2]}mm 0 ${print.space[5]}mm; border-top: ${print.rule}pt solid ${palette.print.ink}; }
.toc div span:first-child { padding-left: 0; }

/* Overview */
.ov-label { position: absolute; left: 7mm; top: 96mm; font-size: ${print.type["caption"]}pt; line-height: ${print.line["body"]}; }
.ov-plan { position: absolute; left: 50%; top: 14mm; width: 50mm; height: 46mm; background: ${palette.print.sand}; display: flex; align-items: center; justify-content: center; }
.ov-plan svg { width: 92%; height: 92%; }
.ov-body { position: absolute; left: 50%; right: 7mm; top: 96mm; }
.fields { margin-top: ${print.space[8]}mm; display: grid; grid-template-columns: 1fr 1fr; column-gap: ${print.space[8]}mm; }
.fields div { display: flex; justify-content: space-between; gap: ${print.space[6]}mm; font-size: ${print.type["caption"]}pt; padding: ${print.space[2]}mm 0 ${print.space[4]}mm; border-top: ${print.rule}pt solid ${palette.print.ink}; }
.fields div span:last-child { color: ${palette.print.grey}; text-align: right; }
.stats { position: absolute; left: 7mm; right: 7mm; bottom: 7mm; display: grid; grid-template-columns: calc(50% - 7mm) 1fr auto; font-size: ${print.type["emphasis"]}pt; }
.stats b { font-weight: ${fontWeight.regular}; font-size: ${print.type["title"]}pt; display: block; margin-bottom: ${print.space[1]}mm; }

/* Area drawing (technical drawing layout) */
.dw-side { position: absolute; left: 7mm; width: 72mm; top: 46mm; }
.dw-side h2 { font-size: ${print.type["title"]}pt; line-height: ${print.line["title"]}; font-weight: ${fontWeight.regular}; margin: 0 0 ${print.space[11]}mm; text-transform: uppercase; }
.dw-side h2 span { display: block; color: ${palette.print.grey}; }
.dw-side .rule { margin: 0 -${print.space[9]}mm 0 -${print.space[9]}mm; }
.dw-side h3 { font-size: ${print.type["body"]}pt; font-weight: ${fontWeight.medium}; margin: ${print.space[9]}mm 0 ${print.space[5]}mm; text-transform: uppercase; }
.dw-side .kv { display: grid; grid-template-columns: 1fr 1fr; font-size: ${print.type["body"]}pt; color: ${palette.print.grey}; line-height: ${print.line["normal"]}; margin-bottom: ${print.space[8]}mm; }
.legend { display: grid; grid-template-columns: 14mm 1fr; font-size: ${print.type["caption"]}pt; color: ${palette.print.grey}; line-height: ${print.line["loose"]}; }
.legend .ref { color: ${palette.print.ink}; }
.dw-vline { position: absolute; left: 86mm; top: 46mm; bottom: 0; border-left: ${print.rule}pt solid ${palette.print.ink}; }
.dw-plan { position: absolute; left: 92mm; right: 7mm; top: 26mm; height: 112mm; display: flex; align-items: center; justify-content: center; }
.dw-plan svg { width: 100%; height: 100%; }
.dw-foot { position: absolute; left: 0; right: 7mm; top: 150mm; border-top: ${print.rule}pt solid ${palette.print.ink}; }
.dw-foot .in { margin-left: 92mm; /* ramp-exempt: page grid column, not spacing */ padding-top: ${print.space[6]}mm; }
.dw-foot h2 { font-size: ${print.type["title"]}pt; font-weight: ${fontWeight.regular}; margin: 0 0 ${print.space[6]}mm; text-transform: uppercase; }

/* Schedules (FF&E table layout) */
.sch-intro { position: absolute; left: 50%; right: 7mm; top: 12mm; }
.sch-title { position: absolute; left: 50%; right: 7mm; }
.sch-title .big { font-size: ${print.type["display"]}pt; }
.sch { position: absolute; left: 7mm; right: 7mm; }
table { width: 100%; border-collapse: collapse; table-layout: fixed; }
th { text-align: left; font-size: ${print.type["caption"]}pt; font-weight: ${fontWeight.medium}; padding: 0 ${print.space[3]}mm ${print.space[4]}mm 0; border-bottom: ${print.rule}pt solid ${palette.print.ink}; }
td { font-size: ${print.type["caption"]}pt; color: ${palette.print.grey}; line-height: ${print.line["body"]}; padding: ${print.space[5]}mm ${print.space[3]}mm ${print.space[6]}mm 0; vertical-align: top; border-bottom: ${print.rule}pt solid ${palette.print.ink}; }
tr:last-child td { border-bottom: none; }
td.ink { color: ${palette.print.ink}; }
.num { text-align: right; }
.thumb { width: 36mm; height: 20mm; background: ${palette.print.sand} center / cover no-repeat; }
tr.total td { border-top: ${print.rule}pt solid ${palette.print.ink}; border-bottom: none; color: ${palette.print.ink}; font-size: ${print.type["emphasis"]}pt; padding-top: ${print.space[5]}mm; }
.arrow { color: ${palette.print.ink}; }
.gaps { margin-top: ${print.space[5]}mm; }

/* Notes and sign-off */
.notes { position: absolute; left: 7mm; width: calc(50% - 14mm); top: 44mm; }
.note { display: grid; grid-template-columns: 8mm 1fr; padding: ${print.space[2]}mm 0 ${print.space[4]}mm; border-top: ${print.rule}pt solid ${palette.print.ink}; font-size: ${print.type["caption"]}pt; }
.note span:last-child { color: ${palette.print.grey}; line-height: ${print.line["body"]}; }
.media { position: absolute; left: 7mm; bottom: 7mm; display: flex; gap: ${print.space[11]}mm; font-size: ${print.type["emphasis"]}pt; }
.media b { font-weight: ${fontWeight.regular}; font-size: ${print.type["title"]}pt; display: block; margin-bottom: ${print.space[1]}mm; }
.sign { position: absolute; left: 50%; right: 7mm; top: 116mm; }
.sign .who { display: grid; grid-template-columns: 1fr 1fr; column-gap: ${print.space[10]}mm; margin-top: ${print.space[10]}mm; }
.sign .lbl { font-size: ${print.type["caption"]}pt; text-transform: uppercase; }
.sign .name { font-size: ${print.type["subtitle"]}pt; margin: ${print.space[3]}mm 0 ${print.space[13]}mm; }
.sign .lines { display: grid; grid-template-columns: 1fr 1fr; column-gap: ${print.space[6]}mm; font-size: ${print.type["caption"]}pt; color: ${palette.print.grey}; }
.sign .lines span { border-top: ${print.rule}pt solid ${palette.print.ink}; padding-top: ${print.space[2]}mm; }
`;

export function formatDate(iso: string | undefined, locale: string): { date: string; time: string; year: string } {
  if (!iso) return { date: "—", time: "", year: String(new Date().getFullYear()) };
  const d = new Date(iso);
  return {
    date: d.toLocaleDateString(locale, { day: "numeric", month: "short", year: "numeric" }),
    time: d.toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit" }),
    year: String(d.getFullYear()),
  };
}

const pad2 = (n: number) => String(n).padStart(2, "0");
const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);

interface Page {
  /** Section name shown in the running header. */
  section: string;
  html: string;
  /** White running header (over a photo). */
  lightHeader?: boolean;
  /** Hide the running header (the cover draws its own). */
  noHeader?: boolean;
}

/**
 * Split rows into pages by estimated height (mm). The first page has less room
 * because it carries the section heading.
 */
export function paginate<T>(rows: T[], height: (r: T) => number, first: number, rest: number): T[][] {
  const out: T[][] = [];
  let cur: T[] = [];
  let used = 0;
  for (const r of rows) {
    const h = height(r);
    const room = out.length === 0 ? first : rest;
    if (cur.length && used + h > room) {
      out.push(cur);
      cur = [];
      used = 0;
    }
    cur.push(r);
    used += h;
  }
  if (cur.length || out.length === 0) out.push(cur);
  return out;
}

/**
 * HTML for the site survey report (rendered to PDF by the mobile app with
 * expo-print, or by the browser in the web app). A4 landscape, styled as an
 * editorial presentation: cover, contents, overview, one drawing per area,
 * equipment schedule, signal flow and BOM (when an option is given), notes and sign-off.
 */
export function surveyReportHtml(input: SurveyReportInput): string {
  const { project, room, survey, option } = input;
  const locale = input.locale ?? "en-US";
  const company = input.companyName ?? "RiggStudio";
  const photos = input.photos ?? {};
  const title = `${room.name}${room.code ? ` · ${room.code}` : ""} · Site Survey Report`;
  const when = formatDate(room.date, locale);
  const brand = (project.name || company).toUpperCase();

  const design = option?.design ?? survey;
  // Products kept in the design first, then the caller's lookup (the retired catalog, for older designs).
  const lookup = designLookup(design, input.lookup);
  const objectsIn = (areaId: string) =>
    design.objects.filter((o) => o.placement.kind === "area" && o.placement.areaId === areaId);
  const connCount = (objectId: string) =>
    design.connections.filter((c) => c.from.objectId === objectId || c.to.objectId === objectId).length;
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

  const pages: Page[] = [];
  // Photos become classes in their own style block, so the unit rewrite never touches image data.
  const photoClasses = new Map<string, string>();
  const ph = (src: string) => {
    let c = photoClasses.get(src);
    if (!c) photoClasses.set(src, (c = `ph${photoClasses.size}`));
    return c;
  };

  // ── Cover ────────────────────────────────────────────────────────────────
  const hero = allPhotos[0];
  const subLines = [
    [project.client, project.site].filter(Boolean).join(" · ") || project.name,
    "",
    "SITE SURVEY REPORT",
    option ? option.name : when.date,
  ];
  pages.push({
    section: "Cover",
    noHeader: true,
    html: `
      ${hero ? `<div class="cover-hero ${ph(hero)}"></div>` : `<div class="cover-plan">${sketchSvg(survey, { width: 1000, height: 420, tone: "print" })}</div>`}
      <div class="hd${hero ? " light" : ""}"><span>${esc(brand)}</span><span></span><span>${esc(when.year)}</span></div>
      <div class="cover-sub${hero ? " on-photo" : ""}">${subLines.map((l) => (l ? `<div>${esc(l)}</div>` : `<div class="gap"></div>`)).join("")}</div>
      <div class="cover-title${hero ? " on-photo" : ""}">
        ${room.code ? `<div class="code">${esc(room.code)}</div>` : ""}
        <h1>${esc(room.name)}</h1>
      </div>`,
  });

  // ── Overview ─────────────────────────────────────────────────────────────
  const fields: [string, string][] = [
    ["Project", [project.client, project.name].filter(Boolean).join(" — ")],
    ["Reference", room.code ?? ""],
    ["Site", project.site ?? ""],
    ["Surveyed by", room.surveyedBy ?? ""],
    ["Date", [when.date, when.time].filter(Boolean).join(", ")],
    ["Assigned to", room.assignedTo ?? ""],
  ];
  if (option) fields.push(["Option", option.name]);
  const overviewText =
    room.description ||
    `Site survey of ${room.name}${project.site ? ` at ${project.site}` : ""}. The survey records ${survey.areas.length} ${
      survey.areas.length === 1 ? "area" : "areas"
    } and the equipment required on the floor, walls and ceiling, for the engineering team to detail into a signal flow and bill of materials.`;
  pages.push({
    section: "Overview",
    html: `
      <div class="ov-plan">${sketchSvg(survey, { width: 300, height: 280, tone: "print" })}</div>
      <div class="ov-label"><div>${esc(brand)}</div><div>${esc(room.name)}</div></div>
      <div class="ov-body">
        <p>${esc(overviewText)}</p>
        <div class="fields">${fields.map(([k, v]) => `<div><span>${esc(k)}</span><span>${esc(v || "—")}</span></div>`).join("")}</div>
      </div>
      <div class="stats">
        <div><b>${pad2(survey.areas.length)}</b>Areas</div>
        <div><b>${pad2(design.objects.length)}</b>Objects</div>
        <div class="num"><b>${pad2(design.connections.length)}</b>Connections</div>
      </div>`,
  });

  // ── Area drawings ────────────────────────────────────────────────────────
  const LEGEND_MAX = 14;
  // Each area gets a drawing; objects placed in no area get one more, "Room (no area)", on the whole plan.
  const loose = looseObjects(design);
  const zones = [
    ...survey.areas.map((area) => ({ objs: objectsIn(area.id), name: area.name, kind: AREA_KIND_LABEL[area.kind] ?? "Area", notes: area.notes, areaId: area.id as string | undefined })),
    ...(loose.length ? [{ objs: loose, name: "Room (no area)", kind: "Room", notes: "", areaId: undefined }] : []),
  ];
  zones.forEach((zone, i) => {
    const objs = zone.objs;
    const conns = objs.reduce((n, o) => n + connCount(o.id), 0);
    const photoCount = objs.reduce((n, o) => n + o.media.filter((m) => m.kind === "photo").length, 0);
    const legend = objs
      .slice(0, LEGEND_MAX)
      .map((o) => `<span class="ref">${esc(o.ref)}</span><span>${esc(clip(o.name, 34))}</span>`)
      .join("");
    const more = objs.length > LEGEND_MAX ? `<span></span><span>+${objs.length - LEGEND_MAX} more, see schedule</span>` : "";
    const kind = zone.kind;
    pages.push({
      section: "Survey drawings",
      html: `
        <div class="dw-plan">${sketchSvg(survey, { areaId: zone.areaId, width: 760, height: 450, tone: "print" })}</div>
        <div class="dw-vline"></div>
        <div class="dw-side">
          <h2>${esc(room.name)}<span>${esc(zone.name)}</span></h2>
          <div class="rule"></div>
          <h3>${esc(kind)}, zone ${i + 1} of ${zones.length}</h3>
          <div class="kv"><span>Objects (${objs.length})</span><span>Photos (${photoCount})</span><span>Connections (${conns})</span><span>${esc(kind)}</span></div>
          <div class="rule"></div>
          <h3>Legend</h3>
          <div class="legend">${legend || `<span></span><span>No objects in this area</span>`}${more}</div>
        </div>
        <div class="dw-foot"><div class="in">
          <h2>${objs.length} ${objs.length === 1 ? "object" : "objects"}, ${conns} ${conns === 1 ? "connection" : "connections"}</h2>
          <p>${esc(
            zone.notes
              ? `NOTE: ${zone.notes}`
              : "NOTE: Survey drawings show approximate positions for design intent only and are not to scale. All dimensions, mounting heights and site conditions are to be verified on site before installation.",
          )}</p>
        </div></div>`,
    });
  });

  // Shared FF&E-style schedule pages: heading + intro on the first page.
  const schedule = <T>(
    section: string,
    heading: string,
    intro: string,
    head: string,
    rows: T[],
    row: (r: T, n: number) => string,
    height: (r: T) => number,
    empty: string,
    after = "",
    /** Room the `after` block needs under the table, in mm. */
    afterH = 16,
  ) => {
    const FIRST_TOP = 66; // mm from the top of the page to the table on the first page
    const REST_TOP = 16;
    const BOTTOM = 8;
    const chunks = paginate(rows, height, 210 - FIRST_TOP - BOTTOM - 12 - (after ? afterH : 0), 210 - REST_TOP - BOTTOM - 12);
    let n = 0;
    chunks.forEach((chunk, ci) => {
      const first = ci === 0;
      const last = ci === chunks.length - 1;
      const body = chunk.length ? chunk.map((r) => row(r, ++n)).join("") : `<tr><td colspan="12">${esc(empty)}</td></tr>`;
      pages.push({
        section,
        html: `
          ${first ? `<div class="sch-intro"><p>${esc(intro)}</p></div><div class="sch-title" style="bottom:${210 - FIRST_TOP + 7}mm"><h2 class="big">${esc(heading)}</h2></div>` : ""}
          <div class="sch" style="top:${first ? FIRST_TOP : REST_TOP}mm"><table>${head}<tbody>${body}</tbody></table>${last ? after : ""}</div>`,
      });
    });
  };

  // ── Equipment schedule ───────────────────────────────────────────────────
  const scheduled = design.objects.filter((o) => o.placement.kind !== "rack");
  const anyPhoto = scheduled.some((o) => photoOf(o));
  schedule(
    "Equipment schedule",
    "Equipment schedule",
    `Every device recorded on site, by area. References match the survey drawings; product selections are made by the engineering team${
      option ? ` for ${option.name}` : ""
    }.`,
    `<colgroup><col style="width:8%"><col style="width:9%"><col style="width:17%"><col style="width:${anyPhoto ? 21 : 36}%">${
      anyPhoto ? `<col style="width:15%">` : ""
    }<col style="width:14%"><col style="width:8%"></colgroup><thead><tr><th>No.</th><th>Ref</th><th>Item</th><th>Desc.</th>${
      anyPhoto ? "<th></th>" : ""
    }<th>Location</th><th class="num">Conn.</th></tr></thead>`,
    scheduled,
    (o, n) => {
      const photo = photoOf(o);
      const desc = [productLine(o.productId), o.notes ? clip(o.notes, 110) : getObjectType(o.objectType)?.label ?? ""].filter(Boolean);
      return `<tr><td>${pad2(n)}</td><td class="ink">${esc(o.ref)}</td><td>${esc(o.name)}</td><td>${desc.map(esc).join("<br>")}</td>${
        anyPhoto ? `<td>${photo ? `<div class="thumb ${ph(photo)}"></div>` : ""}</td>` : ""
      }<td>${esc(areaName(o))}</td><td class="num">${connCount(o.id)}</td></tr>`;
    },
    (o) => (photoOf(o) ? 28 : o.notes || o.productId ? 14 : 11),
    "No objects recorded yet.",
  );

  if (option) {
    // ── Signal flow ────────────────────────────────────────────────────────
    const byId = new Map(design.objects.map((o) => [o.id, o]));
    const portName = (objectId: string, portId: string) =>
      byId.get(objectId)?.ports.find((p) => p.id === portId)?.name ?? "?";
    schedule(
      "Signal flow",
      "Signal flow",
      `${design.connections.length} cable ${design.connections.length === 1 ? "run" : "runs"} for ${option.name}, from source port to destination port, with the cable selected for each run.`,
      `<colgroup><col style="width:8%"><col style="width:22%"><col style="width:4%"><col style="width:22%"><col style="width:24%"><col style="width:10%"><col style="width:10%"></colgroup><thead><tr><th>No.</th><th>Source</th><th></th><th>Destination</th><th>Cable</th><th class="num">Length</th><th class="num">Signal</th></tr></thead>`,
      design.connections,
      (c, n) => {
        const from = byId.get(c.from.objectId);
        const to = byId.get(c.to.objectId);
        const signal = from?.ports.find((p) => p.id === c.from.portId)?.signal ?? "";
        const cable = c.cable.label ?? (c.cable.productId ? lookup(c.cable.productId)?.model || lookup(c.cable.productId)?.name : "") ?? "";
        return `<tr><td>${pad2(n)}</td><td class="ink">${esc(`${from?.ref ?? "?"} · ${portName(c.from.objectId, c.from.portId)}`)}</td><td class="arrow">→</td><td class="ink">${esc(
          `${to?.ref ?? "?"} · ${portName(c.to.objectId, c.to.portId)}`,
        )}</td><td>${esc(cable || "—")}</td><td class="num">${c.cable.lengthM ? `${c.cable.lengthM} m` : "—"}</td><td class="num">${esc(signal.toUpperCase())}</td></tr>`;
      },
      () => 10,
      "No connections yet.",
    );

    // ── Bill of materials ──────────────────────────────────────────────────
    const bom = generateBom(design, lookup, option.pricing);
    const taxRows =
      bom.subtotal && bom.taxes.length
        ? `<tr><td style="width:70%">Subtotal</td><td class="num">${esc(formatMoney(bom.subtotal, locale))}</td></tr>${bom.taxes
            .map((t) => `<tr><td>${esc(taxLabel(t))}</td><td class="num">${esc(formatMoney(t.amount, locale))}</td></tr>`)
            .join("")}`
        : "";
    const totalRow = `<table><tbody>${taxRows}<tr class="total"><td style="width:70%">Grand total</td><td class="num">${
      bom.grandTotal ? esc(formatMoney(bom.grandTotal, locale)) : "Mixed currencies"
    }</td></tr></tbody></table>${bom.gaps.length ? `<p class="gaps">Not priced yet: ${esc(bom.gaps.map((g) => g.label).join(", "))}</p>` : ""}`;
    schedule(
      "Bill of materials",
      "Bill of materials",
      `${bom.lines.length} line ${bom.lines.length === 1 ? "item" : "items"} for ${option.name}, derived from the signal flow. Prices are indicative until quoted by the supplier.`,
      `<colgroup><col style="width:8%"><col style="width:22%"><col style="width:22%"><col style="width:18%"><col style="width:8%"><col style="width:11%"><col style="width:11%"></colgroup><thead><tr><th>No.</th><th>Item</th><th>Desc.</th><th>Location</th><th class="num">Qty</th><th class="num">Unit</th><th class="num">Total</th></tr></thead>`,
      bom.lines,
      (l, n) =>
        `<tr><td>${pad2(n)}</td><td class="ink">${esc(`${l.brand} ${l.model}`)}</td><td>${esc(l.name)}</td><td>${esc(l.location)}</td><td class="num">${l.quantity}${
          l.priceUnit === "meter" ? " m" : l.priceUnit === "hour" ? " h" : ""
        }</td><td class="num">${esc(formatMoney(l.unitPrice, locale))}</td><td class="num ink">${esc(formatMoney(l.total, locale))}</td></tr>`,
      () => 10,
      "No line items yet.",
      totalRow,
      16 + (taxRows ? 7 * (1 + bom.taxes.length) : 0),
    );
  }

  // ── Notes and sign-off ───────────────────────────────────────────────────
  const notes = [
    ...survey.sketch.annotations.map((a) => a.text),
    ...survey.areas.filter((a) => a.notes).map((a) => `${a.name}: ${a.notes}`),
    ...survey.objects.filter((o) => o.notes).map((o) => `${o.ref} ${o.name}: ${o.notes}`),
  ];
  const media = survey.objects.flatMap((o) => o.media);
  const count = (k: string) => media.filter((m) => m.kind === k).length;
  const noteChunks = paginate(notes, (n) => 7 + Math.floor(n.length / 70) * 3.5, 120, 160);
  noteChunks.forEach((chunk, ci) => {
    const offset = noteChunks.slice(0, ci).reduce((s, c) => s + c.length, 0);
    const last = ci === noteChunks.length - 1;
    const list = chunk.length
      ? chunk.map((n, i) => `<div class="note"><span>${pad2(offset + i + 1)}</span><span>${esc(n)}</span></div>`).join("")
      : `<p>No notes recorded.</p>`;
    pages.push({
      section: "Notes & sign-off",
      html: `
        ${ci === 0 ? `<div class="col-l" style="top:14mm"><h2 class="big">Notes</h2></div>` : ""}
        <div class="notes" style="${ci === 0 ? "" : "top:16mm"}">${list}</div>
        ${
          last
            ? `<div class="col-r" style="top:14mm"><h2 class="big">Sign-off</h2></div>
        <div class="col-r" style="top:44mm"><p>Review the survey above. Once signed off, the engineering team details the signal flow, ports and rack, and prepares the bill of materials for approval.</p></div>
        <div class="sign"><div class="rule"></div><div class="who">
          <div><div class="lbl">Surveyed by</div><div class="name">${esc(room.surveyedBy || "—")}</div><div class="lines"><span>Signature</span><span>Date</span></div></div>
          <div><div class="lbl">Reviewed &amp; approved by</div><div class="name">${esc(room.assignedTo || "—")}</div><div class="lines"><span>Signature</span><span>Date</span></div></div>
        </div></div>
        <div class="media"><div><b>${pad2(count("photo"))}</b>Site photos</div><div><b>${pad2(count("video"))}</b>Videos</div><div><b>${pad2(count("audio"))}</b>Audio clips</div></div>`
            : ""
        }`,
    });
  });

  // ── Contents (page 2), numbered by section like the deck ─────────────────
  const sections: string[] = [];
  for (const p of pages.slice(1)) if (!sections.includes(p.section)) sections.push(p.section);
  const firstPage = (s: string) => pages.findIndex((p) => p.section === s) + 2; // +1 for 1-based, +1 for contents
  const art = allPhotos[1] ?? allPhotos[0];
  pages.splice(1, 0, {
    section: "Contents",
    html: `
      <div class="contents-art${art ? ` ${ph(art)}` : ""}">${art ? "" : sketchSvg(survey, { width: 520, height: 560, tone: "print" })}</div>
      <div class="toc">${["Contents", ...sections]
        .map((s) => `<div><span>${esc(s)}</span><span>${pad2(s === "Contents" ? 2 : firstPage(s))}</span></div>`)
        .join("")}</div>`,
  });

  const total = pages.length;
  const body = pages
    .map((p, i) => {
      const header = p.noHeader
        ? ""
        : `<div class="hd${p.lightHeader ? " light" : ""}"><span>${esc(brand)}</span><span class="mid">${esc(p.section)} - ${i + 1}</span><span>${esc(when.year)}</span></div>`;
      return `<section class="page" data-page="${i + 1}" data-pages="${total}">${header}${p.html}</section>`;
    })
    .join("\n");
  const fix = input.units === "points" ? toPoints : (s: string) => s;
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(
    title,
  )}</title><style>${FONT_FACE}${fix(CSS)}${[...photoClasses]
    .map(([src, c]) => `.${c}{background-image:url("${src.replace(/["\\\n]/g, encodeURIComponent)}")}`)
    .join("")}</style></head><body>${fix(body)}</body></html>`;
}
