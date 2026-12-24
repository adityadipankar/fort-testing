import { itemTypeOf, guessItemType } from "./itemTypeGuess";
import { withoutTierIds } from "./libraryTiers";
import type { DeviceObject, Placement, Product, RoomDesign } from "./model";
import { BLANK_PANEL, getObjectType, isBlankPanel } from "./objectTypes";
import { designLookup, nextRef, rackUsage, type ProductLookup } from "./ops";

/**
 * A first arrangement for a rack, and blank panels for its empty units
 * (Aditya, 2026-12-24): power at the bottom, heavy items low, network near the
 * top, and a blank between two devices that run hot. People then adjust it by
 * dragging.
 *
 * A blank panel is a device like any other, so it has a product and a price and
 * counts on the BOM. Its object type is what tells it apart: drawings show it as
 * a plain panel, and the device schedules leave it out.
 */

const BLANK_TYPE = "type_rack_blank_1u";
/** Mains power from which a device counts as running hot, when its product says. */
const HOT_W = 150;

/** A product that is a blank panel, whatever it is called. */
export const isBlankProduct = (p: Product): boolean => guessItemType(p) === BLANK_TYPE;

/** Where a device goes, from the bottom of the rack up. */
const PLACES = ["power", "heavy", "other", "network", "patch"] as const;
type Place = (typeof PLACES)[number];

const typeKey = (p: Product | undefined): string => (p ? (guessItemType(p) ?? "").replace(/^type_/, "") : "");

function placeOf(o: DeviceObject, p: Product | undefined): Place {
  const key = typeKey(p);
  if (/^(ups|pdu|power_sequencer)/.test(key)) return "power";
  if (/^(amplifier|av_receiver|dsp_amp)/.test(key) || o.objectType === "amplifier") return "heavy";
  if (/patch_panel/.test(key)) return "patch";
  // Servers and recorders are filed under network too, but they are heavy.
  if (/^(server|nvr)/.test(key)) return "heavy";
  if (p?.category === "network" || o.objectType === "network_switch") return "network";
  return "other";
}

const runsHot = (place: Place, p: Product | undefined): boolean => (p?.powerW !== undefined ? p.powerW >= HOT_W && place !== "power" : place === "heavy");

/** What moves as one: a full-width device, or the devices that share split units. */
interface Block {
  ids: string[];
  lo: number;
  units: number;
  place: Place;
  weightKg: number;
  hot: boolean;
  pinned: boolean;
}

function blocksOf(design: RoomDesign, rackId: string, fallback: ProductLookup, skip: ReadonlySet<string>): Block[] {
  const lookup = designLookup(design, fallback);
  const spans = design.objects.flatMap((o): (Block & { hi: number })[] => {
    if (o.placement.kind !== "rack" || o.placement.rackId !== rackId || skip.has(o.id)) return [];
    const p = o.productId ? lookup(o.productId) : undefined;
    const units = p?.rackUnits || 1;
    const place = placeOf(o, p);
    return [{ ids: [o.id], lo: o.placement.startU, hi: o.placement.startU + units - 1, units, place, weightKg: p?.weightKg ?? 0, hot: runsHot(place, p), pinned: !!o.mapLocked }];
  });
  const out: typeof spans = [];
  for (const s of spans.sort((a, b) => a.lo - b.lo)) {
    const last = out[out.length - 1];
    if (!last || s.lo > last.hi) {
      out.push(s);
      continue;
    }
    last.ids.push(...s.ids);
    last.hi = Math.max(last.hi, s.hi);
    last.units = last.hi - last.lo + 1;
    last.weightKg += s.weightKg;
    last.hot ||= s.hot;
    last.pinned ||= s.pinned;
    if (PLACES.indexOf(s.place) < PLACES.indexOf(last.place)) last.place = s.place;
  }
  return out;
}

/**
 * Lay the blocks out in the free units: the low ones up from the bottom, the
 * network ones down from the top, so empty units end up between them. `gaps`
 * is how many pairs of hot neighbors get a unit between them, from the bottom.
 */
