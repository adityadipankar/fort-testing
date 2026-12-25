import { LengthUnit, lengthFieldValue, parseLength } from "@signal/core";

/** The unit lengths on a plan were last typed in here: the next room's plan is mostly dimensioned the same way. */
const KEY = "rigg.plan-length-unit";
export function lastLengthUnit(): LengthUnit | undefined {
  try {
    return LengthUnit.safeParse(localStorage.getItem(KEY)).data;
  } catch {
    return undefined;
  }
}
export function rememberLengthUnit(unit: LengthUnit) {
  try {
    localStorage.setItem(KEY, unit);
  } catch {
    // Not remembered, then.
  }
}

/** One number, with or without its unit. */
const ONE_NUMBER = /^\s*(\d+(?:[.,]\d*)*|[.,]\d+)\s*(?:[a-z]+\.?|['"′″])?\s*$/i;
/**
 * A typed length once another unit is picked for it (Aditya, 2026-12-25): the
 * number stays as it was typed and is now in that unit. Feet and inches
 * together are no number in another unit, so those are converted.
 */
export function inUnit(text: string, was: LengthUnit, to: LengthUnit): string {
  const number = ONE_NUMBER.exec(text)?.[1];
  if (number) return number;
  const mm = parseLength(text, was);
  return mm ? lengthFieldValue(mm, to) : text;
}
