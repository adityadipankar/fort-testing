import { z } from "zod";
import { SiteNeeds, SpecValue } from "./deviceSpecs";
import { LengthUnit } from "./units";

/**
 * Domain model shared by the survey app, the signal mapping web app and the API.
 *
 * Hierarchy:
 *   Project → Room (one survey) → Options (e.g. "Option A · Standard"), each a RoomDesign
 *   RoomDesign → Areas (wall / floor / ceiling …) → Objects (devices) → Ports
 *   Connections join an OUT port to an IN port and carry a cable.
 *   Racks hold objects in U slots; objects either sit in an area or in a rack.
 *
 * The same RoomDesign shape is used twice:
 *  - a room's survey: sketch, areas and objects (with media) drawn on mobile
 *  - each option's design: a copy of the survey that engineering completes on
 *    the web with products, ports, connections and racks. The BOM is derived
 *    from an option's design.
 * IDs are client-generated strings so the mobile app can work offline.
 */

export const SCHEMA_VERSION = 1 as const;

export const Id = z.string().min(1).max(64);
export type Id = z.infer<typeof Id>;

export const Point = z.object({ x: z.number(), y: z.number() });
export type Point = z.infer<typeof Point>;

// ---------------------------------------------------------------------------
// Signals and ports
// ---------------------------------------------------------------------------

export const SignalType = z.enum([
  "hdmi",
  "hdbaset",
  "displayport",
  "sdi",
  "usb",
  "ethernet",
  "poe",
  "dante",
  "ndi",
  "analog_audio",
  "speaker",
  "cec",
  "rs232",
  "ir",
  "control",
  "power",
  "other",
]);
export type SignalType = z.infer<typeof SignalType>;

export const PortDirection = z.enum(["in", "out", "bidirectional"]);
export type PortDirection = z.infer<typeof PortDirection>;

/** A port as listed on a catalog product. */
export const PortSpec = z.object({
  name: z.string().min(1), // "HDMI 1"
  signal: SignalType,
  direction: PortDirection,
  /** What is on the panel, "RJ45", where it differs from what is usual for its device type (connectors.ts). */
  connector: z.string().trim().min(1).max(40).optional(),
});
export type PortSpec = z.infer<typeof PortSpec>;

/** A port on a placed object. Copied from the product spec, editable per object. */
export const Port = PortSpec.extend({ id: Id });
export type Port = z.infer<typeof Port>;

export const PortRef = z.object({ objectId: Id, portId: Id });
export type PortRef = z.infer<typeof PortRef>;

// ---------------------------------------------------------------------------
// Catalog
// ---------------------------------------------------------------------------

export const ProductCategory = z.enum([
  "display",
  "projector",
  "screen",
  "camera",
  "microphone",
  "speaker",
  "dsp",
  "switcher",
  "extender",
  "network",
  "wireless_ap",
  "control",
  "floor_box",
  "connectivity",
  "rack",
  "mount",
  "cable",
  "accessory",
]);
export type ProductCategory = z.infer<typeof ProductCategory>;

/** Money in minor units (cents) to avoid float rounding. */
export const Money = z.object({
  amount: z.number().int().nonnegative(),
  currency: z.string().length(3),
});
export type Money = z.infer<typeof Money>;

export const PriceUnit = z.enum(["each", "meter"]);
export type PriceUnit = z.infer<typeof PriceUnit>;

/** Where a catalog price comes from: our rough budget estimate, a published list price, or a quote. */
export const PriceBasis = z.enum(["estimate", "list", "quote"]);
export type PriceBasis = z.infer<typeof PriceBasis>;

/** Where a product's facts were checked: the manufacturer's own page or document, and when. */
export const ProductSource = z.object({
  url: z.string().url(),
  checked: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), // YYYY-MM-DD
});
export type ProductSource = z.infer<typeof ProductSource>;

/**
 * A device, rack or cable as used in a design: what it is, what it costs and
 * the ports a typical unit has. Rigg has no global catalog: products live in
 * the design itself (`RoomDesign.products`), typed in by the team, started
 * from a built-in item type, or copied from the team's own library. Brand,
 * model and part number may be blank while a design is still generic.
 */
