import type { TeamDeviceTypes } from "./deviceSpecs";
import { deviceIcon, type DeviceIconKind } from "./deviceIcon";
import { edgeLength, shapeBounds, shapeEdges, type Bounds } from "./geometry";
import type { Area, DeviceObject, Point, RoomDesign, WallSide } from "./model";
import { guessScreenInches } from "./itemTypeGuess";
import type { ProductLookup } from "./ops";
import { deviceSize } from "./sizes";
import { areaWalls, objectSurface, usualHeight, WALL_SIDES } from "./roomPlaces";
import { isImperial, type LengthUnit } from "./units";

/**
 * Wall elevations: each wall that has devices on it, as someone standing in
 * the room sees it, with every device where it goes (Aditya, 2026-12-24).
 *
 * They are worked out from the flowmap each time, never stored. What nobody
 * has set yet is still drawn, in a likely place, and marked as not set, so a
 * guess never reads as a measurement.
 */

/** Drawn when nobody has said how big the room is. */
export const ASSUMED_WALL_MM = 5000;
export const ASSUMED_CEILING_MM = 2700;
/** Drawn at this height when neither the device nor its type says one. */
const ASSUMED_DEVICE_MM = 1200;
/** Narrower than this, a wall area is the wall seen from above, not its face. */
const STRIP_MM = 1000;
const SCREEN = { w: 16 / Math.hypot(16, 9), h: 9 / Math.hypot(16, 9) };
const OPPOSITE: Readonly<Record<WallSide, WallSide>> = { front: "back", back: "front", left: "right", right: "left" };

export interface ElevationDevice {
  id: string;
  /** Which of its units this is. One id has several here once they are placed apart. */
  unit: number;
  ref: string;
  name: string;
  icon: DeviceIconKind;
  /** How many the BOM counts for this one device. */
  quantity: number;
  /** From the wall's left corner to its center, as you face the wall. */
  xMm: number;
  /** Someone set the distance. Otherwise it is read off the sketch, or spread along the wall. */
  xSet: boolean;
  /** From the finished floor to its center. */
  heightMm: number;
  /** "set" on the device, the "usual" height of its type, "floor" for one that stands there, or "none": nothing says how high. */
  height: "set" | "usual" | "floor" | "none";
  /** For what stands in the room (standing.ts): how far its nearest side is from this wall. 0 is against it. Absent for what is on the wall. */
  awayMm?: number;
  /** Its real size. Without one it is drawn as a symbol. */
  size?: { w: number; h: number };
  /** Whether that size is the usual one for its type, as the catalog doesn't say. Absent when only screens are sized. */
  typicalSize?: boolean;
}

/** A door, window or gap in the wall, as the floor plan has it. Its height is nobody's measurement: it is drawn as a likely one, dashed. */
export interface ElevationOpening {
  kind: "door" | "window" | "gap";
  /** From the wall's left corner, as you face the wall. */
  fromMm: number;
  toMm: number;
}

export interface WallElevation {
  /** Its own among the room's elevations: its side, or for another wall on that side "left:2", or "r2:left" for one of another room on the drawing (wallFaces.ts). */
  key: string;
  side: WallSide;
  /** "Front wall". */
  label: string;
  /** What the survey calls it, when that is something else: "North Wall". */
  areaName?: string;
  lengthMm: number;
  /** "set" by hand, read off the "sketch", taken from the wall "opposite", or "none": assumed. */
  length: "set" | "sketch" | "opposite" | "none";
  heightMm: number;
  /** Whether the ceiling height is known, rather than assumed. */
  heightKnown: boolean;
  /** From left to right. */
  devices: ElevationDevice[];
  /** Its doors and windows, from the room's floor plan (Aditya, 2026-12-25). Absent without one. */
  openings?: ElevationOpening[];
}

export interface Elevations {
  walls: WallElevation[];
  /** On a wall, but nothing says which one. */
  unplaced: DeviceObject[];
}

interface Face {
  bounds: Bounds;
  /** Along which way of the page the wall runs. */
  axis: "x" | "y";
  /** Drawn as its face (length by height), not from above. */
  upright: boolean;
  lengthMm: number;
}

