import { z } from "zod";
import { INDICATIVE_NOTE } from "./indicative";
import { Revision } from "./model";
import { BASE_TIER, MAX_SHOWN_TIERS } from "./pricing";
import type { RoomType } from "./roomTypes";

/**
 * Proposals: a project-level document that collects sketches, flowmaps and
 * bills of materials from any of the project's rooms, with text pages, a
 * cover and a contents page, on a chosen paper size. The PDF is drawn from it
 * by packages/report (proposalDocHtml); the web app edits it.
 */

/** Paper sizes, portrait width × height in millimetres. */
export const PAPER_SIZES = {
  A5: { label: "A5", widthMm: 148, heightMm: 210 },
  A4: { label: "A4", widthMm: 210, heightMm: 297 },
  A3: { label: "A3", widthMm: 297, heightMm: 420 },
  Letter: { label: "US Letter", widthMm: 215.9, heightMm: 279.4 },
  Legal: { label: "US Legal", widthMm: 215.9, heightMm: 355.6 },
  Tabloid: { label: "Tabloid", widthMm: 279.4, heightMm: 431.8 },
} as const;
export type PaperSize = keyof typeof PAPER_SIZES;
export const PAPER_SIZE_IDS = Object.keys(PAPER_SIZES) as [PaperSize, ...PaperSize[]];
export type PaperOrientation = "portrait" | "landscape";

/** Page width × height in mm for a paper size and orientation. */
export function paperMm(paper: PaperSize, orientation: PaperOrientation): { widthMm: number; heightMm: number } {
  const p = PAPER_SIZES[paper] ?? PAPER_SIZES.A4;
  return orientation === "landscape" ? { widthMm: p.heightMm, heightMm: p.widthMm } : { widthMm: p.widthMm, heightMm: p.heightMm };
}

/**
 * Rich text, as the editor's document tree (ProseMirror JSON). Only the node
 * and mark types the PDF knows are drawn (see report/richText.ts); anything
 * else is skipped, so stored text can never inject markup.
 */
export interface RichNode {
  type: string;
  attrs?: Record<string, unknown>;
  content?: RichNode[];
  text?: string;
  marks?: { type: string; attrs?: Record<string, unknown> }[];
}
const RichNodeSchema: z.ZodType<RichNode> = z.lazy(() =>
  z.object({
    type: z.string().max(40),
    attrs: z.record(z.string(), z.unknown()).optional(),
    content: z.array(RichNodeSchema).max(5000).optional(),
    text: z.string().max(100_000).optional(),
    marks: z.array(z.object({ type: z.string().max(40), attrs: z.record(z.string(), z.unknown()).optional() })).max(20).optional(),
  }),
);

const id = z.string().min(1).max(100);

/**
 * Built-in cover pictures, one per kind of room or system. Each comes as a
 * photo, a hand sketch or both (COVER_PHOTOS, COVER_SKETCHES), or is an abstract
 * painting (COVER_ABSTRACTS). Picking one fills the cover page.
 */
