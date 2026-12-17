import {
  generateBom,
  formatMoney,
  type ProductLookup,
  type RoomDesign,
} from "@signal/core";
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
  option?: { name: string; design: RoomDesign };
  lookup: ProductLookup;
  locale?: string;
}

const AREA_KIND_LABEL: Record<string, string> = { wall: "Wall", floor: "Floor", ceiling: "Ceiling", table: "Table", other: "Area" };

const CSS = `
@page { size: A4; margin: 0; }
* { box-sizing: border-box; }
body { margin: 0; font-family: -apple-system, "Helvetica Neue", Helvetica, Arial, sans-serif; color: #1d2421; background: #fff; }
.mono { font-family: "JetBrains Mono", Menlo, monospace; }
.page { width: 210mm; height: 297mm; padding: 16mm 16mm 22mm; position: relative; page-break-after: always; overflow: hidden; background: #f8faf9; }
.page:last-child { page-break-after: auto; }
.footer { position: absolute; left: 16mm; right: 16mm; bottom: 10mm; display: flex; justify-content: space-between; font-size: 8pt; color: #7a8781; border-top: 1px solid #e3e8e5; padding-top: 3mm; }
.eyebrow { font-size: 7.5pt; letter-spacing: .08em; text-transform: uppercase; color: #5c6a64; font-weight: 600; }
h1 { font-size: 26pt; margin: 2mm 0 1mm; font-weight: 600; }
h2 { font-size: 16pt; margin: 0 0 6mm; font-weight: 600; }
h2.area { color: #1565c0; display: flex; justify-content: space-between; align-items: baseline; }
h2.area small { font-size: 7.5pt; color: #7a8781; letter-spacing: .08em; }
.sub { color: #5c6a64; font-size: 10pt; }
.cover-art { background: #eef2f0; margin: 8mm -16mm; padding: 8mm 16mm; text-align: center; }
.contents { margin-top: 10mm; font-size: 10pt; }
.contents div { display: flex; gap: 4mm; padding: 2mm 0; border-bottom: 1px dotted #cfd8d3; }
.contents span:last-child { margin-left: auto; }
.field { padding: 3.5mm 0; border-bottom: 1px solid #e3e8e5; }
.field .label { font-size: 8pt; color: #7a8781; }
.field .value { font-size: 11pt; margin-top: 1mm; }
.stats { display: flex; gap: 10mm; margin-top: 5mm; }
.stats .value { font-size: 16pt; font-weight: 600; }
.plan { background: #eef2f0; margin: 0 -16mm 6mm; padding: 4mm 16mm; text-align: center; }
table { width: 100%; border-collapse: collapse; font-size: 9pt; }
th { text-align: left; font-size: 7.5pt; color: #7a8781; font-weight: 600; letter-spacing: .06em; text-transform: uppercase; padding: 2mm 1mm; border-bottom: 1px solid #d5ddd9; }
td { padding: 2.2mm 1mm; border-bottom: 1px solid #e9eeeb; vertical-align: top; }
td.num, th.num { text-align: right; }
.muted { color: #7a8781; }
.chip { display: inline-block; background: #e9eeeb; border-radius: 3px; padding: .5mm 1.5mm; font-size: 7pt; }
.arrow { color: #1a9b5a; font-weight: 700; }
.total { display: flex; justify-content: space-between; font-weight: 600; font-size: 12pt; margin-top: 4mm; }
.note { display: flex; gap: 3mm; font-size: 9.5pt; margin-bottom: 4mm; }
.note .n { width: 5mm; height: 5mm; border-radius: 50%; background: #e3e8e5; font-size: 7.5pt; display: flex; align-items: center; justify-content: center; flex-shrink: 0; }
.signoff { display: flex; gap: 6mm; margin-top: 6mm; }
.signoff > div { flex: 1; background: #fff; border: 1px solid #e3e8e5; border-radius: 2mm; padding: 4mm; }
.sigline { display: flex; gap: 4mm; margin-top: 10mm; font-size: 8pt; color: #7a8781; }
.sigline span { flex: 1; border-top: 1px solid #b9c4bf; padding-top: 1mm; }
.gap { color: #b45309; font-size: 9pt; margin-top: 3mm; }
`;

function formatDate(iso: string | undefined, locale: string): { date: string; time: string } {
  if (!iso) return { date: "—", time: "" };
  const d = new Date(iso);
  return {
    date: d.toLocaleDateString(locale, { day: "numeric", month: "short", year: "numeric" }),
    time: d.toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit" }),
  };
}