export const Product = z.object({
  id: Id,
  sku: z.string().default(""),
  brand: z.string().default(""),
  model: z.string().default(""),
  name: z.string().min(1), // "65\" flat panel"
  category: ProductCategory,
  /**
   * The built-in kind of item this is ("type_display_65", "type_cbl_hdmi"; see
   * itemTypes.ts), finer than the category. Missing until someone picks one or
   * it can be told from the name (guessItemType).
   */
  itemType: z.string().max(64).optional(),
  /** Screen diagonal in inches, for displays, video walls and projection screens. */
  screenInches: z.number().positive().max(2000).optional(),
  description: z.string().optional(),
  /** What it says for its device type's specs, by spec id (deviceTypes.ts). Brand and screen size have fields of their own. */
  specs: z.record(z.string().max(40), SpecValue).optional(),
  /** Sell price: what the client pays per unit (per metre for per-metre cables). Zero while nobody has entered a price yet. */
  unitPrice: Money.default({ amount: 0, currency: "USD" }),
  priceUnit: PriceUnit.default("each"),
  /**
   * What one unit costs the team (per metre for per-metre cables). Zero or
   * missing while unknown. Shown to the team only, never on client pages.
   * Cleared costs are saved as zero, not removed, so a save from an app that
   * doesn't know this field can be told apart (see keepCosting).
   */
  unitCost: Money.optional(),
  /** Hours to install one unit (one metre for per-metre cables). 0 = none. */
  labourHours: z.number().min(0).max(1000).optional(),
  /** Which of the team's labour rates the hours are charged at; missing or "" = the team's default. */
  labourRateId: z.string().max(40).optional(),
  /** The standard BOM quantity (team library): what a device starts with when this product is picked for it. Missing: 1. */
  defaultQuantity: z.number().int().positive().max(10_000).optional(),
  ports: z.array(PortSpec).default([]),
  /** Height in rack units, for rack-mountable devices. */
  rackUnits: z.number().int().positive().optional(),
  /** Capacity in rack units, for racks. */
  capacityU: z.number().int().positive().optional(),
  /** For cables: the signal the cable carries. */
  cableSignal: SignalType.optional(),
  priceBasis: PriceBasis.optional(),
  /** Maximum power draw from the mains in watts, where the manufacturer states it. */
  powerW: z.number().positive().optional(),
  /** For devices powered over Ethernet: the most they draw from the switch, in watts. */
  poeDrawW: z.number().positive().optional(),
  /** For PoE switches and injectors: the total PoE power they can supply, in watts. */
  poeBudgetW: z.number().positive().optional(),
  /** Shipping weight of one unit in kilograms. */
  weightKg: z.number().positive().optional(),
  /** Its real size, for drawing it to scale (sizes.ts). Depth is front to back: how far it stands out from a wall. */
  widthMm: z.number().positive().max(100_000).optional(),
  depthMm: z.number().positive().max(100_000).optional(),
  heightMm: z.number().positive().max(100_000).optional(),
  /** Between the mounting holes on its back, center to center, across and down: a display's VESA pattern. */
  holesWidthMm: z.number().positive().max(100_000).optional(),
  holesHeightMm: z.number().positive().max(100_000).optional(),
  source: ProductSource.optional(),
  /** When the price was last confirmed: a supplier price list import, or someone typing it in the team library. ISO date-time. */
  priceUpdatedAt: z.string().max(40).optional(),
  /** Where that price came from: the supplier or file name of the price list, or "Edited by hand". */
  priceSource: z.string().max(120).optional(),
  /**
   * The manufacturer no longer makes it (team library). Still usable, but the
   * pickers and the library mark it so nobody quotes it by mistake. Absent: current.
   */
  discontinued: z.boolean().optional(),
  /**
   * The team tiers the catalog files this under, among items of the same kind
   * (libraryTiers.ts): what a device of that kind can become in those tiers.
   * Missing: nobody has said, which counts as Standard.
   */
  tierIds: z.array(z.string().max(40)).max(50).optional(),
  /** Its place among the items of the same kind in each of those tiers, first choice first (0, 1, 2…). A tier left out: not put in order yet. */
  tierRanks: z.record(z.string().max(40), z.number().int().min(0).max(100_000)).optional(),
  /** From when an item had one tier. Read through `withTierIds`, never written. */
  budgetTier: z.string().max(40).optional(),
  tierRank: z.number().int().min(0).max(100_000).optional(),
});
export type Product = z.infer<typeof Product>;
export type ProductInput = z.input<typeof Product>;

