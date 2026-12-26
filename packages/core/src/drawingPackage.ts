import { z } from "zod";
import { cableSchedule, DEFAULT_CABLE_ID_PATTERN, placementText, type CableRow } from "./cables";
import type { SiteNeeds, TeamDeviceTypes } from "./deviceSpecs";
import { drawnDesign } from "./flowmapKinds";
import type { DeviceObject, Product, Rack, RoomDesign } from "./model";
import { designLookup, type ProductLookup } from "./ops";
import { partyLabel } from "./parties";
import type { Pricing } from "./pricing";
import { defaultFlowmapOf } from "./proposal";
import { isBlankPanel } from "./objectTypes";
import { PlanFill } from "./planFills";
import { planDevices } from "./planPlaces";
import { areaWalls, objectSurface, usualHeight } from "./roomPlaces";
import { needsAnything, siteNeedsOf, usualRackNeeds, usualSiteNeeds } from "./siteWork";
import { MOST_DIMS, SheetDim } from "./sheetDims";
import { deviceSize, withCatalogSizes } from "./sizes";
import { LengthUnit } from "./units";

/**
 * Drawing packages (Aditya, 2026-12-24): a numbered set of landscape sheets for
 * the people who build the rooms. A project-level document, apart from the
 * proposal and the BOM, with no prices in it.
 *
 * While it is a draft its sheets are drawn from the flowmaps as they are now.
 * Issuing it (for review, for construction, as built) keeps a copy of
 * everything the sheets show, so what was sent out can always be opened again
 * exactly as it was.
 */

/** Sheet sizes, landscape width × height in millimetres. */
export const SHEET_SIZES = {
  A4: { label: "A4", widthMm: 297, heightMm: 210 },
  A3: { label: "A3", widthMm: 420, heightMm: 297 },
  A2: { label: "A2", widthMm: 594, heightMm: 420 },
  A1: { label: "A1", widthMm: 841, heightMm: 594 },
  Tabloid: { label: "Tabloid (17 × 11 in)", widthMm: 431.8, heightMm: 279.4 },
  ArchC: { label: "Arch C (24 × 18 in)", widthMm: 609.6, heightMm: 457.2 },
  ArchD: { label: "Arch D (36 × 24 in)", widthMm: 914.4, heightMm: 609.6 },
} as const;
export type SheetSize = keyof typeof SHEET_SIZES;
export const SHEET_SIZE_IDS = Object.keys(SHEET_SIZES) as [SheetSize, ...SheetSize[]];
export const DEFAULT_SHEET_SIZE: SheetSize = "A3";

/**
 * What a part of a package draws, in the order a new package has them. Each
 * kind has its own hundred (added drawing pages and 3D views count on from the floor plans), "AV-301" being the first elevation, so a sheet
 * number is never taken for a device tag. 0 is the cover.
 */
export const PACKAGE_PARTS = [
  { kind: "floor", label: "Floor plan", hundred: 1 },
  { kind: "page", label: "Drawing page", hundred: 1 },
  { kind: "view", label: "3D view", hundred: 1 },
  { kind: "ceiling", label: "Ceiling plan", hundred: 2 },
  { kind: "elevations", label: "Wall elevations", hundred: 3 },
  { kind: "flowmap", label: "Signal flow", hundred: 4 },
  { kind: "racks", label: "Rack layout", hundred: 5 },
  { kind: "devices", label: "Device schedule", hundred: 6 },
  { kind: "cables", label: "Cable schedule", hundred: 7 },
  { kind: "parties", label: "Supply and install", hundred: 8 },
  { kind: "site", label: "Site requirements", hundred: 9 },
] as const;
export type PackagePartKind = (typeof PACKAGE_PARTS)[number]["kind"];
const PART_KINDS = PACKAGE_PARTS.map((p) => p.kind) as [PackagePartKind, ...PackagePartKind[]];
/** The parts a flowmap has by itself. A floor plan and an added page come from a file instead, and the ceiling plan and the 3D view are drawn from the floor plan. */
export const FLOWMAP_PARTS = PACKAGE_PARTS.filter((p) => p.kind !== "floor" && p.kind !== "page" && p.kind !== "ceiling" && p.kind !== "view");
export const sheetNumber = (hundred: number, n: number): string => `AV-${hundred}${String(n).padStart(2, "0")}`;
export const packagePart = (kind: PackagePartKind) => PACKAGE_PARTS.find((p) => p.kind === kind)!;

const id = z.string().min(1).max(100);

const size = z.number().finite().positive().max(1e6);
const at = z.number().finite().min(-1e6).max(1e6);

/**
 * A door, a window or a plain gap in a wall of a floor plan, by its two edges.
 * They are kept as places on the drawing, not as a wall and a distance, so
 * adding a corner to the outline leaves them where they are.
 */