export const COVER_PRESETS = [
  { id: "meeting-room", label: "Meeting room", covers: "Huddle, meeting, Teams and Zoom rooms" },
  { id: "auditorium", label: "Auditorium", covers: "Auditoriums and houses of worship" },
  { id: "town-hall", label: "Town hall", covers: "Town halls and all-hands spaces" },
  { id: "classroom", label: "Classroom", covers: "Classrooms and lecture rooms" },
  { id: "video-wall", label: "Video wall", covers: "Video walls and lobbies" },
  { id: "retail-sports-bar", label: "Retail and sports bar", covers: "Retail, sports bars and lounges" },
  { id: "residential", label: "Residential", covers: "Homes" },
  { id: "access-control", label: "Access control", covers: "Receptions and access control" },
  { id: "camera-system", label: "Camera system", covers: "DVR and NVR systems" },
  { id: "fire-system", label: "Fire system", covers: "Fire alarm and life safety" },
  { id: "paging-sound-masking", label: "Paging and sound masking", covers: "Paging and sound masking" },
  { id: "network-room", label: "Network room", covers: "Network and server rooms" },
  { id: "huddle-room", label: "Huddle room", covers: "Huddle and brainstorming rooms" },
  { id: "large-conference-room", label: "Large conference room", covers: "Large conference rooms" },
  { id: "boardroom", label: "Boardroom", covers: "Boardrooms" },
  { id: "executive-office", label: "Executive office", covers: "Private and corner offices" },
  { id: "open-plan-office", label: "Open-plan office", covers: "Open-plan offices" },
  { id: "office-lounge", label: "Office lounge", covers: "Lounges and quiet areas" },
  { id: "office-cafe", label: "Office café", covers: "Office cafés and break areas" },
  { id: "waves-sage-terracotta", label: "Sage and terracotta", covers: "Watercolor waves in sage and terracotta" },
  { id: "waves-sage-teal", label: "Sage and teal", covers: "Watercolor waves in sage and deep teal" },
  { id: "waves-misty-teal", label: "Misty teal", covers: "Watercolor waves in pale teal and beige" },
  { id: "waves-soft-ivory", label: "Soft ivory", covers: "Watercolor waves on ivory paper" },
] as const;
export type CoverPresetId = (typeof COVER_PRESETS)[number]["id"];
/** The built-in pictures that come as a photo, served from /proposal-covers/<id>.webp. */
export const COVER_PHOTOS: readonly CoverPresetId[] = [
  "meeting-room", "auditorium", "town-hall", "classroom", "video-wall", "retail-sports-bar",
  "residential", "access-control", "camera-system", "fire-system", "paging-sound-masking", "network-room",
];
/** The built-in pictures that come as a hand sketch, served from /proposal-covers/<id>-sketch.webp. */
export const COVER_SKETCHES: readonly CoverPresetId[] = [
  "meeting-room", "classroom", "residential", "access-control", "camera-system", "paging-sound-masking",
  "huddle-room", "large-conference-room", "boardroom", "executive-office", "open-plan-office", "office-lounge", "office-cafe",
];
/**
 * The abstract paintings, served from /proposal-covers/<id>.webp. Pale
 * at the top left, where a cover's title goes.
 */
export const COVER_ABSTRACTS = ["waves-sage-terracotta", "waves-sage-teal", "waves-misty-teal", "waves-soft-ivory"] as const satisfies readonly CoverPresetId[];
export type CoverAbstractId = (typeof COVER_ABSTRACTS)[number];
/** The file name (no extension) of a built-in picture in the style asked for, or in the one style it has. */
export function coverPicture(id: CoverPresetId, style: "photo" | "sketch" = "photo"): string {
  const sketch = COVER_SKETCHES.includes(id) && (style === "sketch" || !COVER_PHOTOS.includes(id));
  return sketch ? `${id}-sketch` : id;
}
const COVER_PRESET_IDS = COVER_PRESETS.map((p) => p.id) as [CoverPresetId, ...CoverPresetId[]];
const PresetStyle = z.enum(["photo", "sketch"]);

/** What sits, faded, behind a text page: a built-in picture or an uploaded image, the same choice the cover has. */
export const PageBackground = z.union([
  z.object({ preset: z.enum(COVER_PRESET_IDS), presetStyle: PresetStyle.default("photo") }),
  z.object({ imageKey: z.string().min(1).max(300) }),
]);
export type PageBackground = z.infer<typeof PageBackground>;
/** The key a page background goes by in a renderer's images map, like coverImageKey. */
export const pageBackgroundKey = (b: PageBackground): string => ("preset" in b ? `preset:${coverPicture(b.preset, b.presetStyle)}` : b.imageKey);

/** One part of a proposal, in reading order. */
/**
 * Text items on a drawing page that can be left off: the page note, the legend
 * (a sketch's objects, a flowmap's cable bundles), racks and counts (flowmap), and the drawing's kind line under the room's name.
 */
export const ProposalPageText = z.enum(["note", "legend", "details", "kind"]);
export type ProposalPageText = z.infer<typeof ProposalPageText>;