/** Who supplies or installs something when the integrator doesn't. */
export const OtherParty = z.enum(["electrical", "general", "it", "client"]);
export type OtherParty = z.infer<typeof OtherParty>;

/**
 * A line typed straight into a bill of materials rather than counted from a
 * flowmap: an extra line on a flowmap's (linked) BOM, such as shipping,
 * labour or services, or any row of an independent BOM sheet.
 */
export const BomItem = z.object({
  id: Id,
  name: z.string().max(300).default(""),
  brand: z.string().max(120).default(""),
  model: z.string().max(120).default(""),
  /** Decimal for per-metre lines. */
  quantity: z.number().nonnegative().max(10_000_000).default(1),
  priceUnit: PriceUnit.default("each"),
  unitPrice: Money.default({ amount: 0, currency: "USD" }),
  /** What one unit costs the team; zero or missing while unknown. */
  unitCost: Money.optional(),
  /** Hours of labour per unit. */
  labourHours: z.number().min(0).max(1000).optional(),
  /** The labour rate the hours are charged at (from the product it came from); missing = the team's default. */
  labourRateId: z.string().max(40).optional(),
  category: ProductCategory.default("accessory"),
  notes: z.string().max(1000).default(""),
  /** On a sheet made from a flowmap: who supplies it when that isn't the integrator, so it has no price. */
  suppliedBy: OtherParty.optional(),
  /**
   * On a sheet unlinked from a flowmap: the flowmap line it started as
   * (BomLine.key). Lines without it were added by hand; they survive a re-link.
   */
  from: z.string().max(200).optional(),
});
export type BomItem = z.infer<typeof BomItem>;

/**
 * A difference found when a BOM sheet was linked back to its flowmap, left on
 * the flowmap as a reminder: the BOM said something the map doesn't (yet).
 * Not blocking; cleared when someone fixes the map or dismisses it.
 */
export const BomFlag = z.object({
  id: Id,
  kind: z.enum(["added", "removed", "changed"]),
  /** The product, e.g. "Shure MXA920". */
  label: z.string().max(300),
  /** What the map has ("2 × at Ceiling"), empty when it has nothing. */
  map: z.string().max(300).default(""),
  /** What the BOM had. */
  bom: z.string().max(300).default(""),
  /** What's left to do on the map, when the BOM's change was partly made there ("2 added in no area: place and wire them"). */
  todo: z.string().max(300).optional(),
  at: z.string().max(40).optional(),
});
export type BomFlag = z.infer<typeof BomFlag>;

/**
 * A note typed on a counted line of the flowmap's BOM ("client supplies this").
 * Kept per device, rack or cable behind the line, so it stays with them when an
 * area is renamed or the product changes.
 */
export const BomNote = z.object({
  /** The object, rack or connection. */
  id: Id,
  text: z.string().max(1000),
});
export type BomNote = z.infer<typeof BomNote>;

/**
 * What a product becomes in another budget tier: a different product, plus
 * any lines that come with it (a mount, a license). The product itself is in
 * `RoomDesign.products`.
 */
export const TierAlternative = z.object({
  productId: Id,
  /** Lines that come with it, counted per device. */
  extras: z.array(BomItem).max(20).optional(),
});
export type TierAlternative = z.infer<typeof TierAlternative>;

/**
 * A product's budget tiers. The product on the drawing is the "standard" tier;
 * a tier left out hasn't been decided (it needs a pick), and one with the
 * product's own id keeps the drawing's product on purpose. Every device that
 * uses the product changes with it.
 */
export const ProductTiers = z.object({
  /** By the id of the team's tier (pricing.ts, TeamTier), never "standard". */
  alternatives: z.record(z.string().max(40), TierAlternative).default({}),
  /** Products with the same `set` are chosen together (a codec and the camera it drives). */
  set: z.string().max(64).optional(),
});
export type ProductTiers = z.infer<typeof ProductTiers>;

