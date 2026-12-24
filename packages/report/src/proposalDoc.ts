import { encode } from "uqr";
import {
  coverImageKey,
  isAbstractCover,
  isSketchCover,
  pageBackgroundKey,
  DEFAULT_PAGE_FOOTER,
  DEFAULT_PAGE_HEADER,
  DEFAULT_PROPOSAL_TERMS,
  diffPricedSnapshots,
  formatMoney,
  formatMoneyDelta,
  countedFlowmapIds,
  snapshotOfBoms,
  sumBomTotals,
  cableEndText,
  cableSchedule,
  sheetBom,
  signalName,
  type BomSheetDoc,
  type ChangeLine,
  type PagePart,
  type PricedSnapshot,
  type PricedTotals,
  generateBom,
  marginPercent,
  nameTile,
  paperMm,
  productBrand,
  productLabel,
  revisionRows,
  taxLabel,
  ASSUMED_NOTE,
  BASE_TIER,
  ESTIMATE_NOTE,
  hasEstimates,
  leadTier,
  shownTiers,
  picksForTier,
  teamTiers,
  tierBlockers,
  tierDesign,
  tierGroups,
  type TeamTier,
  type Bom,
  type Money,
  type Pricing,
  type ProductLookup,
  type ProposalBlock,
  type ProposalDoc,
  richPlainText,
  type RichNode,
  type RoomDesign,
  bomView,
  budgetOpen,
  drawnDesign,
  pricedBomId,
} from "@signal/core";
import { colors, fontWeight, opacity, palette, print } from "@signal/tokens";
import { flowBundleLegend, flowSvg, type BundleLegendRow } from "./flow";
import { rackSvg } from "./rack";
import { lineDesc, lineMoney, suppliedMark } from "./bomLine";
import { docFontCss, type DocFont } from "./docFont";
import { fadeLayers, FONT_FACE, formatDate, IOS_SHADE_CSS, paginate, iosPageCss, toPoints } from "./report";
import { paginateRich, richHeight, richHtml, richPageHtml } from "./richText";
import { esc, sketchSvg } from "./svg";

/**
 * A saved proposal (core ProposalDoc) drawn as print-ready HTML: any paper
 * size, the blocks in the order the team chose, text pages from the rich
 * text editor, a contents page with real page numbers, and booklet options
 * (blank pages so sections start on the right, a multiple of four pages, and
 * printer spreads for folding). Same concept-deck look as the survey report
 * and the first proposal (proposal.ts).
 */

export interface ProposalDocRoom {
  name: string;
  code?: string;
  description?: string;
  sketchRev?: number;
  survey: RoomDesign;
}

export interface ProposalDocFlowmap {
  name: string;
  roomId: string;
  status?: string;
  version?: number;
  design: RoomDesign;
}

/** A project's independent BOM sheet. */
export interface ProposalDocSheet {
  name: string;
  doc: BomSheetDoc;
}

export interface ProposalDocInput {
  doc: ProposalDoc;
  /** The proposal's own name, used as the document title when the cover has none. */
  name?: string;
  companyName?: string;
  /** A link to the team's logo: in the header of every page, and on the acceptance page in place of the team's name. */
  companyLogo?: string;
  /** Where the brand logo library is served (".../brand-logos/"), to show each product's brand on its line. Left out = no brand logos. */
  brandLogos?: string;
  /** The team's website (Settings > Invoicing), linked on the cover and beside the team's name on the acceptance page. */
  companyWebsite?: string;
  /** The team's legal name and address, under its logo or name on the acceptance page. */
  companyLegalName?: string;
  companyAddress?: string;
  preparedBy?: string;
  project: { name: string; client?: string; site?: string; description?: string };
  rooms: Record<string, ProposalDocRoom>;
  flowmaps: Record<string, ProposalDocFlowmap>;
  /** BOM sheets the proposal shows, by sheet id. */
  bomSheets?: Record<string, ProposalDocSheet>;
  lookup: ProductLookup;
  pricing?: Pricing;
  /** Signed links for uploaded images (cover, text pages), by storage key. */
  images?: Record<string, string>;
  /** The team's own typeface, when it chose one for proposals and invoices. */
  font?: DocFont | null;
  /** Free plan: a quiet "Made with Rigg" line, linked to the website, at the foot of every inside page. */
  madeWith?: boolean;
  /** The client accepted it by its link: their name, typed signature and initials go in the "Accepted for" block, with the date. */
  accepted?: { name: string; at: string; initials?: string; signature?: string };
  /**
   * Every acceptance, oldest first, with the priced lines as accepted: a change
   * order page compares the current prices with one of them (its number is its place here).
   */
  acceptances?: ProposalAcceptanceInput[];
  /** The page where the client chooses between budget tiers, when the team made one: a link and a QR code by the totals. */
  choiceUrl?: string;
  date?: string;
  locale?: string;
  units?: "css" | "points";
  /**
   * "pages" (default): one page per sheet, for screen and normal printing.
   * "spreads": two pages side by side on a sheet twice as wide, in the order
   * that folds into a booklet when printed double-sided (flip on short edge).
   */
  layout?: "pages" | "spreads";
  /** For the editor's preview: pages on the pale teal desk with gaps, not for printing. */
  preview?: boolean;
}

export interface ProposalAcceptanceInput {
  id: string;
  name: string;
  at: string;
  snapshot: PricedSnapshot;
}

/** One page of the drawn proposal. */
export interface ProposalPage {
  /** The block it belongs to; null for the cover and for blank pages added for a booklet (a blank page someone added has its block). */
  blockId: string | null;
  kind: "cover" | "blank" | ProposalBlock["kind"];
  /** Short name for the page list, e.g. "Bill of materials · Main hall". */
  label: string;
  /** The page's <section> element. */
  html: string;
}

export interface ProposalRender {
  /** The whole document, ready to print (or to show in a frame). */
  html: string;
  /** <head> contents (fonts and CSS), to draw single pages as thumbnails. */
  head: string;
  pages: ProposalPage[];
  widthMm: number;
  heightMm: number;
}

const pad2 = (n: number) => String(n).padStart(2, "0");
const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);
const isBlankSketch = (d: RoomDesign) => !d.sketch.shapes.length && !d.objects.some((o) => o.placement.kind !== "rack" && o.placement.position);
const mm = (n: number) => `${Number(n.toFixed(2))}mm`;

const sumBoms = sumBomTotals;

const moneyList = (totals: Map<string, number>, locale: string) =>
  [...totals].map(([currency, amount]) => formatMoney({ currency, amount }, locale)).join(" + ") || "—";

/** The app's sketch and flowmap glyphs (Phosphor Scribble and TreeStructure, regular), without their tile, for drawing page titles. */
export const DRAWING_GLYPH = {
  sketch: "M205.67,189.66a14.61,14.61,0,0,0,0,20.68,8,8,0,0,1-11.32,11.32,30.64,30.64,0,0,1,0-43.32l9.38-9.37A14.63,14.63,0,0,0,183,148.28L116.28,215A30.63,30.63,0,0,1,73,171.72L171.72,73A14.63,14.63,0,0,0,151,52.28L84.28,119A30.63,30.63,0,0,1,41,75.72L82.34,34.34A8,8,0,0,1,93.65,45.66L52.27,87A14.63,14.63,0,0,0,73,107.72L139.72,41A30.63,30.63,0,0,1,183,84.28L84.28,183A14.63,14.63,0,0,0,105,203.72L171.72,137A30.63,30.63,0,0,1,215,180.28Z",
  flowmap: "M160,112h48a16,16,0,0,0,16-16V48a16,16,0,0,0-16-16H160a16,16,0,0,0-16,16V64H128a24,24,0,0,0-24,24v32H72v-8A16,16,0,0,0,56,96H24A16,16,0,0,0,8,112v32a16,16,0,0,0,16,16H56a16,16,0,0,0,16-16v-8h32v32a24,24,0,0,0,24,24h16v16a16,16,0,0,0,16,16h48a16,16,0,0,0,16-16V160a16,16,0,0,0-16-16H160a16,16,0,0,0-16,16v16H128a8,8,0,0,1-8-8V88a8,8,0,0,1,8-8h16V96A16,16,0,0,0,160,112ZM56,144H24V112H56v32Zm104,16h48v48H160Zm0-112h48V96H160Z",
};

/** Pages on a desk with gaps between them and a soft shadow under each, for showing a document on screen. The desk's colour is the frame's own, so it follows the app's theme. Never part of what prints. */
export const DESK_CSS = `html, body { background: transparent; } body { padding: ${print.space[10]}mm 0; } .page { margin: 0 auto ${print.space[10]}mm; } @media screen { .page { box-shadow: ${print["page-shadow"]}; } }`;

/** Display type grows a little on big paper and shrinks on small paper; body type stays put. */
const displayScale = (W: number, H: number) => Math.min(1.35, Math.max(0.8, Math.min(W, H) / 210));

