/**
 * Units for lengths shown and typed on a sketch. Lengths are always stored in
 * millimetres; the unit only changes how they read and how a bare number typed
 * into a length field is taken. Metric drawings follow building practice
 * (millimetres, or metres for room sizes); imperial ones use feet and inches
 * (10'-6") as US architectural drawings do.
 */
import { z } from "zod";

export const LengthUnit = z.enum(["mm", "cm", "m", "ft-in", "ft", "in", "pt"]);
export type LengthUnit = z.infer<typeof LengthUnit>;

export const LENGTH_UNITS: { id: LengthUnit; label: string }[] = [
  { id: "mm", label: "Millimeters (mm)" },
  { id: "cm", label: "Centimeters (cm)" },
  { id: "m", label: "Meters (m)" },
  { id: "ft-in", label: "Feet and inches (ft-in)" },
  { id: "ft", label: "Decimal feet (ft)" },
  { id: "in", label: "Inches (in)" },
  { id: "pt", label: "Points (pt)" },
];

const MM_PER_FT = 304.8;
/** A typographic point: 1/72 inch. */
const MM_PER_PT = 25.4 / 72;
const MM_PER: Record<Exclude<LengthUnit, "ft-in">, number> = { mm: 1, cm: 10, m: 1000, ft: MM_PER_FT, in: 25.4, pt: MM_PER_PT };

/** The unit a new sketch reads in: feet and inches in the US, Liberia and Myanmar, millimetres elsewhere. */
export function defaultLengthUnit(locale?: string): LengthUnit {
  const region = (locale ?? "").split(/[-_]/)[1]?.toUpperCase();
  return region === "US" || region === "LR" || region === "MM" ? "ft-in" : "mm";
}

/** Short suffix for a unit, for field labels ("mm", "m", "ft-in"). */
export function unitSuffix(unit: LengthUnit): string {
  return unit;
}

const trim = (n: number, places: number) => {
  const s = n.toFixed(places);
  return places ? s.replace(/\.?0+$/, "") : s;
};

/**
 * A length for display: "3200 mm", "320 cm", "3.20 m", "10'-6\"", "126\"".
 * Feet and inches round to the nearest 1/8" like drawings on site.
 */
export function formatLength(mm: number, unit: LengthUnit, opts: { suffix?: boolean } = {}): string {
  const suffix = opts.suffix ?? true;
  const neg = mm < 0 ? "-" : "";
  const v = Math.abs(mm);
  switch (unit) {
    case "mm":
      return `${neg}${Math.round(v)}${suffix ? " mm" : ""}`;
    case "cm":
      return `${neg}${trim(v / 10, 1)}${suffix ? " cm" : ""}`;
    case "m":
      return `${neg}${(v / 1000).toFixed(2)}${suffix ? " m" : ""}`;
    case "in":
      return `${neg}${fraction(v / 25.4)}"`;
    case "ft":
      return `${neg}${trim(v / MM_PER_FT, 2)}${suffix ? " ft" : ""}`;
    case "pt":
      return `${neg}${trim(v / MM_PER_PT, 1)}${suffix ? " pt" : ""}`;
    case "ft-in": {
      let inches = Math.round((v / 25.4) * 8) / 8;
      let ft = Math.floor(inches / 12);
      inches -= ft * 12;
      if (inches >= 12) (ft += 1), (inches -= 12);
      return `${neg}${ft}'-${fraction(inches)}"`;
    }
  }
}

/** Inches to the nearest 1/8, as "6", "6 1/2" or "1/4". */
function fraction(inches: number): string {
  const eighths = Math.round(inches * 8);
  const whole = Math.floor(eighths / 8);
  let n = eighths - whole * 8;
  if (!n) return String(whole);
  let d = 8;
  while (n % 2 === 0) (n /= 2), (d /= 2);
  return whole ? `${whole} ${n}/${d}` : `${n}/${d}`;
}

/**
 * A typed length in millimetres, or null when it can't be read. Any unit may
 * be typed with its suffix ("3.2m", "320 cm", "3200mm", "10'6\"", "10' 6 1/2\"",
 * "126in", "4ft", "12.5'", "36pt"); a bare number is taken in `unit` (and in feet for ft-in,
 * where "10 6" or "10-6 1/2" is feet then inches, easier to type on a phone).
 */
