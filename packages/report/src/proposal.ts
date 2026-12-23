import { formatMoney, generateBom, productLabel, taxLabel, type Bom, type Money, type Pricing, type ProductLookup, type RoomDesign } from "@signal/core";
import { fontWeight, palette, print } from "@signal/tokens";
import { flowSvg } from "./flow";
import { FONT_FACE, formatDate, paginate, toPoints } from "./report";
import { esc, sketchSvg } from "./svg";

export type ProposalOrientation = "landscape" | "portrait";

export interface ProposalFlowmap {
  name: string;
  /** Workflow status label, e.g. "Approved". */
  status?: string;
  version?: number;
  design: RoomDesign;
}

export interface ProposalRoom {
  name: string;
  code?: string;
  description?: string;
  /** Submitted sketch version (v1, v2…); 0 or absent while never submitted. */
  sketchRev?: number;
  survey: RoomDesign;
  flowmaps: ProposalFlowmap[];
}

export interface ProposalInput {
  /** The team sending the proposal. */
  companyName?: string;
  /** The person preparing it. */
  preparedBy?: string;
  project: { name: string; client?: string; site?: string; description?: string };
  rooms: ProposalRoom[];
  lookup: ProductLookup;
  /** The project's currency and taxes: prices are converted into it and the taxes added. */
  pricing?: Pricing;
  orientation?: ProposalOrientation;
  /** Which parts to include; all by default. */
  include?: { sketch?: boolean; flowmap?: boolean; bom?: boolean };
  /** ISO date the proposal is issued (defaults to now). */
  date?: string;
  locale?: string;
  /** See SurveyReportInput.units. */
  units?: "css" | "points";
}

/** A4 in millimetres for each orientation. */
export const PROPOSAL_PAGE = {
  landscape: { widthMm: 297, heightMm: 210 },
  portrait: { widthMm: 210, heightMm: 297 },
} as const;

