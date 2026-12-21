import { and, asc, eq } from "drizzle-orm";
import { BomSheetDoc } from "@signal/core";
import type { Db } from "./client";
import { NotFoundError } from "./repo";
import { bomSheets, users } from "./schema";

/** An independent BOM as the gallery lists it. */
export interface BomSheetSummary {
  id: string;
  projectId: string;
  name: string;
  /** The flowmap it was unlinked from (and can be linked back to); null when made from scratch. */
  sourceOptionId: string | null;
  /** Rows with something typed in. */
  lineCount: number;
  createdByName: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface BomSheetRow extends BomSheetSummary {
  doc: BomSheetDoc;
}

const row = (r: typeof bomSheets.$inferSelect, by: string | null): BomSheetRow => {
  // Stored docs are parsed again so older ones pick up new defaults.
  const doc = BomSheetDoc.parse(r.doc);
  return {
    id: r.id,
    projectId: r.projectId,
    name: r.name,
    sourceOptionId: r.sourceOptionId,
    lineCount: doc.sections.reduce((n, s) => n + s.items.filter((i) => i.name || i.brand || i.model || i.unitPrice.amount).length, 0),
    createdByName: by ?? "",
    createdAt: r.createdAt,
    updatedAt: r.updatedAt,
    doc,
  };
};

/** A project's BOM sheets, oldest first. */
export async function listBomSheets(db: Db, projectId: string): Promise<BomSheetSummary[]> {
  const rows = await db
    .select({ b: bomSheets, by: users.name })
    .from(bomSheets)
    .leftJoin(users, eq(users.id, bomSheets.createdBy))
    .where(eq(bomSheets.projectId, projectId))
    .orderBy(asc(bomSheets.createdAt));
  return rows.map((r) => {
    const { doc: _doc, ...s } = row(r.b, r.by);
    return s;
  });
}

export async function getBomSheet(db: Db, id: string): Promise<BomSheetRow> {
  const [r] = await db.select({ b: bomSheets, by: users.name }).from(bomSheets).leftJoin(users, eq(users.id, bomSheets.createdBy)).where(eq(bomSheets.id, id));
  if (!r) throw new NotFoundError(`BOM ${id} not found`);
  return row(r.b, r.by);
}

/** The project a BOM sheet belongs to, for access checks; null when there's no such sheet. */
export async function projectOfBomSheet(db: Db, id: string): Promise<string | null> {
  const [r] = await db.select({ projectId: bomSheets.projectId }).from(bomSheets).where(eq(bomSheets.id, id));
  return r?.projectId ?? null;
}

export async function createBomSheet(
  db: Db,
  input: { id: string; projectId: string; name: string; doc: BomSheetDoc; sourceOptionId?: string | null; userId?: string },
): Promise<BomSheetRow> {
  await db.insert(bomSheets).values({
    id: input.id,
    projectId: input.projectId,
    name: input.name,
    doc: input.doc,
    sourceOptionId: input.sourceOptionId ?? null,
    createdBy: input.userId ?? null,
  });
  return getBomSheet(db, input.id);
}

export async function updateBomSheet(db: Db, id: string, patch: { name?: string; doc?: BomSheetDoc }): Promise<BomSheetRow> {
  const set: Partial<typeof bomSheets.$inferInsert> = { updatedAt: new Date() };
  if (patch.name !== undefined) set.name = patch.name;
  if (patch.doc !== undefined) set.doc = patch.doc;
  const done = await db.update(bomSheets).set(set).where(eq(bomSheets.id, id)).returning({ id: bomSheets.id });
  if (!done.length) throw new NotFoundError(`BOM ${id} not found`);
  return getBomSheet(db, id);
}

export async function deleteBomSheet(db: Db, projectId: string, id: string): Promise<BomSheetRow> {
  const before = await getBomSheet(db, id);
  await db.delete(bomSheets).where(and(eq(bomSheets.id, id), eq(bomSheets.projectId, projectId)));
  return before;
}
