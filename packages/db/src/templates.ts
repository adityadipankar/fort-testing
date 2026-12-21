import { and, asc, desc, eq, isNull } from "drizzle-orm";
import { RoomDesign, deriveOptionDesign, isStarterTemplateId, starterTemplateContent, surveyOnly, templateDesign, toRoomType, type RoomTemplateContent } from "@signal/core";
import type { Db } from "./client";
import { NotFoundError, createOption, createProject, createRoom, getRoom, saveSurvey, type RoomRow } from "./repo";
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
    type: room.type,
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
 * What a template gives a new room, with fresh ids: a built-in starter
 * ("starter:<id>", see starterTemplates.ts) or one of the team's own.
 */
async function templateContent(db: Db, teamId: string, templateId: string, newId: (prefix: string) => string): Promise<RoomTemplateContent & { name: string }> {
  if (isStarterTemplateId(templateId)) {
    const starter = starterTemplateContent(templateId, newId);
    if (!starter) throw new NotFoundError(`Template ${templateId} not found`);
    return starter;
  }
  const t = await ownTemplate(db, teamId, templateId);
  return { ...t.data, name: t.name };
}

/** True while a room's sketch has nothing drawn or placed on it. */
const blankSketch = (d: RoomDesign) => !d.areas.length && !d.objects.length && !d.sketch.shapes.length;

/**
 * A new room in a project from a template (built-in or the team's): a fresh
 * sketch and a copy of each flowmap, each starting at the beginning
 * (mapping). Named after the template unless a name is given.
 */
export async function createRoomFromTemplate(
  db: Db,
  input: { templateId: string; teamId: string; projectId: string; name?: string; newId: (prefix: string) => string },
): Promise<RoomRow & { optionIds: string[] }> {
  const t = await templateContent(db, input.teamId, input.templateId, input.newId);
  const room = await createRoom(db, {
    id: input.newId("rm"),
    projectId: input.projectId,
    name: input.name?.trim() || t.name,
    type: toRoomType(t.type),
    description: t.description,
    survey: RoomDesign.parse(t.sketch),
  });
  const optionIds: string[] = [];
  for (const f of t.flowmaps) optionIds.push((await createOption(db, { id: input.newId("opt"), roomId: room.id, name: f.name, design: RoomDesign.parse(f.design) })).id);
  return { ...room, optionIds };
}

/**
 * A new flowmap in a room, started from a template instead of the room's
 * sketch: a built-in starter's design, or the first flowmap of one of the
 * team's templates (its sketch when it has none). When the room's sketch is
 * still blank it gets the template's sketch too, so the two match.
 */
export async function createOptionFromTemplate(
  db: Db,
  input: { templateId: string; teamId: string; roomId: string; name: string; newId: (prefix: string) => string; by?: string },
) {
  const t = await templateContent(db, input.teamId, input.templateId, input.newId);
  const design = t.flowmaps[0]?.design ?? deriveOptionDesign(RoomDesign.parse(t.sketch), input.newId);
  const room = await getRoom(db, input.roomId);
  if (blankSketch(room.survey)) await saveSurvey(db, room.id, room.surveyVersion, surveyOnly(RoomDesign.parse(design)));
  return createOption(db, { id: input.newId("opt"), roomId: room.id, name: input.name, design: RoomDesign.parse(design) }, input.by);
}

/** A new project holding one room made from a template, for starting from the dashboard. */
export async function createProjectFromTemplate(
  db: Db,
  input: { templateId: string; teamId: string; ownerId: string; name?: string; newId: (prefix: string) => string },
): Promise<{ projectId: string; roomId: string; optionId: string | null }> {
  const t = await templateContent(db, input.teamId, input.templateId, input.newId);
  const project = await createProject(db, { id: input.newId("prj"), teamId: input.teamId, ownerId: input.ownerId, name: input.name?.trim() || t.name });
  const room = await createRoomFromTemplate(db, { templateId: input.templateId, teamId: input.teamId, projectId: project.id, name: t.name, newId: input.newId });
  return { projectId: project.id, roomId: room.id, optionId: room.optionIds[0] ?? null };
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