const css = (W: number, H: number, portrait: boolean) => `
@page { size: ${W}mm ${H}mm; margin: 0; }
* { box-sizing: border-box; }
html, body { margin: 0; padding: 0; background: ${palette.print.paper}; }
body { font-family: "Report Sans", "Merriweather Sans", -apple-system, "Helvetica Neue", Arial, sans-serif; color: ${palette.print.ink}; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
.page { width: ${W}mm; height: ${H}mm; position: relative; overflow: hidden; background: ${palette.print.paper}; page-break-after: always; break-after: page; }
.page:last-child { page-break-after: auto; break-after: auto; }
.hd { position: absolute; top: 5mm; left: 7mm; right: 7mm; display: grid; grid-template-columns: ${portrait ? "1fr 1fr auto" : `calc(50% - 7mm) 1fr auto`}; font-size: ${print.type["caption"]}pt; letter-spacing: ${print.tracking.caps}; z-index: 2; }
.hd .mid { text-transform: uppercase; }
p { font-size: ${print.type["body"]}pt; line-height: ${print.line["body"]}; color: ${palette.print.grey}; margin: 0; }
.big { font-size: ${portrait ? print.type["display-sm"] : print.type.display}pt; line-height: 1; font-weight: ${fontWeight.regular}; text-transform: uppercase; letter-spacing: ${print.tracking.display}; margin: 0; }
.big span { display: block; color: ${palette.print.grey}; }
.big .sub { font-size: ${portrait ? print.type["subtitle-lg"] : print.type.subtitle}pt; line-height: ${print.line["snug"]}; margin-top: ${print.space[3]}mm; }
.rule { border-top: ${print.rule}pt solid ${palette.print.ink}; }
.abs { position: absolute; }
.fig { position: absolute; display: flex; align-items: center; justify-content: center; }
.fig svg { width: 100%; height: 100%; }
.panel { background: ${palette.print.panel}; }

/* Cover */
.cover-sub { position: absolute; top: 5mm; left: 50%; transform: translateX(-50%); text-align: center; font-size: ${print.type["caption"]}pt; line-height: ${print.line["normal"]}; }
.cover-sub .gap { height: 3mm; }
.cover-title { position: absolute; left: 7mm; right: 7mm; bottom: 9mm; }
.cover-title .code { font-size: ${print.type["subtitle"]}pt; letter-spacing: ${print.tracking.code}; margin-bottom: ${print.space[3]}mm; text-transform: uppercase; }
.cover-title h1 { font-size: ${portrait ? print.type["cover-sm"] : print.type.cover}pt; line-height: ${print.line["cover"]}; font-weight: ${fontWeight.regular}; text-transform: uppercase; margin: 0; letter-spacing: ${print.tracking.cover}; }
.cover-meta { display: grid; grid-template-columns: repeat(3, 1fr); column-gap: ${print.space[8]}mm; margin-top: ${print.space[9]}mm; }
.cover-meta div { font-size: ${print.type["caption"]}pt; padding-top: ${print.space[2]}mm; border-top: ${print.rule}pt solid ${palette.print.ink}; }
.cover-meta span { display: block; color: ${palette.print.grey}; margin-top: ${print.space[1]}mm; }

/* Contents */
.toc div { display: flex; justify-content: space-between; font-size: ${print.type["caption"]}pt; padding: ${print.space[2]}mm 0 ${print.space[5]}mm; border-top: ${print.rule}pt solid ${palette.print.ink}; }

/* Key-value fields */
.fields { display: grid; grid-template-columns: 1fr 1fr; column-gap: ${print.space[8]}mm; }
.fields div { display: flex; justify-content: space-between; gap: ${print.space[6]}mm; font-size: ${print.type["caption"]}pt; padding: ${print.space[2]}mm 0 ${print.space[4]}mm; border-top: ${print.rule}pt solid ${palette.print.ink}; }
.fields div span:last-child { color: ${palette.print.grey}; text-align: right; }
.stats { display: grid; grid-template-columns: repeat(4, 1fr); font-size: ${print.type["emphasis"]}pt; }
.stats b { font-weight: ${fontWeight.regular}; font-size: ${print.type["title"]}pt; display: block; margin-bottom: ${print.space[1]}mm; }

/* Drawing pages */
.side h3 { font-size: ${print.type["body"]}pt; font-weight: ${fontWeight.medium}; margin: ${print.space[8]}mm 0 ${print.space[5]}mm; text-transform: uppercase; }
.side .kv { display: grid; grid-template-columns: 1fr 1fr; font-size: ${print.type["body"]}pt; color: ${palette.print.grey}; line-height: ${print.line["body"]}; }
.legend { display: grid; grid-template-columns: 14mm 1fr; font-size: ${print.type["caption"]}pt; color: ${palette.print.grey}; line-height: ${print.line["loose"]}; }
.legend .ref { color: ${palette.print.ink}; }
.legend.two { grid-template-columns: 14mm 1fr 14mm 1fr; column-gap: ${print.space[3]}mm; }

/* Tables */
table { width: 100%; border-collapse: collapse; table-layout: fixed; }
th { text-align: left; font-size: ${print.type["caption"]}pt; font-weight: ${fontWeight.medium}; padding: 0 ${print.space[3]}mm ${print.space[4]}mm 0; border-bottom: ${print.rule}pt solid ${palette.print.ink}; }
td { font-size: ${print.type["caption"]}pt; color: ${palette.print.grey}; line-height: ${print.line["body"]}; padding: ${print.space[5]}mm ${print.space[3]}mm ${print.space[5]}mm 0; vertical-align: top; border-bottom: ${print.rule}pt solid ${palette.print.ink}; overflow-wrap: anywhere; }
tr:last-child td { border-bottom: none; }
td.ink { color: ${palette.print.ink}; }
.num { text-align: right; }
tr.total td { border-top: ${print.rule}pt solid ${palette.print.ink}; border-bottom: none; color: ${palette.print.ink}; font-size: ${print.type["emphasis"]}pt; padding-top: ${print.space[5]}mm; }
.gaps { margin-top: ${print.space[5]}mm; }

/* Acceptance */
.who { display: grid; grid-template-columns: 1fr 1fr; column-gap: ${print.space[10]}mm; }
.who .lbl { font-size: ${print.type["caption"]}pt; text-transform: uppercase; }
.who .name { font-size: ${print.type["subtitle"]}pt; margin: ${print.space[3]}mm 0 ${print.space[13]}mm; }
.who .lines { display: grid; grid-template-columns: 1fr 1fr; column-gap: ${print.space[6]}mm; font-size: ${print.type["caption"]}pt; color: ${palette.print.grey}; }
.who .lines span { border-top: ${print.rule}pt solid ${palette.print.ink}; padding-top: ${print.space[2]}mm; }
`;