function layOut(sizeU: number, taken: ReadonlySet<number>, low: Block[], high: Block[], gaps: number): { at: Map<Block, number>; vents: number[] } | null {
  const used = new Set(taken);
  const at = new Map<Block, number>();
  const vents: number[] = [];
  const free = (lo: number, units: number) => lo >= 1 && lo + units - 1 <= sizeU && Array.from({ length: units }, (_, i) => used.has(lo + i)).every((x) => !x);
  const put = (b: Block, lo: number) => {
    at.set(b, lo);
    for (let i = 0; i < b.units; i++) used.add(lo + i);
  };
  let left = gaps;
  let below: { b: Block; top: number } | null = null;
  for (const b of low) {
    const lo = Array.from({ length: sizeU }, (_, i) => i + 1).find((u) => free(u, b.units));
    if (lo === undefined) return null;
    if (left > 0 && b.hot && below?.b.hot && below.top + 1 === lo) {
      if (!free(lo + 1, b.units)) return null;
      vents.push(lo);
      used.add(lo);
      put(b, lo + 1);
      left--;
    } else put(b, lo);
    below = { b, top: at.get(b)! + b.units - 1 };
  }
  for (const b of high) {
    const lo = Array.from({ length: sizeU }, (_, i) => sizeU - b.units + 1 - i).find((u) => free(u, b.units));
    if (lo === undefined) return null;
    put(b, lo);
  }
  return { at, vents };
}

export interface BlankOptions {
  newId: () => string;
  /** The team's catalog: its own blank panel is used when it has one. */
  library?: readonly Product[];
}

/** The blank panel this flowmap uses already, else the team's own, else the built-in kind. */
function blankProduct(design: RoomDesign, library: readonly Product[] = []): Product {
  const used = design.objects.find((o) => isBlankPanel(o) && o.productId && design.products[o.productId]);
  const own = library.find((p) => !p.discontinued && (p.rackUnits ?? 1) === 1 && isBlankProduct(p));
  return (used && design.products[used.productId!]) ?? (own && withoutTierIds(own)) ?? itemTypeOf(BLANK_TYPE)!;
}

/** Put a new blank panel on each of these units. */
function addBlanks(design: RoomDesign, rackId: string, units: readonly number[], { newId, library }: BlankOptions): RoomDesign {
  if (!units.length) return design;
  const product = blankProduct(design, library);
  let next: RoomDesign = design.products[product.id] ? design : { ...design, products: { ...design.products, [product.id]: structuredClone(product) } };
  for (const startU of units) {
    const blank: DeviceObject = {
      id: newId(),
      ref: nextRef(next, "BP"),
      name: getObjectType(BLANK_PANEL)!.label,
      objectType: BLANK_PANEL,
      placement: { kind: "rack", rackId, startU },
      mount: "rack",
      notes: "",
      media: [],
      productId: product.id,
      bomQuantity: 1,
      ports: [],
    };
    next = { ...next, objects: [...next.objects, blank] };
  }
  return next;
}

/** The empty, whole units of a rack, from the top down. */
export const emptyUnits = (design: RoomDesign, rackId: string, lookup: ProductLookup): number[] =>
  rackUsage(design, rackId, lookup).slots.flatMap((s) => (s.split || s.objectId ? [] : [s.u]));

/** Cover every empty unit of a rack with a blank panel. Split units stay open. */
export const fillRack = (design: RoomDesign, rackId: string, lookup: ProductLookup, opts: BlankOptions): RoomDesign => addBlanks(design, rackId, emptyUnits(design, rackId, lookup), opts);

const blanksIn = (design: RoomDesign, rackId: string) => design.objects.filter((o) => isBlankPanel(o) && o.placement.kind === "rack" && o.placement.rackId === rackId);

/** The blank panels of a rack that can go: a locked one stays. */
export const looseBlanks = (design: RoomDesign, rackId: string): string[] => blanksIn(design, rackId).flatMap((o) => (o.mapLocked ? [] : [o.id]));

