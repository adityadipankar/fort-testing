import { randomUUID } from "node:crypto";
import { and, desc, eq } from "drizzle-orm";
import { keepLockedIds, type RoomDesign } from "@signal/core";
import type { Db } from "./client";
import { copyLibraryUpdates } from "./libraryUpdates";
import { ConflictError, NotFoundError, getOption, sameJson, saveDesign, type RoomOptionRow } from "./repo";
import { flowmapVersions, roomOptions, type FlowmapVersionReason } from "./schema";

/**
 * A flowmap's version history, modelled on Figma's. A version is kept by
 * itself every AUTO_VERSION_MS while people work, and when they come back to a
 * flowmap after a break (so how the last session left it is there to go back
 * to); when someone saves one by name; when the flowmap is sent to the client;
 * and just before an older version is restored, so nothing is ever lost.
 */
export const AUTO_VERSION_MS = 30 * 60 * 1000;

export type FlowmapVersionRow = typeof flowmapVersions.$inferSelect;
export type FlowmapVersionInfo = Omit<FlowmapVersionRow, "design">;

const INFO = {
  id: flowmapVersions.id,
  optionId: flowmapVersions.optionId,
  version: flowmapVersions.version,
  name: flowmapVersions.name,
  description: flowmapVersions.description,
  reason: flowmapVersions.reason,
  basedOnRev: flowmapVersions.basedOnRev,
  editedBy: flowmapVersions.editedBy,
  at: flowmapVersions.at,
  createdAt: flowmapVersions.createdAt,
} as const;

/** When the flowmap's design was last changed. */
const editedAt = (o: RoomOptionRow) => o.editedAt ?? o.updatedAt;

async function latest(db: Db, optionId: string): Promise<FlowmapVersionInfo | null> {
  const [row] = await db.select(INFO).from(flowmapVersions).where(eq(flowmapVersions.optionId, optionId)).orderBy(desc(flowmapVersions.at), desc(flowmapVersions.createdAt)).limit(1);
  return row ?? null;
}

/** A flowmap's versions, newest first, without their designs. */
export async function listFlowmapVersions(db: Db, optionId: string): Promise<FlowmapVersionInfo[]> {
  return db.select(INFO).from(flowmapVersions).where(eq(flowmapVersions.optionId, optionId)).orderBy(desc(flowmapVersions.at), desc(flowmapVersions.createdAt));
}

export async function getFlowmapVersion(db: Db, optionId: string, id: string): Promise<FlowmapVersionRow> {
  const [row] = await db.select().from(flowmapVersions).where(and(eq(flowmapVersions.optionId, optionId), eq(flowmapVersions.id, id)));
  if (!row) throw new NotFoundError("That version doesn't exist.");
  return row;
}

/**
 * Keep the flowmap as `option` has it. When that very save is kept already,
 * nothing is copied again: an unnamed copy takes the name given here, and
 * without a name the copy there is stands.
 */
export async function keepFlowmapVersion(db: Db, option: RoomOptionRow, reason: FlowmapVersionReason, label: { name?: string; description?: string } = {}): Promise<FlowmapVersionInfo> {
  const name = label.name ?? "";
  const description = label.description ?? "";
  const last = await latest(db, option.id);
  if (last?.version === option.version && (!name || !last.name)) {
    if (!name && reason !== "sent") return last;
    const [row] = await db
      .update(flowmapVersions)
      .set(name ? { name, description } : { reason })
      .where(eq(flowmapVersions.id, last.id))
      .returning(INFO);
    return row!;
  }
  const [row] = await db
    .insert(flowmapVersions)
    .values({
      id: `ver_${randomUUID().replace(/-/g, "").slice(0, 16)}`,
      optionId: option.id,
      version: option.version,
      name,
      description,
      reason,
      design: { ...option.design, comments: [] },
      basedOnRev: option.basedOnRev,
      editedBy: option.editedBy,
      at: editedAt(option),
      createdAt: new Date(),
    })
    .returning(INFO);
  return row!;
}

