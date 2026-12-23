/** Equal columns across `avail` points: as many as fit with none narrower than `min`, and never fewer than one. */
export function columnsIn(avail: number, min: number, gap: number): { columns: number; width: number } {
  const columns = Math.max(1, Math.floor((avail + gap) / (min + gap)));
  return { columns, width: Math.floor((avail - gap * (columns - 1)) / columns) };
}