export const ProposalBlock = z.discriminatedUnion("kind", [
  /** The contents list, with page numbers. */
  z.object({ id, kind: z.literal("contents") }),
  /** Project summary: client, site, counts and the indicative total. */
  z.object({ id, kind: z.literal("summary") }),
  /** A page (or several, when it runs long) of the team's own text. */
  z.object({
    id,
    kind: z.literal("text"),
    title: z.string().max(200),
    body: RichNodeSchema,
    /** The picture behind the page; unset, plain paper. */
    background: PageBackground.optional(),
  }),
  /** A room's sketch. */
  z.object({
    id,
    kind: z.literal("sketch"),
    roomId: id,
    /** The paragraph beside the drawing; unset, the room's description or the "not to scale" line. */
    note: z.string().max(2000).optional(),
    /** Text items left off the page; everything shows unless named here. */
    hide: z.array(ProposalPageText).max(8).optional(),
  }),
  /** A flowmap's signal flow drawing. */
  z.object({
    id,
    kind: z.literal("flowmap"),
    optionId: id,
    /** The paragraph beside the drawing; unset, how to read the drawing. */
    note: z.string().max(2000).optional(),
    /** Text items left off the page; everything shows unless named here. */
    hide: z.array(ProposalPageText).max(8).optional(),
  }),
  /** A flowmap's bill of materials (its linked BOM; a note page when the flowmap has none). */
  /** With `bomId`, one of the flowmap's other linked BOMs. The total takes the flowmap's first BOM page. */
  z.object({ id, kind: z.literal("bom"), optionId: id, bomId: id.optional() }),
  /** A project's independent BOM sheet, drawn like a flowmap's BOM. */
  z.object({ id, kind: z.literal("bomSheet"), sheetId: id }),
  /** A flowmap's cable schedule: one row per cable run. */
  z.object({ id, kind: z.literal("cables"), optionId: id }),
  /** A flowmap's racks, drawn as elevations with their devices. */
  z.object({ id, kind: z.literal("racks"), optionId: id }),
  /** Totals of every BOM in the proposal. */
  z.object({ id, kind: z.literal("investment") }),
  /** Signature blocks for the client and the team. */
  z.object({ id, kind: z.literal("acceptance") }),
  /** An empty page: no header, no contents entry. */
  z.object({ id, kind: z.literal("blank") }),
  /**
   * What changed in price since the client accepted: lines added, removed or
   * changed, and the new total against the accepted one. `acceptanceId` is the
   * accepted version it compares with; unset, the latest.
   */
  z.object({ id, kind: z.literal("changeOrder"), acceptanceId: id.optional() }),
]);
export type ProposalBlock = z.infer<typeof ProposalBlock>;
export type ProposalBlockKind = ProposalBlock["kind"];


export const ProposalCover = z.object({
  /** Defaults to the project's name. */
  title: z.string().max(200).default(""),
  /** A line above the title; defaults to "Proposal for <client>". */
  subtitle: z.string().max(200).default(""),
  /** Storage key of an uploaded cover image (media store); null draws the first sketch instead. */
  imageKey: z.string().max(300).nullable().default(null),
  /** "full" bleeds the image over the whole page with the title on it; "framed" keeps the paper colour around it. */
  imageFit: z.enum(["full", "framed"]).default("framed"),
  /** A built-in cover picture (COVER_PRESETS), used when there is no uploaded image. */
  preset: z.enum(COVER_PRESET_IDS).nullable().default(null),
  /** Shows the built-in picture as a photo or a hand sketch; one that comes in a single style shows in that one. */
  presetStyle: PresetStyle.default("photo"),
  /**
   * "classic": the title across the page, the picture framed or full page (imageFit).
   * "split": the picture fills half the page edge to edge, the title and details the other half.
   */
  template: z.enum(["classic", "split"]).default("classic"),
});
export type ProposalCover = z.infer<typeof ProposalCover>;

/** What a part of a page's header or footer can show. */
export const PAGE_PART_KINDS = ["project", "section", "sectionPage", "page", "year", "date", "client", "company", "custom"] as const;
export type PagePartKind = (typeof PAGE_PART_KINDS)[number];

/** One part of a header or footer: switched on or off, and what it shows. */
export const PagePart = z.object({
  show: z.boolean(),
  kind: z.enum(PAGE_PART_KINDS),
  /** The words typed for "custom"; kept when another kind is picked. */
  text: z.string().max(200).default(""),
});
export type PagePart = z.infer<typeof PagePart>;

/** The line at the top of every page. */
export const PageHeader = z.object({ left: PagePart, middle: PagePart, right: PagePart });
export type PageHeader = z.infer<typeof PageHeader>;

/** The line at the bottom of every inside page: the team's website on the left, one more part on the right. */
export const PageFooter = z.object({ website: z.boolean(), other: PagePart });
export type PageFooter = z.infer<typeof PageFooter>;

/** The header and footer of a proposal that hasn't changed them. */
export const DEFAULT_PAGE_HEADER: PageHeader = {
  left: { show: true, kind: "project", text: "" },
  middle: { show: true, kind: "sectionPage", text: "" },
  right: { show: true, kind: "year", text: "" },
};
export const DEFAULT_PAGE_FOOTER: PageFooter = { website: false, other: { show: false, kind: "page", text: "" } };