function css(W: number, H: number, portrait: boolean, k: number, preview: boolean, spreads: boolean) {
  const t = (n: number) => `${Number((n * k).toFixed(1))}pt`;
  const sheetW = spreads ? W * 2 : W;
  return `
@page { size: ${mm(sheetW)} ${mm(H)}; margin: 0; }
* { box-sizing: border-box; }
html, body { margin: 0; padding: 0; background: ${palette.print.paper}; }
body { font-family: "Report Sans", "Merriweather Sans", -apple-system, "Helvetica Neue", Arial, sans-serif; color: ${palette.print.ink}; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
${preview ? `${DESK_CSS} html { background: ${colors("light")["bg-desk"]}; }` : ""}
.sheet { display: flex; width: ${mm(sheetW)}; height: ${mm(H)}; page-break-after: always; break-after: page; }
.sheet:last-child { page-break-after: auto; break-after: auto; }
.page { width: ${mm(W)}; height: ${mm(H)}; position: relative; overflow: hidden; background: ${palette.print.paper}; ${spreads ? "flex: none;" : "page-break-after: always; break-after: page;"} }
${spreads ? "" : ".page:last-child { page-break-after: auto; break-after: auto; }"}
.hd { position: absolute; top: 5mm; left: 7mm; right: 7mm; display: grid; grid-template-columns: ${portrait ? "1fr 1fr auto" : `calc(50% - 7mm) 1fr auto`}; font-size: ${print.type["caption"]}pt; letter-spacing: ${print.tracking.caps}; z-index: 2; }
/* The header's right part, then the team's logo at the outer edge, centered on the header's text line. */
.hd-end { display: flex; justify-content: flex-end; align-items: center; gap: ${print.space[6]}mm; height: 1lh; }
.hd-logo { display: block; flex: none; height: ${print.space[7]}mm; max-width: ${print.space[12] * 2}mm; object-fit: contain; object-position: right center; }
/* Over a full-page cover photo the logo gets a white plate, so any logo color reads. */
.cover-full .hd-logo { background: ${palette.print.white}; padding: ${print.space[1]}mm; height: ${print.space[9]}mm; }
.hd .up { text-transform: uppercase; }
.ft { position: absolute; bottom: 4mm; left: 7mm; right: 7mm; display: grid; grid-template-columns: 1fr 1fr; column-gap: ${print.space[8]}mm; font-size: ${print.type["caption"]}pt; color: ${palette.print.grey}; z-index: 1; }
.ft span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ft .end { text-align: right; }
.made + .ft { left: 34mm; }
.made { position: absolute; left: 7mm; bottom: 4mm; font-size: ${print.type["caption"]}pt; color: inherit; opacity: ${opacity.muted}; text-decoration: none; z-index: 2; }
p { font-size: ${print.type["body"]}pt; line-height: ${print.line["body"]}; color: ${palette.print.grey}; margin: 0; }
.big { font-size: ${t(portrait ? print.type["display-sm"] : print.type.display)}; line-height: 1; font-weight: ${fontWeight.regular}; letter-spacing: ${print.tracking.display}; margin: 0; }
.big span { display: block; color: ${palette.print.grey}; }
.big .sub { font-size: ${t(portrait ? print.type["subtitle-lg"] : print.type.subtitle)}; line-height: ${print.line["snug"]}; margin-top: ${print.space[3]}mm; }
.mid-title { font-size: ${t(print.type.title)}; line-height: ${print.line.title}; }
.rule { border-top: ${print.rule}pt solid ${palette.print.line}; }
.abs { position: absolute; }
.fig { position: absolute; display: flex; align-items: center; justify-content: center; }
.fig svg { width: 100%; height: 100%; }
.fig img { width: 100%; height: 100%; object-fit: cover; display: block; }
.panel { background: ${palette.print.panel}; }

/* Cover */
.cover-sub { position: absolute; top: 5mm; left: 50%; transform: translateX(-50%); text-align: center; font-size: ${print.type["caption"]}pt; line-height: ${print.line["normal"]}; z-index: 2; }
.cover-sub .gap { height: 3mm; }
/* The small lines at the top of every page sit back from the title; on a full-page cover photo they stay white. */
.hd, .cover-sub, .split-hd, .split-sub { color: ${palette.print.grey}; }
.cover-full .hd, .cover-full .cover-sub { color: inherit; }
.cover-title { position: absolute; left: 7mm; right: 7mm; bottom: 9mm; z-index: 2; }
/* Titles keep the case they were typed in: the cover title and the line above it, page titles and text page headings. */
.cover-title .code { font-size: ${t(print.type["subtitle"])}; margin-bottom: ${print.space[3]}mm; }
.cover-title h1 { font-size: ${t(portrait ? print.type["cover-sm"] : print.type.cover)}; line-height: ${print.line["cover"]}; font-weight: ${fontWeight.regular}; margin: 0; letter-spacing: ${print.tracking.cover}; overflow-wrap: anywhere; }
.cover-meta { display: grid; grid-template-columns: repeat(3, 1fr); column-gap: ${print.space[8]}mm; margin-top: ${print.space[9]}mm; }
.cover-meta div { font-size: ${print.type["caption"]}pt; padding-top: ${print.space[2]}mm; border-top: ${print.rule}pt solid ${palette.print.line}; }
.cover-full .cover-meta div { border-top-color: currentColor; }
.cover-meta span { display: block; opacity: .8; margin-top: ${print.space[1]}mm; }
/* Split cover: the picture on one half, the words on the other. */
.split-img img { object-fit: cover; }
.split-text { display: flex; flex-direction: column; padding: ${print.space[7]}mm ${print.space[9]}mm ${print.space[9]}mm; }
.split-hd { display: flex; justify-content: space-between; align-items: center; font-size: ${print.type["caption"]}pt; letter-spacing: ${print.tracking.caps}; }
.split-sub { margin-top: ${print.space[8]}mm; font-size: ${print.type["caption"]}pt; line-height: ${print.line["normal"]}; }
.split-sub .gap { height: 3mm; }
.split-title { margin-top: auto; }
.split-title .code { font-size: ${t(print.type["subtitle"])}; margin-bottom: ${print.space[3]}mm; }
.split-title h1 { font-size: ${t(print.type["cover-sm"])}; line-height: ${print.line["cover"]}; font-weight: ${fontWeight.regular}; margin: 0; letter-spacing: ${print.tracking.cover}; overflow-wrap: anywhere; }
.cover-full { color: ${palette.print.white}; }
.cover-full .shade { position: absolute; inset: 0; background: ${print["cover-shade"]}; z-index: 1; }
/* A hand sketch is dark on white paper: dark type, and the paper fades in behind it. */
.cover-full.cover-sketch { color: ${palette.print.ink}; }
.cover-full.cover-sketch .shade { background: ${print["cover-fade"]}; }
/* An abstract painting leaves pale paper at the top left: dark type goes there, above the shapes. */
.cover-full.cover-abstract { color: ${palette.print.ink}; }
.cover-full.cover-abstract .shade { display: none; }
.cover-full.cover-abstract .fig img { object-position: right bottom; }
.cover-full.cover-abstract .cover-title { top: ${portrait ? 40 : 34}mm; bottom: auto; }
/* A picture behind a text page, under everything on it. */
.page.has-backdrop { isolation: isolate; }
.backdrop { position: absolute; inset: 0; z-index: -1; width: 100%; height: 100%; object-fit: cover; object-position: right bottom; opacity: ${print["backdrop-opacity"]}; }

/* Contents */
.toc div { display: flex; justify-content: space-between; gap: ${print.space[6]}mm; font-size: ${print.type["caption"]}pt; padding: ${print.space[2]}mm 0 ${print.space[5]}mm; border-top: ${print.rule}pt solid ${palette.print.line}; }
.toc div.sub { padding-left: ${print.space[8]}mm; color: ${palette.print.grey}; }
.prevs h3 { font-size: ${print.type["caption"]}pt; font-weight: ${fontWeight.medium}; text-transform: uppercase; letter-spacing: ${print.tracking.caps}; margin: 0 0 ${print.space[3]}mm; }
.prevs table { width: 100%; border-collapse: collapse; table-layout: fixed; font-size: ${print.type["caption"]}pt; }
.prevs th, .prevs td { text-align: left; padding: ${print.space[2]}mm ${print.space[3]}mm ${print.space[4]}mm 0; border-top: ${print.rule}pt solid ${palette.print.line}; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.prevs th { color: ${palette.print.grey}; font-weight: ${fontWeight.regular}; }
.prevs .rev { width: 12%; }
.prevs .date { width: 22%; }
.prevs .by { width: 24%; }

/* Key-value fields */
.fields { display: grid; grid-template-columns: 1fr 1fr; column-gap: ${print.space[8]}mm; }
.fields div { display: flex; justify-content: space-between; gap: ${print.space[6]}mm; font-size: ${print.type["caption"]}pt; padding: ${print.space[2]}mm 0 ${print.space[4]}mm; border-top: ${print.rule}pt solid ${palette.print.line}; }
.fields div span:last-child { color: ${palette.print.grey}; text-align: right; }
.stats { display: grid; grid-template-columns: repeat(4, 1fr); font-size: ${print.type["emphasis"]}pt; }
.toc-stats { margin-bottom: ${print.space[10]}mm; }
.stats b { font-weight: ${fontWeight.regular}; font-size: ${t(print.type["title"])}; display: block; margin-bottom: ${print.space[1]}mm; }

/* Drawing pages */
.side h3 { font-size: ${print.type["body"]}pt; font-weight: ${fontWeight.medium}; margin: ${print.space[8]}mm 0 ${print.space[5]}mm; text-transform: uppercase; }
.side .kv { display: grid; grid-template-columns: 1fr 1fr; font-size: ${print.type["body"]}pt; color: ${palette.print.grey}; line-height: ${print.line["body"]}; }
.legend { display: grid; grid-template-columns: 14mm 1fr; font-size: ${print.type["caption"]}pt; color: ${palette.print.grey}; line-height: ${print.line["loose"]}; }
.legend .ref { color: ${palette.print.ink}; }
/* Room for letters such as g below the line, which overflow: hidden would cut; the margin takes it back, so nothing moves. */
.dtitle h2 { margin: 0 0 -${print.space[4]}mm; padding-bottom: ${print.space[4]}mm; font-weight: ${fontWeight.regular}; letter-spacing: ${print.tracking.display}; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.dkind { display: flex; align-items: center; gap: ${print.space[3]}mm; margin-top: ${print.space[2]}mm; font-size: ${print.type["lead"]}pt; line-height: ${print.line["normal"]}; color: ${palette.print.ink}; white-space: nowrap; overflow: hidden; }
.dkind svg { flex: none; width: 1em; height: 1em; fill: ${palette.print.ink}; }
.dkind span { overflow: hidden; text-overflow: ellipsis; }
.dcol h3 { margin-top: 0; font-size: ${print.type["caption"]}pt; }
.dcol p { font-size: ${print.type["caption"]}pt; line-height: ${print.line["body"]}; }
.dcol p.ink { color: ${palette.print.ink}; }
.dcol p + p { margin-top: ${print.space[2]}mm; }
.dcol .dnote { margin-top: ${print.space[8]}mm; white-space: pre-line; }
.dcol > :first-child { margin-top: 0; }
.dcol .legend { grid-template-columns: ${print.space[11]}mm 1fr; }
/* A flowmap's legend: the line styles, then every bundle with its key, where it runs and its cables. */
.bundles { display: grid; grid-auto-flow: column; grid-auto-columns: 1fr; column-gap: ${print.space[8]}mm; font-size: ${print.type["caption"]}pt; color: ${palette.print.grey}; line-height: ${print.line["loose"]}; }
.bundles .row { display: grid; grid-template-columns: ${print.space[10]}mm 1fr; }
.bundles .ink, .bundles .ref { color: ${palette.print.ink}; }
.bundles .bundle { padding-top: ${print.space[3]}mm; }
.bundles > div > .bundle:first-child { padding-top: 0; }
.bundles .row > * { min-width: 0; overflow-wrap: anywhere; }
.bundles svg { width: ${print.space[8]}mm; height: 1lh; }
.dcol p + h3, .dcol p + div > h3:first-child { margin-top: ${print.space[8]}mm; }
.dcol .legend.three { grid-template-columns: repeat(3, ${print.space[11]}mm 1fr); }
.dcol.band { display: grid; grid-template-columns: 1fr; column-gap: ${print.space[10]}mm; align-content: start; }
.dcol.band.both { grid-template-columns: 3fr 1fr; }
.dcol.band.both > div > .dnote { margin-top: ${print.space[8]}mm; }
.dcol.band .dnote { margin-top: 0; }
.dcol .legend.two { grid-template-columns: ${print.space[11]}mm 1fr ${print.space[11]}mm 1fr; }
.legend.two { grid-template-columns: 14mm 1fr 14mm 1fr; column-gap: ${print.space[3]}mm; }

/* Tables */
table { width: 100%; border-collapse: collapse; table-layout: fixed; }
.choice { display: flex; align-items: center; gap: ${print.space[5]}mm; margin-top: ${print.space[6]}mm; color: ${palette.print.ink}; text-decoration: none; }
.choice svg { flex: none; width: 22mm; height: 22mm; }
.choice b { display: block; color: ${palette.print.ink}; font-size: ${print.type["body"]}pt; font-weight: ${fontWeight.medium}; }
.choice span { font-size: ${print.type["caption"]}pt; line-height: ${print.line["body"]}; color: ${palette.print.grey}; overflow-wrap: anywhere; }
th.best, td.best { font-weight: ${fontWeight.medium}; }
th .about { display: block; color: ${palette.print.grey}; font-weight: ${fontWeight.regular}; }
th .tag { margin-left: ${print.space[3]}mm; color: ${palette.print.grey}; font-weight: ${fontWeight.regular}; }
.tier-totals { margin-top: ${print.space[4]}mm; }
th { text-align: left; font-size: ${print.type["caption"]}pt; font-weight: ${fontWeight.medium}; padding: 0 ${print.space[3]}mm ${print.space[4]}mm 0; border-bottom: ${print.rule}pt solid ${palette.print.line}; }
td { font-size: ${print.type["caption"]}pt; color: ${palette.print.grey}; line-height: ${print.line["body"]}; padding: ${print.space[5]}mm ${print.space[3]}mm ${print.space[5]}mm 0; vertical-align: top; border-bottom: ${print.rule}pt solid ${palette.print.line}; overflow-wrap: anywhere; }
tr:last-child td { border-bottom: none; }
td.ink { color: ${palette.print.ink}; }
/* A product line's brand logo: a small box ahead of the item, as tall as a line of text and the same width on every line so the names stay in a column. */
.branded { display: grid; grid-template-columns: ${print.space[9]}mm 1fr; column-gap: ${print.space[4]}mm; }
.brand-logo { display: block; width: ${print.space[9]}mm; height: 1lh; object-fit: contain; }
.brand-logo.dark { background: ${palette.print.ink}; padding: ${print.space[1]}mm; }
/* A maker with no logo in the library: its name tile, as in the app, in the same box. */
.name-tile { display: grid; place-items: center; width: ${print.space[9]}mm; height: ${print.type["caption"] * print.line["body"]}pt; overflow: hidden; border-radius: ${print.space[1]}mm; background: ${colors("light")["bg-marker"]}; color: ${colors("light")["text-on-marker"]}; font-size: ${print.type["micro"]}pt; line-height: ${print.line["solid"]}; font-weight: ${fontWeight.bold}; }
.num { text-align: right; }
tr.total td { border-top: ${print.rule}pt solid ${palette.print.line}; border-bottom: none; color: ${palette.print.ink}; font-size: ${print.type["emphasis"]}pt; padding-top: ${print.space[5]}mm; }
.gaps { margin-top: ${print.space[5]}mm; }

/* Text pages */
.rich { color: ${palette.print.ink}; }
.rich p { font-size: ${print.type["body"]}pt; line-height: ${print.line["loose"]}; color: ${palette.print.ink}; margin: 0 0 ${print.space[3]}mm; }
.rich h2 { font-size: ${t(print.type["title"])}; line-height: ${print.line.title}; font-weight: ${fontWeight.regular}; letter-spacing: ${print.tracking.display}; margin: ${print.space[7]}mm 0 ${print.space[5]}mm; }
.rich h3 { font-size: ${print.type["lead"]}pt; line-height: ${print.line.snug}; font-weight: ${fontWeight.regular}; margin: ${print.space[7]}mm 0 ${print.space[3]}mm; }
.rich h4 { font-size: ${print.type["body"]}pt; font-weight: ${fontWeight.medium}; margin: ${print.space[6]}mm 0 ${print.space[3]}mm; }
.rich > :first-child { margin-top: 0; }
.rich ul, .rich ol { margin: 0 0 ${print.space[3]}mm; padding-left: ${print.space[8]}mm; font-size: ${print.type["body"]}pt; line-height: ${print.line["loose"]}; }
.rich li p { margin: 0; }
.rich blockquote { margin: 0 0 ${print.space[3]}mm; padding-left: ${print.space[6]}mm; border-left: ${print.rule}pt solid ${palette.print.line}; }
.rich blockquote p { font-size: ${print.type["lead"]}pt; line-height: ${print.line.snug}; color: ${palette.print.grey}; }
.rich hr { border: 0; border-top: ${print.rule}pt solid ${palette.print.line}; margin: ${print.space[6]}mm 0; }
.rich a { color: inherit; }
.rich code { font-family: ui-monospace, Menlo, monospace; font-size: ${print.type["caption"]}pt; }
.rich figure { margin: 0 0 ${print.space[5]}mm; }
.rich img { display: block; max-width: 100%; max-height: 90mm; }

/* Acceptance */
.accept { display: flex; flex-direction: column; }
.accept > p { margin-top: ${print.space[10]}mm; max-width: 120mm; }
.signs { margin-top: auto; display: flex; flex-direction: column; row-gap: ${print.space[11]}mm; }
.sign .lbl { font-size: ${print.type["caption"]}pt; text-transform: uppercase; }
.sign .name { font-size: ${print.type["subtitle"]}pt; margin: ${print.space[3]}mm 0 ${print.space[13]}mm; }
.sign .lines { display: grid; grid-template-columns: 2fr 1fr; column-gap: ${print.space[6]}mm; font-size: ${print.type["caption"]}pt; color: ${palette.print.grey}; }
.sign .lines span { border-top: ${print.rule}pt solid ${palette.print.line}; padding-top: ${print.space[2]}mm; }
.accept > p.valid { margin-top: ${print.space[6]}mm; color: ${palette.print.ink}; }
.accept > .terms { margin-top: ${print.space[8]}mm; overflow: hidden; }
.accept-terms { overflow: hidden; }
.terms h3 { font-size: ${print.type["caption"]}pt; font-weight: ${fontWeight.medium}; text-transform: uppercase; margin: 0 0 ${print.space[3]}mm; }
.terms p, .terms .rich p, .terms .rich ul, .terms .rich ol { font-size: ${print.type["caption"]}pt; line-height: ${print.line["body"]}; }
.sign .name.signature { font-style: italic; font-weight: ${fontWeight.light}; font-size: ${t(print.type["title"])}; line-height: ${print.line["solid"]}; letter-spacing: ${print.tracking.display}; }
.logo { max-height: ${print.space[13]}mm; max-width: ${print.space[13] * 4}mm; object-fit: contain; object-position: right bottom; }
.site-link { color: inherit; text-decoration: none; }
.studio { display: flex; flex-direction: column; align-items: flex-end; text-align: right; max-width: 50%; }
.studio-lines { margin-top: ${print.space[3]}mm; font-size: ${print.type["caption"]}pt; line-height: ${print.line["body"]}; color: ${palette.print.grey}; overflow-wrap: anywhere; }
.wordmark { font-size: ${print.type["subtitle-lg"]}pt; font-weight: ${fontWeight.semibold}; letter-spacing: ${print.tracking.display}; color: ${palette.print.ink}; }
`;
}