export function parseLength(text: string, unit: LengthUnit): number | null {
  const t = plainLength(text);
  if (!t) return null;
  const num = (s: string): number | null => {
    const m = s.trim().match(/^(\d+(?:\.\d+)?)?(?:\s*(\d+)\/(\d+))?$/);
    if (!m || (!m[1] && !m[2])) return null;
    const whole = m[1] ? Number(m[1]) : 0;
    const frac = m[2] ? Number(m[2]) / Number(m[3]) : 0;
    return Number.isFinite(whole + frac) ? whole + frac : null;
  };
  // Feet and inches: 10' 6", 10'-6 1/2", 10ft 6in, 10'
  const fi = t.match(/^(\d+(?:\.\d+)?)\s*(?:'|ft|feet|foot)\s*-?\s*(?:(.+?)\s*(?:"|in|inch|inches)?)?$/);
  if (fi) {
    const ft = Number(fi[1]);
    const inch = fi[2] ? num(fi[2]) : 0;
    return inch === null ? null : ft * MM_PER_FT + inch * 25.4;
  }
  const withUnit = t.match(/^(.+?)\s*(mm|cm|m|in|inch|inches|"|pt)$/);
  if (withUnit) {
    const v = num(withUnit[1]!);
    if (v === null) return null;
    const u = withUnit[2]!;
    return v * (u === "mm" ? 1 : u === "cm" ? 10 : u === "m" ? 1000 : u === "pt" ? MM_PER_PT : 25.4);
  }
  const v = num(t);
  if (v === null) {
    const pair = unit === "ft-in" ? t.match(/^(\d+)(?:\s*-\s*|\s+)(.+)$/) : null;
    const inch = pair ? num(pair[2]!) : null;
    return inch === null || inch >= 12 ? null : Number(pair![1]) * MM_PER_FT + inch * 25.4;
  }
  return unit === "ft-in" ? v * MM_PER_FT : v * MM_PER[unit];
}

/** A typed length with its quotes straight and its units short: "3.5 Meters" is "3.5 m". */
const plainLength = (text: string) =>
  text.trim().toLowerCase().replace(/,/g, ".").replace(/[’′]/g, "'").replace(/[”″]/g, '"').replace(/(?<![a-z])(milli|centi)?met(?:er|re)s?$/, (_, part?: string) => (part === "milli" ? "mm" : part === "centi" ? "cm" : "m"));

/** The unit typed with a length, or null for a bare number. */
export function typedUnit(text: string): LengthUnit | null {
  const t = plainLength(text);
  if (/'|(?:ft|feet|foot)\W*\d/.test(t)) return "ft-in";
  if (/\d\s*(?:ft|feet|foot)$/.test(t)) return "ft";
  const u = t.match(/\d\s*(mm|cm|m|pt|in|inch|inches|")$/)?.[1];
  return !u ? null : u === "mm" || u === "cm" || u === "m" || u === "pt" ? u : "in";
}

/** The value to put back in a length field for editing, without its suffix where the unit is plain. */
export function lengthFieldValue(mm: number, unit: LengthUnit): string {
  return unit === "ft-in" || unit === "in" ? formatLength(mm, unit) : formatLength(mm, unit, { suffix: false });
}

/** True for feet and inches in any form. */
export function isImperial(unit: LengthUnit): boolean {
  return unit === "ft-in" || unit === "ft" || unit === "in";
}

/** A cable run's length for reading: decimal feet with imperial units ("49.2 ft"), else metres as typed ("15 m"). */
export function formatRunLength(lengthM: number, unit: LengthUnit): string {
  return isImperial(unit) ? `${trim((lengthM * 1000) / MM_PER_FT, 1)} ft` : `${lengthM} m`;
}

const IMPERIAL_BAR_MM = [1, 3, 6, 12, 24, 60, 120, 240, 600].map((inch) => inch * 25.4);

/** The scale bar in a unit: the longest round length that fits, in feet and inches for imperial units. */
export function scaleBarIn(scale: number, maxLength: number, unit: LengthUnit, metricSteps: readonly number[]): { mm: number; length: number; label: string } {
  const imperial = unit === "ft-in" || unit === "ft" || unit === "in" || unit === "pt";
  const steps = imperial ? IMPERIAL_BAR_MM : metricSteps;
  const mm = [...steps].reverse().find((l) => l * scale <= maxLength) ?? steps[0]!;
  const label = imperial
    ? mm >= 304.8 ? `${Math.round(mm / 304.8)}'` : `${Math.round(mm / 25.4)}"`
    : unit === "mm" && mm < 1000 ? `${mm} mm` : mm >= 1000 ? `${mm / 1000} m` : `${mm / 10} cm`;
  return { mm, length: mm * scale, label };
}
