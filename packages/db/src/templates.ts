import { and, asc, desc, eq, isNull } from "drizzle-orm";
import { RoomDesign, templateDesign, type RoomTemplateContent } from "@signal/core";
import type { Db } from "./client";
import { NotFoundError, createOption, createRoom, getRoom, type RoomRow } from "./repo";
import { roomOptions, roomTemplates, users } from "./schema";

/**
 * Room templates: a team saves a room's sketch and flowmaps once, then starts
 * new rooms from it in any of its projects. Other teams never see them.
 */
export interface RoomTemplateSummary {
  id: string;
  name: string;
  description: string;
  areaCount: number;
  objectCount: number;
  /** The flowmaps a new room gets, in order. */
  flowmaps: string[];
  createdById: string | null;
  createdByName: string;
  createdAt: Date;
  updatedAt: Date;
}

function summary(row: typeof roomTemplates.$inferSelect, createdByName: string | null): RoomTemplateSummary {
  return {
    id: row.id,
    name: row.name,
    description: row.data.description,
    areaCount: row.data.sketch.areas.length,
    objectCount: row.data.sketch.objects.length,
    flowmaps: row.data.flowmaps.map((f) => f.name),
    createdById: row.createdBy,
    createdByName: createdByName ?? "",
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

/** The team's templates, newest first. */
export async function listRoomTemplates(db: Db, teamId: string): Promise<RoomTemplateSummary[]> {
  const rows = await db
    .select({ t: roomTemplates, by: users.name })
    .from(roomTemplates)
    .leftJoin(users, eq(users.id, roomTemplates.createdBy))
    .where(eq(roomTemplates.teamId, teamId))
    .orderBy(desc(roomTemplates.createdAt));
  return rows.map((r) => summary(r.t, r.by));
}

async function ownTemplate(db: Db, teamId: string, id: string) {
  const [row] = await db.select().from(roomTemplates).where(and(eq(roomTemplates.id, id), eq(roomTemplates.teamId, teamId)));
  if (!row) throw new NotFoundError(`Template ${id} not found`);
  return row;
}

/**
 * Save a room as one of the team's templates: its sketch as it is now and
 * its flowmaps (not those in the Trash), without photos, floor plan or comments.
 */
export async function saveRoomAsTemplate(
  db: Db,
  input: { id: string; teamId: string; roomId: string; name: string; userId?: string },
): Promise<RoomTemplateSummary> {
  const room = await getRoom(db, input.roomId);
  const options = await db
    .select({ name: roomOptions.name, design: roomOptions.design })
    .from(roomOptions)
    .where(and(eq(roomOptions.roomId, room.id), isNull(roomOptions.deletedAt)))
    .orderBy(asc(roomOptions.createdAt));
  const data: RoomTemplateContent = {
    description: room.description,
    sketch: templateDesign(room.survey),
    flowmaps: options.map((o) => ({ name: o.name, design: templateDesign(o.design) })),
  };
  const [row] = await db
    .insert(roomTemplates)
    .values({ id: input.id, teamId: input.teamId, name: input.name.trim() || room.name, data, createdBy: input.userId ?? null })
    .returning();
  const [by] = input.userId ? await db.select({ name: users.name }).from(users).where(eq(users.id, input.userId)) : [];
  return summary(row!, by?.name ?? null);
}

/**
 * A new room in a project from one of the team's templates: a fresh sketch
 * (not submitted yet) and a copy of each flowmap, each starting at the
 * beginning (mapping). Named after the template unless a name is given.
 */
export async function createRoomFromTemplate(
  db: Db,
  input: { templateId: string; teamId: string; projectId: string; name?: string; newId: (prefix: string) => string },
): Promise<RoomRow> {
  const t = await ownTemplate(db, input.teamId, input.templateId);
  const room = await createRoom(db, {
    id: input.newId("rm"),
    projectId: input.projectId,
    name: input.name?.trim() || t.name,
    description: t.data.description,
    survey: RoomDesign.parse(t.data.sketch),
  });
  for (const f of t.data.flowmaps) await createOption(db, { id: input.newId("opt"), roomId: room.id, name: f.name, design: RoomDesign.parse(f.design) });
  return room;
}

export async function renameRoomTemplate(db: Db, teamId: string, id: string, name: string): Promise<RoomTemplateSummary> {
  await ownTemplate(db, teamId, id);
  await db.update(roomTemplates).set({ name, updatedAt: new Date() }).where(and(eq(roomTemplates.id, id), eq(roomTemplates.teamId, teamId)));
  return (await listRoomTemplates(db, teamId)).find((t) => t.id === id)!;
}

/** Delete a template. Rooms already made from it keep everything they got. */
export async function deleteRoomTemplate(db: Db, teamId: string, id: string): Promise<{ createdById: string | null; name: string }> {
  const t = await ownTemplate(db, teamId, id);
  await db.delete(roomTemplates).where(and(eq(roomTemplates.id, id), eq(roomTemplates.teamId, teamId)));
  return { createdById: t.createdBy, name: t.name };
}