interface Draft {
  blockId: string | null;
  kind: ProposalPage["kind"];
  label: string;
  /** Running header text; none on the cover and blank pages. */
  section?: string;
  html: string;
  /** A contents entry starts here. */
  toc?: { title: string; sub?: boolean };
}

/** Saddle-stitch order: for each sheet, front [left, right] then back [left, right], as 0-based page indexes. */
export function bookletOrder(pageCount: number): [number, number][] {
  const n = Math.ceil(pageCount / 4) * 4;
  const out: [number, number][] = [];
  for (let s = 0; s < n / 4; s++) {
    out.push([n - 1 - 2 * s, 2 * s]);
    out.push([2 * s + 1, n - 2 - 2 * s]);
  }
  return out;
}

/** The flowmaps a proposal shows (drawing, BOM, cables or racks), once each, in order. */
function shownFlowmapIds(doc: ProposalDoc, flowmaps: ProposalDocInput["flowmaps"]): string[] {
  return [
    ...new Set(
      doc.blocks.flatMap((b) => ((b.kind === "flowmap" || b.kind === "bom" || b.kind === "cables" || b.kind === "racks") && flowmaps[b.optionId] ? [b.optionId] : [])),
    ),
  ];
}

/**
 * Where a proposal's prices come from: each flowmap the proposal shows and each BOM
 * sheet, once, in order. A flowmap without a linked BOM is still priced, from the
 * BOM worked out of its design, as proposals always were.
 */
export type PricedSource = { kind: "flowmap"; id: string } | { kind: "sheet"; id: string };

/** The BOMs a proposal prices: the Investment page, an acceptance's snapshot and change orders all add these up. */
export function pricedSources(doc: ProposalDoc, flowmaps: ProposalDocInput["flowmaps"], sheets: ProposalDocInput["bomSheets"] = {}): PricedSource[] {
  const out: PricedSource[] = [];
  const seen = new Set<string>();
  for (const b of doc.blocks) {
    const id = b.kind === "flowmap" || b.kind === "bom" || b.kind === "cables" || b.kind === "racks" ? b.optionId : b.kind === "bomSheet" ? b.sheetId : null;
    if (!id || seen.has(id)) continue;
    if (b.kind === "bomSheet") {
      if (!sheets[id]) continue;
      seen.add(id);
      out.push({ kind: "sheet", id });
    } else if (flowmaps[id]) {
      seen.add(id);
      out.push({ kind: "flowmap", id });
    }
  }
  return out;
}

/** Of those, the ones that add up to the total: an alternative for a room that already counts one is priced but left out. */
export function countedSources(sources: readonly PricedSource[], input: Pick<ProposalDocInput, "doc" | "flowmaps" | "acceptances">): PricedSource[] {
  const shown = sources.flatMap((s) => (s.kind === "flowmap" ? [{ id: s.id, roomId: input.flowmaps[s.id]!.roomId }] : []));
  const accepted = new Set(input.acceptances?.at(-1)?.snapshot.groups.map((g) => g.optionId));
  const counted = countedFlowmapIds(shown, input.doc.inTotal, accepted);
  return sources.filter((s) => s.kind === "sheet" || counted.has(s.id));
}

export type PricedInput = Pick<ProposalDocInput, "doc" | "rooms" | "flowmaps" | "bomSheets" | "lookup" | "pricing" | "acceptances">;

/** What a flowmap's BOM goes by: the flowmap's name, or its own for one of the others. */
const bomTitle = (f: ProposalDocFlowmap, bomId?: string) => (bomId && f.design.moreBoms?.find((b) => b.id === bomId)?.name) || f.name;

/** The BOMs the proposal's total adds up: each flowmap's linked BOM (in a budget tier, when given), each BOM sheet. */
export function countedBoms(input: PricedInput, tier: string = leadTier(input.doc)): { optionId: string; name: string; room: string; bom: Bom }[] {
  return countedSources(pricedSources(input.doc, input.flowmaps, input.bomSheets), input).map((src) => {
    if (src.kind === "sheet") {
      const sh = input.bomSheets![src.id]!;
      return { optionId: src.id, name: sh.name, room: "", bom: sheetBom(sh.doc, input.pricing) };
    }
    const f = input.flowmaps[src.id]!;
    const bomId = pricedBomId(input.doc, src.id);
    const design = bomView(f.design, bomId);
    return { optionId: src.id, name: bomTitle(f, bomId), room: input.rooms[f.roomId]?.name ?? "Room", bom: generateBom(tier === BASE_TIER ? design : tierDesign(design, picksForTier(design, tier, input.pricing)).design, input.lookup, input.pricing) };
  });
}

/**
 * The proposal's priced lines, one group per BOM in its total, with the
 * totals the Investment page prints: what an acceptance keeps, and what a
 * change order compares with.
 */
export function proposalPricedSnapshot(input: PricedInput): PricedSnapshot {
  return snapshotOfBoms(countedBoms(input), input.doc.discount);
}

/** The proposal's totals with what it costs the team and the margin left after any discount. Team only. */
export interface ProposalSums extends PricedTotals {
  subtotal: Money;
  total: Money;
  cost: Money;
  margin: Money;
  marginPercent: number | null;
  /** Priced lines with no cost. */
  uncosted: number;
}

export function proposalSums(input: PricedInput, tier?: string): ProposalSums | null {
  const boms = countedBoms(input, tier).map((g) => g.bom);
  const sum = sumBomTotals(boms, input.doc.discount);
  if (!sum) return null;
  const cost = boms.reduce((n, b) => n + (b.cost?.amount ?? 0), 0);
  const { currency, amount } = sum.subtotal;
  return {
    ...sum,
    cost: { currency, amount: cost },
    margin: { currency, amount: amount - cost },
    marginPercent: marginPercent(amount, cost),
    uncosted: boms.reduce((n, b) => n + b.uncosted, 0),
  };
}

/** The proposal in one budget tier. */
export interface ProposalTier {
  tier: TeamTier;
  sums: ProposalSums | null;
  /** Products nobody has decided on in it, and the flowmaps they are on. */
  needs: { flowmapId: string; flowmap: string; products: string[]; devices: number }[];
  /** Flowmaps that are the same in it as drawn, because nothing on them differs there. */
  unchanged: string[];
  /** Alternatives in it with no price. */
  unpriced: string[];
  /** Cables that have nowhere to go in it. */
  problems: string[];
  /** Everything is decided, priced and fits, so it can be shown to the client. */
  ready: boolean;
}

/** A device that differs between tiers: what it is in each. */
export interface TierItem {
  item: string;
  quantity: number;
  where: string;
  /** The product in each tier, by tier id. */
  products: Record<string, string>;
  /** Ids of the tiers it differs in. */
  differs: string[];
}

/**
 * Whether this is a budget proposal worked out from a sketch: a BOM in its
 * total still has our rough prices, or a flowmap's note calls it indicative.
 */
export function isBudgetProposal(input: PricedInput): boolean {
  return (
    input.doc.blocks.some((b) => b.kind === "flowmap" && b.note?.trimStart().startsWith("*")) ||
    countedSources(pricedSources(input.doc, input.flowmaps, input.bomSheets), input).some((s) => s.kind === "flowmap" && hasEstimates(bomView(input.flowmaps[s.id]!.design, pricedBomId(input.doc, s.id))))
  );
}

/** The budget tiers of the flowmaps in the proposal's total. Null when nothing in it has an alternative. */
export function proposalTiers(input: PricedInput): { tiers: ProposalTier[]; items: TierItem[] } | null {
  const flowmaps = countedSources(pricedSources(input.doc, input.flowmaps, input.bomSheets), input).flatMap((s) => (s.kind === "flowmap" ? [{ id: s.id, ...input.flowmaps[s.id]! }] : []));
  const groups = flowmaps.map((f) => ({ f, groups: tierGroups(f.design, input.pricing) }));
  const used = new Set(groups.flatMap((g) => g.groups.flatMap((x) => x.tiers)));
  if (!used.size) return null;
  const tiers = teamTiers(input.pricing)
    .filter((t) => t.id === BASE_TIER || used.has(t.id))
    .map((tier): ProposalTier => {
      const blockers = flowmaps.map((f) => tierBlockers(f.design, tier.id, input.pricing));
      const sums = proposalSums(input, tier.id);
      const unpriced = [...new Set(blockers.flatMap((b) => b.unpriced))];
      const problems = [...new Set(blockers.flatMap((b) => b.problems.map((p) => p.message)))];
      const needs = flowmaps.flatMap((f, i) => {
        const left = blockers[i]!.needs;
        const label = (id: string) => (f.design.products[id] ?? input.lookup(id))?.name || left.find((n) => n.productId === id)!.objects[0]!.name;
        return left.length ? [{ flowmapId: f.id, flowmap: f.name, products: [...new Set(left.map((n) => label(n.productId)))], devices: left.reduce((n, x) => n + x.objects.length, 0) }] : [];
      });
      const unchanged = tier.id === BASE_TIER ? [] : groups.filter((g) => g.f.design.objects.some((o) => o.productId) && !g.groups.some((x) => x.tiers.includes(tier.id))).map((g) => g.f.name);
      return { tier, sums, needs, unchanged, unpriced, problems, ready: !!sums && !needs.length && !unpriced.length && !problems.length };
    });
  const items = groups.flatMap(({ f, groups: gs }) =>
    gs.flatMap((g) =>
      g.productIds.map((id): TierItem => {
        const devices = g.objects.filter((o) => o.productId === id);
        const name = (productId: string) => {
          const p = f.design.products[productId] ?? input.lookup(productId);
          return p ? productLabel(p) : "";
        };
        return {
          item: (f.design.products[id] ?? input.lookup(id))?.name ?? devices[0]!.name,
          quantity: devices.reduce((n, o) => n + o.bomQuantity, 0),
          where: input.rooms[f.roomId]?.name ?? "Room",
          products: Object.fromEntries(tiers.map(({ tier }) => [tier.id, name(f.design.tiers?.[id]?.alternatives[tier.id]?.productId ?? id)])),
          differs: g.tiers,
        };
      }),
    ),
  );
  return { tiers, items };
}

/** A QR code as one black path, drawn as big as its box. */
function qrSvg(text: string): string {
  const { data, size } = encode(text, { ecc: "M", border: 0 });
  const d = data.flatMap((row, y) => row.flatMap((on, x) => (on ? [`M${x} ${y}h1v1h-1z`] : []))).join("");
  return `<svg viewBox="0 0 ${size} ${size}" shape-rendering="crispEdges" role="img" aria-label="QR code"><path d="${d}" fill="${palette.print.ink}"/></svg>`;
}

