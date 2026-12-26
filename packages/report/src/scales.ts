import { isImperial, type LengthUnit } from "@signal/core";

/** A scale drawings are made to: `n` millimetres in the room for one on paper, and what a title block calls it. */
export interface SheetScale {
  n: number;
  label: string;
}

/** Largest first. */
const METRIC: SheetScale[] = [5, 10, 20, 25, 50, 100, 200].map((n) => ({ n, label: `1:${n}` }));
const IMPERIAL: SheetScale[] = [
  { n: 8, label: `1 1/2" = 1'-0"` },
  { n: 12, label: `1" = 1'-0"` },
  { n: 16, label: `3/4" = 1'-0"` },
  { n: 24, label: `1/2" = 1'-0"` },
  { n: 32, label: `3/8" = 1'-0"` },
  { n: 48, label: `1/4" = 1'-0"` },
  { n: 96, label: `1/8" = 1'-0"` },
  { n: 192, label: `1/16" = 1'-0"` },
];
/** For one item on its own, which may be drawn larger than a wall ever is. */
const METRIC_LARGE: SheetScale[] = [1, 2].map((n) => ({ n, label: `1:${n}` }));
const IMPERIAL_LARGE: SheetScale[] = [
  { n: 1, label: "Full size" },
  { n: 2, label: `6" = 1'-0"` },
  { n: 4, label: `3" = 1'-0"` },
];

/** The largest standard scale no larger than `most` (millimetres of paper for one in the room). */
export function sheetScale(most: number, unit: LengthUnit, large = false): SheetScale {
  const list = isImperial(unit) ? [...(large ? IMPERIAL_LARGE : []), ...IMPERIAL] : [...(large ? METRIC_LARGE : []), ...METRIC];
  const n = Math.ceil(1 / most / 100) * 100;
  return list.find((x) => 1 / x.n <= most) ?? { n, label: `1:${n}` };
}