/**
 * HTML for the site survey report (rendered to PDF by the mobile app with
 * expo-print, or by the browser in the web app). Pages: cover, overview, one
 * page per area, signal flow and BOM (when an option is given), notes and sign-off.
 */
export function surveyReportHtml(input: SurveyReportInput): string {
  const { project, room, survey, option, lookup } = input;
  const locale = input.locale ?? "en-US";
  const company = input.companyName ?? "Signal Mapping";
  const title = `${room.name}${room.code ? ` · ${room.code}` : ""} · Site Survey Report`;
  const pages: string[] = [];

  const design = option?.design ?? survey;
  const objectsIn = (areaId: string) =>
    design.objects.filter((o) => o.placement.kind === "area" && o.placement.areaId === areaId);
  const connCount = (objectId: string) =>
    design.connections.filter((c) => c.from.objectId === objectId || c.to.objectId === objectId).length;
  const productLine = (productId?: string) => {
    const p = productId ? lookup(productId) : undefined;
    return p ? `${p.brand} ${p.model}` : "";
  };
  const when = formatDate(room.date, locale);

  // Contents
  const contents: [string, string][] = [["Overview", ""], [`Survey by area${survey.areas.length ? ` — ${survey.areas.map((a) => a.name).join(", ")}` : ""}`, ""]];
  if (option) contents.push(["Signal flow", ""], ["Bill of materials", ""]);
  contents.push(["Notes and sign-off", ""]);

  pages.push(`
    <div class="eyebrow">Site survey report</div>
    <h1>${esc(room.name)}</h1>
    <div class="sub">${esc([project.client, project.site || project.name, room.code && `Reference ${room.code}`].filter(Boolean).join(" · "))}</div>
    <div class="cover-art">${sketchSvg(survey, { width: 560, height: 360 })}</div>
    <div class="eyebrow">Contents</div>
    <div class="contents">${contents.map(([t], i) => `<div><span class="mono">0${i + 1}</span><span>${esc(t)}</span></div>`).join("")}</div>
  `);

  const field = (label: string, value: string, extra = "") =>
    `<div class="field"><div class="label">${esc(label)}</div><div class="value">${esc(value || "—")}</div>${extra ? `<div class="label">${esc(extra)}</div>` : ""}</div>`;
  pages.push(`
    <h2>Overview</h2>
    ${field("Project", [project.client, project.name].filter(Boolean).join(" — "))}
    ${field("Reference", room.code ?? "")}
    ${room.description ? field("Description", room.description) : ""}
    ${field("Surveyed by", room.surveyedBy ?? "")}
    ${field("Date & time", when.date, when.time)}
    ${field("Assigned to", room.assignedTo ?? "")}
    ${option ? field("Option", option.name) : ""}
    <div class="stats">
      <div><div class="label muted">Areas</div><div class="value">${survey.areas.length}</div></div>
      <div><div class="label muted">Objects</div><div class="value">${design.objects.length}</div></div>
      <div><div class="label muted">Connections</div><div class="value">${design.connections.length}</div></div>
    </div>
  `);

  const rowsFor = (objs: typeof design.objects) =>
    objs
      .map(
        (o) => `<tr><td class="mono">${esc(o.ref)}</td><td>${esc(o.name)}<div class="muted mono" style="font-size:8pt">${esc(
          productLine(o.productId) || (o.notes ? o.notes.slice(0, 80) : ""),
        )}</div></td><td class="num mono">${connCount(o.id)}</td></tr>`,
      )
      .join("");
  survey.areas.forEach((area, i) => {
    const rows = rowsFor(objectsIn(area.id));
    pages.push(`
      <h2 class="area"><span>${esc(area.name)}</span><small>${esc(AREA_KIND_LABEL[area.kind] ?? "Area")} · ZONE ${i + 1} OF ${survey.areas.length}</small></h2>
      <div class="plan">${sketchSvg(survey, { areaId: area.id, width: 520, height: 200 })}</div>
      <table><thead><tr><th>Ref</th><th>Object</th><th class="num">Conn</th></tr></thead>
      <tbody>${rows || `<tr><td colspan="3" class="muted">No objects in this area</td></tr>`}</tbody></table>
    `);
  });
  const loose = design.objects.filter((o) => o.placement.kind === "room");
  if (loose.length)
    pages.push(`
      <h2 class="area"><span>Room (no area)</span><small>OBJECTS NOT IN ANY AREA</small></h2>
      <table><thead><tr><th>Ref</th><th>Object</th><th class="num">Conn</th></tr></thead>
      <tbody>${rowsFor(loose)}</tbody></table>
    `);

  if (option) {
    const byId = new Map(design.objects.map((o) => [o.id, o]));
    const portName = (objectId: string, portId: string) =>
      byId.get(objectId)?.ports.find((p) => p.id === portId)?.name ?? "?";
    const flowRows = design.connections
      .map((c) => {
        const from = byId.get(c.from.objectId);
        const to = byId.get(c.to.objectId);
        const signal = from?.ports.find((p) => p.id === c.from.portId)?.signal ?? "";
        const cable = c.cable.label ?? (c.cable.productId ? lookup(c.cable.productId)?.model : "") ?? "";
        return `<tr><td class="num mono">${esc(`${from?.ref ?? "?"} · ${portName(c.from.objectId, c.from.portId)}`)}</td><td class="arrow">→</td><td class="mono">${esc(
          `${to?.ref ?? "?"} · ${portName(c.to.objectId, c.to.portId)}`,
        )}</td><td class="mono muted">${esc(cable)}${c.cable.lengthM ? ` · ${c.cable.lengthM} m` : ""}</td><td><span class="chip mono">${esc(signal.toUpperCase())}</span></td></tr>`;
      })
      .join("");
    pages.push(`
      <h2>Signal flow <span class="chip">${design.connections.length}</span></h2>
      <table><thead><tr><th class="num">Source</th><th></th><th>Destination</th><th>Cable</th><th>Type</th></tr></thead>
      <tbody>${flowRows || `<tr><td colspan="5" class="muted">No connections yet</td></tr>`}</tbody></table>
    `);

    const bom = generateBom(design, lookup);
    const bomRows = bom.lines
      .map(
        (l) => `<tr><td>${esc(`${l.brand} ${l.model}`)} <span class="muted">${esc(l.name)}</span></td><td class="muted">${esc(l.location)}</td><td class="num mono">${l.quantity}${
          l.priceUnit === "meter" ? " m" : ""
        }</td><td class="num mono">${esc(formatMoney(l.unitPrice, locale))}</td><td class="num mono">${esc(formatMoney(l.total, locale))}</td></tr>`,
      )
      .join("");
    pages.push(`
      <h2>Bill of materials <span class="muted" style="font-size:9pt;font-weight:400">${bom.lines.length} line items</span></h2>
      <table><thead><tr><th>Item</th><th>Location</th><th class="num">Qty</th><th class="num">Unit</th><th class="num">Total</th></tr></thead><tbody>${bomRows}</tbody></table>
      <div class="total"><span>Grand total</span><span class="mono">${bom.grandTotal ? esc(formatMoney(bom.grandTotal, locale)) : "Mixed currencies"}</span></div>
      ${bom.gaps.length ? `<div class="gap">Not priced yet: ${esc(bom.gaps.map((g) => g.label).join(", "))}</div>` : ""}
    `);
  }

  const notes = [
    ...survey.sketch.annotations.map((a) => a.text),
    ...survey.areas.filter((a) => a.notes).map((a) => `${a.name}: ${a.notes}`),
    ...survey.objects.filter((o) => o.notes).map((o) => `${o.ref} ${o.name}: ${o.notes}`),
  ];
  const media = survey.objects.flatMap((o) => o.media);
  const count = (k: string) => media.filter((m) => m.kind === k).length;
  pages.push(`
    <h2>Notes <span class="chip">${notes.length}</span></h2>
    ${notes.map((n, i) => `<div class="note"><span class="n">${i + 1}</span><span>${esc(n)}</span></div>`).join("") || `<div class="muted">No notes</div>`}
    <div style="margin:3mm 0 8mm"><span class="chip">${count("video")} video</span> <span class="chip">${count("audio")} audio clips</span> <span class="chip">${count("photo")} site photos</span></div>
    <h2>Sign-off</h2>
    <div class="signoff">
      <div><div class="eyebrow">Surveyed by</div><div style="font-size:12pt;margin-top:2mm">${esc(room.surveyedBy || "—")}</div><div class="sigline"><span>Signature</span><span>Date</span></div></div>
      <div><div class="eyebrow">Reviewed &amp; approved by</div><div style="font-size:12pt;margin-top:2mm">${esc(room.assignedTo || "—")}</div><div class="sigline"><span>Signature</span><span>Date</span></div></div>
    </div>
  `);

  const total = pages.length;
  const body = pages
    .map(
      (content, i) =>
        `<section class="page">${content}<div class="footer"><span>${esc(company)} · ${esc(title)}</span><span class="mono">PAGE ${i + 1} OF ${total}</span></div></section>`,
    )
    .join("\n");
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(title)}</title><style>${CSS}</style></head><body>${body}</body></html>`;
}