/** The link to the client's choice page, for screen and for paper. */
const choiceBlock = (url: string) =>
  `<a class="choice" href="${esc(url)}">${qrSvg(url)}<span><b>Compare the options for your rooms</b>See what each option does to the total, and send us the mix you prefer. We check it before anything is final.<br>${esc(url)}</span></a>`;
const CHOICE_H = 30;

/** Draw a saved proposal. */
export function renderProposal(source: ProposalDocInput): ProposalRender {
  // Every page is in the tier the client sees first; the tiers side by side are worked out from the flowmaps as they are.
  const lead = leadTier(source.doc);
  const input: ProposalDocInput =
    lead === BASE_TIER
      ? source
      : { ...source, flowmaps: Object.fromEntries(Object.entries(source.flowmaps).map(([id, f]) => [id, { ...f, design: tierDesign(f.design, picksForTier(f.design, lead, source.pricing)).design }])) };
  const budget = isBudgetProposal(source);
  const totalWord = budget ? "Budget estimate" : "Indicative total";
  const { doc, project, lookup } = input;
  // Until the client approves a budget, drawings show what each device is, not the product.
  const toDraw = (id: string) => drawnDesign(input.flowmaps[id]!.design, lookup, input.pricing, budgetOpen(source.flowmaps[id]!.design, source.pricing));
  const locale = input.locale ?? "en-US";
  const portrait = doc.orientation === "portrait";
  const { widthMm: W, heightMm: H } = paperMm(doc.paper, doc.orientation);
  const k = displayScale(W, H);
  const company = input.companyName || "RiggStudio";
  const when = formatDate(input.date ?? new Date().toISOString(), locale);
  const siteLink = websiteLink(input.companyWebsite);
  const brand = (project.name || company).toUpperCase();
  const headerLine = doc.header ?? DEFAULT_PAGE_HEADER;
  const footerLine = doc.footer ?? DEFAULT_PAGE_FOOTER;
  const { other } = footerLine;
  const hasFooter = (footerLine.website && !!siteLink) || (other.show && (other.kind !== "custom" || !!other.text.trim()));
  /** How far things at the foot of a page move up to clear the footer, in mm. */
  const LIFT = hasFooter ? 5 : 0;
  /** A part of the header or footer as HTML; nothing when it is switched off. The cover has no section or page number. */
  const partHtml = (part: PagePart, at: { section: string; page: number; pages: number } | null, top: boolean): string => {
    if (!part.show) return "";
    const section = at ? (top ? `<span class="up">${esc(clip(at.section, 60))}</span>` : esc(clip(at.section, 60))) : "";
    switch (part.kind) {
      case "project":
        return esc(top ? brand : project.name || company);
      case "section":
        return section;
      case "sectionPage":
        return at ? `${section} - ${at.page}` : "";
      case "page":
        return at ? `Page ${at.page} of ${at.pages}` : "";
      case "year":
        return esc(when.year);
      case "date":
        return esc(when.date);
      case "client":
        return esc(project.client ?? "");
      case "company":
        return esc(company);
      case "custom":
        return esc(part.text.trim());
    }
  };
  const images = input.images ?? {};
  /** The end of the running header: its right part from the proposal's settings, if any, and the team's logo. */
  const headerEnd = (right: string) =>
    input.companyLogo
      ? `<span class="hd-end">${right ? `<span>${right}</span>` : ""}<img class="hd-logo" src="${esc(input.companyLogo)}" alt="${esc(company)}"></span>`
      : `<span>${right}</span>`;
  /** Whether a table of product lines names any brand; without one its items keep the full width. */
  const anyBrand = (lines: readonly { brand: string; name: string }[]) => !!input.brandLogos && lines.some((l) => l.brand.trim() || productBrand(l));
  /** The app's name tile for a brand we have no logo for; a line with no brand keeps an empty slot. */
  const brandTile = (brand: string) => (brand.trim() ? `<span class="name-tile">${esc(nameTile(brand))}</span>` : "<span></span>");
  /** An item cell's contents, with its brand's logo or name tile ahead of it when the table shows them. */
  const withBrand = (show: boolean, l: { brand: string; name: string }, item: string) => {
    if (!show) return item;
    const b = productBrand(l);
    const logo = b ? `<img class="brand-logo${b.dark ? " dark" : ""}" src="${esc(input.brandLogos!)}${b.id}.svg" alt="">` : brandTile(l.brand);
    return `<div class="branded">${logo}<span>${item}</span></div>`;
  };
  const titleBlock = (heading: string, sub: string | undefined) =>
    `<h2 class="big">${esc(heading)}${sub ? `<span class="sub">${esc(sub)}</span>` : ""}</h2>`;

  // What's in the proposal, resolved; blocks whose room or flowmap is gone are left out.
  const sheets = input.bomSheets ?? {};
  const blocks = doc.blocks.filter((b) =>
    b.kind === "sketch"
      ? !!input.rooms[b.roomId]
      : b.kind === "flowmap" || b.kind === "bom" || b.kind === "cables" || b.kind === "racks"
        ? !!input.flowmaps[b.optionId]
        : b.kind === "bomSheet"
          ? !!sheets[b.sheetId]
          : true,
  );
  const boms = new Map<string, Bom>();
  const bomOf = (optionId: string, bomId = pricedBomId(doc, optionId)) => {
    const key = bomId ? `${optionId}/${bomId}` : optionId;
    let b = boms.get(key);
    if (!b) boms.set(key, (b = generateBom(bomView(input.flowmaps[optionId]!.design, bomId), lookup, input.pricing)));
    return b;
  };
  const sheetBomOf = (sheetId: string) => {
    let b = boms.get(sheetId);
    if (!b) boms.set(sheetId, (b = sheetBom(sheets[sheetId]!.doc, input.pricing)));
    return b;
  };
  // Every flowmap the proposal shows, once, in order: the scope and figures.
  const shownFlowmaps = shownFlowmapIds({ ...doc, blocks }, input.flowmaps);
  // Every BOM it prices (flowmaps with a BOM, BOM sheets), and the ones the totals add up.
  const sources = pricedSources({ ...doc, blocks }, input.flowmaps, sheets);
  const countedIds = new Set(countedSources(sources, input).map((s) => s.id));
  const priced = sources.map((src) =>
    src.kind === "sheet"
      ? { id: src.id, room: "", name: sheets[src.id]!.name, bom: sheetBomOf(src.id) }
      : { id: src.id, room: input.rooms[input.flowmaps[src.id]!.roomId]?.name ?? "Room", name: bomTitle(input.flowmaps[src.id]!, pricedBomId(doc, src.id)), bom: bomOf(src.id) },
  );
  const counted = priced.filter((s) => countedIds.has(s.id));
  let currentSnapshot: PricedSnapshot | undefined;
  const snapshotNow = () => (currentSnapshot ??= snapshotOfBoms(counted.map((s) => ({ optionId: s.id, name: s.name, room: s.room, bom: s.bom })), doc.discount));
  const sum = sumBoms(counted.map((s) => s.bom), doc.discount);
  const grand = new Map<string, number>();
  if (sum) grand.set(sum.total.currency, sum.total.amount);
  else for (const s of counted) for (const l of s.bom.lines) if (l.total) grand.set(l.total.currency, (grand.get(l.total.currency) ?? 0) + l.total.amount);
  const roomIds = new Set([
    ...blocks.flatMap((b) => (b.kind === "sketch" ? [b.roomId] : [])),
    ...shownFlowmaps.map((id) => input.flowmaps[id]!.roomId),
  ]);
  const firstSketch = blocks.flatMap((b) => (b.kind === "sketch" ? [input.rooms[b.roomId]!.survey] : [])).find((s) => !isBlankSketch(s));
  const firstFlow = shownFlowmaps[0] ? toDraw(shownFlowmaps[0]) : undefined;
  const roomName = (roomId: string) => input.rooms[roomId]?.name ?? "Room";
  type Steps = Omit<PricedTotals, "total">;
  // The steps from the lines to the total: a discount, when there is one, then tax on what's left.
  const taxRows = (b: Steps, width: number) =>
    b.subtotal && (b.taxes.length || b.discount)
      ? `${
          b.discount
            ? `<tr><td style="width:${width}%">Before discount</td><td class="num">${esc(formatMoney(b.discount.before, locale))}</td></tr><tr><td>Discount${
                b.discount.percent !== undefined ? ` (${Number(b.discount.percent.toFixed(2))}%)` : ""
              }</td><td class="num">${esc(formatMoneyDelta({ amount: -b.discount.amount.amount, currency: b.discount.amount.currency }, locale))}</td></tr>`
            : ""
        }${b.taxes.length ? `<tr><td style="width:${width}%">Subtotal</td><td class="num">${esc(formatMoney(b.subtotal, locale))}</td></tr>` : ""}${b.taxes
          .map((t) => `<tr><td>${esc(taxLabel(t))}</td><td class="num">${esc(formatMoney(t.amount, locale))}</td></tr>`)
          .join("")}`
      : "";
  const taxRowsH = (b: Steps) => (b.subtotal ? 7 * ((b.taxes.length ? 1 + b.taxes.length : 0) + (b.discount ? 2 : 0)) : 0);

  const drafts: Draft[] = [];

  // The cover's header has no middle part: the client and date sit there.
  const coverLine = (part: PagePart) => partHtml(part, null, true);
  // ── Cover ────────────────────────────────────────────────────────────────
  const coverTitle = doc.cover.title.trim() || project.name || input.name || "Untitled project";
  const coverSub = doc.cover.subtitle.trim() || `Proposal${project.client ? ` for ${project.client}` : ""}`;
  const coverKey = coverImageKey(doc.cover);
  const coverImg = coverKey ? images[coverKey] : undefined;
  const split = doc.cover.template === "split";
  const full = !split && !!coverImg && doc.cover.imageFit === "full";
  const artTop = 26;
  const flatShade = input.units === "points" && full && !isAbstractCover(doc.cover);
  const shade = flatShade ? fadeLayers(isSketchCover(doc.cover) ? print["cover-fade"] : print["cover-shade"]) : "";
  const artBottom = (portrait ? 0.31 : 0.37) * H;
  // The picture, or else the first drawing, sized to the box it fills.
  const artFor = (w: number, h: number) =>
    coverImg
      ? `<img src="${esc(coverImg)}" alt="">`
      : firstSketch
        ? sketchSvg(firstSketch, { width: 1000, height: Math.round((1000 * h) / w), tone: "print" })
        : firstFlow
          ? flowSvg(firstFlow, lookup, { aspect: w / h })
          : "";
  // A budget proposal without a drawing has a BOM and no flowmap to speak of.
  const drawn = !budget || blocks.some((b) => b.kind === "flowmap" || b.kind === "cables" || b.kind === "racks");
  const scope = `${roomIds.size} ${roomIds.size === 1 ? "room" : "rooms"}, ${
    drawn ? `${shownFlowmaps.length} ${shownFlowmaps.length === 1 ? "flowmap" : "flowmaps"}` : "bill of materials"
  }`;
  const subLines = [[project.client, project.site].filter(Boolean).join(" · ") || project.name, "", "PROPOSAL", when.date]
    .map((l) => (l ? `<div>${esc(l)}</div>` : `<div class="gap"></div>`))
    .join("");
  const coverWords = `<div class="code">${esc(coverSub)}</div>
        <h1>${esc(coverTitle)}</h1>
        <div class="cover-meta">
          <div>Prepared by<span>${esc([input.preparedBy, company].filter(Boolean).join(", "))}</span>${siteLink ? `<span>${siteLink}</span>` : ""}</div>
          <div>Date<span>${esc(when.date)}</span></div>
          <div>Scope<span>${esc(scope)}</span></div>
        </div>`;
  if (split) {
    // Landscape: the picture on the right half. Portrait: the picture on the top half.
    const img = portrait ? { box: "left:0;right:0;top:0;height:50%", w: W, h: H / 2 } : { box: "left:50%;right:0;top:0;bottom:0", w: W / 2, h: H };
    const text = portrait ? "left:0;right:0;top:50%;bottom:0" : "left:0;width:50%;top:0;bottom:0";
    const art = artFor(img.w, img.h);
    drafts.push({
      blockId: null,
      kind: "cover",
      label: "Cover",
      html: `${art ? `<div class="fig split-img" style="${img.box}">${art}</div>` : ""}
      <div class="abs split-text" style="${text}">
        <div class="split-hd"><span>${coverLine(headerLine.left)}</span>${headerEnd(coverLine(headerLine.right))}</div>
        <div class="split-sub">${subLines}</div>
        <div class="split-title">${coverWords}</div>
      </div>`,
    });
  } else {
    const art = artFor(W - 14, H - artTop - artBottom);
    drafts.push({
      blockId: null,
      kind: "cover",
      label: "Cover",
      html: `${full ? `<div class="fig" style="inset:0">${coverImg ? art : artFor(W, H)}</div><div class="shade">${shade}</div>` : ""}
      <div class="hd"><span>${coverLine(headerLine.left)}</span><span></span>${headerEnd(coverLine(headerLine.right))}</div>
      <div class="cover-sub">${subLines}</div>
      ${!full && art ? `<div class="fig" style="left:7mm;right:7mm;top:${artTop}mm;bottom:${mm(artBottom)}">${art}</div>` : ""}
      <div class="cover-title">
        ${coverWords}
      </div>`,
    });
  }
  // Cover pages get a class of their own.
  const coverClass = full ? (isSketchCover(doc.cover) ? "cover-full cover-sketch" : isAbstractCover(doc.cover) ? "cover-full cover-abstract" : "cover-full") : "";

  // Table pages: heading and intro on the first page, the table running on.
  // A row with one line of text is just under 10mm: the line, its padding and the rule.
  const TABLE_ROW = 10;
  const schedule = <T,>(o: {
    blockId: string;
    kind: ProposalPage["kind"];
    section: string;
    label: string;
    /** Its line in the contents; none for a page that goes with the one before. */
    toc?: string;
    heading: string;
    sub?: string;
    intro: string;
    head: string;
    rows: T[];
    row: (r: T, n: number) => string;
    height?: (r: T) => number;
    empty: string;
    after?: string;
    afterH?: number;
  }) => {
    const FIRST_TOP = portrait ? 74 : 62;
    const REST_TOP = 16;
    // With a footer, a page holds one row less.
    const BOTTOM = 10 + (hasFooter ? TABLE_ROW : 0);
    const chunks = paginate(o.rows, o.height ?? (() => TABLE_ROW), H - FIRST_TOP - BOTTOM - 10 - (o.afterH ?? 0), H - REST_TOP - BOTTOM - 10 - (o.afterH ?? 0));
    let n = 0;
    chunks.forEach((chunk, ci) => {
      const first = ci === 0;
      const last = ci === chunks.length - 1;
      const body = chunk.length ? chunk.map((r) => o.row(r, ++n)).join("") : `<tr><td colspan="12">${esc(o.empty)}</td></tr>`;
      const head = portrait
        ? `<div class="abs" style="left:7mm;right:7mm;top:16mm">${titleBlock(o.heading, o.sub)}</div>
           <div class="abs" style="left:7mm;right:7mm;top:${FIRST_TOP - 20}mm"><p>${esc(o.intro)}</p></div>`
        : `<div class="abs" style="left:7mm;width:${mm(W / 2 - 14)};top:16mm">${titleBlock(o.heading, o.sub)}</div>
           <div class="abs" style="left:50%;right:7mm;top:16mm"><p>${esc(o.intro)}</p></div>`;
      drafts.push({
        blockId: o.blockId,
        kind: o.kind,
        label: chunks.length > 1 ? `${o.label} (${ci + 1}/${chunks.length})` : o.label,
        section: o.section,
        toc: first && o.toc ? { title: o.toc } : undefined,
        html: `${first ? head : ""}<div class="abs" style="left:7mm;right:7mm;top:${first ? FIRST_TOP : REST_TOP}mm"><table>${o.head}<tbody>${body}</tbody></table>${last ? (o.after ?? "") : ""}</div>`,
      });
    });
  };

  let contentsBlock: ProposalBlock | undefined;

  // Drawing pages (sketch, flowmap): the room's name and the drawing's kind under it, then a
  // column on the left with the legend and a short note, and the drawing across the rest.
  const DRAW_TOP = 32;
  const LINE = (print.type.caption * print.line.loose * 25.4) / 72; // one caption line in mm
  const NOTE_RESERVE = 24; // room kept under the legend for the short note
  const COL_W = Math.min(50, Math.max(36, W * 0.2)); // one legend column
  // The room's name on one line, and under it, smaller, the drawing's kind with its glyph.
  // Leaving the kind line off moves everything under the title up by its height.
  const KIND_LINE = 7;
  const drawingTitle = (name: string, kind: keyof typeof DRAWING_GLYPH, label: string | null) =>
    `<div class="abs dtitle" style="left:7mm;right:7mm;top:12mm"><h2 class="mid-title">${esc(name)}</h2>${
      label === null ? "" : `<div class="dkind"><svg viewBox="0 0 256 256" aria-hidden="true"><path d="${DRAWING_GLYPH[kind]}"/></svg><span>${esc(label)}</span></div>`
    }</div>`;
  // A column down the left, under the title, its top level with the drawing's; the drawing fills the rest.
  // In portrait the page is too narrow for that, so the same text runs as a band across the
  // bottom, under a full-width drawing. With nothing to show, the drawing takes the whole page.
  const BAND_H = 30;
  const BAND_ROWS = Math.max(3, Math.floor((BAND_H - 6) / LINE));
  const drawingColumn = (main: string, note: string, cols: number, top: number, bandH = BAND_H) => {
    const body = main + note;
    if (portrait) {
      const drawH = H - top - 10 - (body ? bandH + print.space[10] : 0);
      const both = main && note ? " both" : "";
      return {
        drawLeft: 7,
        drawW: W - 14,
        drawH,
        html: body ? `<div class="abs side dcol band${both}" style="left:7mm;right:7mm;bottom:10mm;height:${mm(bandH)}">${main ? `<div>${main}</div>` : ""}${note}</div>` : "",
      };
    }
    const w = body ? COL_W * cols : 0;
    const drawLeft = body ? 7 + w + print.space[10] : 7;
    return {
      drawLeft,
      drawW: W - drawLeft - 7,
      drawH: H - top - 10,
      html: body ? `<div class="abs side dcol" style="left:7mm;width:${mm(w)};top:${top}mm;bottom:10mm">${body}</div>` : "",
    };
  };
  const CHAR_W = print.type.caption * 0.3528 * 0.52; // a caption character's width in mm, a little over the average
  /** Lines a caption takes when it wraps, word by word, in `w` mm. */
  const textLines = (s: string, w: number) => {
    const room = Math.max(1, Math.floor(w / CHAR_W));
    let lines = 1;
    let used = 0;
    for (const word of s.split(/\s+/)) {
      if (used && used + 1 + word.length > room) {
        lines++;
        used = 0;
      }
      lines += Math.max(0, Math.ceil(word.length / room) - 1);
      used += (used ? 1 : 0) + (word.length % room || word.length);
    }
    return lines;
  };
  /** A flowmap's legend in columns `rows` lines tall, `cellW` mm of text wide; `left` counts the bundles there was no room for. */
  const bundleLegend = (bundles: BundleLegendRow[], cols: number, rows: number, cellW: number) => {
    const swatch = (width: number, dash = "") =>
      `<svg viewBox="0 0 24 12" aria-hidden="true"><line x1="0" y1="6" x2="24" y2="6" stroke="${palette.print.ink}" stroke-width="${width}"${dash ? ` stroke-dasharray="${dash}"` : ""}/></svg>`;
    const line = (glyph: string, text: string) => ({ lines: 1, html: `<div class="row">${glyph}<span>${text}</span></div>` });
    const items = [
      line(swatch(3), "Cable bundle"),
      line(swatch(1), "Single cable"),
      line(swatch(1, "4 3"), "No cable chosen yet"),
      ...bundles.map((r) => ({
        lines: textLines(r.where, cellW) + r.cables.reduce((n, c) => n + textLines(c, cellW), 0) + print.space[3] / LINE,
        html: `<div class="row bundle"><span class="ref">${r.key}</span><div><span class="ink">${esc(r.where)}</span>${r.cables.map((c) => `<br>${esc(c)}`).join("")}</div></div>`,
      })),
    ];
    const columns: string[] = [""];
    let used = 0;
    let shown = 0;
    for (const it of items) {
      // The last column keeps a line for "more on the next page".
      const room = rows - (columns.length === cols ? 1 : 0);
      if (used + it.lines > room && used) {
        if (columns.length === cols) break;
        columns.push("");
        used = 0;
      }
      columns[columns.length - 1] += it.html;
      used += it.lines;
      shown++;
    }
    const left = items.length - shown;
    if (left) columns[columns.length - 1] += `<div class="row"><span></span><span>+${left} more on the next page</span></div>`;
    return { html: `<h3>Legend</h3><div class="bundles">${columns.map((c) => `<div>${c}</div>`).join("")}</div>`, left };
  };
  const statsHtml = (cls = "stats") => {
    const devices = shownFlowmaps.reduce((n, id) => n + input.flowmaps[id]!.design.objects.length, 0);
    const runs = shownFlowmaps.reduce((n, id) => n + input.flowmaps[id]!.design.connections.length, 0);
    const fig = (n: number, one: string, many: string) => `<div><b>${n}</b>${n === 1 ? one : many}</div>`;
    return `<div class="${cls}">${fig(roomIds.size, "Room", "Rooms")}${drawn ? fig(shownFlowmaps.length, "Flowmap", "Flowmaps") : ""}${fig(devices, "Device", "Devices")}${drawn ? fig(runs, "Cable run", "Cable runs") : ""}</div>`;
  };

  // A bill of materials as table pages, its taxes and total under the last one (flowmap BOMs and BOM sheets alike).
  const bomPages = (o: { blockId: string; kind: ProposalPage["kind"]; bom: Bom; section: string; label: string; toc: string; sub: string; intro: string; total: string }) => {
    const { bom } = o;
    const after = `<table><tbody>${taxRows(bom, 70)}<tr class="total"><td style="width:70%">${esc(o.total)}</td><td class="num">${
      bom.grandTotal ? esc(formatMoney(bom.grandTotal, locale)) : "Mixed currencies"
    }</td></tr></tbody></table>${bom.gaps.length ? `<p class="gaps">Not priced yet: ${esc(clip(bom.gaps.map((g) => g.label).join(", "), 300))}</p>` : ""}`;
    const narrow = portrait || W < 250;
    const brands = anyBrand(bom.lines);
    schedule({
      blockId: o.blockId,
      kind: o.kind,
      section: o.section,
      label: o.label,
      toc: o.toc,
      heading: "Bill of materials",
      sub: o.sub,
      intro: `${o.intro}. Prices are indicative until quoted by the supplier${
        bom.lines.some((l) => l.sourceUnitPrice) && input.pricing ? `; prices entered in other currencies are converted to ${input.pricing.currency}` : ""
      }.`,
      head: narrow
        ? `<colgroup><col style="width:7%"><col style="width:27%"><col style="width:24%"><col style="width:8%"><col style="width:17%"><col style="width:17%"></colgroup><thead><tr><th>No.</th><th>Item</th><th>Desc. / location</th><th class="num">Qty</th><th class="num">Unit</th><th class="num">Total</th></tr></thead>`
        : `<colgroup><col style="width:7%"><col style="width:23%"><col style="width:22%"><col style="width:18%"><col style="width:8%"><col style="width:11%"><col style="width:11%"></colgroup><thead><tr><th>No.</th><th>Item</th><th>Desc.</th><th>Location</th><th class="num">Qty</th><th class="num">Unit</th><th class="num">Total</th></tr></thead>`,
      rows: bom.lines,
      row: (l, n) => {
        const qty = `${l.quantity}${l.priceUnit === "meter" ? " m" : l.priceUnit === "hour" ? " h" : ""}`;
        const item = withBrand(brands, l, esc(clip(productLabel(l), 44)));
        // Quantities and gear we worked out say so, in place of a name the item column already has.
        const mark = suppliedMark(l) || (l.notes === ESTIMATE_NOTE || l.notes === ASSUMED_NOTE ? l.notes : "");
        const same = productLabel(l) === l.name;
        const what = mark ? (same ? mark : l.suppliedBy ? lineDesc(l) : `${clip(l.name, 32)} · ${mark}`) : budget && same ? "" : l.name;
        const money = `<td class="num">${lineMoney(l, l.unitPrice, locale)}</td><td class="num ink">${lineMoney(l, l.total, locale)}</td>`;
        return narrow
          ? `<tr><td>${pad2(n)}</td><td class="ink">${item}</td><td>${esc(clip([what, l.location].filter(Boolean).join(" · "), 50))}</td><td class="num">${qty}</td>${money}</tr>`
          : `<tr><td>${pad2(n)}</td><td class="ink">${item}</td><td>${esc(clip(what, 44))}</td><td>${esc(clip(l.location, 30))}</td><td class="num">${qty}</td>${money}</tr>`;
      },
      height: (l) => {
        const scaleW = (W - 14) / (narrow ? 196 : 283);
        const lines = (text: string, chars: number) => Math.max(1, Math.ceil(text.length / (chars * scaleW)));
        const n = narrow
          ? Math.max(lines(clip(`${lineDesc(l)} · ${l.location}`, 50), 34), lines(clip(productLabel(l), 44), brands ? 27 : 34))
          : Math.max(lines(clip(lineDesc(l), 44), 40), lines(clip(l.location, 30), 32), lines(clip(productLabel(l), 44), brands ? 35 : 42));
        return TABLE_ROW + (n - 1) * 3.8;
      },
      empty: "No line items yet.",
      after,
      afterH: (bom.gaps.length ? 24 : 14) + taxRowsH(bom),
    });
  };

  for (const b of blocks) {
    switch (b.kind) {
      case "contents":
        // Drawn last, once page numbers are known; only the first counts.
        contentsBlock ??= b;
        if (contentsBlock === b) drafts.push({ blockId: b.id, kind: "contents", label: "Contents & Summary", section: "Contents & Summary", html: "" });
        break;

      case "summary": {
        // The contents page carries the summary figures; an older proposal with both shows them once.
        if (blocks.some((x) => x.kind === "contents")) break;
        const text =
          project.description ||
          `This proposal sets out the audio-visual design for ${project.name || "the project"}${project.site ? ` at ${project.site}` : ""}: the site sketch of each room, the signal flow showing how every device connects back to the equipment rack, and the bill of materials that prices it.`;
        const fields: [string, string][] = [
          ["Client", project.client ?? ""],
          ["Site", project.site ?? ""],
          ["Prepared by", [input.preparedBy, company].filter(Boolean).join(", ")],
          ["Date", when.date],
        ];
        const fieldsHtml = fields.map(([k2, v]) => `<div><span>${esc(k2)}</span><span>${esc(v || "—")}</span></div>`).join("");
        const stats = statsHtml();
        const total = `<div class="abs" style="left:7mm;right:7mm;bottom:${7 + LIFT}mm"><div class="rule"></div><div style="display:flex;justify-content:space-between;padding-top:${print.space[5]}mm"><span class="big" style="font-size:${print.type["lead"]}pt">${totalWord}</span><span class="big mid-title">${esc(moneyList(grand, locale))}</span></div></div>`;
        drafts.push({
          blockId: b.id,
          kind: "summary",
          label: "Summary",
          section: "Summary",
          toc: { title: "Summary" },
          html: portrait
            ? `<div class="abs" style="left:7mm;right:7mm;top:16mm"><h2 class="big">Summary</h2></div>
               <div class="abs" style="left:7mm;right:7mm;top:${mm(30 + 14 * k)}"><p>${esc(text)}</p>
                 <div class="fields" style="margin-top:${print.space[10]}mm">${fieldsHtml}</div>
                 <div style="margin-top:${print.space[12]}mm">${stats}</div></div>${total}`
            : `<div class="abs" style="left:7mm;width:${mm(W / 2 - 14)};top:16mm"><h2 class="big">Summary</h2></div>
               <div class="abs" style="left:50%;right:7mm;top:16mm"><p>${esc(text)}</p>
                 <div class="fields" style="margin-top:${print.space[10]}mm">${fieldsHtml}</div></div>
               <div class="abs" style="left:7mm;right:7mm;top:${mm(H * 0.57)}">${stats}</div>${total}`,
        });
        break;
      }

      case "text": {
        const title = b.title.trim() || "Untitled";
        const colW = portrait ? W - 14 : W / 2 - 7;
        const FIRST_TOP = portrait ? 30 + 14 * k + 6 : 16;
        const chunks = paginateRich(b.body, colW, H - FIRST_TOP - 14, H - 16 - 14);
        chunks.forEach((nodes, ci) => {
          const first = ci === 0;
          const html = `<div class="rich">${richPageHtml(nodes, { images })}</div>`;
          drafts.push({
            blockId: b.id,
            kind: "text",
            label: chunks.length > 1 ? `${title} (${ci + 1}/${chunks.length})` : title,
            section: title,
            toc: first ? { title } : undefined,
            html: portrait
              ? `${first ? `<div class="abs" style="left:7mm;right:7mm;top:16mm">${titleBlock(title, undefined)}</div>` : ""}
                 <div class="abs" style="left:7mm;right:7mm;top:${first ? mm(FIRST_TOP) : "16mm"}">${html}</div>`
              : `${first ? `<div class="abs" style="left:7mm;width:${mm(W / 2 - 14)};top:16mm">${titleBlock(title, undefined)}</div>` : ""}
                 <div class="abs" style="left:50%;right:7mm;top:16mm">${html}</div>`,
          });
        });
        break;
      }

      case "sketch": {
        const room = input.rooms[b.roomId]!;
        const s = room.survey;
        const objs = s.objects.filter((o) => o.placement.kind !== "rack");
        const note = b.note?.trim() ? b.note : clip(room.description || "Approximate positions for design intent, not to scale. Verify dimensions and site conditions before installation.", 200);
        // The legend runs down a column under the title; a long one takes a second column.
        // In portrait it runs across the band at the bottom instead, up to three columns of it.
        const fit = portrait ? BAND_ROWS : Math.max(4, Math.floor((H - DRAW_TOP - 12 - NOTE_RESERVE) / LINE) - 1);
        const cols = portrait ? Math.min(3, Math.max(1, Math.ceil(objs.length / fit))) : objs.length > fit ? 2 : 1;
        const shown = objs.length > fit * cols ? objs.slice(0, fit * cols - 1) : objs;
        const legend =
          shown.map((o) => `<span class="ref">${esc(o.ref)}</span><span>${esc(clip(o.name, 24))}</span>`).join("") +
          (objs.length > shown.length ? `<span></span><span>+${objs.length - shown.length} more</span>` : "");
        const hide = new Set(b.hide ?? []);
        const top = hide.has("kind") ? DRAW_TOP - KIND_LINE : DRAW_TOP;
        const col = drawingColumn(
          hide.has("legend") ? "" : `<h3>Legend</h3><div class="legend${cols === 3 ? " three" : cols === 2 ? " two" : ""}">${legend || `<span></span><span>No objects</span>`}</div>`,
          hide.has("note") ? "" : `<p class="dnote">${esc(note)}</p>`,
          hide.has("legend") ? 1 : cols,
          top,
        );
        const plan = isBlankSketch(s) ? `<p>No sketch drawn for this room yet.</p>` : sketchSvg(s, { width: Math.round(col.drawW * 5), height: Math.round(col.drawH * 5), tone: "print" });
        drafts.push({
          blockId: b.id,
          kind: "sketch",
          label: `Sketch · ${room.name}`,
          section: `${room.name} · Sketch`,
          toc: { title: `${room.name} · Sketch` },
          html: `${drawingTitle(room.name, "sketch", hide.has("kind") ? null : room.code ? `Sketch · ${room.code}` : "Sketch")}${col.html}
               <div class="fig" style="left:${mm(col.drawLeft)};right:7mm;top:${top}mm;height:${mm(col.drawH)}">${plan}</div>`,
        });
        break;
      }

      case "flowmap": {
        const f = input.flowmaps[b.optionId]!;
        const d = f.design;
        const room = roomName(f.roomId);
        const racks = d.racks.map((r) => `${r.ref} ${r.name}`).join(", ") || "None";
        const facts = [
          `${d.objects.length} ${d.objects.length === 1 ? "device" : "devices"}`,
          `${d.connections.length} ${d.connections.length === 1 ? "cable run" : "cable runs"}`,
          budget ? "" : [f.status, f.version ? `v${f.version}` : ""].filter(Boolean).join(" "),
        ].filter(Boolean);
        const hide = new Set(b.hide ?? []);
        const top = hide.has("kind") ? DRAW_TOP - KIND_LINE : DRAW_TOP;
        const details = hide.has("details") ? "" : `<h3>Racks</h3><p class="ink">${esc(clip(racks, 160))}</p><p>${esc(facts.join(" · "))}</p>`;
        const noteText = b.note?.trim()
          ? b.note
          : "Each area is a column of devices, inputs on the left and outputs on the right. Lines are cable runs, labeled with the cable and its length; dashed lines have no cable chosen yet.";
        const note = hide.has("note") ? "" : `<p class="dnote">${esc(noteText)}</p>`;
        // The legend: how lines are drawn, then every bundle with the cables in it. How wide the drawing is depends
        // on the legend's columns, and which cables meet on it depends on how wide it is, so try one column, then two.
        const keys = !hide.has("legend");
        // Lines the details and the note take in a column `w` mm wide, with the space around them.
        const aside = (w: number) => (details ? textLines(clip(racks, 160), w) + textLines(facts.join(" · "), w) + 3 : 0) + (note ? textLines(noteText, w) + 2 : 0);
        // In portrait the details and the note stand in a quarter-width column beside the legend: the band fits them too.
        const beside = aside((W - 14 - print.space[10]) / 4);
        const place = (cols: number) => {
          const bandH = portrait ? Math.min(H * 0.36, Math.max(cols + 3, beside) * LINE) : 0;
                    const legendW = !portrait ? COL_W * cols : details || note ? (W - 14 - print.space[10]) * 0.75 : W - 14;
          const fits = portrait ? Math.floor(bandH / LINE) - 3 : Math.floor((H - top - 12) / LINE) - aside(legendW) - 3;
          const nCols = portrait ? 3 : cols;
          const colW = (legendW - print.space[8] * (nCols - 1)) / nCols;
          const col = (legend: string) =>
            portrait && legend ? drawingColumn(legend, details || note ? `<div>${details}${note}</div>` : "", 1, top, bandH) : drawingColumn(details + (legend && details ? `<div>${legend}</div>` : legend), note, legend ? nCols : 1, top);
          const box = col("<i></i>");
          const rows = flowBundleLegend(d, lookup, box.drawW / box.drawH);
          const legend = bundleLegend(rows, nCols, Math.max(4, fits), colW - print.space[10]);
          return { col, rows, ...legend };
        };
        // In portrait the "columns" tried are the rows of a band across the page, from short to tall.
        const tries = portrait ? [6, 10, 14, 20, 26] : [1, 2];
        let legend = keys ? place(tries[0]!) : null;
        for (const n of tries.slice(1)) if (legend?.left) legend = place(n);
        const bundled = legend?.rows.length ? legend : null;
        const col = bundled ? bundled.col(bundled.html) : drawingColumn(details, note, 1, top);
        drafts.push({
          blockId: b.id,
          kind: "flowmap",
          label: `Flowmap · ${room} · ${f.name}`,
          section: `${room} · Flowmap`,
          toc: { title: `${room} · ${f.name}` },
          html: `${drawingTitle(room, "flowmap", hide.has("kind") ? null : `Flowmap · ${f.name}${b.note?.trimStart().startsWith("*") ? "*" : ""}`)}${col.html}
               <div class="fig" style="left:${mm(col.drawLeft)};right:7mm;top:${top}mm;height:${mm(col.drawH)}">${flowSvg(toDraw(b.optionId), lookup, { aspect: col.drawW / col.drawH, keys: !!bundled })}</div>`,
        });
        // More bundles than the page has room for: the whole list on the next one.
        if (bundled?.left)
          schedule({
            blockId: b.id,
            kind: "flowmap",
            section: `${room} · Flowmap`,
            label: `Cable bundles · ${room} · ${f.name}`,
            heading: "Cable bundles",
            sub: `${room} · ${f.name}`,
            intro: "Cables that run between the same places are drawn as one line. Each bundle carries its key on the drawing.",
            head: `<colgroup><col style="width:10%"><col style="width:30%"><col style="width:50%"><col style="width:10%"></colgroup><thead><tr><th>Bundle</th><th>Runs</th><th>Contains</th><th class="num">Cables</th></tr></thead>`,
            rows: bundled.rows,
            row: (r) => `<tr><td class="ink">${r.key}</td><td>${esc(clip(r.where, 60))}</td><td>${r.cables.map(esc).join("<br>")}</td><td class="num">${r.count}</td></tr>`,
            height: (r) => TABLE_ROW + (r.cables.reduce((n, c) => n + textLines(c, (W - 14) * 0.46), 0) - 1) * 3.8,
            empty: "",
          });
        break;
      }

      case "bom": {
        const f = input.flowmaps[b.optionId]!;
        const room = roomName(f.roomId);
        const lead = pricedBomId(doc, b.optionId);
        const bom = b.bomId === lead ? bomOf(b.optionId) : generateBom(bomView(f.design, b.bomId), lookup, input.pricing);
        const name = bomTitle(f, b.bomId);
        bomPages({
          blockId: b.id,
          kind: "bom",
          bom,
          section: `${room} · Bill of materials`,
          label: `Bill of materials · ${room} · ${name}`,
          toc: `${room} · ${name} · Bill of materials`,
          sub: `${room} · ${name}`,
          intro: budget
            ? `${bom.lines.length} line ${bom.lines.length === 1 ? "item" : "items"} for ${room}, worked out from the site survey${
                bom.lines.some((l) => l.notes === ASSUMED_NOTE) ? ". Items marked Assumed are what a room like this needs to run what we surveyed" : ""
              }`
            : `${bom.lines.length} line ${bom.lines.length === 1 ? "item" : "items"} for ${name} in ${room}${b.bomId ? "" : ", from its bill of materials"}${countedIds.has(b.optionId) && b.bomId === lead ? "" : ". It is an alternative, so its price is not in the proposal's total"}`,
          total: `Total, ${name}`,
        });
        break;
      }

      case "bomSheet": {
        const sh = sheets[b.sheetId]!;
        const bom = sheetBomOf(b.sheetId);
        bomPages({
          blockId: b.id,
          kind: "bomSheet",
          bom,
          section: `${sh.name} · Bill of materials`,
          label: `Bill of materials · ${sh.name}`,
          toc: `${sh.name} · Bill of materials`,
          sub: sh.name,
          intro: `${bom.lines.length} line ${bom.lines.length === 1 ? "item" : "items"} in ${sh.name}`,
          total: `Total, ${sh.name}`,
        });
        break;
      }

      case "cables": {
        const f = input.flowmaps[b.optionId]!;
        const room = roomName(f.roomId);
        const rows = cableSchedule(f.design, lookup);
        const narrow = portrait || W < 250;
        schedule({
          blockId: b.id,
          kind: "cables",
          section: `${room} · Cable schedule`,
          label: `Cable schedule · ${room} · ${f.name}`,
          toc: `${room} · ${f.name} · Cable schedule`,
          heading: "Cable schedule",
          sub: `${room} · ${f.name}`,
          intro: `${rows.length} cable ${rows.length === 1 ? "run" : "runs"} on ${f.name}, from device and port to device and port, with the cable and its length. Each cable carries its ID at both ends.`,
          head: narrow
            ? `<colgroup><col style="width:12%"><col style="width:32%"><col style="width:32%"><col style="width:24%"></colgroup><thead><tr><th>Cable</th><th>From</th><th>To</th><th>Cable type</th></tr></thead>`
            : `<colgroup><col style="width:9%"><col style="width:26%"><col style="width:26%"><col style="width:11%"><col style="width:20%"><col style="width:8%"></colgroup><thead><tr><th>Cable</th><th>From</th><th>To</th><th>Signal</th><th>Cable type</th><th class="num">Length</th></tr></thead>`,
          rows,
          row: (r) => {
            const from = `${esc(clip(cableEndText(r.from), 46))}${r.from.location ? `<br>${esc(clip(r.from.location, 40))}` : ""}`;
            const to = `${esc(clip(cableEndText(r.to), 46))}${r.to.location ? `<br>${esc(clip(r.to.location, 40))}` : ""}`;
            const len = r.lengthM ? `${r.lengthM} m` : "—";
            return narrow
              ? `<tr><td class="ink">${esc(r.id)}</td><td>${from}</td><td>${to}</td><td>${esc(clip(r.cableType || signalName(r.signal), 30))}${r.lengthM ? ` · ${len}` : ""}</td></tr>`
              : `<tr><td class="ink">${esc(r.id)}</td><td>${from}</td><td>${to}</td><td>${esc(signalName(r.signal))}</td><td>${esc(clip(r.cableType || "Not chosen", 34))}</td><td class="num">${len}</td></tr>`;
          },
          height: () => TABLE_ROW + 3.8,
          empty: "No cable runs on this flowmap yet.",
        });
        break;
      }

      case "racks": {
        const f = input.flowmaps[b.optionId]!;
        const room = roomName(f.roomId);
        const d = f.design;
        const inRacks = d.objects.filter((o) => o.placement.kind === "rack").length;
        const col = drawingColumn(
          `<h3>Racks</h3><p class="ink">${esc(clip(d.racks.map((r) => `${r.ref} ${r.name} · ${r.sizeU}U`).join(", ") || "None", 200))}</p><p>${inRacks} ${
            inRacks === 1 ? "device" : "devices"
          } in racks</p>`,
          `<p class="dnote">Front elevations, unit 1 at the bottom. Half-width devices sit in the left or right bay of a split unit.</p>`,
          1,
          DRAW_TOP,
        );
        drafts.push({
          blockId: b.id,
          kind: "racks",
          label: `Rack layout · ${room} · ${f.name}`,
          section: `${room} · Rack layout`,
          toc: { title: `${room} · ${f.name} · Rack layout` },
          html: `${drawingTitle(room, "flowmap", `Rack layout · ${f.name}`)}${col.html}
               <div class="fig" style="left:${mm(col.drawLeft)};right:7mm;top:${DRAW_TOP}mm;height:${mm(col.drawH)}">${rackSvg(d, lookup)}</div>`,
        });
        break;
      }

      case "investment": {
        const alternatives = counted.length < priced.length;
        const taxed = !!input.pricing?.taxes.length;
        const tiered = doc.budgetTiers?.show ? proposalTiers(source) : null;
        const ready = tiered?.tiers.filter((t) => t.ready) ?? [];
        const shown = shownTiers(doc, ready.map((t) => t.tier.id));
        const offered = ready.filter((t) => shown.includes(t.tier.id));
        // One tier on its own is nothing to compare.
        const compares = offered.length > 1;
        // The link to choose goes under the tiers, or under the total when they aren't printed.
        const choice = input.choiceUrl;
        schedule({
          blockId: b.id,
          kind: "investment",
          section: "Investment",
          label: "Investment",
          toc: "Investment",
          heading: "Investment",
          intro: budget
            ? `A budget estimate from what we saw on site. Prices are confirmed by quotation once the design is final${taxed ? "" : ", and exclude taxes"}.`
            : `Indicative totals for each bill of materials in this proposal${
            alternatives ? ". Lines marked Alternative are another choice for the same room and are not in the total" : ""
          }. Prices exclude installation and programming${taxed ? "" : ", and taxes"} unless listed, and are valid until confirmed by quotation.`,
          head: `<colgroup><col style="width:7%"><col style="width:${portrait ? 33 : 35}%"><col style="width:${portrait ? 26 : 28}%"><col style="width:${portrait ? 14 : 12}%"><col style="width:${
            portrait ? 20 : 18
          }%"></colgroup><thead><tr><th>No.</th><th>Room</th><th>Bill of materials</th><th class="num">Lines</th><th class="num">Total</th></tr></thead>`,
          rows: priced,
          row: (src, n) => {
            const f = input.flowmaps[src.id];
            const room = f ? input.rooms[f.roomId] : undefined;
            const where = f ? `${room?.name ?? "Room"}${room?.code ? ` · ${room.code}` : ""}` : "—";
            return `<tr><td>${pad2(n)}</td><td class="ink">${esc(clip(where, 50))}</td><td>${esc(clip(src.name, countedIds.has(src.id) ? 40 : 26))}${countedIds.has(src.id) ? "" : " · Alternative"}</td><td class="num">${
              src.bom.lines.length
            }</td><td class="num${countedIds.has(src.id) ? " ink" : ""}">${src.bom.grandTotal ? esc(formatMoney(src.bom.grandTotal, locale)) : "Mixed currencies"}</td></tr>`;
          },
          empty: "No bills of materials in this proposal.",
          after: `<table><tbody>${sum ? taxRows(sum, 60) : ""}<tr class="total"><td style="width:60%">${totalWord}</td><td class="num">${esc(moneyList(grand, locale))}</td></tr></tbody></table>${choice && !compares ? choiceBlock(choice) : ""}`,
          afterH: 14 + (sum ? taxRowsH(sum) : 0) + (choice && !compares ? CHOICE_H : 0),
        });
        if (tiered && compares) {
          const best = offered.find((t) => t.tier.id === doc.budgetTiers!.recommended);
          const itemW = offered.length > 3 ? 22 : 28;
          const cols = `<colgroup><col style="width:${itemW}%">${offered.map(() => `<col style="width:${(100 - itemW) / offered.length}%">`).join("")}</colgroup>`;
          const chars = Math.floor((portrait ? 78 : 118) / offered.length);
          // What the tiers are for goes under their names, and the table starts that much lower.
          const aboutH = 3.8 * Math.max(0, ...offered.map((t) => (t.tier.description ? textLines(t.tier.description, ((W - 14) * (100 - itemW)) / 100 / offered.length - 4) : 0)));
          const baseTotal = offered.find((t) => t.tier.id === lead)?.sums?.total;
          const cells = (f: (t: ProposalTier) => string, ink = true) =>
            offered.map((t) => `<td class="${ink ? "ink" : ""}${t === best ? " best" : ""}">${f(t)}</td>`).join("");
          schedule({
            blockId: b.id,
            kind: "investment",
            section: "Budget tiers",
            label: "Budget tiers",
            toc: "Budget tiers",
            heading: "Budget tiers",
            intro: `The same design at ${offered.length} budgets. Only the items below change; everything else in this proposal is the same in each total${
              sum?.discount ? ", and the discount is taken off" : ""
            }.${best ? ` We recommend ${best.tier.name}.` : ""}`,
            head: `${cols}<thead><tr><th>Item</th>${offered.map((t) => `<th class="${t === best ? "best" : ""}">${esc(t.tier.name)}${t === best ? `<span class="tag">Recommended</span>` : ""}${t.tier.description ? `<span class="about">${esc(t.tier.description)}</span>` : ""}</th>`).join("")}</tr></thead>`,
            // A device that only differs in a tier left out is the same in every column.
            rows: tiered.items.filter((i) => offered.some((t) => i.differs.includes(t.tier.id))),
            row: (i) =>
              `<tr><td class="ink">${esc(clip(i.item, 32))}${i.quantity > 1 ? ` × ${i.quantity}` : ""}<br>${esc(clip(i.where, 32))}</td>${cells((t) => esc(clip(i.products[t.tier.id] ?? "", chars)))}</tr>`,
            height: () => TABLE_ROW + 3.8,
            empty: "",
            after: `<table class="tier-totals">${cols}<tbody><tr class="total"><td>${totalWord}${input.pricing?.taxes.length ? " incl. tax" : ""}</td>${cells((t) => esc(formatMoney(t.sums!.total, locale)))}</tr>${
              baseTotal
                ? `<tr><td>Difference</td>${cells(
                    (t) => (t.tier.id === lead ? "—" : esc(formatMoneyDelta({ amount: t.sums!.total.amount - baseTotal.amount, currency: baseTotal.currency }, locale))),
                    false,
                  )}</tr>`
                : ""
            }</tbody></table>${choice ? choiceBlock(choice) : ""}`,
            afterH: 24 + aboutH + (choice ? CHOICE_H : 0),
          });
        }
        break;
      }

      case "acceptance": {
        const client = project.client?.trim();
        const acc = input.accepted;
        const day = (iso: string) => formatDate(iso, locale).date;
        const sign = (label: string, name: string, done?: { signature?: string; initials?: string; at: string }) =>
          `<div class="sign"><div class="lbl">${esc(label)}</div>${
            done?.signature ? `<div class="name signature">${esc(done.signature)}</div>` : `<div class="name">${name ? esc(name) : "&nbsp;"}</div>`
          }<div class="lines"><span>${done ? esc(`Signed online by ${name}${done.initials ? ` · ${done.initials}` : ""}`) : "Signature"}</span><span>${
            done ? `Date · ${esc(day(done.at))}` : "Date"
          }</span></div></div>`;
        const intro = `By signing below, ${client || "the client"} accepts the design, scope and indicative investment set out in this proposal, subject to final quotation.`;
        // Noon, so the day doesn't move in a time zone behind UTC.
        const valid = doc.validUntil ? `<p class="valid">Valid until ${esc(day(`${doc.validUntil}T12:00:00Z`))}</p>` : "";
        const ownTerms = doc.terms && richPlainText(doc.terms).trim() ? doc.terms : undefined;
        const terms = `<div class="terms"><h3>Terms</h3>${
          ownTerms ? `<div class="rich">${richHtml(ownTerms)}</div>` : `<p>${esc(DEFAULT_PROPOSAL_TERMS)}</p>`
        }</div>`;
        // Bottom right: the studio's logo or name, then its legal name, address and website.
        // Portrait has less room beside the signatures, so there the address runs on one line.
        const address = (input.companyAddress ?? "").split("\n").map((l) => l.trim()).filter(Boolean);
        const legalName = input.companyLegalName?.trim();
        const studioLines = [
          ...(legalName && (input.companyLogo || legalName !== company) ? [esc(legalName)] : []),
          ...(portrait && address.length ? [esc(address.join(", "))] : address.map(esc)),
          ...(siteLink ? [siteLink] : []),
        ];
        const studio = `${
          input.companyLogo ? `<img class="logo" src="${esc(input.companyLogo)}" alt="${esc(company)}">` : `<div class="wordmark">${esc(company)}</div>`
        }${studioLines.length ? `<div class="studio-lines">${studioLines.map((l) => `<div>${l}</div>`).join("")}</div>` : ""}`;
        /** How far up the page the studio's block can reach, in mm: what sits above it stops there. */
        const studioTop = 7 + LIFT + 14 + 3 + studioLines.length * 4 + 5;
        // The left half (all of the width in portrait) runs top to bottom: the title, the
        // words and the terms, then who accepts and who prepared it. Terms too long for the
        // gap above the signatures take the right half in landscape, so none are cut off.
        // The studio's name sits bottom right.
        const TERMS_ROOM = H - 168;
        const small = print.type["caption"] / print.type["body"];
        const termsUnder =
          portrait || (TERMS_ROOM >= 15 && (!ownTerms || (ownTerms.content ?? []).reduce((h, n) => h + richHeight(n, (W / 2 - 14) / small), 0) * small <= TERMS_ROOM));
        const col = portrait ? "left:7mm;right:7mm" : `left:7mm;width:${mm(W / 2 - 14)}`;
        drafts.push({
          blockId: b.id,
          kind: "acceptance",
          label: "Acceptance",
          section: "Acceptance",
          toc: { title: "Acceptance" },
          html: `<div class="abs accept" style="${col};top:16mm;bottom:${mm(portrait ? Math.max(26, studioTop) : H * 0.1)}">
              <h2 class="big">Acceptance</h2>
              <p>${esc(intro)}</p>
              ${valid}
              ${termsUnder ? terms : ""}
              <div class="signs">${sign(client ? `Accepted for ${client}` : "Accepted for the client", acc?.name ?? "", acc && { signature: acc.signature, initials: acc.initials, at: acc.at })}${sign(
                "Prepared by",
                input.preparedBy || company,
              )}</div>
            </div>
            ${termsUnder ? "" : `<div class="abs accept-terms" style="left:50%;right:7mm;top:16mm;bottom:${mm(Math.max(H * 0.1 + 20, studioTop))}">${terms}</div>`}
            <div class="abs studio" style="right:7mm;bottom:${7 + LIFT}mm">${studio}</div>`,
        });
        break;
      }

      case "changeOrder": {
        const list = input.acceptances ?? [];
        const at = b.acceptanceId ? list.findIndex((a) => a.id === b.acceptanceId) : list.length - 1;
        const base = at >= 0 ? list[at] : undefined;
        const title = base ? `Change order ${at + 1}` : "Change order";
        const diff = base ? diffPricedSnapshots(base.snapshot, snapshotNow()) : null;
        const brands = anyBrand(diff?.lines ?? []);
        const money = (m: Money | null) => (m ? esc(formatMoney(m, locale)) : "—");
        const delta = (d: { amount: number; currency: string } | null) => (d ? esc(formatMoneyDelta(d, locale)) : "—");
        const CHANGE_WORD = { added: "Added", removed: "Removed", changed: "Changed" } as const;
        const qty = (l: ChangeLine) =>
          l.change === "changed" && l.before!.quantity !== l.after!.quantity ? `${l.before!.quantity} → ${l.after!.quantity}` : String((l.after ?? l.before)!.quantity);
        const price = (l: ChangeLine) =>
          l.change === "changed" && (l.before!.unitPrice.amount !== l.after!.unitPrice.amount || l.before!.unitPrice.currency !== l.after!.unitPrice.currency)
            ? `${money(l.before!.unitPrice)} → ${money(l.after!.unitPrice)}`
            : money((l.after ?? l.before)!.unitPrice);
        const after = diff
          ? `<table><tbody><tr><td style="width:60%">Accepted total · ${esc(formatDate(base!.at, locale).date)}</td><td class="num">${money(diff.before.total)}</td></tr>${
              taxRows(diff.after, 60)
            }<tr><td>Change</td><td class="num">${delta(diff.delta)}</td></tr><tr class="total"><td>New total</td><td class="num">${
              diff.after.total ? money(diff.after.total) : esc(moneyList(grand, locale))
            }</td></tr></tbody></table>`
          : "";
        schedule({
          blockId: b.id,
          kind: "changeOrder",
          section: title,
          label: title,
          toc: title,
          heading: title,
          intro: !base
            ? "This proposal hasn't been accepted yet, so there is nothing to compare. A change order lists what changed in price after the client accepts."
            : `Changes since ${base.name} accepted this proposal on ${formatDate(base.at, locale).date}: items added, removed or changed, priced as on the Investment page.${
                diff && !diff.changed ? " Nothing has changed in price since then." : ""
              }`,
          head: `<colgroup><col style="width:${portrait ? 13 : 10}%"><col style="width:${portrait ? 27 : 24}%"><col style="width:${portrait ? 20 : 26}%"><col style="width:${
            portrait ? 12 : 10
          }%"><col style="width:${portrait ? 14 : 16}%"><col style="width:14%"></colgroup><thead><tr><th>Change</th><th>Item</th><th>Where</th><th class="num">Qty</th><th class="num">Unit price</th><th class="num">Amount</th></tr></thead>`,
          rows: diff?.lines ?? [],
          row: (l) =>
            `<tr><td class="ink">${CHANGE_WORD[l.change]}</td><td class="ink">${withBrand(brands, l, `${esc(clip(productLabel(l), 44))}<br>${esc(clip(l.name, 44))}`)}</td><td>${esc(
              clip([l.room, l.flowmap, l.location].filter(Boolean).join(" · "), 60),
            )}</td><td class="num">${esc(qty(l))}</td><td class="num">${price(l)}</td><td class="num ink">${delta(l.delta)}</td></tr>`,
          height: () => TABLE_ROW + 3.8,
          empty: base ? "No line has changed since the proposal was accepted." : "Nothing to compare yet.",
          after,
          afterH: diff ? 30 + taxRowsH(diff.after) : 0,
        });
        break;
      }

      case "blank":
        // A page left empty on purpose: no header, nothing in the contents.
        drafts.push({ blockId: b.id, kind: "blank", label: "Blank page", html: "" });
        break;
    }
  }

  // ── Booklet: blank pages ───────────────────────────────────────────────
  const blank = (): Draft => ({ blockId: null, kind: "blank", label: "Blank page", html: "" });
  const contentsIndex = drafts.findIndex((d) => d.kind === "contents");
  // The contents can run to more than one page; settle its length first (rows are about 9mm).
  const tocEntries = drafts.filter((d) => d.toc).length;
  const tocPerPage = Math.max(4, Math.floor((H - 30) / 9));
  // The first page puts the summary figures above the list, which takes about four rows.
  // The first page leaves the heading's row empty on the right, then puts the summary
  // figures (about 22mm) above the list.
  const LIST_TOP = 30 + 14 * k;
  const tocFirst = Math.max(2, Math.floor((H - LIST_TOP - 22 - 14) / 9));
  const tocPages = contentsIndex >= 0 ? 1 + Math.max(0, Math.ceil((tocEntries - tocFirst) / tocPerPage)) : 0;
  if (contentsIndex >= 0) for (let i = 1; i < tocPages; i++) drafts.splice(contentsIndex + i, 0, { ...drafts[contentsIndex]!, label: `Contents & Summary (${i + 1})` });

  let pages: Draft[] = drafts;
  if (doc.booklet) {
    pages = [];
    drafts.forEach((d, i) => {
      if (i === 1) pages.push(blank()); // inside front cover
      // A blank page someone added isn't a section, so it never gets moved to a right-hand page.
      const startsBlock = d.blockId && d.kind !== "blank" && drafts[i - 1]?.blockId !== d.blockId;
      if (i > 0 && doc.sectionsOnRight && startsBlock && pages.length % 2 === 1) pages.push(blank());
      pages.push(d);
    });
    if (pages.length === 1) pages.push(blank());
    while (pages.length % 4) pages.push(blank());
  }

  // ── Contents, now that page numbers are known ──────────────────────────
  const entries = pages.flatMap((p, i) => (p.toc ? [{ ...p.toc, page: i + 1 }] : []));
  const firstContents = pages.findIndex((p) => p.kind === "contents");
  if (firstContents >= 0) {
    let c = 0;
    pages.forEach((p) => {
      if (p.kind !== "contents") return;
      const firstPart = c === 0;
      const from = firstPart ? 0 : tocFirst + (c - 1) * tocPerPage;
      const part = entries.slice(from, firstPart ? tocFirst : from + tocPerPage);
      c++;
      const list = `<div class="toc">${part.map((e) => `<div${e.sub ? ' class="sub"' : ""}><span>${esc(e.title)}</span><span>${pad2(e.page)}</span></div>`).join("")}</div>`;
      // The first page opens with the summary figures, then the list.
      const body = firstPart ? `${statsHtml("stats toc-stats")}${list}` : list;
      p.toc = undefined;
      // The contents page carries no picture: the title, and the figures and list on the right half of the page.
      const heading = `<h2 class="big">Contents &amp; Summary</h2>`;
      // The revision table: bottom left of the first contents page, newest first.
      const revs = revisionRows(doc.revisions, 8);
      const revTable =
        firstPart && revs.length
          ? `<div class="abs prevs" style="left:7mm;width:${mm(W / 2 - 14)};bottom:14mm"><h3>Revisions</h3><table><tr><th class="rev">Rev</th><th class="date">Date</th><th>Description</th><th class="by">By</th></tr>${revs
              .map((r) => `<tr><td class="rev">${esc(r.rev)}</td><td>${esc(formatDate(`${r.date}T12:00:00Z`, locale).date)}</td><td>${esc(r.description)}</td><td>${esc(r.by)}</td></tr>`)
              .join("")}</table></div>`
          : "";
      p.html = revTable + (portrait
        ? `${firstPart ? `<div class="abs" style="left:7mm;right:7mm;top:16mm">${heading}</div>` : ""}
           <div class="abs" style="left:${firstPart ? "50%" : "7mm"};right:7mm;top:${firstPart ? mm(LIST_TOP) : "16mm"}">${body}</div>`
        : `<div class="abs" style="left:7mm;width:${mm(W / 2 - 14)};top:16mm">${firstPart ? heading : ""}</div>
           <div class="abs" style="left:50%;right:7mm;top:${firstPart ? mm(LIST_TOP) : "13mm"}">${body}</div>`);
    });
  }

  // ── Assemble ───────────────────────────────────────────────────────────
  const total = pages.length;
  const out: ProposalPage[] = pages.map((p, i) => {
    const line = (part: PagePart, top: boolean) => partHtml(part, { section: p.section ?? "", page: i + 1, pages: total }, top);
    const header = p.section ? `<div class="hd"><span>${line(headerLine.left, true)}</span><span class="mid">${line(headerLine.middle, true)}</span>${headerEnd(line(headerLine.right, true))}</div>` : "";
    const footer =
      p.section && hasFooter
        ? `<div class="ft"><span>${footerLine.website ? siteLink : ""}</span><span class="end">${line(other, false)}</span></div>`
        : "";
    // Free plan: the footer on every page that has content (not the cover, not blank pages).
    const made = input.madeWith && p.kind !== "cover" && p.kind !== "blank" ? `<a class="made" href="${MADE_WITH_URL}">Made with Rigg</a>` : "";
    const block = p.kind === "text" ? blocks.find((b) => b.id === p.blockId) : undefined;
    const backdrop = block?.kind === "text" && block.background ? images[pageBackgroundKey(block.background)] : undefined;
    const behind = backdrop ? `<img class="backdrop" src="${esc(backdrop)}" alt="">` : "";
    const cls = p.kind === "cover" && coverClass ? ` ${coverClass}` : behind ? " has-backdrop" : "";
    return {
      blockId: p.blockId,
      kind: p.kind,
      label: p.label,
      html: `<section class="page${cls}" data-page="${i + 1}" data-pages="${total}"${p.blockId ? ` data-block="${esc(p.blockId)}"` : ""}>${behind}${header}${p.html}${made}${footer}</section>`,
    };
  });
  const fix = input.units === "points" ? toPoints : (s: string) => s;
  const spreads = input.layout === "spreads";
  const title = `${project.name || "Project"} - ${input.name || "Proposal"}`;
  const head = `<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(title)}</title><style>${FONT_FACE}${fix(
    css(W, H, portrait, k, !!input.preview, spreads),
  )}${input.units === "points" && !spreads ? iosPageCss(W, H) + IOS_SHADE_CSS : ""}${docFontCss(input.font)}</style>`;
  let body: string;
  if (spreads) {
    const blankPage = `<section class="page"></section>`;
    body = bookletOrder(out.length)
      .map(([l, r]) => `<div class="sheet">${out[l]?.html ?? blankPage}${out[r]?.html ?? blankPage}</div>`)
      .join("\n");
  } else body = out.map((p) => p.html).join("\n");
  return {
    html: `<!DOCTYPE html><html><head>${head}</head><body>${fix(body)}</body></html>`,
    head,
    pages: out.map((p) => ({ ...p, html: fix(p.html) })),
    widthMm: W,
    heightMm: H,
  };
}

