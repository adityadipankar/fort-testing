import { deviceIcon, type DeviceIconKind } from "./deviceIcon";
import type { TeamDeviceTypes } from "./deviceSpecs";
import type { DeviceObject, Product, RoomDesign } from "./model";
import { isBlankPanel } from "./objectTypes";
import type { ProductLookup } from "./ops";
import { areaWalls, isDisplay, objectSurface, usualHeight } from "./roomPlaces";
import { deviceSize, isWallRack, knownSize, rackSize, type SizeField, type TypeSize } from "./sizes";
import { standsOnFloor } from "./standing";

/**
 * Close-ups (Aditya, 2026-12-26): one item from the front and the side, with
 * everything needed to mount it. Displays, projection screens and racks have
 * one by themselves, and any other item once someone asks for it. Items that
 * are the same and go at the same height share one.
 */

/** What someone switched on or off, by the id of the device or rack. What isn't there goes by its kind. */
export type CloseUpChoice = Readonly<Record<string, boolean>>;

export interface CloseUp {
  /** Its own among the room's: the first item's id. */
  key: string;
  items: { id: string; ref: string; name: string; quantity: number }[];
  icon: DeviceIconKind;
  /** Brand and model; empty while only the kind of item is decided. */
  product: string;
  /** Millimetres. What isn't in `known` is the usual size for its type. */
  size: TypeSize;
  known: Readonly<Record<SizeField, boolean>>;
  weightKg?: number;
  /** Between the mounting holes on its back, across and down. */
  holes?: { widthMm: number; heightMm: number };
  mount: "wall" | "ceiling" | "floor" | "other";
  /** From the finished floor to its center. Absent when nothing says. */
  centerMm?: number;
  /** The finished floor to the ceiling, for what hangs from it. */
  ceilingMm?: number;
  /** That height is the usual one for its type: nobody has set it. */
  usual?: boolean;
}

/** An item that can have a close-up, and whether it does. */
export interface CloseUpItem {
  id: string;
  ref: string;
  name: string;
  icon: DeviceIconKind;
  on: boolean;
  /** Whether it has one unless someone says otherwise. */
  usual: boolean;
}

const byTag = (a: { ref: string }, b: { ref: string }) => a.ref.localeCompare(b.ref, undefined, { numeric: true, sensitivity: "base" });
/** What is in a rack is mounted by its rack units, and a mount or a cable is part of something else. */
const canHave = (o: DeviceObject, product: Product | undefined) => o.placement.kind !== "rack" && !isBlankPanel(o) && product?.category !== "mount" && product?.category !== "cable";

/** Drawn as a display or a screen, whatever its product leaves out. */
const SHOWS = new Set<string>(["flat_panel_display", "projection_screen"]);

/** Every item in the room that can have a close-up, by tag. */
export function closeUpItems(design: RoomDesign, lookup: ProductLookup, choice: CloseUpChoice = {}): CloseUpItem[] {
  const item = (x: { id: string; ref: string; name: string }, icon: DeviceIconKind, usual: boolean): CloseUpItem => ({ id: x.id, ref: x.ref, name: x.name, icon, usual, on: choice[x.id] ?? usual });
  return [
    ...design.objects.flatMap((o) => {
      const product = o.productId ? lookup(o.productId) : undefined;
      return canHave(o, product) ? [item(o, deviceIcon(product, o.objectType), isDisplay(o, lookup) || SHOWS.has(o.objectType))] : [];
    }),
    ...design.racks.map((r) => item(r, "rack", true)),
  ].sort(byTag);
}

/** Switch an item's close-up on or off. Back at what its kind has, nothing is kept. */
export function chooseCloseUp(choice: CloseUpChoice | undefined, item: Pick<CloseUpItem, "id" | "usual">, on: boolean): CloseUpChoice | undefined {
  const { [item.id]: _was, ...rest } = choice ?? {};
  const next = on === item.usual ? rest : { ...rest, [item.id]: on };
  return Object.keys(next).length ? next : undefined;
}

/** The room's close-ups, by tag. */
export function closeUps(design: RoomDesign, lookup: ProductLookup, team?: TeamDeviceTypes, choice?: CloseUpChoice): CloseUp[] {
  const sides = areaWalls(design, lookup);
  const ceiling = design.sketch.ceilingHeightMm ?? undefined;
  const out = new Map<string, CloseUp>();
  for (const { id, icon } of closeUpItems(design, lookup, choice).filter((i) => i.on)) {
    const o = design.objects.find((x) => x.id === id);
    const rack = design.racks.find((x) => x.id === id);
    const thing = (o ?? rack)!;
    const product = thing.productId ? lookup(thing.productId) : undefined;
    const { widthMm, depthMm, heightMm } = o ? deviceSize(product, o.objectType, team) : rackSize(rack!, product, team);
    const surface = o && objectSurface(design, o, lookup, sides);
    const floor = o ? standsOnFloor(o, product, surface) : !isWallRack(product);
    const mount: CloseUp["mount"] = floor ? "floor" : rack || surface?.kind === "wall" ? "wall" : surface?.kind === "ceiling" ? "ceiling" : "other";
    const height = ((): Pick<CloseUp, "centerMm" | "usual"> => {
      if (o?.heightAffMm !== undefined) return { centerMm: o.heightAffMm };
      if (floor) return { centerMm: heightMm / 2 };
      // Nobody has said how far down it hangs, so it is up against the ceiling.
      if (mount === "ceiling") return ceiling ? { centerMm: ceiling - heightMm / 2, usual: true } : {};
      const usual = o && usualHeight(design, o, product, surface, team);
      return usual === undefined ? {} : { centerMm: usual, usual: true };
    })();
    const holes = product?.holesWidthMm && product.holesHeightMm ? { widthMm: product.holesWidthMm, heightMm: product.holesHeightMm } : undefined;
    const c: CloseUp = {
      key: id,
      items: [{ id, ref: thing.ref, name: thing.name, quantity: o?.bomQuantity ?? 1 }],
      icon,
      product: product ? [product.brand, product.model].filter(Boolean).join(" ") : "",
      size: { widthMm, depthMm, heightMm },
      known: o ? knownSize(product) : { ...knownSize(product), heightMm: true },
      ...(product?.weightKg ? { weightKg: product.weightKg } : {}),
      ...(holes ? { holes } : {}),
      mount,
      ...(mount === "ceiling" && ceiling ? { ceilingMm: ceiling } : {}),
      ...height,
    };
    const { key: _key, items: _items, ...same } = c;
    const what = JSON.stringify([thing.productId ?? (o ? o.objectType : "rack"), same]);
    const has = out.get(what);
    if (has) has.items.push(...c.items);
    else out.set(what, c);
  }
  return [...out.values()];
}
