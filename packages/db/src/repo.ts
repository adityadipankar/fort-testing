import { and, asc, eq, inArray, sql } from "drizzle-orm";
import {
  OPTION_TRANSITIONS,
  RoomDesign,
  SURVEY_TRANSITIONS,
  canTransition,
  deriveOptionDesign,
  emptyDesign,
  generateBom,
  type Money,
  type OptionStatus,
  type Product,
  type ProductCategory,
  type ProductLookup,
  type SurveyStatus,
} from "@signal/core";
import type { Db } from "./client";
import { products, projects, roomOptions, rooms } from "./schema";

export type ProjectRow = typeof projects.$inferSelect;
export type RoomRow = typeof rooms.$inferSelect;
export type RoomOptionRow = typeof roomOptions.$inferSelect;
export type RoomOptionSummary = Omit<RoomOptionRow, "design">;

export class NotFoundError extends Error {}
export class ConflictError extends Error {
  constructor(
    message: string,
    readonly currentVersion: number,
  ) {
    super(message);
  }
}
export class InvalidTransitionError extends Error {}

// ---------------------------------------------------------------- catalog

export async function upsertProducts(db: Db, list: readonly Product[]): Promise<void> {
  // Batched so seeding a few hundred products is a handful of queries, not hundreds.
  for (let i = 0; i < list.length; i += 100) {
    const rows = list.slice(i, i + 100).map((p) => ({ id: p.id, sku: p.sku, brand: p.brand, model: p.model, category: p.category, data: p }));
    await db
      .insert(products)
      .values(rows)
      .onConflictDoUpdate({
        target: products.id,
        set: {
          sku: sql`excluded.sku`,
          brand: sql`excluded.brand`,
          model: sql`excluded.model`,
          category: sql`excluded.category`,
          data: sql`excluded.data`,
          updatedAt: new Date(),
        },
      });
  }
}

export async function listProducts(db: Db, filter: { category?: ProductCategory } = {}): Promise<Product[]> {
  const rows = await db
    .select({ data: products.data })
    .from(products)
    .where(filter.category ? eq(products.category, filter.category) : undefined)
    .orderBy(asc(products.brand), asc(products.model));
  return rows.map((r) => r.data);
}

// --------------------------------------------------------------- projects

export async function createProject(
  db: Db,
  input: { id: string; name: string; client?: string; site?: string; description?: string; teamId?: string | null },
): Promise<ProjectRow> {
  const [row] = await db.insert(projects).values(input).returning();
  return row!;
}

/** Projects, optionally only those of one team. */
/**
 * What a project card shows as its picture, like a file's cover in Figma: the
 * most recently edited flowmap, or the latest survey when there is no flowmap.
 */
export type ProjectCover =
  | { kind: "flow"; optionId: string; version: number; roomName: string; roomCode: string; optionName: string; sheet: string }
  | { kind: "survey"; roomId: string; stamp: string; roomName: string; roomCode: string };
export type ProjectSummary = ProjectRow & {
  roomCount: number;
  optionCount: number;
  /** Latest edit to the project, its rooms or its flowmaps. */
  editedAt: Date;
  cover: ProjectCover | null;
};