/** One discount on the whole proposal, taken off before tax. */
export const ProposalDiscount = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("percent"), value: z.number().min(0).max(100) }),
  /** Minor units, in the currency it was typed in. */
  z.object({ kind: z.literal("amount"), value: z.number().int().min(0).max(1e13), currency: z.string().length(3) }),
]);
export type ProposalDiscount = z.infer<typeof ProposalDiscount>;

export const ProposalDoc = z.object({
  paper: z.enum(PAPER_SIZE_IDS).default("A4"),
  orientation: z.enum(["portrait", "landscape"]).default("landscape"),
  /**
   * Printed and folded as a booklet: a blank page after the cover, sections
   * starting on right-hand pages when asked, and blank pages at the end so
   * the count is a multiple of four.
   */
  booklet: z.boolean().default(false),
  /** In a booklet, start every section on a right-hand (odd) page. */
  sectionsOnRight: z.boolean().default(false),
  cover: ProposalCover.default({ title: "", subtitle: "", imageKey: null, imageFit: "framed", preset: null, presetStyle: "photo", template: "classic" }),
  blocks: z.array(ProposalBlock).max(500).default([]),
  /**
   * Which flowmaps count in the total, by room, for rooms that show more than one:
   * the rest are alternatives with a price of their own. Unset: see countedFlowmapIds.
   */
  inTotal: z.record(id, z.array(id).max(100)).optional(),
  discount: ProposalDiscount.optional(),
  /** Print the budget tiers side by side after the Investment page. `recommended`: the tier the team marks (a TeamTier id). `shown`: only these, unset all (never more than MAX_SHOWN_TIERS, see shownTiers); without Standard, the first is what the pages and totals show. */
  budgetTiers: z.object({ show: z.boolean(), recommended: z.string().max(40).optional(), shown: z.array(z.string().max(40)).max(10).optional() }).optional(),
  /** The last day the client can accept it (YYYY-MM-DD); unset, it doesn't expire. */
  validUntil: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  /** The terms the client accepts, printed on the acceptance page and shown before they accept. */
  terms: RichNodeSchema.optional(),
  /** The line at the top of every page; unset, DEFAULT_PAGE_HEADER. */
  header: PageHeader.optional(),
  /** The line at the bottom of every inside page; unset, none. */
  footer: PageFooter.optional(),
  /** The revision table on the contents page, oldest first: a row each time the proposal goes out. Absent: none. */
  revisions: z.array(Revision).max(200).optional(),
})
  // The contents page carries the summary figures, so a proposal with contents drops
  // its separate summary page (older proposals had both).
  .transform((d) => (d.blocks.some((b) => b.kind === "contents") ? { ...d, blocks: d.blocks.filter((b) => b.kind !== "summary") } : d));
export type ProposalDoc = z.infer<typeof ProposalDoc>;

/** What kind of block a section in the contents is named after. */
export const PROPOSAL_BLOCK_LABEL: Record<ProposalBlockKind, string> = {
  contents: "Contents & Summary",
  summary: "Summary",
  text: "Text page",
  sketch: "Sketch",
  flowmap: "Flowmap",
  bom: "Bill of materials",
  bomSheet: "Bill of materials",
  cables: "Cable schedule",
  racks: "Rack layout",
  investment: "Investment",
  acceptance: "Acceptance",
  blank: "Blank page",
  changeOrder: "Change order",
};

/** The terms printed when the team hasn't written its own. */
export const DEFAULT_PROPOSAL_TERMS =
  "Prices are indicative and confirmed by quotation. Installation and programming are included only where listed. Changes after acceptance are agreed by change order.";

/** Whether a proposal valid until `validUntil` (YYYY-MM-DD, the last day) has expired at `now`. */
export function proposalExpired(validUntil: string | undefined, now: Date = new Date()): boolean {
  return !!validUntil && now.toISOString().slice(0, 10) > validUntil;
}

/** Rich text as plain text: paragraphs and list items on lines of their own. */
export function richPlainText(n: RichNode | undefined): string {
  if (!n) return "";
  if (n.type === "text") return n.text ?? "";
  if (n.type === "hardBreak") return "\n";
  const inner = (n.content ?? []).map(richPlainText);
  const block = ["paragraph", "heading", "listItem", "blockquote"].includes(n.type);
  const out = n.type === "doc" || n.type === "bulletList" || n.type === "orderedList" ? inner.join("\n") : inner.join("");
  return block && n.type === "listItem" ? `• ${out.trim()}` : out;
}