export const PlanOpening = z.object({
  kind: z.enum(["door", "window", "gap"]),
  a: z.object({ x: at, y: at }),
  b: z.object({ x: at, y: at }),
  /** A door hinges at `b` instead of `a`. */
  flipX: z.boolean().optional(),
  /** A door opens out of the room instead of into it. */
  flipY: z.boolean().optional(),
});
export type PlanOpening = z.infer<typeof PlanOpening>;

/**
 * A room's floor plan (Aditya, 2026-12-24): a page of the architect's PDF, or
 * a picture, with the part the sheet shows and what it measures. Everything is
 * in the file's own units, points of a PDF page or pixels, so a change of crop
 * or scale never moves the rest.
 */
export const FloorPlan = z.object({
  /** Where the drawing is stored. */
  key: z.string().min(1).max(300),
  /** The whole page, when parts of it were deleted: what `key` was before. */
  full: z.string().min(1).max(300).optional(),
  /** The file it came from. */
  name: z.string().max(300).default(""),
  /** Its page in a PDF. */
  page: z.number().int().positive().optional(),
  /** Kept as a picture (a scan, a photo) rather than as lines. */
  picture: z.boolean().optional(),
  width: size,
  height: size,
  /** What the sheet shows of it. */
  crop: z.object({ x: at, y: at, width: size, height: size }),
  /** The corners of an odd-shaped crop, in order. `crop` is the frame around them. */
  cropShape: z.array(z.object({ x: at, y: at })).min(3).max(200).optional(),
  /**
   * Where someone put it on its sheet: the scale, as in 1:50, and how far the
   * middle of the whole page is from the middle of the drawing's space, in
   * millimetres of paper. The page rather than the crop, so that a new crop
   * leaves the lines where they are. Absent, it fits the sheet, in the middle.
   */
  sheet: z.object({ scale: z.number().min(1).max(100_000), x: at, y: at }).optional(),
  /** How far it is turned on its sheet (Aditya, 2026-12-25), in degrees clockwise. Everything on it is still kept as it is on the page, so the elevations don't change. */
  angle: z.number().min(0).lt(360).optional(),
  /** Real millimetres to one unit. */
  mmPerUnit: size,
  /** Nobody has said how long anything on it is: `mmPerUnit` is a guess, so no length may be taken from it. */
  unscaled: z.boolean().optional(),
  /** Both ends of the length the scale was set from, to change it later. */
  measure: z.array(z.object({ x: at, y: at })).length(2).optional(),
  /** Open to changes of its crop, scale and outline. Locked when absent, so moving devices never moves it. */
  unlocked: z.boolean().optional(),
  /** The room's corners, in order. Empty when nobody has outlined it. */
  room: z.array(z.object({ x: at, y: at })).max(500).default([]),
  /** The other rooms on it, when the sheet shows several as one drawing, each like `room` and `walls`. Those are the one the elevations go by. */
  moreRooms: z.array(z.object({ room: z.array(z.object({ x: at, y: at })).min(3).max(500), walls: z.array(z.number().min(0).max(1_000_000).nullable()).max(500).optional(), openings: z.array(PlanOpening).max(200).optional() })).max(100).optional(),
  /** Whether Rigg draws the rooms over the drawing (Aditya, 2026-12-26). False: a room that was picked shows as the architect drew it, and its outline is only known. True: each of them is drawn, also when there are several. Absent, as before that: one room is, several aren't. */
  traced: z.boolean().optional(),
  /** How thick each wall is, from its corner to the next, in the file's units like the corners. Null where the drawing doesn't tell. 0 for the last one when the outline is open: there is no wall there. */
  walls: z.array(z.number().min(0).max(1_000_000).nullable()).max(500).optional(),
  /** Doors, windows and gaps in the room's walls. */
  openings: z.array(PlanOpening).max(200).optional(),
  /** How much of the drawing shows around the room, from its outline out, in the file's units. Absent, that is its walls. */
  around: z.number().min(0).max(1_000_000).optional(),
  /** How far what is outside the room fades, from 0, not at all, to 100, gone. */
  fade: z.number().min(0).max(100).optional(),
  /** The same for the space shown around the room (`around`), right beside its walls: from there it goes to nothing at the edge of that space. */
  aroundFade: z.number().min(0).max(100).optional(),
  /** The source picture is hidden under the room traced from it: the room alone shows, the picture is kept and can be shown again (Aditya, 2026-12-25). */
  clean: z.boolean().optional(),
  /** False: a package issued while Rigg wrote each wall's length by itself goes without them. Not used since (Aditya, 2026-12-26). */
  lengths: z.boolean().optional(),
  /** Which way of the drawing the front wall is: 0 up, 1 right, 2 down, 3 left. Absent until a device tells, or someone does (planPlaces.ts). */
  front: z.union([z.literal(0), z.literal(1), z.literal(2), z.literal(3)]).optional(),
  /**
   * Where devices and racks were put, by their center, in the file's units, and
   * degrees clockwise from having their back to the top. One on a wall is drawn
   * from where the flowmap says it is on that wall instead.
   */
  placed: z.array(z.object({ key: z.string().min(1).max(110), x: at, y: at, angle: z.number().finite().min(-360).max(360) })).max(2000).optional(),
  /** Dimensions put on it by hand. */
  dims: z.array(SheetDim).max(MOST_DIMS).optional(),
  /** The areas filled with a color, the last one on top (Aditya, 2026-12-26). */
  fills: z.array(PlanFill).max(500).optional(),
});
export type FloorPlan = z.infer<typeof FloorPlan>;
/** The rooms next door stay in sight, but clearly aren't the room the sheet is about. */
export const DEFAULT_FADE = 65;
export const DEFAULT_AROUND_FADE = 20;