export async function listProjects(db: Db, teamId?: string): Promise<ProjectSummary[]> {
  const rows = await db
    .select()
    .from(projects)
    .where(teamId ? eq(projects.teamId, teamId) : undefined)
    .orderBy(asc(projects.name));
  if (!rows.length) return [];
  const roomRows = await db
    .select({ id: rooms.id, projectId: rooms.projectId, name: rooms.name, code: rooms.code, updatedAt: rooms.updatedAt })
    .from(rooms)
    .where(inArray(rooms.projectId, rows.map((p) => p.id)));
  const optionRows = roomRows.length
    ? await db
        .select({ id: roomOptions.id, roomId: roomOptions.roomId, name: roomOptions.name, version: roomOptions.version, updatedAt: roomOptions.updatedAt })
        .from(roomOptions)
        .where(inArray(roomOptions.roomId, roomRows.map((r) => r.id)))
        .orderBy(asc(roomOptions.name))
    : [];
  return rows.map((p) => {
    const pRooms = roomRows.filter((r) => r.projectId === p.id);
    let editedAt = p.updatedAt;
    let cover: ProjectCover | null = null;
    let coverAt = 0;
    for (const r of pRooms) {
      if (r.updatedAt > editedAt) editedAt = r.updatedAt;
      optionRows
        .filter((o) => o.roomId === r.id)
        .forEach((o, i) => {
          if (o.updatedAt > editedAt) editedAt = o.updatedAt;
          if (cover && o.updatedAt.getTime() <= coverAt) return; // ties keep the first (by room, then name)
          coverAt = o.updatedAt.getTime();
          cover = { kind: "flow", optionId: o.id, version: o.version, roomName: r.name, roomCode: r.code, optionName: o.name, sheet: `SF-${String(i + 1).padStart(2, "0")}` };
        });
    }
    if (!cover) {
      const latest = [...pRooms].sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime())[0];
      if (latest) cover = { kind: "survey", roomId: latest.id, stamp: latest.updatedAt.toISOString(), roomName: latest.name, roomCode: latest.code };
    }
    return { ...p, roomCount: pRooms.length, optionCount: optionRows.filter((o) => pRooms.some((r) => r.id === o.roomId)).length, editedAt, cover };
  });
}

export type RoomSummary = Omit<RoomRow, "survey"> & {
  areaCount: number;
  objectCount: number;
  options: OptionSummary[];
};
export type OptionSummary = Omit<RoomOptionRow, "design"> & {
  objectCount: number;
  connectionCount: number;
  /** BOM grand total, when a catalog lookup is given and the currency is uniform. */
  grandTotal: Money | null;
};
export interface ProjectTree extends ProjectRow {
  rooms: RoomSummary[];
}

/** A project with its rooms and options, as summaries (no documents). */
export async function getProjectTree(db: Db, id: string, lookup?: ProductLookup): Promise<ProjectTree> {
  const [project] = await db.select().from(projects).where(eq(projects.id, id));
  if (!project) throw new NotFoundError(`Project ${id} not found`);
  const roomRows = await db.select().from(rooms).where(eq(rooms.projectId, id)).orderBy(asc(rooms.name));
  const result: ProjectTree = { ...project, rooms: [] };
  for (const { survey, ...room } of roomRows) {
    const optionRows = await db
      .select()
      .from(roomOptions)
      .where(eq(roomOptions.roomId, room.id))
      .orderBy(asc(roomOptions.name));
    result.rooms.push({
      ...room,
      areaCount: survey.areas.length,
      objectCount: survey.objects.length,
      options: optionRows.map(({ design, ...o }) => ({
        ...o,
        objectCount: design.objects.length,
        connectionCount: design.connections.length,
        grandTotal: lookup ? generateBom(design, lookup).grandTotal : null,
      })),
    });
  }
  return result;
}

// ------------------------------------------------------------------ rooms

export async function createRoom(
  db: Db,
  input: {
    id: string;
    projectId: string;
    name: string;
    code?: string;
    description?: string;
    surveyedBy?: string;
    assignedTo?: string;
    survey?: RoomDesign;
  },
): Promise<RoomRow> {
  const [project] = await db.select({ id: projects.id }).from(projects).where(eq(projects.id, input.projectId));
  if (!project) throw new NotFoundError(`Project ${input.projectId} not found`);
  const [row] = await db
    .insert(rooms)
    .values({ ...input, survey: RoomDesign.parse(input.survey ?? emptyDesign()) })
    .returning();
  return row!;
}

export async function getRoom(db: Db, id: string): Promise<RoomRow> {
  const [row] = await db.select().from(rooms).where(eq(rooms.id, id));
  if (!row) throw new NotFoundError(`Room ${id} not found`);
  return row;
}

/** Rename a room. Leaves the survey and its version alone, so open survey editors don't conflict. */
export async function renameRoom(db: Db, id: string, name: string): Promise<RoomRow> {
  const [row] = await db.update(rooms).set({ name, updatedAt: new Date() }).where(eq(rooms.id, id)).returning();
  if (!row) throw new NotFoundError(`Room ${id} not found`);
  return row;
}

