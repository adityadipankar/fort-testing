import type { Revision } from "./model";

/**
 * Revision tables: the list of issues of a drawing (flowmap or sketch, printed
 * on its PDF sheet) or of a proposal (on its contents page). People add a row
 * when a version goes out; the newest row's letter or number is the
 * drawing's current revision.
 */

/** The current revision: the last row's, or null with none. */
export const latestRevision = (revisions: readonly Revision[] | undefined): Revision | null => revisions?.[revisions.length - 1] ?? null;

/**
 * The revision after the last one: A → B, Z → AA, 3 → 4, P2 → P3, R09 → R10.
 * With none yet, "A". Anything else (typed by hand) gets its last number
 * raised, or "A" when it has none.
 */
export function nextRevision(revisions: readonly Revision[] | undefined): string {
  const last = latestRevision(revisions)?.rev.trim();
  if (!last) return "A";
  const num = /^(.*?)(\d+)$/.exec(last);
  if (num) {
    const n = String(Number(num[2]) + 1).padStart(num[2]!.length, "0");
    return `${num[1]}${n}`;
  }
  if (/^[A-Z]+$/.test(last)) {
    const letters = [...last];
    let i = letters.length - 1;
    while (i >= 0 && letters[i] === "Z") letters[i--] = "A";
    if (i < 0) letters.unshift("A");
    else letters[i] = String.fromCharCode(letters[i]!.charCodeAt(0) + 1);
    return letters.join("");
  }
  return "A";
}

/** The rows a revision table shows, newest first, at most `max`. */
export function revisionRows(revisions: readonly Revision[] | undefined, max = 5): Revision[] {
  return [...(revisions ?? [])].reverse().slice(0, max);
}