/** The wall a sketch outline shows: a scan draws its face, a person may draw it as a strip or a line from above. */
function faceOf(design: RoomDesign, area: Area): Face | undefined {
  const shape = area.shapeId ? design.sketch.shapes.find((s) => s.id === area.shapeId) : undefined;
  if (!shape || shape.kind === "circle") return undefined;
  const bounds = shapeBounds(shape);
  const [w, h] = [bounds.maxX - bounds.minX, bounds.maxY - bounds.minY];
  const upright = Math.min(w, h) >= STRIP_MM;
  const axis = upright || w >= h ? "x" : "y";
  const extent = axis === "x" ? w : h;
  if (extent <= 0) return undefined;
  // The edge that runs the whole wall, for the length the surveyor measured there.
  const along = shapeEdges(shape).findIndex(([a, b], i) => Math.abs(b[axis] - a[axis]) >= extent * 0.98 && edgeLength(shape, i).measured);
  return { bounds, axis, upright, lengthMm: Math.round((along >= 0 && edgeLength(shape, along).mm) || extent) };
}

/** The middle of the room on the sketch, to tell which way someone facing a wall looks. */
function roomCenter(design: RoomDesign): Point {
  const floor = design.areas.find((a) => a.kind === "floor" && a.shapeId);
  const shapes = design.sketch.shapes.filter((s) => !floor || s.id === floor.shapeId).map(shapeBounds);
  const [x, y] = [shapes.flatMap((b) => [b.minX, b.maxX]), shapes.flatMap((b) => [b.minY, b.maxY])];
  return { x: (Math.min(...x) + Math.max(...x)) / 2, y: (Math.min(...y) + Math.max(...y)) / 2 };
}

/** How far along its wall a device was put on the sketch, or undefined when it wasn't. */
function sketchedAlong(design: RoomDesign, o: DeviceObject, face: Face, lengthMm: number): number | undefined {
  const at = o.placement.kind === "rack" ? undefined : o.placement.position;
  if (!at) return undefined;
  const { bounds: b, axis } = face;
  const [min, max] = axis === "x" ? [b.minX, b.maxX] : [b.minY, b.maxY];
  const t = (at[axis] - min) / (max - min);
  if (!(t >= 0 && t <= 1)) return undefined;
  if (face.upright) return Math.round(t * lengthMm);
  // From above, left depends on which side of the room the wall is.
  const c = roomCenter(design);
  const flipped = axis === "x" ? (b.minY + b.maxY) / 2 > c.y : (b.minX + b.maxX) / 2 < c.x;
  return Math.round((flipped ? 1 - t : t) * lengthMm);
}

/** A device as its wall's elevation draws it. */
export function elevationDevice(design: RoomDesign, o: DeviceObject, at: Pick<ElevationDevice, "unit" | "quantity" | "xMm" | "xSet"> & { side: WallSide }, lookup: ProductLookup, team: TeamDeviceTypes | undefined, sizes: boolean): ElevationDevice {
  const product = o.productId ? lookup(o.productId) : undefined;
  const usual = o.heightAffMm === undefined ? usualHeight(design, o, product, { kind: "wall", side: at.side }, team) : undefined;
  const inches = product && guessScreenInches(product);
  const real = sizes ? deviceSize(product, o.objectType, team) : undefined;
  return {
    id: o.id,
    unit: at.unit,
    ref: o.ref,
    name: o.name,
    icon: deviceIcon(product, o.objectType),
    quantity: at.quantity,
    xMm: at.xMm,
    xSet: at.xSet,
    heightMm: o.heightAffMm ?? usual ?? ASSUMED_DEVICE_MM,
    height: o.heightAffMm !== undefined ? "set" : usual !== undefined ? "usual" : "none",
    ...(real ? { size: { w: real.widthMm, h: real.heightMm }, typicalSize: !!real.typicalFront } : inches ? { size: { w: Math.round(inches * 25.4 * SCREEN.w), h: Math.round(inches * 25.4 * SCREEN.h) } } : {}),
  };
}

/**
 * Every wall with a device on it, front first, and the wall devices nobody has
 * put on one. `sizes`: every device at its real size; without it only screens
 * are, as in packages issued before products had sizes.
 */