/**
 * A note in a box, put anywhere on a sheet (Aditya, 2026-12-25), such as to
 * say what changed since the last issue. Its place and
 * width are shares of the sheet, and its text grows with it, so it looks the
 * same on any paper size.
 */
export const SheetNote = z.object({
  id,
  /** Which of its part's sheets it is on, from 0. */
  page: z.number().int().min(0).max(500),
  /** Its top left corner, from 0 to 1 across the sheet and down it. */
  x: z.number().finite().min(0).max(1),
  y: z.number().finite().min(0).max(1),
  width: z.number().finite().min(0.01).max(1),
  text: z.string().min(1).max(4000),
});
export type SheetNote = z.infer<typeof SheetNote>;
/** A new one's width. */
export const NOTE_WIDTH = 0.2;

/** One part: a flowmap's sheets of one kind. It can take several sheets, one a wall for elevations. */
export const PackagePart = z.object({
  id,
  kind: z.enum(PART_KINDS),
  optionId: id,
  /** On an added page: what its drawing is called, for the title block. A room can have any number of these. */
  name: z.string().max(120).optional(),
  /** On a floor plan or an added page, once someone has put a file on it. On a ceiling plan, a page of its own in place of the room's floor plan (`planOfPart`). */
  plan: FloorPlan.optional(),
  /** On elevations: the dimensions put on the walls by hand. A floor plan's are with the plan. */
  dims: z.array(SheetDim).max(MOST_DIMS).optional(),
  /** On elevations: the close-ups switched on or off by hand, by the id of the device or rack (closeUps.ts). */
  closeUps: z.record(id, z.boolean()).optional(),
  /** On a 3D view: the corner of the room it is seen from, a quarter turn clockwise each. Absent, the one that shows the most devices. */
  corner: z.number().int().min(0).max(3).optional(),
  notes: z.array(SheetNote).max(200).optional(),
});
export type PackagePart = z.infer<typeof PackagePart>;

export const PackageDoc = z.object({
  paper: z.enum(SHEET_SIZE_IDS).default(DEFAULT_SHEET_SIZE),
  /** The unit heights and distances are written in, for everyone who opens it. */
  unit: LengthUnit.default("mm"),
  /** On the cover; empty, the project's name. */
  title: z.string().max(200).default(""),
  parts: z.array(PackagePart).max(500).default([]),
  /** Every room has been given its floor plan sheet, so one that is missing was taken out. */
  floors: z.boolean().optional(),
  /** The same for its ceiling plan. */
  ceilings: z.boolean().optional(),
  /** And for its 3D view. */
  views: z.boolean().optional(),
  /** Its sheets have been put together by room, so any other order is one someone chose. */
  byRoom: z.boolean().optional(),
  /** The flowmap whose room is in 3D on the cover (Aditya, 2026-12-26). Null for none, and absent for the first that can be. */
  coverView: id.nullable().optional(),
  /** On the cover and the sheets of its index. Any other sheet's are with its part. */
  notes: z.array(SheetNote).max(200).optional(),
});
export type PackageDoc = z.infer<typeof PackageDoc>;

/** The package with a part's notes changed, or the cover's when `part` is null. */
export function withNotes(doc: PackageDoc, part: string | null, change: (notes: SheetNote[]) => SheetNote[]): PackageDoc {
  const put = <T extends { notes?: SheetNote[] }>(on: T): T => {
    const { notes, ...rest } = on;
    const next = change(notes ?? []);
    return (next.length ? { ...rest, notes: next } : rest) as T;
  };
  return part === null ? put(doc) : { ...doc, parts: doc.parts.map((p) => (p.id === part ? put(p) : p)) };
}