/**
 * Called with the flowmap as it was before a save that just went through:
 * keeps it when work resumed after a break, or when the last version kept is
 * AUTO_VERSION_MS old. The first save of a flowmap that has no versions yet
 * keeps how it was, so there is always something to go back to.
 */
export async function autoKeepFlowmapVersion(db: Db, before: RoomOptionRow, now = new Date()): Promise<FlowmapVersionInfo | null> {
  const last = await latest(db, before.id);
  if (last?.version === before.version) return null;
  const idle = now.getTime() - editedAt(before).getTime() >= AUTO_VERSION_MS;
  if (last && !idle && now.getTime() - last.createdAt.getTime() < AUTO_VERSION_MS) return null;
  // Only comments changed since the last one: the design is there already.
  if (last && sameJson((await getFlowmapVersion(db, before.id, last.id)).design, { ...before.design, comments: [] })) return null;
  return keepFlowmapVersion(db, before, "auto");
}

/** Name a version, change its name or description, or clear both (it stays in the history as an unnamed one). */
export async function labelFlowmapVersion(db: Db, optionId: string, id: string, label: { name: string; description: string }): Promise<FlowmapVersionInfo> {
  const [row] = await db
    .update(flowmapVersions)
    .set(label)
    .where(and(eq(flowmapVersions.optionId, optionId), eq(flowmapVersions.id, id)))
    .returning(INFO);
  if (!row) throw new NotFoundError("That version doesn't exist.");
  return row;
}

/**
 * An older design brought back into the flowmap as it is now. What belongs to
 * the flowmap rather than to a moment of it stays: comments, the revision
 * table, issued (locked) IDs, and the BOM file's name, typed lines, notes and warnings.
 */
export function restoredDesign(now: RoomDesign, then: RoomDesign): RoomDesign {
  return keepLockedIds(now, {
    ...then,
    comments: now.comments,
    revisions: now.revisions,
    idLock: now.idLock,
    bom: now.bom,
    bomExtras: now.bomExtras,
    bomFlags: now.bomFlags,
    bomNotes: now.bomNotes,
    moreBoms: now.moreBoms,
  });
}

/**
 * Put the flowmap back to an older version, as a new save on top: the way it
 * is now is kept as a version first, and teammates' editors merge the change.
 */
export async function restoreFlowmapVersion(db: Db, optionId: string, id: string, by = ""): Promise<{ option: RoomOptionRow; version: FlowmapVersionRow }> {
  const version = await getFlowmapVersion(db, optionId, id);
  for (let tries = 3; ; tries--) {
    const current = await getOption(db, optionId);
    if (current.status === "approved") throw new ConflictError("This flowmap is approved. Reopen it before restoring a version.", current.version);
    await keepFlowmapVersion(db, current, "before_restore");
    try {
      await saveDesign(db, optionId, current.version, restoredDesign(current.design, version.design), by);
      // The sketch it was drawn from then, so "the sketch has changed" is right again.
      const [option] = await db.update(roomOptions).set({ basedOnRev: version.basedOnRev }).where(eq(roomOptions.id, optionId)).returning();
      return { option: option!, version };
    } catch (e) {
      // Someone saved in between: keep theirs too, and try again on top of it.
      if (!(e instanceof ConflictError) || tries <= 1) throw e;
    }
  }
}

/** A new flowmap in the same room, started from a version. */
export async function copyFlowmapVersion(db: Db, optionId: string, id: string, newId: string, name?: string, by = ""): Promise<RoomOptionRow> {
  const version = await getFlowmapVersion(db, optionId, id);
  const option = await getOption(db, optionId);
  const [row] = await db
    .insert(roomOptions)
    .values({ id: newId, roomId: option.roomId, name: name || `${option.name} (${version.name || "copy"})`, design: version.design, basedOnRev: version.basedOnRev, editedAt: new Date(), editedBy: by })
    .returning();
  await copyLibraryUpdates(db, optionId, newId);
  return row!;
}