/** A website as typed ("acme.com" or a full address) as a link that shows it without the https:// and trailing slash. */
function websiteLink(typed: string | undefined): string {
  const site = typed?.trim() ?? "";
  if (!site) return "";
  const href = /^https?:\/\//i.test(site) ? site : `https://${site}`;
  return `<a class="site-link" href="${esc(href)}" target="_blank" rel="noopener noreferrer">${esc(site.replace(/^https?:\/\//i, "").replace(/\/+$/, ""))}</a>`;
}

/** Where the free plan's "Made with Rigg" footer links: the public website. */
export const MADE_WITH_URL = "https://rigg.design";

/** Number of pages a rich text body runs to, for the editor (same split as the PDF). */
export function textPageCount(body: RichNode, doc: Pick<ProposalDoc, "paper" | "orientation">): number {
  const { widthMm: W, heightMm: H } = paperMm(doc.paper, doc.orientation);
  const k = displayScale(W, H);
  const portrait = doc.orientation === "portrait";
  const FIRST_TOP = portrait ? 30 + 14 * k + 6 : 16;
  return paginateRich(body, portrait ? W - 14 : W / 2 - 7, H - FIRST_TOP - 14, H - 30).length;
}

/** The proposal's paper CSS (fonts not included), for other documents drawn in the same style, such as invoices. */
export function paperCss(doc: Pick<ProposalDoc, "paper" | "orientation">, opts: { preview?: boolean } = {}): string {
  const { widthMm: W, heightMm: H } = paperMm(doc.paper, doc.orientation);
  return css(W, H, doc.orientation === "portrait", displayScale(W, H), !!opts.preview, false);
}