// ---------------------------------------------------------------------------
// Sketch (drawn by the survey engineer)
// ---------------------------------------------------------------------------

export const ShapeKind = z.enum(["rectangle", "polygon", "line", "circle"]);
export type ShapeKind = z.infer<typeof ShapeKind>;

export const Shape = z.object({
  id: Id,
  kind: ShapeKind,
  /** rectangle: 2 corner points; polygon/line: vertices; circle: [center, pointOnEdge] */
  points: z.array(Point).min(2),
  closed: z.boolean().default(false),
  /** Edge measurements in millimetres, keyed by edge index. */
  edgeLengthsMm: z.record(z.string(), z.number().nonnegative()).default({}),
  label: z.string().optional(),
});
export type Shape = z.infer<typeof Shape>;

export const FixtureKind = z.enum(["door", "window"]);
export const Fixture = z.object({
  id: Id,
  kind: FixtureKind,
  position: Point,
  rotationDeg: z.number().default(0),
  widthMm: z.number().positive().optional(),
  /** Mirrored along its width: a door hinges at the other end. Absent = not flipped. */
  flipX: z.boolean().optional(),
  /** Mirrored across its width: a door swings to the other side. Absent = not flipped. */
  flipY: z.boolean().optional(),
});
export type Fixture = z.infer<typeof Fixture>;

export const AnnotationKind = z.enum(["text", "info"]);
export const Annotation = z.object({
  id: Id,
  kind: AnnotationKind,
  position: Point,
  text: z.string(),
});
export type Annotation = z.infer<typeof Annotation>;

/**
 * An imported floor plan (a PDF page or an image) under the sketch. The file
 * sits in private storage under `key`; it is laid out in plan millimetres
 * from `origin` (its top-left corner) at `mmPerPx`, which "Set scale" fixes.
 */
export const SketchBackground = z.object({
  key: z.string().min(1).max(300),
  /** The file it came from, e.g. "Level 4.pdf". */
  name: z.string().max(200).default(""),
  /** The PDF page it shows (1-based); absent for images. */
  page: z.number().int().positive().optional(),
  widthPx: z.number().positive(),
  heightPx: z.number().positive(),
  origin: Point,
  mmPerPx: z.number().positive(),
  /** True once someone set the scale from two points and a known distance. */
  scaled: z.boolean().default(false),
  opacity: z.number().min(0.1).max(1).default(0.6),
  /** Locked: clicks and drags go through it to the plan. Unlocked: it can be dragged. */
  locked: z.boolean().default(true),
});
export type SketchBackground = z.infer<typeof SketchBackground>;

/**
 * A picture dropped or pasted on a canvas (a photo, a reference drawing). The
 * file sits in private storage under `key` (images/<projectId>/…); the box is
 * in the canvas's own units: millimetres on the sketch, map pixels on the
 * flowmap. Pictures draw under areas and devices.
 */
export const CanvasImage = z.object({
  id: Id,
  key: z.string().min(1).max(300),
  /** The file it came from, e.g. "rack-photo.jpg". */
  name: z.string().max(200).default(""),
  widthPx: z.number().positive(),
  heightPx: z.number().positive(),
  x: z.number(),
  y: z.number(),
  w: z.number().positive(),
  h: z.number().positive(),
});
export type CanvasImage = z.infer<typeof CanvasImage>;

/** A guide dragged out of a ruler: axis "x" is an up–down line at x = `at` mm, "y" a left–right one at y = `at`. */
export const SketchGuide = z.object({ id: Id, axis: z.enum(["x", "y"]), at: z.number() });
export type SketchGuide = z.infer<typeof SketchGuide>;

/** A wall by where it is in the room: the display wall is the front, left and right are as you face it (roomPlaces.ts). */
export const WallSide = z.enum(["front", "back", "left", "right"]);
export type WallSide = z.infer<typeof WallSide>;