/** Save the room's survey (whole document, optimistic lock on `surveyVersion`). */
export async function saveSurvey(db: Db, id: string, baseVersion: number, survey: RoomDesign): Promise<RoomRow> {
  const parsed = RoomDesign.parse(survey);
  const [row] = await db
    .update(rooms)
    .set({ survey: parsed, surveyVersion: baseVersion + 1, updatedAt: new Date() })
    .where(and(eq(rooms.id, id), eq(rooms.surveyVersion, baseVersion)))
    .returning();
  if (row) return row;
  const current = await getRoom(db, id);
  throw new ConflictError(`Survey for ${id} is at version ${current.surveyVersion}, not ${baseVersion}`, current.surveyVersion);
}

export async function setSurveyStatus(db: Db, id: string, to: SurveyStatus): Promise<RoomRow> {
  const current = await getRoom(db, id);
  if (current.surveyStatus === to) return current;
  if (!canTransition(SURVEY_TRANSITIONS, current.surveyStatus, to))
    throw new InvalidTransitionError(`Cannot move survey from ${current.surveyStatus} to ${to}`);
  const [row] = await db
    .update(rooms)
    .set({ surveyStatus: to, surveySubmittedAt: to === "submitted" ? new Date() : null, updatedAt: new Date() })
    .where(eq(rooms.id, id))
    .returning();
  return row!;
}

// ---------------------------------------------------------------- options

/** Create an option. Its design starts as a copy of the room's survey unless one is given. */
export async function createOption(
  db: Db,
  input: { id: string; roomId: string; name: string; design?: RoomDesign; status?: OptionStatus },
): Promise<RoomOptionRow> {
  const room = await getRoom(db, input.roomId);
  const design = RoomDesign.parse(input.design ?? deriveOptionDesign(room.survey));
  const [row] = await db.insert(roomOptions).values({ ...input, design }).returning();
  return row!;
}

export async function getOption(db: Db, id: string): Promise<RoomOptionRow> {
  const [row] = await db.select().from(roomOptions).where(eq(roomOptions.id, id));
  if (!row) throw new NotFoundError(`Option ${id} not found`);
  return row;
}

/**
 * Save a whole design document. `baseVersion` must equal the stored version
 * (optimistic locking); on success the version goes up by one. A stale
 * client gets a ConflictError with the current version so it can re-sync.
 */
export async function saveDesign(
  db: Db,
  id: string,
  baseVersion: number,
  design: RoomDesign,
): Promise<RoomOptionRow> {
  const parsed = RoomDesign.parse(design);
  const [row] = await db
    .update(roomOptions)
    .set({ design: parsed, version: baseVersion + 1, updatedAt: new Date() })
    .where(and(eq(roomOptions.id, id), eq(roomOptions.version, baseVersion)))
    .returning();
  if (row) return row;
  const current = await getOption(db, id); // throws NotFound
  throw new ConflictError(`Option ${id} is at version ${current.version}, not ${baseVersion}`, current.version);
}

export async function setOptionStatus(db: Db, id: string, to: OptionStatus): Promise<RoomOptionRow> {
  const current = await getOption(db, id);
  if (current.status === to) return current;
  if (!canTransition(OPTION_TRANSITIONS, current.status, to))
    throw new InvalidTransitionError(`Cannot move option from ${current.status} to ${to}`);
  const [row] = await db
    .update(roomOptions)
    .set({ status: to, updatedAt: new Date() })
    .where(eq(roomOptions.id, id))
    .returning();
  return row!;
}

/** Move a project to a team (e.g. claim the legacy demo project). */
export async function setProjectTeam(db: Db, projectId: string, teamId: string): Promise<void> {
  await db.update(projects).set({ teamId, updatedAt: new Date() }).where(eq(projects.id, projectId));
}

/** Set or clear a project's uploaded cover image. Returns the key it replaced, if any. */
export async function setProjectCover(db: Db, id: string, key: string | null): Promise<string | null> {
  const [before] = await db.select({ coverImage: projects.coverImage }).from(projects).where(eq(projects.id, id));
  if (!before) throw new NotFoundError(`Project ${id} not found`);
  await db.update(projects).set({ coverImage: key, updatedAt: new Date() }).where(eq(projects.id, id));
  return before.coverImage;
}
