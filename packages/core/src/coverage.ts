import type { DeviceObject, Point } from "./model";
import { getObjectType } from "./objectTypes";

/**
 * Coverage of speakers and cameras on the sketch. A ceiling speaker covers a
 * circle at ear height; a wall speaker or a camera covers a cone (a wedge)
 * pointing where it faces. Values left unset fall back to typical ones.
 */

export type CoverageKind = "speaker" | "camera";

/** Typical ceiling height and seated ear height, when the object doesn't say. */
export const DEFAULT_MOUNT_HEIGHT_MM = 2700;
export const EAR_HEIGHT_MM = 1200;

export const COVERAGE_DEFAULTS: Record<CoverageKind, { angleDeg: number; rangeMm: number; directionDeg: number }> = {
  speaker: { angleDeg: 90, rangeMm: 8000, directionDeg: 180 },
  camera: { angleDeg: 70, rangeMm: 6000, directionDeg: 180 },
};

/** Whether an object has coverage to draw: speakers and cameras out in the room (not in a rack). */
export function coverageKind(o: Pick<DeviceObject, "objectType" | "mount" | "placement">): CoverageKind | null {
  if (o.placement.kind === "rack" || o.mount === "rack") return null;
  const cats = getObjectType(o.objectType)?.categories ?? [];
  if (cats.includes("camera")) return "camera";
  if (cats.includes("speaker")) return "speaker";
  return null;
}

export interface CoverageSettings {
  kind: CoverageKind;
  angleDeg: number;
  rangeMm: number;
  directionDeg: number;
  hidden: boolean;
  /** A speaker overhead covers a circle; anything else a cone. */
  shape: "circle" | "cone";
}

export function coverageOf(o: DeviceObject): CoverageSettings | null {
  const kind = coverageKind(o);
  if (!kind) return null;
  const d = COVERAGE_DEFAULTS[kind];
  const c = o.coverage ?? {};
  return {
    kind,
    angleDeg: c.angleDeg ?? d.angleDeg,
    rangeMm: c.rangeMm ?? d.rangeMm,
    directionDeg: c.directionDeg ?? d.directionDeg,
    hidden: !!c.hidden,
    shape: kind === "speaker" && o.mount === "ceiling" ? "circle" : "cone",
  };
}

/**
 * The radius a ceiling speaker covers at ear height: the dispersion cone from
 * the mounting height down to seated ears. Wider than 170° is treated as 170°.
 */
export function ceilingSpeakerRadiusMm(angleDeg: number, mountHeightMm = DEFAULT_MOUNT_HEIGHT_MM, earHeightMm = EAR_HEIGHT_MM): number {
  const drop = Math.max(300, mountHeightMm - earHeightMm);
  const half = (Math.min(170, Math.max(1, angleDeg)) / 2) * (Math.PI / 180);
  return drop * Math.tan(half);
}

export type CoverageGeometry =
  | { shape: "circle"; center: Point; radiusMm: number }
  /** A wedge from `center`, `rangeMm` long, between the two edge points. */
  | { shape: "cone"; center: Point; rangeMm: number; from: Point; to: Point; angleDeg: number };

/** Unit vector for a direction in degrees (0 = up the plan, clockwise; y points down). */
export function directionVector(deg: number): Point {
  const r = (deg * Math.PI) / 180;
  return { x: Math.sin(r), y: -Math.cos(r) };
}

/** What to draw for an object, in plan millimetres; null when it has none or it is hidden. */
export function coverageGeometry(o: DeviceObject): CoverageGeometry | null {
  const c = coverageOf(o);
  const center = o.placement.kind === "area" || o.placement.kind === "room" ? o.placement.position : undefined;
  if (!c || c.hidden || !center) return null;
  if (c.shape === "circle") return { shape: "circle", center, radiusMm: ceilingSpeakerRadiusMm(c.angleDeg, o.heightAffMm) };
  const angle = Math.min(359, c.angleDeg);
  const at = (deg: number) => {
    const v = directionVector(deg);
    return { x: center.x + v.x * c.rangeMm, y: center.y + v.y * c.rangeMm };
  };
  return { shape: "cone", center, rangeMm: c.rangeMm, from: at(c.directionDeg - angle / 2), to: at(c.directionDeg + angle / 2), angleDeg: angle };
}