export const Sketch = z.object({
  shapes: z.array(Shape).default([]),
  fixtures: z.array(Fixture).default([]),
  annotations: z.array(Annotation).default([]),
  /**
   * null = removed on purpose. Absent = this client doesn't know about plans
   * (an older Rigg Survey build): the server keeps the saved one (see
   * keepNewerSketchFields).
   */
  background: SketchBackground.nullable().optional(),
  /** The unit lengths read in on this sketch (stored lengths stay in mm). Absent: the viewer's local default. */
  unit: LengthUnit.optional(),
  /** Ruler guides: lines across the sketch at a plan position. Absent: none (or an older build that doesn't know them). */
  guides: z.array(SketchGuide).optional(),
  /** Finished floor to ceiling. Null: cleared. Absent: never set, or a build that doesn't know it. */
  ceilingHeightMm: z.number().positive().nullable().optional(),
  /** How long each wall is, where someone typed it. A wall left out is measured from the drawing (elevations.ts). */
  wallLengthsMm: z
    .object({ front: z.number().positive().optional(), back: z.number().positive().optional(), left: z.number().positive().optional(), right: z.number().positive().optional() })
    .optional(),
  /** Pictures placed on the sketch. Absent: none (or an older build that doesn't know them; the server keeps the saved ones). */
  images: z.array(CanvasImage).optional(),
});
export type Sketch = z.infer<typeof Sketch>;

// ---------------------------------------------------------------------------
// Areas, objects, racks, connections
// ---------------------------------------------------------------------------

export const AreaKind = z.enum(["wall", "floor", "ceiling", "table", "other"]);
export type AreaKind = z.infer<typeof AreaKind>;

export const Area = z.object({
  id: Id,
  name: z.string().min(1), // "North Wall"
  kind: AreaKind,
  /** Which wall of the room a wall area is, when someone picked it. Absent: worked out where it can be (areaWalls). */
  wall: WallSide.optional(),
  /** The sketch shape that outlines this area, if any. */
  shapeId: Id.optional(),
  notes: z.string().default(""),
  /** Locked on the flowmap: it can't be moved, resized or deleted there, and neither can what's in it. */
  mapLocked: z.boolean().optional(),
});
export type Area = z.infer<typeof Area>;

export const Mount = z.enum(["wall", "ceiling", "floor", "table", "rack", "other"]);
export type Mount = z.infer<typeof Mount>;

export const MediaKind = z.enum(["photo", "audio", "video"]);
export const MediaRef = z.object({
  id: Id,
  kind: MediaKind,
  /** Where the phone that took it keeps the file (a local file URI). Other devices read it by `key`. */
  uri: z.string().min(1),
  name: z.string().default(""),
  durationS: z.number().nonnegative().optional(),
  uploaded: z.boolean().default(false),
  /** Storage key once Rigg Survey has uploaded it (survey-media/<project>/...); read through a short-lived signed link. */
  key: z.string().min(1).optional(),
  /** MIME type it was uploaded as, so a browser knows how to play it. */
  contentType: z.string().optional(),
});
export type MediaRef = z.infer<typeof MediaRef>;

export const Placement = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("area"), areaId: Id, position: Point.optional() }),
  z.object({
    kind: z.literal("rack"),
    rackId: Id,
    /** Lowest U the device occupies (1 = bottom). */
    startU: z.number().int().positive(),
    /** Half-width device: which side of a split unit it sits in. Absent = full width. */
    bay: z.enum(["left", "right"]).optional(),
  }),
  /** In the room but not in any area (dragged out of an area on the map). */
  z.object({ kind: z.literal("room"), position: Point.optional() }),
]);
export type Placement = z.infer<typeof Placement>;

/** Who does what for a device or rack, and what it needs on site (siteWork.ts). */
const siteWork = {
  /** Absent: the integrator. Supplied by anyone else, it is on the BOM with no equipment price. */
  suppliedBy: OtherParty.optional(),
  /** Absent: the integrator. Installed by anyone else, its install hours aren't charged. */
  installedBy: OtherParty.optional(),
  /** Where it needs something else on site than is usual for its type. */
  siteNeeds: SiteNeeds.optional(),
};