/** What issued packages were for, before versions had names (Aditya, 2026-12-26). Theirs are named after it. */
export const ISSUE_PURPOSES = [
  { id: "review", label: "For review" },
  { id: "construction", label: "For construction" },
  { id: "as_built", label: "As built" },
] as const;
export type IssuePurpose = (typeof ISSUE_PURPOSES)[number]["id"];
export const issuePurposeLabel = (p: IssuePurpose): string => ISSUE_PURPOSES.find((x) => x.id === p)?.label ?? p;

/** What someone fills in to save a version of a package. */
export const VersionInput = z.object({
  name: z.string().trim().min(1).max(120),
  description: z.string().trim().max(300).default(""),
  /** YYYY-MM-DD, where they are. */
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
});
export type VersionInput = z.infer<typeof VersionInput>;

/** A version of a package someone named, without its drawings. */
export interface PackageVersionInfo {
  /** "A", then "B": given in order. */
  rev: string;
  date: string;
  name: string;
  /** Issued before versions had names. */
  purpose: IssuePurpose | null;
  description: string;
  by: string;
}
export const versionName = (v: Pick<PackageVersionInfo, "name" | "purpose" | "rev">): string => v.name || (v.purpose ? issuePurposeLabel(v.purpose) : `Revision ${v.rev}`);

/** A flowmap as the sheets show it. */
export interface PackageFlowmap {
  name: string;
  /** Not in packages issued before sheets were listed under their room. */
  roomId?: string;
  roomName: string;
  roomCode: string;
  status: string;
  design: RoomDesign;
}

/** Everything a package's sheets are drawn from. A version keeps one of these. */
export interface PackageContent {
  doc: PackageDoc;
  project: { name: string; client: string; site: string };
  companyName: string;
  flowmaps: Record<string, PackageFlowmap>;
  /** The team's own device types, for the usual heights. */
  deviceTypes?: TeamDeviceTypes;
  cableIdPattern?: string;
  /** Sheets say each port's connector. Packages issued before they did stay as they were sent out. */
  connectors?: boolean;
  /** Devices are on the floor plans, and drawn at their real size. The same goes for packages issued before. */
  sizes?: boolean;
  /** The room's outline is on its floor plan. Packages issued before it was stay as they were sent out. */
  outlines?: boolean;
  /** What is outside the room fades on its floor plan. The same goes for packages issued before. */
  fades?: boolean;
  /** What is outside the room is gray, and the space around it goes to nothing at its edge. The same goes for packages issued before. */
  softens?: boolean;
  /** The architect's drawing is as strong as in its file, and pale only under a room drawn over it (Aditya, 2026-12-26). It is always pale in packages issued before. */
  strong?: boolean;
  /** Device tags on a floor plan are as large as its lengths (Aditya, 2026-12-26). Smaller in packages issued before. */
  largeTags?: boolean;
  /** Floor plans fill their sheet, up to its frame and the title block. The same goes for packages issued before. */
  fills?: boolean;
  /** Whether Rigg writes each wall's length by itself: it no longer does (Aditya, 2026-12-26). True and absent are packages issued before, with them on the architect's drawing too, or on a clean room only. */
  lengths?: boolean;
  /** Ceiling plans can be kept: an earlier server would turn a package with one away. */
  ceilings?: boolean;
  /** Rooms have a 3D view (Aditya, 2026-12-26). The same goes for an earlier server. */
  views?: boolean;
  /** One of them is on the cover. Packages issued before keep the cover they had. */
  coverViews?: boolean;
  /** Sheets are listed under their room's name (Aditya, 2026-12-26). The same goes for packages issued before. */
  roomHeadings?: boolean;
  /** Drawing pages can be added. The same goes for an earlier server. */
  pages?: boolean;
  /** Every wall of the floor plan has its own elevation, and the plan is marked with their numbers (Aditya, 2026-12-26). Packages issued before stay as they were sent out. */
  walls?: boolean;
  /** Close-ups come after the wall elevations (Aditya, 2026-12-26). The same goes for packages issued before. */
  closeUps?: boolean;
  /** The room's floor plan in small on its elevations and close-ups (Aditya, 2026-12-26). The same goes for packages issued before. */
  miniPlans?: boolean;
  /** Notes can be put on the sheets. The same goes for an earlier server, which would drop them. */
  notes?: boolean;
}

/**
 * A flowmap's design with only what a drawing needs: the devices as the
 * flowmap shows them, and nothing about money, the BOM or the budget. An
 * issued package goes to other trades and is kept, so prices never get in.
 */