export function wallElevations(design: RoomDesign, lookup: ProductLookup, team?: TeamDeviceTypes, { sizes = true }: { sizes?: boolean } = {}): Elevations {
  const sides = areaWalls(design, lookup);
  const on = new Map<WallSide, { o: DeviceObject; unit: number; quantity: number }[]>();
  const put = (side: WallSide, x: { o: DeviceObject; unit: number; quantity: number }) => on.set(side, [...(on.get(side) ?? []), x]);
  const unplaced: DeviceObject[] = [];
  for (const o of design.objects) {
    const surface = objectSurface(design, o, lookup, sides);
    if (surface?.kind !== "wall") continue;
    // Its other units, once they have a place of their own; the first one stands for the rest.
    const apart = (o.moreUnits ?? []).slice(0, o.bomQuantity - 1).flatMap((u, i) => {
      const side = u.wall ?? surface.side;
      return side && u.alongWallMm !== undefined ? [{ side, o: { ...o, alongWallMm: u.alongWallMm }, unit: i + 2, quantity: 1 }] : [];
    });
    for (const { side, ...x } of apart) put(side, x);
    const quantity = o.bomQuantity - apart.length;
    if (!surface.side) unplaced.push(o);
    else if (quantity > 0) put(surface.side, { o, unit: 1, quantity });
  }
  const areas = new Map<WallSide, Area>();
  for (const a of design.areas) {
    const side = sides.get(a.id);
    if (side && !areas.has(side)) areas.set(side, a);
  }
  const faces = new Map([...areas].flatMap(([side, a]) => {
    const face = faceOf(design, a);
    return face ? [[side, face] as const] : [];
  }));
  const lengthOf = (side: WallSide): Pick<WallElevation, "lengthMm" | "length"> => {
    const typed = design.sketch.wallLengthsMm;
    const across = OPPOSITE[side];
    if (typed?.[side]) return { lengthMm: typed[side]!, length: "set" };
    if (faces.has(side)) return { lengthMm: faces.get(side)!.lengthMm, length: "sketch" };
    const other = typed?.[across] ?? faces.get(across)?.lengthMm;
    return other ? { lengthMm: other, length: "opposite" } : { lengthMm: ASSUMED_WALL_MM, length: "none" };
  };

  const walls = WALL_SIDES.flatMap(({ id: side, label }): WallElevation[] => {
    const objects = on.get(side);
    if (!objects) return [];
    const { lengthMm, length } = lengthOf(side);
    const face = faces.get(side);
    const area = areas.get(side);
    const along = objects.map(({ o }) => o.alongWallMm ?? (face && o.placement.kind === "area" && o.placement.areaId === area?.id ? sketchedAlong(design, o, face, lengthMm) : undefined));
    const nowhere = along.filter((x) => x === undefined).length;
    let n = 0;
    const devices = objects.map(({ o, unit, quantity }, i) => elevationDevice(design, o, { unit, quantity, side, xMm: along[i] ?? Math.round((lengthMm * ++n) / (nowhere + 1)), xSet: o.alongWallMm !== undefined }, lookup, team, sizes));
    const ceiling = design.sketch.ceilingHeightMm ?? undefined;
    return [
      {
        key: side,
        side,
        label,
        ...(area && area.name.toLowerCase() !== label.toLowerCase() ? { areaName: area.name } : {}),
        lengthMm,
        length,
        heightMm: ceiling ?? ASSUMED_CEILING_MM,
        heightKnown: ceiling !== undefined,
        devices: devices.sort((a, b) => a.xMm - b.xMm || a.heightMm - b.heightMm),
      },
    ];
  });
  return { walls, unplaced };
}

/** Type a wall's length, or clear it to go back to the sketch's. */
export function setWallLength(design: RoomDesign, side: WallSide, mm: number | undefined): RoomDesign {
  const { [side]: _was, ...rest } = design.sketch.wallLengthsMm ?? {};
  const next = mm === undefined ? rest : { ...rest, [side]: mm };
  return { ...design, sketch: { ...design.sketch, wallLengthsMm: Object.keys(next).length ? next : undefined } };
}

/** The corner a distance is given from: the nearest one, as installers measure. */
export function fromNearestCorner(xMm: number, lengthMm: number): { corner: "left" | "right"; mm: number } {
  return xMm <= lengthMm / 2 ? { corner: "left", mm: xMm } : { corner: "right", mm: lengthMm - xMm };
}

/** Where a device dragged to a spot on the wall lands: on the wall, on a round half inch or centimeter. */
export function snapToWall(wall: Pick<WallElevation, "lengthMm" | "heightMm">, xMm: number, heightMm: number, unit: LengthUnit): { alongWallMm: number; heightAffMm: number } {
  const step = isImperial(unit) ? 12.7 : 10;
  const snap = (v: number, max: number) => Math.round(Math.min(max, Math.max(0, Math.round(v / step) * step)));
  return { alongWallMm: snap(xMm, wall.lengthMm), heightAffMm: snap(heightMm, wall.heightMm) };
}