/** Which of these tiers (ids, lowest first) the proposal shows: the ones the team ticked, and never more than fit. */
export function shownTiers(doc: Pick<ProposalDoc, "budgetTiers">, ids: readonly string[]): string[] {
  const ticked = doc.budgetTiers?.shown;
  const all = ticked?.length ? ids.filter((id) => ticked.includes(id)) : [...ids];
  if (all.length <= MAX_SHOWN_TIERS) return all;
  // The drawing's own tier is what the others are compared with, so it stays.
  const others = all.filter((id) => id !== BASE_TIER).slice(0, all.includes(BASE_TIER) ? MAX_SHOWN_TIERS - 1 : MAX_SHOWN_TIERS);
  return all.filter((id) => id === BASE_TIER || others.includes(id));
}

/** The budget tier the proposal's pages and totals are in: Standard, unless the client isn't shown it. */
export function leadTier(doc: Pick<ProposalDoc, "budgetTiers">): string {
  const shown = doc.budgetTiers?.shown;
  return !shown?.length || shown.includes(BASE_TIER) ? BASE_TIER : shown[0]!;
}

/** The cover picture for a kind of room. */
const ROOM_COVER: Record<RoomType, CoverPresetId> = {
  room: "waves-misty-teal",
  meeting: "meeting-room",
  classroom: "classroom",
  auditorium: "auditorium",
  venue: "town-hall",
  stage: "auditorium",
  studio: "video-wall",
  outdoor: "waves-sage-teal",
  equipment: "network-room",
  other: "waves-misty-teal",
};

/**
 * The budget proposal Rigg Survey makes from a sketch: a cover for the kind
 * of room, the sketch, the indicative flowmap (when it is good enough to
 * draw), the BOM and the total. No acceptance page: it isn't the final design.
 */
export function indicativeProposalDoc(
  input: { roomId: string; roomName: string; roomType: RoomType; projectName: string; optionId: string; drawn: boolean; tiers: readonly string[]; paper?: PaperSize; hasSketch?: boolean },
  newId: (prefix: string) => string,
): ProposalDoc {
  const { roomId, optionId } = input;
  const id = () => newId("pb");
  return ProposalDoc.parse({
    paper: input.paper ?? "A4",
    cover: { title: input.roomName.slice(0, 200), subtitle: input.projectName.slice(0, 200), preset: ROOM_COVER[input.roomType], imageFit: "full" },
    blocks: [
      { id: id(), kind: "contents" },
      ...(input.hasSketch === false ? [] : [{ id: id(), kind: "sketch", roomId }]),
      ...(input.drawn ? [{ id: id(), kind: "flowmap", optionId, note: INDICATIVE_NOTE }] : []),
      { id: id(), kind: "bom", optionId },
      { id: id(), kind: "investment" },
    ],
    ...(input.tiers.length ? { budgetTiers: { show: input.tiers.length > 1, shown: [...input.tiers] } } : {}),
  });
}

/** The rooms and flowmaps a new proposal can start from. */
export interface ProposalSource {
  rooms: { id: string; hasSketch: boolean; flowmaps: { id: string; approved: boolean; updatedAt: string; /** It has a linked BOM; absent counts as yes. */ hasBom?: boolean; /** Its other linked BOMs. */ moreBoms?: string[] }[] }[];
  /** The project's independent BOM sheets, which `include.sheets` can pick. */
  sheets?: { id: string }[];
}

/** A room's default flowmap for a new proposal: the approved one, else the latest edited. */
export function defaultFlowmapOf<F extends { id: string; approved: boolean; updatedAt: string }>(flowmaps: F[]): F | undefined {
  const approved = flowmaps.filter((f) => f.approved);
  const pool = approved.length ? approved : flowmaps;
  return [...pool].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0];
}