export function packageDesign(design: RoomDesign, fallback: ProductLookup, pricing?: Pick<Pricing, "tiers" | "deviceTypes">): RoomDesign {
  const drawn = drawnDesign(design, fallback, pricing);
  const get = designLookup(drawn, fallback);
  const used = new Set([...drawn.objects, ...drawn.racks, ...drawn.connections.map((c) => c.cable)].flatMap((x) => (x.productId ? [x.productId] : [])));
  const products: Record<string, Product> = {};
  for (const pid of [...used].sort()) {
    const p = get(pid);
    if (!p) continue;
    const { unitCost: _c, labourHours: _h, labourRateId: _r, defaultQuantity: _q, priceBasis: _b, priceUpdatedAt: _u, priceSource: _s, tierIds: _t, tierRanks: _k, budgetTier: _bt, tierRank: _tr, source: _src, ...rest } = p;
    products[pid] = { ...rest, unitPrice: { amount: 0, currency: "USD" } };
  }
  const { bom: _bom, bomExtras: _e, bomFlags: _f, bomNotes: _n, moreBoms: _m, tiers: _tiers, budgetLock: _lock, revisions: _rev, ...rest } = drawn;
  return { ...rest, products, comments: [] };
}

export interface PackageSource {
  doc: PackageDoc;
  project: { name: string; client?: string | null; site?: string | null };
  companyName: string;
  rooms: readonly { id: string; name: string; code?: string | null }[];
  options: readonly { id: string; roomId: string; name: string; status: string; design: RoomDesign }[];
  lookup: ProductLookup;
  pricing?: Pick<Pricing, "tiers" | "deviceTypes">;
  cableIdPattern?: string;
  /** The team's catalog: products are drawn at the sizes it has now. */
  library?: readonly Product[];
}

/** What a package's sheets are drawn from now. The page and an issue both start here, so they always agree. */
export function packageContent(src: PackageSource): PackageContent {
  const flowmaps: Record<string, PackageFlowmap> = {};
  for (const optionId of new Set(src.doc.parts.map((p) => p.optionId))) {
    const o = src.options.find((x) => x.id === optionId);
    const room = o && src.rooms.find((r) => r.id === o.roomId);
    if (!o || !room) continue;
    flowmaps[optionId] = { name: o.name, roomId: room.id, roomName: room.name, roomCode: room.code ?? "", status: o.status, design: withCatalogSizes(packageDesign(o.design, src.lookup, src.pricing), src.library ?? []) };
  }
  return {
    doc: src.doc,
    project: { name: src.project.name, client: src.project.client ?? "", site: src.project.site ?? "" },
    companyName: src.companyName,
    flowmaps,
    connectors: true,
    sizes: true,
    outlines: true,
    fades: true,
    softens: true,
    strong: true,
    largeTags: true,
    fills: true,
    lengths: false,
    ceilings: true,
    views: true,
    coverViews: true,
    roomHeadings: true,
    pages: true,
    walls: true,
    closeUps: true,
    miniPlans: true,
    notes: true,
    ...(src.pricing?.deviceTypes ? { deviceTypes: src.pricing.deviceTypes } : {}),
    ...(src.cableIdPattern ? { cableIdPattern: src.cableIdPattern } : {}),
  };
}

export interface PackageFlowmapSource {
  id: string;
  approved: boolean;
  updatedAt: string;
}

/** One of each part for these flowmaps, a kind at a time. `withRoomOrder` puts them together by room. */
export function packageParts(optionIds: readonly string[], newId: (prefix: string) => string, kinds: readonly PackagePartKind[] = FLOWMAP_PARTS.map((p) => p.kind)): PackagePart[] {
  return kinds.flatMap((kind) => optionIds.map((optionId) => ({ id: newId("dp"), kind, optionId })));
}

const rank = (p: PackagePart) => PART_KINDS.indexOf(p.kind);

/** The flowmaps of each room, with the rooms in the project's order. */
export type RoomFlowmaps = readonly (readonly string[])[];
/** Where a part's room comes; one whose flowmap is gone is last. */
const roomPlace = (rooms: RoomFlowmaps, p: PackagePart) => {
  const at = rooms.findIndex((ids) => ids.includes(p.optionId));
  return at < 0 ? rooms.length : at;
};

/** Each room's parts together, where its first one is, in the order they have. The same list when they already are. */
function roomsTogether(parts: PackagePart[], rooms: RoomFlowmaps): PackagePart[] {
  const by = new Map<number, PackagePart[]>();
  for (const p of parts) {
    const place = roomPlace(rooms, p);
    by.set(place, [...(by.get(place) ?? []), p]);
  }
  const out = [...by.values()].flat();
  return out.every((p, i) => p === parts[i]) ? parts : out;
}

/**
 * The package with everything for one room together, then the next room
 * (Aditya, 2026-12-26). Sorted once, so the order can be changed by hand after:
 * within a room, and of the rooms.
 */
