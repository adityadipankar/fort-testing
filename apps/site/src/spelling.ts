/**
 * The site is written in American English (Aditya, 2026-12-23). The app still says some words the British way,
 * so people who type those in the help center's search should find the same guides.
 */
const BRITISH: readonly [american: string, british: string][] = [
  ["labor", "labour"],
  ["color", "colour"],
  ["favorite", "favourite"],
  ["neighbor", "neighbour"],
  ["center", "centre"],
  ["meter", "metre"],
  ["labeled", "labelled"],
  ["totaled", "totalled"],
  ["canceled", "cancelled"],
  ["canceling", "cancelling"],
  ["license", "licence"],
  ["catalog", "catalogue"],
  ["gray", "grey"],
  ["iz", "is"],
  ["trash can", "bin"],
];

/** Lowercase text followed by the same text in British spelling, for searching in either. */
export function searchable(text: string): string {
  const british = BRITISH.reduce((t, [us, uk]) => t.replaceAll(us, uk), text);
  return british === text ? text : `${text} ${british}`;
}