/** What someone picked for a new proposal: room ids for sketches, flowmap ids for flowmaps and BOMs ("flowmap/bom" for one of its other linked BOMs). */
export const ProposalInclude = z.object({
  sketches: z.array(z.string().max(100)).max(1000).default([]),
  flowmaps: z.array(z.string().max(100)).max(1000).default([]),
  boms: z.array(z.string().max(100)).max(1000).default([]),
  /** Independent BOM sheets, by sheet id; they follow the rooms. */
  sheets: z.array(z.string().max(100)).max(1000).default([]),
  contents: z.boolean().default(true),
  investment: z.boolean().default(true),
  acceptance: z.boolean().default(true),
});
export type ProposalInclude = z.infer<typeof ProposalInclude>;

/**
 * A new proposal's starting document: cover, contents and summary, then for each
 * room its sketch and its default flowmap (the approved one, else the latest
 * edited) with its BOM, then the investment and acceptance pages. With `include`,
 * only what was picked, in the same order (by room: sketch, then each flowmap and
 * its BOM); ids that aren't in the source are ignored.
 */
export function defaultProposalDoc(source: ProposalSource, newId: (prefix: string) => string, include?: ProposalInclude): ProposalDoc {
  const blocks: ProposalBlock[] = [];
  if (!include || include.contents) blocks.push({ id: newId("pb"), kind: "contents" });
  const sketches = new Set(include?.sketches);
  const flowmaps = new Set(include?.flowmaps);
  const boms = new Set(include?.boms);
  for (const r of source.rooms) {
    if (r.hasSketch && (!include || sketches.has(r.id))) blocks.push({ id: newId("pb"), kind: "sketch", roomId: r.id });
    if (!include) {
      const pick = defaultFlowmapOf(r.flowmaps);
      if (pick) blocks.push({ id: newId("pb"), kind: "flowmap", optionId: pick.id });
      if (pick && pick.hasBom !== false) blocks.push({ id: newId("pb"), kind: "bom", optionId: pick.id });
      else if (pick?.moreBoms?.length) blocks.push({ id: newId("pb"), kind: "bom", optionId: pick.id, bomId: pick.moreBoms[0] });
      continue;
    }
    for (const f of r.flowmaps) {
      if (flowmaps.has(f.id)) blocks.push({ id: newId("pb"), kind: "flowmap", optionId: f.id });
      // A BOM page only for a flowmap that has a BOM.
      if (boms.has(f.id) && f.hasBom !== false) blocks.push({ id: newId("pb"), kind: "bom", optionId: f.id });
      for (const bomId of f.moreBoms ?? []) if (boms.has(`${f.id}/${bomId}`)) blocks.push({ id: newId("pb"), kind: "bom", optionId: f.id, bomId });
    }
  }
  const sheets = new Set(include?.sheets);
  for (const sh of source.sheets ?? []) if (sheets.has(sh.id)) blocks.push({ id: newId("pb"), kind: "bomSheet", sheetId: sh.id });
  if (!include || include.investment) blocks.push({ id: newId("pb"), kind: "investment" });
  if (!include || include.acceptance) blocks.push({ id: newId("pb"), kind: "acceptance" });
  return ProposalDoc.parse({ blocks });
}

/**
 * The key the cover picture goes by in a renderer's images map: the uploaded
 * image's storage key, else "preset:<id>" for a built-in picture
 * ("preset:<id>-sketch" for its hand-sketched version).
 */
export function coverImageKey(cover: ProposalCover): string | null {
  return cover.imageKey ?? (cover.preset ? `preset:${coverPicture(cover.preset, cover.presetStyle)}` : null);
}

/** Whether the cover shows a hand-sketched built-in picture: dark lines on white paper, so type on it is dark too. */
export function isSketchCover(cover: ProposalCover): boolean {
  return !cover.imageKey && !!cover.preset && coverPicture(cover.preset, cover.presetStyle).endsWith("-sketch");
}

/** Whether the cover shows an abstract painting: pale paper at the top left, where the title goes, in dark type. */
export function isAbstractCover(cover: ProposalCover): boolean {
  return !cover.imageKey && !!cover.preset && (COVER_ABSTRACTS as readonly string[]).includes(cover.preset);
}

/** Every built-in cover picture, of any style: the key a proposal refers to it by, and its file in /proposal-covers. */
export const COVER_PICTURES: readonly { key: string; file: string }[] = [
  ...COVER_PHOTOS.map((id) => coverPicture(id)),
  ...COVER_SKETCHES.map((id) => coverPicture(id, "sketch")),
  ...COVER_ABSTRACTS,
].map((name) => ({ key: `preset:${name}`, file: `${name}.webp` }));