export function withRoomOrder(doc: PackageDoc, rooms: RoomFlowmaps): PackageDoc {
  if (doc.byRoom) {
    const parts = roomsTogether(doc.parts, rooms);
    return parts === doc.parts ? doc : { ...doc, parts };
  }
  return { ...doc, byRoom: true, parts: [...doc.parts].sort((a, b) => roomPlace(rooms, a) - roomPlace(rooms, b) || rank(a) - rank(b)) };
}

/** Move the whole room a part is of ahead of the room another part is of, or to the end. */
export function moveRoom(parts: readonly PackagePart[], rooms: RoomFlowmaps, id: string, beforeId: string | null): PackagePart[] {
  const placeOf = (of: string | null) => {
    const p = parts.find((x) => x.id === of);
    return p && roomPlace(rooms, p);
  };
  const [room, before] = [placeOf(id), placeOf(beforeId)];
  if (room === undefined || room === before) return [...parts];
  const others = parts.filter((p) => roomPlace(rooms, p) !== room);
  const at = others.findIndex((p) => roomPlace(rooms, p) === before);
  others.splice(at < 0 ? others.length : at, 0, ...parts.filter((p) => roomPlace(rooms, p) === room));
  return others;
}

/**
 * Add parts to a package that is in room order: each goes in with its own room,
 * after the picked part when that is of the same room, else where a new package
 * would have it. A room with no sheets yet comes ahead of the rooms after it.
 */
export function insertInRooms(parts: readonly PackagePart[], added: readonly PackagePart[], rooms: RoomFlowmaps, after?: string): PackagePart[] {
  const out = [...parts];
  let picked = after;
  for (const p of added) {
    const room = roomPlace(rooms, p);
    const own = (x: PackagePart) => roomPlace(rooms, x) === room;
    const at = out.findIndex((x) => x.id === picked && own(x));
    if (at >= 0) {
      out.splice(at + 1, 0, p);
      picked = p.id;
      continue;
    }
    const first = out.findIndex(own);
    const last = out.map((x) => own(x) && rank(x) <= rank(p)).lastIndexOf(true);
    const next = out.findIndex((x) => roomPlace(rooms, x) > room);
    out.splice(last >= 0 ? last + 1 : first >= 0 ? first : next >= 0 ? next : out.length, 0, p);
  }
  return out;
}

/** Add parts after a picked one; with none picked, each goes in with the others of its kind. */
export function insertParts(parts: readonly PackagePart[], added: readonly PackagePart[], after?: string): PackagePart[] {
  const at = after ? parts.findIndex((p) => p.id === after) : -1;
  if (at >= 0) return [...parts.slice(0, at + 1), ...added, ...parts.slice(at + 1)];
  const out = [...parts];
  for (const p of added) {
    const last = out.map((x) => rank(x) <= rank(p)).lastIndexOf(true);
    out.splice(last + 1, 0, p);
  }
  return out;
}

/** The package with a floor plan sheet for each of these rooms, by flowmap: empty, asking for the plan, until it is there. */
export function withFloorParts(doc: PackageDoc, optionIds: readonly string[], newId: (prefix: string) => string): PackageDoc {
  return { ...doc, floors: true, parts: insertParts(doc.parts, packageParts(optionIds, newId, ["floor"])) };
}

/** The package with a ceiling plan next to every floor plan. It only takes a sheet once the room has something on its ceiling. */
export function withCeilingParts(doc: PackageDoc, newId: (prefix: string) => string): PackageDoc {
  const has = new Set(doc.parts.filter((p) => p.kind === "ceiling").map((p) => p.optionId));
  const lacking = doc.parts.filter((p) => p.kind === "floor" && !has.has(p.optionId)).map((p) => p.optionId);
  return { ...doc, ceilings: true, parts: insertParts(doc.parts, packageParts(lacking, newId, ["ceiling"])) };
}

/** The package with a 3D view for every room that has a floor plan sheet (Aditya, 2026-12-26). It only takes a sheet once the room is traced or found. */
export function withViewParts(doc: PackageDoc, newId: (prefix: string) => string): PackageDoc {
  const has = new Set(doc.parts.filter((p) => p.kind === "view").map((p) => p.optionId));
  const lacking = doc.parts.filter((p) => p.kind === "floor" && !has.has(p.optionId)).map((p) => p.optionId);
  return { ...doc, views: true, parts: insertParts(doc.parts, packageParts(lacking, newId, ["view"])) };
}

/** What a part's drawing is called: an added page goes by the name it was given. */
export const partLabel = (part: Pick<PackagePart, "kind" | "name">): string => (part.kind === "page" && part.name?.trim()) || packagePart(part.kind).label;

