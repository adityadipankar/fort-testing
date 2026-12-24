import { LengthUnit } from "@signal/core";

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