/** Plain text of a rich text tree (for search, previews and empty checks). */
export function richText(node: RichNode | undefined): string {
  if (!node) return "";
  if (node.type === "text") return node.text ?? "";
  const inner = (node.content ?? []).map(richText);
  const block = ["paragraph", "heading", "listItem", "blockquote", "doc"].includes(node.type);
  return block ? inner.join(node.type === "doc" ? "\n" : "") : inner.join("");
}

/** Media keys a proposal points at (the cover, and images in and behind text pages), to sign links for and to check on save. */
export function proposalImageKeys(doc: ProposalDoc): string[] {
  const keys = new Set<string>();
  if (doc.cover.imageKey) keys.add(doc.cover.imageKey);
  const walk = (n: RichNode) => {
    if (n.type === "image" && typeof n.attrs?.key === "string") keys.add(n.attrs.key);
    n.content?.forEach(walk);
  };
  for (const b of doc.blocks) {
    if (b.kind !== "text") continue;
    walk(b.body);
    if (b.background && "imageKey" in b.background) keys.add(b.background.imageKey);
  }
  return [...keys];
}

/**
 * A proposal for a copy of its project: rooms and flowmaps point at their
 * copies, and parts whose room or flowmap wasn't copied (it was in the Trash)
 * are left out, as are BOM sheets that weren't copied. Text, cover and image keys stay as they are.
 */
export function remapProposalDoc(
  doc: ProposalDoc,
  roomIds: ReadonlyMap<string, string>,
  optionIds: ReadonlyMap<string, string>,
  sheetIds: ReadonlyMap<string, string> = new Map(),
): ProposalDoc {
  const blocks: ProposalBlock[] = [];
  for (const b of doc.blocks) {
    if (b.kind === "sketch") {
      const roomId = roomIds.get(b.roomId);
      if (roomId) blocks.push({ ...b, roomId });
    } else if (b.kind === "flowmap" || b.kind === "bom" || b.kind === "cables" || b.kind === "racks") {
      const optionId = optionIds.get(b.optionId);
      if (optionId) blocks.push({ ...b, optionId });
    } else if (b.kind === "bomSheet") {
      const sheetId = sheetIds.get(b.sheetId);
      if (sheetId) blocks.push({ ...b, sheetId });
    } else blocks.push(b);
  }
  if (!doc.inTotal) return { ...doc, blocks };
  const inTotal: NonNullable<ProposalDoc["inTotal"]> = {};
  for (const [room, picks] of Object.entries(doc.inTotal)) {
    const roomId = roomIds.get(room);
    const ids = picks.flatMap((p) => optionIds.get(p) ?? []);
    if (roomId && ids.length) inTotal[roomId] = ids;
  }
  return { ...doc, blocks, inTotal };
}

/**
 * The flowmaps whose prices add up to the proposal's total. Several flowmaps of
 * one room are alternatives, so only one counts: the ones picked in `inTotal`,
 * else the ones the client last accepted (so a signed total never moves by
 * itself), else the room's first in the proposal. A room's only flowmap always counts.
 */
export function countedFlowmapIds(
  shown: readonly { id: string; roomId: string }[],
  inTotal: ProposalDoc["inTotal"],
  accepted: ReadonlySet<string> = new Set(),
): Set<string> {
  const byRoom = new Map<string, string[]>();
  for (const f of shown) byRoom.set(f.roomId, [...(byRoom.get(f.roomId) ?? []), f.id]);
  const out = new Set<string>();
  for (const [roomId, ids] of byRoom) {
    const picked = ids.filter((id) => inTotal?.[roomId]?.includes(id));
    const signed = ids.filter((id) => accepted.has(id));
    for (const id of picked.length ? picked : signed.length ? signed : ids.slice(0, 1)) out.add(id);
  }
  return out;
}

/** Blocks that show one of a flowmap's views (drawing, BOM, cables, racks): their flowmap. */
export function blockOptionId(b: ProposalBlock): string | null {
  return b.kind === "flowmap" || b.kind === "bom" || b.kind === "cables" || b.kind === "racks" ? b.optionId : null;
}

/** Which of a flowmap's linked BOMs a proposal prices it with: its first BOM page's. Undefined: the flowmap's first BOM. */
export function pricedBomId(doc: Pick<ProposalDoc, "blocks">, optionId: string): string | undefined {
  for (const b of doc.blocks) if (b.kind === "bom" && b.optionId === optionId) return b.bomId;
  return undefined;
}