/** The floor plan part a ceiling plan is drawn on, while it has no page of its own. */
const floorUnder = (doc: PackageDoc, part: PackagePart) => (part.kind === "ceiling" && !part.plan ? doc.parts.find((p) => p.kind === "floor" && p.optionId === part.optionId && p.plan) : undefined);

/**
 * The plan a part's sheet shows. A ceiling plan is drawn on its room's floor
 * plan until it is given a page of its own: the same crop, scale and outline,
 * and its devices and dimensions are kept with that plan's, so they go along
 * when it is replaced. It is locked there, since it is changed on its own sheet.
 */
export function planOfPart(doc: PackageDoc, part: PackagePart): FloorPlan | undefined {
  const floor = floorUnder(doc, part)?.plan;
  if (!floor) return part.plan;
  const { unlocked: _own, ...plan } = floor;
  return plan;
}

/** The package with this as the plan of a part, put where `planOfPart` has it from. */
export function withPlanOfPart(doc: PackageDoc, part: PackagePart, plan: FloorPlan): PackageDoc {
  const floor = floorUnder(doc, part);
  const [id, next] = floor ? [floor.id, { ...plan, unlocked: floor.plan!.unlocked }] : [part.id, plan];
  return { ...doc, parts: doc.parts.map((p) => (p.id === id ? { ...p, plan: next } : p)) };
}

/** The flowmaps a new package starts with: each room's approved one, else the latest edited. */
export function defaultPackageFlowmaps(rooms: readonly { flowmaps: PackageFlowmapSource[] }[]): string[] {
  return rooms.flatMap((r) => defaultFlowmapOf(r.flowmaps)?.id ?? []);
}

/** The stored drawings a package's floor plans show, and the whole pages they were cut from. */
export const packagePlanKeys = (doc: PackageDoc): string[] => [...new Set(doc.parts.flatMap((p) => (p.plan ? [p.plan.key, ...(p.plan.full ? [p.plan.full] : [])] : [])))];

/** A package for a copied project, pointing at the copied flowmaps. */
export function remapPackageDoc(doc: PackageDoc, optionIds: ReadonlyMap<string, string>): PackageDoc {
  const { coverView, ...rest } = doc;
  const cover = coverView ? optionIds.get(coverView) : coverView;
  return { ...rest, ...(cover === undefined ? {} : { coverView: cover }), parts: doc.parts.flatMap((p) => (optionIds.has(p.optionId) ? [{ ...p, optionId: optionIds.get(p.optionId)! }] : [])) };
}

/** One row of the device schedule. */
export interface DeviceRow {
  ref: string;
  name: string;
  /** Brand and model; empty while only the kind of device is decided. */
  product: string;
  quantity: number;
  /** Its area, or its rack and unit. */
  location: string;
  /** From the finished floor to its center. Undefined for anything not on a wall or ceiling, or when nothing says. */
  heightMm?: number;
  /** The height is the usual one for its type: nobody has set it. */
  usual?: boolean;
}

/** Every device on a flowmap, by tag. */
export function deviceSchedule(design: RoomDesign, fallback: ProductLookup, team?: TeamDeviceTypes): DeviceRow[] {
  const lookup = designLookup(design, fallback);
  const walls = areaWalls(design, lookup);
  return design.objects
    .filter((o) => !isBlankPanel(o))
    .map((o): DeviceRow => {
      const product = o.productId ? lookup(o.productId) : undefined;
      const surface = objectSurface(design, o, lookup, walls);
      const mounted = surface?.kind === "wall" || surface?.kind === "ceiling";
      const heightMm = mounted ? (o.heightAffMm ?? usualHeight(design, o, product, surface, team)) : undefined;
      return {
        ref: o.ref,
        name: o.name,
        product: makeAndModel(product),
        quantity: o.bomQuantity,
        location: placementText(design, o),
        ...(heightMm === undefined ? {} : { heightMm, ...(o.heightAffMm === undefined ? { usual: true } : {}) }),
      };
    })
    .sort(byTag);
}

const byTag = (a: { ref: string }, b: { ref: string }) => a.ref.localeCompare(b.ref, undefined, { numeric: true, sensitivity: "base" });
const makeAndModel = (p?: Product) => (p ? [p.brand, p.model].filter(Boolean).join(" ") : "");

/** One row of the supply and install schedule. */
export interface PartyRow {
  ref: string;
  name: string;
  product: string;
  quantity: number;
  location: string;
  suppliedBy: string;
  installedBy: string;
}