interface Page {
  section: string;
  html: string;
  noHeader?: boolean;
}

const pad2 = (n: number) => String(n).padStart(2, "0");
const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);
const isBlankSketch = (d: RoomDesign) => !d.sketch.shapes.length && !d.objects.some((o) => o.placement.kind !== "rack" && o.placement.position);

/** Several BOMs added up, or null when they aren't all in one currency. Taxes are added by rate. */
function sumBoms(boms: Bom[]): { subtotal: Money; taxes: { name: string; percent: number; amount: Money }[]; total: Money } | null {
  const priced = boms.filter((b) => b.lines.length);
  if (!priced.length || priced.some((b) => !b.subtotal || !b.grandTotal)) return null;
  const currency = priced[0]!.subtotal!.currency;
  if (priced.some((b) => b.subtotal!.currency !== currency)) return null;
  const taxes = new Map<string, { name: string; percent: number; amount: Money }>();
  for (const b of priced)
    for (const t of b.taxes) {
      const cur = taxes.get(t.id);
      taxes.set(t.id, { name: t.name, percent: t.percent, amount: { currency, amount: (cur?.amount.amount ?? 0) + t.amount.amount } });
    }
  const add = (f: (b: Bom) => Money) => ({ currency, amount: priced.reduce((n, b) => n + f(b).amount, 0) });
  return { subtotal: add((b) => b.subtotal!), taxes: [...taxes.values()], total: add((b) => b.grandTotal!) };
}

/** Add money per currency. */
function addMoney(totals: Map<string, number>, m: Money | null) {
  if (m) totals.set(m.currency, (totals.get(m.currency) ?? 0) + m.amount);
}
const moneyList = (totals: Map<string, number>, locale: string) =>
  [...totals].map(([currency, amount]) => formatMoney({ currency, amount }, locale)).join(" + ") || "—";

/**
 * HTML for a project proposal: cover, contents, summary, then for each room its
 * sketch, and for each of its flowmaps the signal flow drawing and the bill of
 * materials, ending with the investment summary and acceptance. A4 in either
 * orientation, in the same editorial look as the survey report. The browser
 * prints it to PDF (web); expo-print can render it too.
 */