export const DeviceObject = z.object({
  id: Id,
  /** Short human reference shown on drawings, e.g. "FP-01". */
  ref: z.string().min(1),
  name: z.string().min(1), // "Flat Panel Display"
  /** Key into OBJECT_TYPES, e.g. "flat_panel_display". */
  objectType: z.string().min(1),
  placement: Placement,
  mount: Mount.optional(),
  /** From the finished floor to its center. Absent: not set, so its type's usual height stands in (usualHeight). */
  heightAffMm: z.number().nonnegative().optional(),
  /** The wall it is on, when it isn't simply its area's. */
  wall: WallSide.optional(),
  /** From the wall's left corner, as you face that wall, to its center. */
  alongWallMm: z.number().nonnegative().optional(),
  /**
   * When it stands for several units: where the second one on are, the first
   * being the fields above. One without a distance isn't placed yet (planPlaces.ts).
   */
  moreUnits: z.array(z.object({ wall: WallSide.optional(), alongWallMm: z.number().nonnegative().optional() })).max(500).optional(),
  notes: z.string().default(""),
  media: z.array(MediaRef).default([]),
  /** The product in `design.products` engineering chose. Empty while still a survey object. */
  productId: Id.optional(),
  bomQuantity: z.number().int().positive().default(1),
  ports: z.array(Port).default([]),
  ...siteWork,
  /** Pinned in place on the survey sketch: a drag on it pans instead of moving it. */
  locked: z.boolean().optional(),
  /** Locked on the flowmap: it can't be moved or deleted there (the sketch's `locked` is separate). */
  mapLocked: z.boolean().optional(),
  /** Which way it faces on the plan, in degrees clockwise from up. Absent = 0. */
  rotationDeg: z.number().optional(),
  /** Coverage drawn on the sketch for speakers and cameras (see coverage.ts); absent = defaults. */
  coverage: z
    .object({
      /** Speaker dispersion or camera field of view, in degrees. */
      angleDeg: z.number().min(1).max(360).optional(),
      /** How far a camera sees or a wall speaker throws, in mm. */
      rangeMm: z.number().positive().optional(),
      /** Where it points: 0 = up the plan, clockwise. */
      directionDeg: z.number().optional(),
      hidden: z.boolean().optional(),
    })
    .optional(),
});
export type DeviceObject = z.infer<typeof DeviceObject>;

export const Rack = z.object({
  id: Id,
  ref: z.string().min(1), // "RK-01"
  name: z.string().min(1), // "Main Rack"
  productId: Id.optional(),
  sizeU: z.number().int().positive(),
  location: z.string().default(""),
  /** Units split into two half-width bays (left and right), each holding its own device. */
  splitUs: z.array(z.number().int().positive()).default([]),
  ...siteWork,
  /** Locked on the flowmap: it can't be moved, resized or deleted there, and neither can its devices. */
  mapLocked: z.boolean().optional(),
});
export type Rack = z.infer<typeof Rack>;
export type RackBay = "left" | "right";

export const Cable = z.object({
  productId: Id.optional(),
  lengthM: z.number().positive().optional(),
  /** Free-text label printed on the drawing; defaults to product model. */
  label: z.string().optional(),
  /** Cable ID printed on both ends and in the cable schedule, e.g. "C-012" (see cables.ts). */
  tag: z.string().max(40).optional(),
});
export type Cable = z.infer<typeof Cable>;

export const Connection = z.object({
  id: Id,
  from: PortRef,
  to: PortRef,
  cable: Cable.default({}),
  note: z.string().default(""),
  /**
   * Pinned route on the web flowmap: the bends between the two ports, in map
   * layout coordinates, kept since someone dragged the cable. Absent: the cable
   * routes itself (see routing.ts). "Tidy cables" clears every one.
   */
  via: z.array(Point).optional(),
});
export type Connection = z.infer<typeof Connection>;

export const CommentTarget = z.discriminatedUnion("kind", [
  /**
   * The map itself. `pinned`: a pin dropped on the map (Figma-style) at
   * `position`, in map layout coordinates; with `areaId` the position is
   * relative to that area, so the pin moves with it. Without `pinned` it is a
   * general comment on the whole flowmap (older comments, the mobile app).
   */
  z.object({ kind: z.literal("canvas"), position: Point, pinned: z.boolean().optional(), areaId: Id.optional() }),
  // Older comments were attached to things. No longer made; the web editor shows them as pins (comments.ts, pinAttached).
  z.object({ kind: z.literal("object"), objectId: Id }),
  z.object({ kind: z.literal("connection"), connectionId: Id }),
  z.object({ kind: z.literal("area"), areaId: Id }),
]);