/** Who supplies and who installs every device and rack, by tag. */
export function partySchedule(design: RoomDesign, fallback: ProductLookup): PartyRow[] {
  const lookup = designLookup(design, fallback);
  const row = (x: DeviceObject | Rack, quantity: number, location: string): PartyRow => ({
    ref: x.ref,
    name: x.name,
    product: makeAndModel(x.productId ? lookup(x.productId) : undefined),
    quantity,
    location,
    suppliedBy: partyLabel(x.suppliedBy),
    installedBy: partyLabel(x.installedBy),
  });
  return [...design.objects.filter((o) => !isBlankPanel(o)).map((o) => row(o, o.bomQuantity, placementText(design, o))), ...design.racks.map((r) => row(r, 1, r.location))].sort(byTag);
}

/** One row of the site requirements: what has to be ready at one device or rack, for all of its units. */
export interface SiteRow {
  ref: string;
  name: string;
  quantity: number;
  location: string;
  heightMm?: number;
  outlets: number;
  data: number;
  plate: string;
  backing: boolean;
  /** Nobody has set any of it: it is what its type usually needs. */
  usual: boolean;
}

/** Everything that needs something on site, by tag. What sits in a rack is fed from the rack. */
export function siteSchedule(design: RoomDesign, fallback: ProductLookup, team?: TeamDeviceTypes): SiteRow[] {
  const lookup = designLookup(design, fallback);
  const walls = areaWalls(design, lookup);
  const heights = new Map(deviceSchedule(design, fallback, team).map((d) => [d.ref, d.heightMm]));
  const row = (x: DeviceObject | Rack, quantity: number, location: string, usual: SiteNeeds, heightMm?: number): SiteRow[] => {
    const needs = siteNeedsOf(x.siteNeeds, usual);
    if (!needsAnything(needs)) return [];
    return [
      {
        ref: x.ref,
        name: x.name,
        quantity,
        location,
        ...(heightMm === undefined ? {} : { heightMm }),
        outlets: (needs.outlets ?? 0) * quantity,
        data: (needs.data ?? 0) * quantity,
        plate: needs.plate ?? "",
        backing: !!needs.backing,
        usual: !x.siteNeeds,
      },
    ];
  };
  return [
    ...design.objects.flatMap((o) => row(o, o.bomQuantity, placementText(design, o), usualSiteNeeds(design, o, lookup, team, walls), heights.get(o.ref))),
    ...design.racks.flatMap((r) => row(r, 1, r.location, usualRackNeeds(team))),
  ].sort(byTag);
}

export const packageCables = (design: RoomDesign, content: Pick<PackageContent, "cableIdPattern" | "deviceTypes">): CableRow[] =>
  cableSchedule(design, designLookup(design), content.cableIdPattern ?? DEFAULT_CABLE_ID_PATTERN, content.deviceTypes);

export interface PackageWarning {
  optionId: string;
  name: string;
  roomName: string;
  approved: boolean;
  /** Its floor plan sheet still waits for the plan, so it isn't in what goes out. */
  noPlan: boolean;
  /** Devices with no product yet. */
  toChoose: number;
  /** Devices and racks that aren't on the room's floor plan. */
  toPlace: number;
  /** Devices on the ceiling that aren't on its plan. */
  toHang: number;
  /** Devices drawn at the usual size for their type, because their product's own isn't in the catalog. */
  typical: number;
}

/** What is worth a look before a package goes out. It warns; it doesn't stop anyone. */
export function packageWarnings(content: PackageContent): PackageWarning[] {
  return Object.entries(content.flowmaps).flatMap(([optionId, f]) => {
    const { design } = f;
    const parts = content.doc.parts.filter((p) => p.optionId === optionId);
    const plan = parts.find((p) => p.kind === "floor")?.plan;
    const approved = f.status === "approved";
    const noPlan = !plan && parts.some((p) => p.kind === "floor");
    const toChoose = design.objects.filter((o) => !o.productId && !isBlankPanel(o)).length;
    const lookup = designLookup(design);
    const toPlace = content.sizes && plan ? planDevices(plan, design, lookup, content.deviceTypes).items.reduce((n, i) => n + i.left.length, 0) : 0;
    const ceiling = parts.find((p) => p.kind === "ceiling");
    const above = ceiling && planOfPart(content.doc, ceiling);
    const toHang = above ? planDevices(above, design, lookup, content.deviceTypes, "ceiling").items.reduce((n, i) => n + i.left.length, 0) : 0;
    const drawn = content.sizes && (plan || parts.some((p) => p.kind === "elevations"));
    const typical = drawn ? design.objects.filter((o) => o.placement.kind !== "rack" && o.productId && deviceSize(lookup(o.productId), o.objectType, content.deviceTypes).typical).length : 0;
    return approved && !noPlan && !toChoose && !toPlace && !toHang && !typical ? [] : [{ optionId, name: f.name, roomName: f.roomName, approved, noPlan, toChoose, toPlace, toHang, typical }];
  });
}
