import { and, asc, eq } from "drizzle-orm";
import {
  RoomDesign,
  canTransition,
  emptyDesign,
  type DesignStatus,
  type Product,
  type ProductCategory,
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
  for (const p of list) {
    const row = { id: p.id, sku: p.sku, brand: p.brand, model: p.model, category: p.category, data: p };
    await db
      .insert(products)
      .values(row)
      .onConflictDoUpdate({ target: products.id, set: { ...row, updatedAt: new Date() } });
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
  input: { id: string; name: string; client?: string; site?: string; description?: string },
): Promise<ProjectRow> {
  const [row] = await db.insert(projects).values(input).returning();
  return row!;
}

export async function listProjects(db: Db): Promise<ProjectRow[]> {
  return db.select().from(projects).orderBy(asc(projects.name));
}

export interface ProjectTree extends ProjectRow {
  rooms: (RoomRow & { options: RoomOptionSummary[] })[];
}

/** A project with its rooms and option summaries (without the design documents). */
export async function getProjectTree(db: Db, id: string): Promise<ProjectTree> {
  const [project] = await db.select().from(projects).where(eq(projects.id, id));
  if (!project) throw new NotFoundError(`Project ${id} not found`);
  const roomRows = await db.select().from(rooms).where(eq(rooms.projectId, id)).orderBy(asc(rooms.name));
  const result: ProjectTree = { ...project, rooms: [] };
  for (const room of roomRows) {
    const options = await db
      .select({
        id: roomOptions.id,
        roomId: roomOptions.roomId,
        name: roomOptions.name,
        status: roomOptions.status,
        version: roomOptions.version,
        createdAt: roomOptions.createdAt,
        updatedAt: roomOptions.updatedAt,
      })
      .from(roomOptions)
      .where(eq(roomOptions.roomId, room.id))
      .orderBy(asc(roomOptions.name));
    result.rooms.push({ ...room, options });
  }
  return result;
}

// ------------------------------------------------------------------ rooms

export async function createRoom(
  db: Db,
  input: { id: string; projectId: string; name: string; code?: string; description?: string },
): Promise<RoomRow> {
  const [project] = await db.select({ id: projects.id }).from(projects).where(eq(projects.id, input.projectId));
  if (!project) throw new NotFoundError(`Project ${input.projectId} not found`);
  const [row] = await db.insert(rooms).values(input).returning();
  return row!;
}

export async function createOption(
  db: Db,
  input: { id: string; roomId: string; name: string; design?: RoomDesign; status?: DesignStatus },
): Promise<RoomOptionRow> {
  const [room] = await db.select({ id: rooms.id }).from(rooms).where(eq(rooms.id, input.roomId));
  if (!room) throw new NotFoundError(`Room ${input.roomId} not found`);
  const [row] = await db
    .insert(roomOptions)
    .values({ ...input, design: RoomDesign.parse(input.design ?? emptyDesign()) })
    .returning();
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

export async function setStatus(db: Db, id: string, to: DesignStatus): Promise<RoomOptionRow> {
  const current = await getOption(db, id);
  if (current.status === to) return current;
  if (!canTransition(current.status, to))
    throw new InvalidTransitionError(`Cannot move from ${current.status} to ${to}`);
  const [row] = await db
    .update(roomOptions)
    .set({ status: to, updatedAt: new Date() })
    .where(eq(roomOptions.id, id))
    .returning();
  return row!;
}