/**
 * A comment. Threads are flat: a reply is its own record pointing at the
 * thread's first comment with `parentId` (and carrying the same target), so
 * people replying at the same time never edit the same record. Resolving is
 * kept on the first comment.
 */
export type CommentTarget = z.infer<typeof CommentTarget>;

export const Comment = z.object({
  id: Id,
  target: CommentTarget,
  /** The thread's first comment, when this is a reply. */
  parentId: Id.optional(),
  author: z.string().min(1),
  /** The signed-in user who wrote it (comments from before accounts have none). */
  authorId: Id.optional(),
  text: z.string().min(1),
  /** Teammates @mentioned in the text (user ids); "@Name" in the text marks where. */
  mentions: z.array(Id).optional(),
  createdAt: z.string(), // ISO timestamp
  editedAt: z.string().optional(),
  resolved: z.boolean().default(false),
  resolvedBy: z.string().optional(),
  resolvedAt: z.string().optional(),
});
export type Comment = z.infer<typeof Comment>;

// ---------------------------------------------------------------------------
// The design document
// ---------------------------------------------------------------------------

/**
 * Workflow. A room has one survey (sketch, areas, objects) drawn on site; it is
 * submitted for review as a PDF. Engineering then derives one or more options
 * (e.g. "Option A · Standard", "Option B · Premium") from the survey, each its
 * own signal flow map and BOM: mapping → bom_review → approved.
 */
export const SurveyStatus = z.enum(["surveying", "submitted"]);
export type SurveyStatus = z.infer<typeof SurveyStatus>;

export const OptionStatus = z.enum(["mapping", "bom_review", "approved"]);
export type OptionStatus = z.infer<typeof OptionStatus>;

export const LayoutBox = z.object({ x: z.number(), y: z.number(), w: z.number().positive().optional(), h: z.number().positive().optional() });
export type LayoutBox = z.infer<typeof LayoutBox>;

/**
 * Things on the flowmap that select and move together (⌘G): areas, racks and
 * objects by id. A group whose members are mostly gone (fewer than two left) is ignored.
 */
export const Group = z.object({ id: z.string().min(1), ids: z.array(z.string().min(1)).max(500) });
export type Group = z.infer<typeof Group>;

/**
 * One row of a drawing's or a proposal's revision table: what was issued,
 * when, by whom. Added by hand when a version goes out ("Issue revision").
 */
export const Revision = z.object({
  id: Id,
  /** "A", "B", "1", "P2"… */
  rev: z.string().min(1).max(12),
  /** YYYY-MM-DD. */
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  description: z.string().max(300).default(""),
  by: z.string().max(120).default(""),
});
export type Revision = z.infer<typeof Revision>;

/**
 * Cable and device IDs, locked once issued (printed on labels, or sent out
 * with a revision). While locked, IDs can't be changed, and the IDs of things
 * deleted since are retired so they are never given to something new.
 */
export const IdLock = z.object({
  /** When the IDs were locked, ISO date-time. */
  at: z.string().max(40),
  /** Who locked them, or what did ("Printed cable labels"). */
  by: z.string().max(200).default(""),
  /**
   * IDs of cables, devices and racks deleted while locked: never given to
   * anything new. `item` is the id of the thing that had it, so undoing the
   * delete brings it back with its own ID.
   */
  retired: z.array(z.object({ id: z.string().max(40), item: z.string().max(100) })).max(5000).default([]),
});
export type IdLock = z.infer<typeof IdLock>;

/** The budget a client approved for a flowmap. */
export const BudgetLock = z.object({
  /** The team's tier, when every device has the same one. Missing: a mix. */
  tier: z.string().max(40).optional(),
  /** What that tier was called when it was approved. */
  name: z.string().max(40).optional(),
  /** Who approved it, for the client. */
  client: z.string().max(200),
  at: z.string().max(40),
});
export type BudgetLock = z.infer<typeof BudgetLock>;