/** Take the blank panels out of a rack. */
export function clearBlanks(design: RoomDesign, rackId: string): RoomDesign {
  const gone = new Set(looseBlanks(design, rackId));
  return gone.size ? { ...design, objects: design.objects.filter((o) => !gone.has(o.id)) } : design;
}

/**
 * Arrange a rack. Locked devices stay where they are, devices that share split
 * units move together, and the blank panels already there are used first. When
 * there isn't room for a blank between every hot pair, the lowest pairs get
 * them. The same design when it is arranged already, and null when the devices
 * don't fit in the rack.
 */
export function arrangeRack(design: RoomDesign, rackId: string, lookup: ProductLookup, opts: BlankOptions): RoomDesign | null {
  const rack = design.racks.find((r) => r.id === rackId);
  if (!rack || rack.mapLocked) return design;
  const get = designLookup(design, lookup);
  // Single-unit blanks are laid again; a taller one keeps its place among the devices.
  const spare = blanksIn(design, rackId).filter((o) => !o.mapLocked && o.placement.kind === "rack" && !o.placement.bay && ((o.productId && get(o.productId)?.rackUnits) || 1) === 1);
  const blocks = blocksOf(design, rackId, lookup, new Set(spare.map((o) => o.id)));
  const taken = new Set(blocks.filter((b) => b.pinned).flatMap((b) => Array.from({ length: b.units }, (_, i) => b.lo + i)));
  const moving = blocks.filter((b) => !b.pinned);
  const order = (a: Block, b: Block) => PLACES.indexOf(a.place) - PLACES.indexOf(b.place) || b.weightKg - a.weightKg || b.units - a.units || a.lo - b.lo;
  const isHigh = (b: Block) => b.place === "network" || b.place === "patch";
  const low = moving.filter((b) => !isHigh(b)).sort(order);
  // From the top down: patch panels, then the switches they feed.
  const high = moving.filter(isHigh).sort((a, b) => PLACES.indexOf(b.place) - PLACES.indexOf(a.place) || b.lo - a.lo);

  let laid: ReturnType<typeof layOut> = null;
  for (let gaps = low.filter((b) => b.hot).length; gaps >= 0 && !laid; gaps--) laid = layOut(rack.sizeU, taken, low, high, gaps);
  if (!laid) return null;

  const start = new Map<string, number>();
  const splitUs = new Set<number>();
  const wasSplit = new Set(rack.splitUs ?? []);
  for (const b of blocks) {
    const to = laid.at.get(b) ?? b.lo;
    for (const id of b.ids) {
      const p = design.objects.find((o) => o.id === id)!.placement as Extract<Placement, { kind: "rack" }>;
      start.set(id, p.startU + to - b.lo);
    }
    // Split units move with the devices in them.
    for (let i = 0; i < b.units; i++) if (wasSplit.has(b.lo + i)) splitUs.add(to + i);
  }
  const filled = new Set([...laid.vents, ...taken, ...[...laid.at].flatMap(([b, lo]) => Array.from({ length: b.units }, (_, i) => lo + i))]);
  // Blanks left over cover empty units from the bottom, right above the devices.
  const rest = Array.from({ length: rack.sizeU }, (_, i) => i + 1).filter((u) => !filled.has(u));
  const units = [...laid.vents, ...rest];
  spare.forEach((o, i) => units[i] !== undefined && start.set(o.id, units[i]!));

  const moved = (o: DeviceObject): DeviceObject => {
    const to = start.get(o.id);
    return to === undefined || o.placement.kind !== "rack" || o.placement.startU === to ? o : { ...o, placement: { ...o.placement, startU: to } };
  };
  const same = laid.vents.length <= spare.length && design.objects.every((o) => moved(o) === o) && [...wasSplit].every((u) => splitUs.has(u));
  if (same) return design;
  const next: RoomDesign = {
    ...design,
    racks: design.racks.map((r) => (r.id === rackId ? { ...r, splitUs: [...splitUs].sort((a, b) => b - a) } : r)),
    objects: design.objects.map(moved),
  };
  return addBlanks(next, rackId, laid.vents.slice(spare.length), opts);
}