export function proposalHtml(input: ProposalInput): string {
  const { project, lookup } = input;
  const locale = input.locale ?? "en-US";
  const orientation = input.orientation ?? "landscape";
  const portrait = orientation === "portrait";
  const { widthMm: W, heightMm: H } = PROPOSAL_PAGE[orientation];
  const inc = { sketch: true, flowmap: true, bom: true, ...input.include };
  const company = input.companyName || "RiggStudio";
  const when = formatDate(input.date ?? new Date().toISOString(), locale);
  const brand = (project.name || company).toUpperCase();
  const pages: Page[] = [];

  // Every flowmap's BOM, once.
  const rooms = input.rooms.map((r) => ({
    ...r,
    flowmaps: r.flowmaps.map((f) => ({ ...f, bom: generateBom(f.design, lookup, input.pricing) })),
  }));
  const allFlowmaps = rooms.flatMap((r) => r.flowmaps.map((f) => ({ room: r, f })));
  // The whole proposal's subtotal, taxes and total, when every BOM is in one currency.
  const sum = sumBoms(allFlowmaps.map(({ f }) => f.bom));
  const grand = new Map<string, number>();
  if (sum) addMoney(grand, sum.total);
  else for (const { f } of allFlowmaps) for (const l of f.bom.lines) addMoney(grand, l.total);
  const taxed = !!input.pricing?.taxes.length;
  /** Subtotal and tax rows above a total, as table rows. */
  const taxRows = (b: { subtotal: Money | null; taxes: { name: string; percent: number; amount: Money }[] }, width: number) =>
    b.subtotal && b.taxes.length
      ? `<tr><td style="width:${width}%">Subtotal</td><td class="num">${esc(formatMoney(b.subtotal, locale))}</td></tr>${b.taxes
          .map((t) => `<tr><td>${esc(taxLabel(t))}</td><td class="num">${esc(formatMoney(t.amount, locale))}</td></tr>`)
          .join("")}`
      : "";
  const taxRowsH = (b: { subtotal: Money | null; taxes: unknown[] }) => (b.subtotal && b.taxes.length ? 7 * (1 + b.taxes.length) : 0);
  const firstFlow = allFlowmaps[0]?.f.design;
  const firstSketch = rooms.find((r) => !isBlankSketch(r.survey))?.survey;

  // ── Cover ────────────────────────────────────────────────────────────────
  const coverArtTop = 26;
  const coverArtBottom = portrait ? 92 : 78;
  const coverArt = firstSketch
    ? sketchSvg(firstSketch, { width: 1000, height: portrait ? 900 : 460, tone: "print" })
    : firstFlow && inc.flowmap
      ? flowSvg(firstFlow, lookup, { aspect: portrait ? 196 / 179 : 283 / 106 })
      : "";
  pages.push({
    section: "Cover",
    noHeader: true,
    html: `
      <div class="hd"><span>${esc(brand)}</span><span></span><span>${esc(when.year)}</span></div>
      <div class="cover-sub">${[[project.client, project.site].filter(Boolean).join(" · ") || project.name, "", "PROPOSAL", when.date]
        .map((l) => (l ? `<div>${esc(l)}</div>` : `<div class="gap"></div>`))
        .join("")}</div>
      ${coverArt ? `<div class="fig" style="left:7mm;right:7mm;top:${coverArtTop}mm;bottom:${coverArtBottom}mm">${coverArt}</div>` : ""}
      <div class="cover-title">
        <div class="code">Proposal${project.client ? ` for ${esc(project.client)}` : ""}</div>
        <h1>${esc(project.name || "Untitled project")}</h1>
        <div class="cover-meta">
          <div>Prepared by<span>${esc([input.preparedBy, company].filter(Boolean).join(", "))}</span></div>
          <div>Date<span>${esc(when.date)}</span></div>
          <div>Scope<span>${rooms.length} ${rooms.length === 1 ? "room" : "rooms"}, ${allFlowmaps.length} ${allFlowmaps.length === 1 ? "flowmap" : "flowmaps"}</span></div>
        </div>
      </div>`,
  });

  // Schedule-style table pages: heading and intro on the first page.
  const TABLE_ROW = 10;
  const schedule = <T>(o: {
    section: string;
    heading: string;
    sub?: string;
    intro: string;
    head: string;
    rows: T[];
    row: (r: T, n: number) => string;
    /** Estimated row height in mm. */
    height?: (r: T) => number;
    empty: string;
    after?: string;
    afterH?: number;
  }) => {
    const FIRST_TOP = portrait ? 74 : 62;
    const REST_TOP = 16;
    const BOTTOM = 10;
    const chunks = paginate(o.rows, o.height ?? (() => TABLE_ROW), H - FIRST_TOP - BOTTOM - 10 - (o.afterH ?? 0), H - REST_TOP - BOTTOM - 10 - (o.afterH ?? 0));
    let n = 0;
    chunks.forEach((chunk, ci) => {
      const first = ci === 0;
      const last = ci === chunks.length - 1;
      const body = chunk.length ? chunk.map((r) => o.row(r, ++n)).join("") : `<tr><td colspan="12">${esc(o.empty)}</td></tr>`;
      const titleBlock = portrait
        ? `<div class="abs" style="left:7mm;right:7mm;top:16mm"><h2 class="big">${esc(o.heading)}${o.sub ? `<span class="sub">${esc(o.sub)}</span>` : ""}</h2></div>
           <div class="abs" style="left:7mm;right:7mm;top:${FIRST_TOP - 20}mm"><p>${esc(o.intro)}</p></div>`
        : `<div class="abs" style="left:7mm;width:${W / 2 - 14}mm;top:16mm"><h2 class="big">${esc(o.heading)}${o.sub ? `<span class="sub">${esc(o.sub)}</span>` : ""}</h2></div>
           <div class="abs" style="left:50%;right:7mm;top:16mm"><p>${esc(o.intro)}</p></div>`;
      pages.push({
        section: o.section,
        html: `${first ? titleBlock : ""}<div class="abs" style="left:7mm;right:7mm;top:${first ? FIRST_TOP : REST_TOP}mm"><table>${o.head}<tbody>${body}</tbody></table>${
          last ? (o.after ?? "") : ""
        }</div>`,
      });
    });
  };

  // ── Summary ──────────────────────────────────────────────────────────────
  const devices = allFlowmaps.reduce((n, { f }) => n + f.design.objects.length, 0);
  const runs = allFlowmaps.reduce((n, { f }) => n + f.design.connections.length, 0);
  const summaryText =
    project.description ||
    `This proposal sets out the audio-visual design for ${project.name || "the project"}${project.site ? ` at ${project.site}` : ""}: the site sketch of each room, the signal flow showing how every device connects back to the equipment rack, and the bill of materials that prices it.`;
  const fields: [string, string][] = [
    ["Client", project.client ?? ""],
    ["Site", project.site ?? ""],
    ["Prepared by", [input.preparedBy, company].filter(Boolean).join(", ")],
    ["Date", when.date],
  ];
  const ovTop = portrait ? 16 : 16;
  const statsBlock = `<div class="stats"><div><b>${pad2(rooms.length)}</b>Rooms</div><div><b>${pad2(allFlowmaps.length)}</b>Flowmaps</div><div><b>${pad2(
    devices,
  )}</b>Devices</div><div><b>${pad2(runs)}</b>Cable runs</div></div>`;
  pages.push({
    section: "Summary",
    html: portrait
      ? `<div class="abs" style="left:7mm;right:7mm;top:${ovTop}mm"><h2 class="big">Summary</h2></div>
         <div class="abs" style="left:7mm;right:7mm;top:44mm"><p>${esc(summaryText)}</p></div>
         <div class="abs fields" style="left:7mm;right:7mm;top:74mm">${fields.map(([k, v]) => `<div><span>${esc(k)}</span><span>${esc(v || "—")}</span></div>`).join("")}</div>
         <div class="abs" style="left:7mm;right:7mm;top:104mm">${statsBlock}</div>
         <div class="abs" style="left:7mm;right:7mm;bottom:7mm"><div class="rule"></div><div style="display:flex;justify-content:space-between;padding-top:${print.space[5]}mm"><span class="big" style="font-size:${print.type["lead"]}pt">Indicative total</span><span class="big" style="font-size:${print.type["title"]}pt">${esc(
           moneyList(grand, locale),
         )}</span></div></div>`
      : `<div class="abs" style="left:7mm;width:${W / 2 - 14}mm;top:${ovTop}mm"><h2 class="big">Summary</h2></div>
         <div class="abs" style="left:50%;right:7mm;top:${ovTop}mm"><p>${esc(summaryText)}</p>
           <div class="fields" style="margin-top:${print.space[10]}mm">${fields.map(([k, v]) => `<div><span>${esc(k)}</span><span>${esc(v || "—")}</span></div>`).join("")}</div></div>
         <div class="abs" style="left:7mm;right:7mm;top:120mm">${statsBlock}</div>
         <div class="abs" style="left:7mm;right:7mm;bottom:7mm"><div class="rule"></div><div style="display:flex;justify-content:space-between;padding-top:${print.space[5]}mm"><span class="big" style="font-size:${print.type["lead"]}pt">Indicative total</span><span class="big" style="font-size:${print.type["title"]}pt">${esc(
           moneyList(grand, locale),
         )}</span></div></div>`,
  });

  // ── Rooms: sketch, then each flowmap and its BOM ────────────────────────
  const LEGEND_MAX = portrait ? 24 : 16;
  for (const room of rooms) {
    const roomTitle = `${room.name}${room.code ? ` · ${room.code}` : ""}`;
    if (inc.sketch) {
      const s = room.survey;
      const objs = s.objects.filter((o) => o.placement.kind !== "rack");
      const legend =
        objs
          .slice(0, LEGEND_MAX)
          .map((o) => `<span class="ref">${esc(o.ref)}</span><span>${esc(clip(o.name, 30))}</span>`)
          .join("") + (objs.length > LEGEND_MAX ? `<span></span><span>+${objs.length - LEGEND_MAX} more</span>` : "");
      const kv = `<div class="kv"><span>Areas (${s.areas.length})</span><span>Objects (${objs.length})</span><span>${
        room.sketchRev ? `Sketch v${room.sketchRev}` : "Draft sketch"
      }</span><span>${esc(room.code || "")}</span></div>`;
      const note = `<p>${esc(
        room.description ||
          "Sketch drawings show approximate positions for design intent only and are not to scale. Dimensions and site conditions are to be verified on site before installation.",
      )}</p>`;
      const plan = isBlankSketch(s)
        ? `<p>No sketch drawn for this room yet.</p>`
        : sketchSvg(s, { width: portrait ? 760 : 760, height: portrait ? 640 : 450, tone: "print" });
      pages.push({
        section: "Sketches",
        html: portrait
          ? `<div class="abs" style="left:7mm;right:7mm;top:16mm"><h2 class="big">${esc(room.name)}<span>Sketch</span></h2></div>
             <div class="fig" style="left:7mm;right:7mm;top:44mm;height:150mm">${plan}</div>
             <div class="abs side" style="left:7mm;right:7mm;top:200mm"><div class="rule"></div>
               <div style="display:grid;grid-template-columns:1fr 2fr;column-gap:${print.space[10]}mm"><div><h3>${esc(roomTitle)}</h3>${kv}<div style="margin-top:${print.space[7]}mm">${note}</div></div>
               <div><h3>Legend</h3><div class="legend two">${legend || `<span></span><span>No objects</span>`}</div></div></div></div>`
          : `<div class="abs side" style="left:7mm;width:72mm;top:16mm"><h2 class="big" style="font-size:${print.type["title"]}pt;line-height:${print.line["title"]}">${esc(room.name)}<span>Sketch</span></h2>
               <div class="rule" style="margin-top:${print.space[10]}mm"></div><h3>${esc(roomTitle)}</h3>${kv}
               <div class="rule" style="margin-top:${print.space[7]}mm"></div><h3>Legend</h3><div class="legend">${legend || `<span></span><span>No objects</span>`}</div></div>
             <div class="abs" style="left:86mm;top:16mm;bottom:0;border-left:${print.rule}pt solid ${palette.print.ink}"></div>
             <div class="fig" style="left:92mm;right:7mm;top:16mm;height:150mm">${plan}</div>
             <div class="abs" style="left:92mm;right:7mm;top:172mm"><div class="rule"></div><div style="padding-top:${print.space[6]}mm">${note}</div></div>`,
      });
    }

    for (const f of room.flowmaps) {
      const d = f.design;
      const title = `${room.name}`;
      if (inc.flowmap) {
        const racks = d.racks.map((r) => `${r.ref} ${r.name}`).join(", ") || "None";
        const meta = `<div class="kv"><span>Devices (${d.objects.length})</span><span>Cable runs (${d.connections.length})</span><span>Racks (${d.racks.length})</span><span>${esc(
          [f.status, f.version ? `v${f.version}` : ""].filter(Boolean).join(" · "),
        )}</span></div>`;
        pages.push({
          section: "Flowmaps",
          html: portrait
            ? `<div class="abs" style="left:7mm;right:7mm;top:16mm"><h2 class="big">${esc(title)}<span>${esc(f.name)}</span></h2></div>
               <div class="fig" style="left:7mm;right:7mm;top:48mm;bottom:40mm">${flowSvg(d, lookup, { aspect: (W - 14) / (H - 88) })}</div>
               <div class="abs side" style="left:7mm;right:7mm;bottom:7mm"><div class="rule"></div><div style="display:grid;grid-template-columns:1fr 1fr;column-gap:${print.space[10]}mm"><div><h3>Flowmap</h3>${meta}</div><div><h3>Racks</h3><p>${esc(
                 racks,
               )}</p></div></div></div>`
            : `<div class="abs side" style="left:7mm;width:72mm;top:16mm"><h2 class="big" style="font-size:${print.type["title"]}pt;line-height:${print.line["title"]}">${esc(title)}<span>${esc(f.name)}</span></h2>
                 <div class="rule" style="margin-top:${print.space[10]}mm"></div><h3>Flowmap</h3>${meta}
                 <div class="rule" style="margin-top:${print.space[7]}mm"></div><h3>Racks</h3><p>${esc(racks)}</p>
                 <div class="rule" style="margin-top:${print.space[7]}mm"></div><h3>Reading the drawing</h3><p>Each area is a column of devices, inputs on the left and outputs on the right. Lines are cable runs, labelled with the cable and its length; dashed lines have no cable chosen yet.</p></div>
               <div class="abs" style="left:86mm;top:16mm;bottom:0;border-left:${print.rule}pt solid ${palette.print.ink}"></div>
               <div class="fig" style="left:92mm;right:7mm;top:16mm;bottom:8mm">${flowSvg(d, lookup, { aspect: (W - 99) / (H - 24) })}</div>`,
        });
      }
      if (inc.bom) {
        const bom = f.bom;
        const after = `<table><tbody>${taxRows(bom, 70)}<tr class="total"><td style="width:70%">Total, ${esc(f.name)}</td><td class="num">${
          bom.grandTotal ? esc(formatMoney(bom.grandTotal, locale)) : "Mixed currencies"
        }</td></tr></tbody></table>${bom.gaps.length ? `<p class="gaps">Not priced yet: ${esc(clip(bom.gaps.map((g) => g.label).join(", "), 300))}</p>` : ""}`;
        schedule({
          section: "Bills of materials",
          heading: "Bill of materials",
          sub: `${room.name} · ${f.name}`,
          intro: `${bom.lines.length} line ${bom.lines.length === 1 ? "item" : "items"} for ${f.name} in ${room.name}, derived from the flowmap. Prices are indicative until quoted by the supplier${
            bom.lines.some((l) => l.sourceUnitPrice) ? `; prices entered in other currencies are converted to ${input.pricing!.currency}` : ""
          }.`,
          head: portrait
            ? `<colgroup><col style="width:7%"><col style="width:27%"><col style="width:24%"><col style="width:8%"><col style="width:17%"><col style="width:17%"></colgroup><thead><tr><th>No.</th><th>Item</th><th>Desc. / location</th><th class="num">Qty</th><th class="num">Unit</th><th class="num">Total</th></tr></thead>`
            : `<colgroup><col style="width:7%"><col style="width:23%"><col style="width:22%"><col style="width:18%"><col style="width:8%"><col style="width:11%"><col style="width:11%"></colgroup><thead><tr><th>No.</th><th>Item</th><th>Desc.</th><th>Location</th><th class="num">Qty</th><th class="num">Unit</th><th class="num">Total</th></tr></thead>`,
          rows: bom.lines,
          row: (l, n) => {
            const qty = `${l.quantity}${l.priceUnit === "meter" ? " m" : l.priceUnit === "hour" ? " h" : ""}`;
            const item = esc(clip(productLabel(l), 44));
            return portrait
              ? `<tr><td>${pad2(n)}</td><td class="ink">${item}</td><td>${esc(clip(`${l.name} · ${l.location}`, 50))}</td><td class="num">${qty}</td><td class="num">${esc(
                  formatMoney(l.unitPrice, locale),
                )}</td><td class="num ink">${esc(formatMoney(l.total, locale))}</td></tr>`
              : `<tr><td>${pad2(n)}</td><td class="ink">${item}</td><td>${esc(clip(l.name, 44))}</td><td>${esc(clip(l.location, 30))}</td><td class="num">${qty}</td><td class="num">${esc(
                  formatMoney(l.unitPrice, locale),
                )}</td><td class="num ink">${esc(formatMoney(l.total, locale))}</td></tr>`;
          },
          // A one-line row is about 7mm; each wrapped line adds about 3.6mm (7.5pt type).
          height: (l) => {
            const lines = (text: string, chars: number) => Math.max(1, Math.ceil(text.length / chars));
            const n = portrait
              ? Math.max(lines(clip(`${l.name} · ${l.location}`, 50), 24), lines(clip(productLabel(l), 44), 28))
              : Math.max(lines(clip(l.name, 44), 33), lines(clip(l.location, 30), 26), lines(clip(productLabel(l), 44), 35));
            return 7 + (n - 1) * 3.8;
          },
          empty: "No line items yet.",
          after,
          afterH: (bom.gaps.length ? 24 : 14) + taxRowsH(bom),
        });
      }
    }
  }

  // ── Investment summary and acceptance ───────────────────────────────────
  const multi = rooms.some((r) => r.flowmaps.length > 1);
  const accept = `<div class="who"><div><div class="lbl">Accepted for ${esc(project.client || "the client")}</div><div class="name">&nbsp;</div><div class="lines"><span>Signature</span><span>Date</span></div></div>
    <div><div class="lbl">Prepared by</div><div class="name">${esc(input.preparedBy || company)}</div><div class="lines"><span>Signature</span><span>Date</span></div></div></div>`;
  schedule({
    section: "Investment & acceptance",
    heading: "Investment",
    intro: `Indicative totals for each flowmap in this proposal${
      multi ? ". Where a room has more than one flowmap they are alternatives; the total adds up every flowmap shown" : ""
    }. Prices exclude installation and programming${taxed ? "" : ", and taxes"} unless listed, and are valid until confirmed by quotation.`,
    head: `<colgroup><col style="width:7%"><col style="width:${portrait ? 33 : 35}%"><col style="width:${portrait ? 26 : 28}%"><col style="width:${portrait ? 14 : 12}%"><col style="width:${
      portrait ? 20 : 18
    }%"></colgroup><thead><tr><th>No.</th><th>Room</th><th>Flowmap</th><th class="num">Lines</th><th class="num">Total</th></tr></thead>`,
    rows: allFlowmaps,
    row: ({ room, f }, n) =>
      `<tr><td>${pad2(n)}</td><td class="ink">${esc(clip(`${room.name}${room.code ? ` · ${room.code}` : ""}`, 50))}</td><td>${esc(clip(f.name, 40))}</td><td class="num">${
        f.bom.lines.length
      }</td><td class="num ink">${f.bom.grandTotal ? esc(formatMoney(f.bom.grandTotal, locale)) : "Mixed currencies"}</td></tr>`,
    empty: "No flowmaps in this proposal.",
    after: `<table><tbody>${sum ? taxRows(sum, 60) : ""}<tr class="total"><td style="width:60%">Indicative total</td><td class="num">${esc(moneyList(grand, locale))}</td></tr></tbody></table><div style="margin-top:${print.space[12]}mm">${accept}</div>`,
    afterH: 58 + (sum ? taxRowsH(sum) : 0),
  });

  // ── Contents (page 2) ────────────────────────────────────────────────────
  const sections: string[] = [];
  for (const p of pages.slice(1)) if (!sections.includes(p.section)) sections.push(p.section);
  const firstPage = (s: string) => pages.findIndex((p) => p.section === s) + 2;
  const toc = `<div class="toc">${["Contents", ...sections]
    .map((s) => `<div><span>${esc(s)}</span><span>${pad2(s === "Contents" ? 2 : firstPage(s))}</span></div>`)
    .join("")}</div>`;
  const tocArt = firstSketch ? sketchSvg(firstSketch, { width: 520, height: portrait ? 420 : 560, tone: "print" }) : "";
  pages.splice(1, 0, {
    section: "Contents",
    html: portrait
      ? `<div class="abs" style="left:7mm;right:7mm;top:16mm"><h2 class="big">Contents</h2></div>
         <div class="abs" style="left:50%;right:7mm;top:44mm">${toc}</div>
         ${tocArt ? `<div class="fig panel" style="left:0;right:0;bottom:0;height:120mm">${tocArt}</div>` : ""}`
      : `${tocArt ? `<div class="fig panel" style="left:0;top:0;bottom:0;width:50%">${tocArt}</div>` : ""}
         <div class="abs" style="left:75%;right:7mm;top:13mm">${toc}</div>`,
  });

  const total = pages.length;
  const body = pages
    .map((p, i) => {
      const header = p.noHeader
        ? ""
        : `<div class="hd"><span>${esc(brand)}</span><span class="mid">${esc(p.section)} - ${i + 1}</span><span>${esc(when.year)}</span></div>`;
      return `<section class="page" data-page="${i + 1}" data-pages="${total}">${header}${p.html}</section>`;
    })
    .join("\n");
  const fix = input.units === "points" ? toPoints : (s: string) => s;
  const title = `${project.name || "Project"} - Proposal`;
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(title)}</title><style>${FONT_FACE}${fix(
    css(W, H, portrait),
  )}</style></head><body>${fix(body)}</body></html>`;
}
