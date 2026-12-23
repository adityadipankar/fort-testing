import { defaultLengthUnit, formatLength, isImperial, lengthFieldValue, LENGTH_UNITS, parseLength, type LengthUnit, type RoomDesign } from "@signal/core";

/**
 * The unit a sketch's lengths read in on the phone: the sketch's own choice
 * (shared with the web editor), else feet and inches where the phone's region
 * uses them and metres everywhere else.
 */
export function phoneUnit(design: RoomDesign | null | undefined, locale = Intl.DateTimeFormat().resolvedOptions().locale): LengthUnit {
  return design?.sketch.unit ?? (isImperial(defaultLengthUnit(locale)) ? "ft-in" : "m");
}

/** The units offered on the phone. Points are for print, so only a sketch already using them shows them. */
export function unitOptions(current: LengthUnit): { value: LengthUnit; label: string }[] {
  return LENGTH_UNITS.filter((u) => u.id !== "pt" || current === "pt").map((u) => ({ value: u.id, label: u.label }));
}

/** A length on a measurement chip: no suffix in metric, foot and inch marks in imperial. */
export function chipLength(mm: number, unit: LengthUnit): string {
  return formatLength(mm, unit, { suffix: false });
}

/** An example for a length field, in its unit. */
export function lengthExample(mm: number, unit: LengthUnit): string {
  // A round number of inches in imperial, so the example reads like something on site.
  const value = lengthFieldValue(isImperial(unit) ? Math.round(mm / 25.4) * 25.4 : mm, unit);
  return `e.g. ${value}${unit === "ft-in" ? ` or ${value.replace("'-", " ").replace('"', "")}` : ""}`;
}

/**
 * What a length field holds, in whole millimetres. Left as it was opened, it keeps
 * the stored length exactly (what is shown is rounded). `null`: it can't be read.
 */
export function readLength(text: string, unit: LengthUnit, stored: number | undefined): number | undefined | null {
  const t = text.trim();
  if (t === (stored ? lengthFieldValue(stored, unit) : "")) return stored;
  if (!t) return undefined;
  const mm = parseLength(t, unit);
  return mm === null ? null : Math.round(mm);
}

/** Feet and inches need the ' and " keys; every other unit is a plain number. */
export function lengthKeyboard(unit: LengthUnit): "decimal-pad" | "numbers-and-punctuation" {
  return unit === "ft-in" || unit === "in" ? "numbers-and-punctuation" : "decimal-pad";
}

/** What to tell someone whose length couldn't be read. */
export function lengthHelp(unit: LengthUnit): string {
  return unit === "ft-in" ? `Type feet and inches, like 10'6" or 10 6. Metres work too: 3.2m.` : `Type a number, like ${lengthFieldValue(isImperial(unit) ? 3048 : 3200, unit)}. Other units work with their name, like 10'6" or 3.2m.`;
}
