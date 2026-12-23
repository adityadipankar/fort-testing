import type { RoomDesign } from "./model";

/**
 * One flowmap can have several linked BOMs (Aditya, 2026-12-22). They all count
 * the same map and follow it; each has its own name, added rows and notes.
 * The first is `design.bom` with `bomExtras` and `bomNotes`; the others are in
 * `design.moreBoms`. Everything that works on "the design's BOM" works on any
 * of them through `bomView`, and `putBomView` writes an edit back.
 */
export interface LinkedBom {
  /** Absent: the flowmap's first BOM. */
  id?: string;
  name: string;
  createdAt: string;
}

/** Every linked BOM, the first one first. */
export function linkedBoms(design: Pick<RoomDesign, "bom" | "moreBoms">): LinkedBom[] {
  return [...(design.bom ? [design.bom] : []), ...(design.moreBoms ?? []).map(({ id, name, createdAt }) => ({ id, name, createdAt }))];
}

/** The design as one of its BOMs sees it. A BOM that's gone has no rows of its own, as a flowmap with no BOM. */
export function bomView(design: RoomDesign, id?: string): RoomDesign {
  if (!id) return design;
  const b = design.moreBoms?.find((x) => x.id === id);
  return { ...design, bom: b ? { name: b.name, createdAt: b.createdAt } : null, bomExtras: b?.extras ?? [], bomNotes: b?.notes ?? [] };
}

/** An edit made on a `bomView`, back on the whole design: the map's changes apply to it, the rows and notes to that BOM. */
export function putBomView(design: RoomDesign, id: string | undefined, view: RoomDesign): RoomDesign {
  if (!id) return view;
  return {
    ...view,
    bom: design.bom,
    bomExtras: design.bomExtras,
    bomNotes: design.bomNotes,
    moreBoms: (design.moreBoms ?? []).map((b) => (b.id === id ? { ...b, name: view.bom?.name ?? b.name, extras: view.bomExtras, notes: view.bomNotes } : b)),
  };
}

/** Adds a linked BOM: the flowmap's first when it has none, else another. `id` is undefined for the first. */
export function addLinkedBom(design: RoomDesign, name: string, newId: string, createdAt = new Date().toISOString()): { design: RoomDesign; id?: string } {
  if (!linkedBoms(design).length) return { design: { ...design, bom: { name, createdAt } } };
  return { design: { ...design, moreBoms: [...(design.moreBoms ?? []), { id: newId, name, createdAt }] }, id: newId };
}

export function renameLinkedBom(design: RoomDesign, id: string | undefined, name: string): RoomDesign {
  if (id) return { ...design, moreBoms: (design.moreBoms ?? []).map((b) => (b.id === id ? { ...b, name } : b)) };
  return design.bom ? { ...design, bom: { ...design.bom, name } } : design;
}

/** Removes one linked BOM with its rows and notes. The others stay; the reminders for the map go with the last. */
export function removeLinkedBom(design: RoomDesign, id?: string): RoomDesign {
  const next: RoomDesign = id ? { ...design, moreBoms: (design.moreBoms ?? []).filter((b) => b.id !== id) } : { ...design, bom: null, bomExtras: [], bomNotes: [] };
  return linkedBoms(next).length ? next : { ...next, bomFlags: [] };
}

/** "Option A BOM", then "Option A BOM 2" and on, skipping names in use. */
export function nextBomName(design: Pick<RoomDesign, "bom" | "moreBoms">, flowmap: string): string {
  const used = new Set(linkedBoms(design).map((b) => b.name));
  const base = `${flowmap} BOM`.slice(0, 190);
  if (!used.has(base)) return base;
  let n = 2;
  while (used.has(`${base} ${n}`)) n++;
  return `${base} ${n}`;
}