export const RoomDesign = z.object({
  schemaVersion: z.literal(SCHEMA_VERSION).default(SCHEMA_VERSION),
  sketch: Sketch.default({ shapes: [], fixtures: [], annotations: [] }),
  areas: z.array(Area).default([]),
  objects: z.array(DeviceObject).default([]),
  racks: z.array(Rack).default([]),
  connections: z.array(Connection).default([]),
  comments: z.array(Comment).default([]),
  /**
   * Where things sit on the signal flow map (web), in map pixels: areas and
   * racks by their top-left corner on the canvas, area objects relative to
   * their area, unassigned objects on the canvas. Areas may also store a
   * width and height once resized. Missing entries get an automatic layout.
   */
  layout: z.record(z.string(), LayoutBox).default({}),
  /** Flowmap groups (web): things that select and move together. */
  groups: z.array(Group).default([]),
  /**
   * The products this design uses, by id: objects, racks and cables point here
   * with `productId`. Editing one changes every object that uses it. Older
   * designs point at products of the retired built-in catalog instead; those
   * resolve through a fallback lookup until they are edited.
   */
  products: z.record(z.string(), Product).default({}),
  /** Pictures placed on the flowmap, in map pixels. Absent: none (or a build that doesn't know them). */
  mapImages: z.array(CanvasImage).optional(),
  /**
   * This flowmap's linked BOM, once someone creates it (a flowmap starts with none, Aditya 2026-12-21).
   * Null: removed or unlinked (kept apart from absent so older apps, which drop the field, don't remove it).
   */
  bom: z.object({ name: z.string().max(200), createdAt: z.string() }).nullable().optional(),
  /** Extra lines on this flowmap's BOM that aren't on the map (shipping, labour, services). Absent: none. */
  bomExtras: z.array(BomItem).max(500).optional(),
  /** Edits a re-linked BOM asked of this flowmap, shown as warnings until done or dismissed. Absent: none. */
  bomFlags: z.array(BomFlag).max(500).optional(),
  /** Notes typed on the BOM's counted lines. Absent: none, or a build that doesn't know them. */
  bomNotes: z.array(BomNote).max(5000).optional(),
  /** Its linked BOMs after the first, each with its own rows and notes (linkedBoms.ts). Absent: none, or a build that doesn't know them. */
  moreBoms: z
    .array(z.object({ id: z.string().min(1).max(64), name: z.string().max(200), createdAt: z.string(), extras: z.array(BomItem).max(500).optional(), notes: z.array(BomNote).max(5000).optional() }))
    .max(50)
    .optional(),
  /** Budget tiers, by the id of the product on the drawing (tiers.ts). Absent: none, or a build that doesn't know them. */
  tiers: z.record(z.string(), ProductTiers).optional(),
  /** The budget the client approved: tiers are settled and the flowmap shows its products (flowmapKinds.ts). Absent or null: still open (null kept apart so an older app doesn't undo a reopening). */
  budgetLock: BudgetLock.nullable().optional(),
  /** Cable and device IDs locked once issued (idLock.ts). Absent or null: not locked (null kept apart so an unlock isn't undone by an older app). */
  idLock: IdLock.nullable().optional(),
  /** The revision table printed on drawing sheets, oldest first. Absent: none. */
  revisions: z.array(Revision).max(200).optional(),
});
export type RoomDesign = z.infer<typeof RoomDesign>;
export type RoomDesignInput = z.input<typeof RoomDesign>;

export function emptyDesign(): RoomDesign {
  return RoomDesign.parse({});
}

/** Allowed workflow moves. Each can also step back one stage. */
export const SURVEY_TRANSITIONS: Record<SurveyStatus, SurveyStatus[]> = {
  surveying: ["submitted"],
  submitted: ["surveying"],
};

export const OPTION_TRANSITIONS: Record<OptionStatus, OptionStatus[]> = {
  mapping: ["bom_review"],
  bom_review: ["mapping", "approved"],
  approved: ["bom_review"],
};

export function canTransition<S extends string>(table: Record<S, S[]>, from: S, to: S): boolean {
  return table[from].includes(to);
}
