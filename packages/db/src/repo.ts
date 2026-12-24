import { and, asc, eq, inArray, isNull, sql } from "drizzle-orm";
import {
  OPTION_TRANSITIONS,
  RoomDesign,
  SURVEY_TRANSITIONS,
  canTransition,
  deriveOptionDesign,
  emptyDesign,
  generateBom,
  keepNewerSketchFields,
  nextRoomCode,
  nextSketchName,
  resolvePricing,
  type Pricing,
  type Money,
  type OptionStatus,
  type Product,
  type ProductCategory,
  type ProductLookup,
  type SurveyStatus,
  type RoomType,
  bomView,
} from "@signal/core";
import type { Db } from "./client";
import { bomSheets, drawingPackages, products, projects, proposals, roomOptions, rooms, sketchRevisions, teams } from "./schema";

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
  input: { id: string; name: string; client?: string; site?: string; description?: string; teamId?: string | null; ownerId?: string | null },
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
  | { kind: "flow"; optionId: string; version: number; roomName: string; roomCode: string; optionName: string }
  | { kind: "survey"; roomId: string; stamp: string; roomName: string; roomCode: string };
export type ProjectSummary = ProjectRow & {
  roomCount: number;
  optionCount: number;
  /** Latest edit to the project, its rooms or its flowmaps. */
  editedAt: Date;
  cover: ProjectCover | null;
};

export async function listProjects(db: Db, teamId?: string, allowed?: ReadonlySet<string>): Promise<ProjectSummary[]> {
  const rows = (
    await db
      .select()
      .from(projects)
      .where(and(teamId ? eq(projects.teamId, teamId) : undefined, isNull(projects.deletedAt)))
      .orderBy(asc(projects.name))
  ).filter((p) => !allowed || allowed.has(p.id));
  if (!rows.length) return [];
  const roomRows = await db
    .select({ id: rooms.id, projectId: rooms.projectId, name: rooms.name, code: rooms.code, updatedAt: rooms.updatedAt })
    .from(rooms)
    .where(and(inArray(rooms.projectId, rows.map((p) => p.id)), isNull(rooms.deletedAt)));
  const optionRows = roomRows.length
    ? await db
        .select({ id: roomOptions.id, roomId: roomOptions.roomId, name: roomOptions.name, version: roomOptions.version, updatedAt: roomOptions.updatedAt })
        .from(roomOptions)
        .where(and(inArray(roomOptions.roomId, roomRows.map((r) => r.id)), isNull(roomOptions.deletedAt)))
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
        .forEach((o) => {
          if (o.updatedAt > editedAt) editedAt = o.updatedAt;
          if (cover && o.updatedAt.getTime() <= coverAt) return; // ties keep the first (by room, then name)
          coverAt = o.updatedAt.getTime();
          cover = { kind: "flow", optionId: o.id, version: o.version, roomName: r.name, roomCode: r.code, optionName: o.name };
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
  /** Its linked BOM's name; null until one is created. */
  bomName: string | null;
  /** Its other linked BOMs, each priced like grandTotal. */
  moreBoms: { id: string; name: string; grandTotal: Money | null }[];
};
export interface ProjectTree extends ProjectRow {
  rooms: RoomSummary[];
  /** The currency and taxes its BOMs use: the project's choice filled in from its team's. */
  resolvedPricing: Pricing;
}

export async function getProjectRow(db: Db, id: string): Promise<ProjectRow> {
  const [row] = await db.select().from(projects).where(eq(projects.id, id));
  if (!row) throw new NotFoundError(`Project ${id} not found`);
  return row;
}

/** A project's BOM currency and taxes: its own choice, filled in from its team's settings. */
export async function projectPricing(db: Db, projectId: string): Promise<Pricing> {
  const [row] = await db
    .select({ pricing: projects.pricing, team: teams.settings })
    .from(projects)
    .leftJoin(teams, eq(teams.id, projects.teamId))
    .where(eq(projects.id, projectId));
  return resolvePricing(row?.team ?? undefined, row?.pricing);
}

/** A project with its rooms and options, as summaries (no documents). */
export async function getProjectTree(db: Db, id: string, lookup?: ProductLookup): Promise<ProjectTree> {
  const [project] = await db.select().from(projects).where(eq(projects.id, id));
  if (!project) throw new NotFoundError(`Project ${id} not found`);
  if (project.deletedAt) throw new NotFoundError("This project is in Recently Deleted. Restore it from there to open it.");
  const roomRows = await db
    .select()
    .from(rooms)
    .where(and(eq(rooms.projectId, id), isNull(rooms.deletedAt)))
    .orderBy(asc(rooms.name));
  const pricing = await projectPricing(db, id);
  const result: ProjectTree = { ...project, rooms: [], resolvedPricing: pricing };
  for (const { survey, ...room } of roomRows) {
    const optionRows = await db
      .select()
      .from(roomOptions)
      .where(and(eq(roomOptions.roomId, room.id), isNull(roomOptions.deletedAt)))
      .orderBy(asc(roomOptions.name));
    result.rooms.push({
      ...room,
      areaCount: survey.areas.length,
      objectCount: survey.objects.length,
      options: optionRows.map(({ design, ...o }) => ({
        ...o,
        objectCount: design.objects.length,
        connectionCount: design.connections.length,
        grandTotal: lookup ? generateBom(design, lookup, pricing).grandTotal : null,
        bomName: design.bom?.name ?? null,
        moreBoms: (design.moreBoms ?? []).map((b) => ({ id: b.id, name: b.name, grandTotal: lookup ? generateBom(bomView(design, b.id), lookup, pricing).grandTotal : null })),
      })),
    });
  }
  return result;
}

/**
 * A short fingerprint of everything a project shows (its rooms, sketches,
 * flowmaps, BOMs, proposals and drawing packages): it changes whenever any of them is saved,
 * added or deleted. Open RiggStudio tabs poll it to offer "New updates · Sync"
 * when someone else (the phone on site, a teammate) has changed the project.
 */
export async function projectStamp(db: Db, id: string): Promise<string> {
  const res = await db.execute(sql`
    select
      (select updated_at from ${projects} where id = ${id})::text as p,
      (select coalesce(max(updated_at)::text, '') || '/' || count(*) from ${rooms} where project_id = ${id} and deleted_at is null) as r,
      (select coalesce(max(o.updated_at)::text, '') || '/' || count(*) from ${roomOptions} o join ${rooms} r on r.id = o.room_id
        where r.project_id = ${id} and r.deleted_at is null and o.deleted_at is null) as o,
      (select coalesce(max(updated_at)::text, '') || '/' || count(*) from ${bomSheets} where project_id = ${id}) as b,
      (select coalesce(max(updated_at)::text, '') || '/' || count(*) from ${proposals} where project_id = ${id}) as q,
      (select coalesce(max(updated_at)::text, '') || '/' || count(*) from ${drawingPackages} where project_id = ${id}) as d`);
  const rows = ((res as { rows?: unknown[] }).rows ?? (res as unknown as unknown[])) as { p: string | null; r: string; o: string; b: string; q: string; d: string }[];
  const row = rows[0];
  if (!row?.p) throw new NotFoundError(`Project ${id} not found`);
  return [row.p, row.r, row.o, row.b, row.q, row.d].join("|");
}

// ------------------------------------------------------------------ rooms

/** The sketch's saved version, without the sketch itself (open tabs poll it). */
export async function roomVersion(db: Db, id: string): Promise<number> {
  const [row] = await db.select({ v: rooms.surveyVersion, deletedAt: rooms.deletedAt }).from(rooms).where(eq(rooms.id, id));
  if (!row || row.deletedAt) throw new NotFoundError(`Room ${id} not found`);
  return row.v;
}

export async function createRoom(
  db: Db,
  input: {
    id: string;
    projectId: string;
    name: string;
    code?: string;
    type?: RoomType;
    description?: string;
    surveyedBy?: string;
    assignedTo?: string;
    survey?: RoomDesign;
  },
): Promise<RoomRow> {
  const [project] = await db.select({ id: projects.id, name: projects.name }).from(projects).where(eq(projects.id, input.projectId));
  if (!project) throw new NotFoundError(`Project ${input.projectId} not found`);
  const taken = await db.select({ sketchName: rooms.sketchName, code: rooms.code }).from(rooms).where(eq(rooms.projectId, input.projectId));
  const sketchName = nextSketchName(project.name, taken.map((r) => r.sketchName));
  // No code given (web, templates, onboarding): default it from the name, "Boardroom" → "BO-01". An empty string stays empty.
  const code = input.code ?? nextRoomCode(input.name, taken.map((r) => r.code));
  const [row] = await db
    .insert(rooms)
    .values({ ...input, code, sketchName, survey: RoomDesign.parse(input.survey ?? emptyDesign()) })
    .returning();
  return row!;
}

// Sketch names come from core, so the phone can show the name a new sketch will get.
export { nextRoomCode, nextSketchName, projectInitials } from "@signal/core";

export async function getRoom(db: Db, id: string): Promise<RoomRow> {
  const [row] = await db.select().from(rooms).where(eq(rooms.id, id));
  if (!row) throw new NotFoundError(`Room ${id} not found`);
  return row;
}

/** Rename a room or its sketch, or set its type. Leaves the survey and its version alone, so open survey editors don't conflict. */
export async function renameRoom(db: Db, id: string, names: { name?: string; sketchName?: string; type?: RoomType }): Promise<RoomRow> {
  const [row] = await db.update(rooms).set({ ...names, updatedAt: new Date() }).where(eq(rooms.id, id)).returning();
  if (!row) throw new NotFoundError(`Room ${id} not found`);
  return row;
}

/** Equal as JSON, whatever order the keys are in (Postgres stores jsonb keys in its own order). */
export function sameJson(a: unknown, b: unknown): boolean {
  const canon = (v: unknown): unknown =>
    Array.isArray(v) ? v.map(canon) : v && typeof v === "object" ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, canon((v as Record<string, unknown>)[k])])) : v;
  return JSON.stringify(canon(a)) === JSON.stringify(canon(b));
}

/**
 * Save the room's survey (whole document, optimistic lock on `surveyVersion`).
 * Versions already kept stay as they were. (For older Rigg Survey builds that
 * still submit, changing a "submitted" sketch puts its status back.)
 */
export async function saveSurvey(db: Db, id: string, baseVersion: number, survey: RoomDesign): Promise<RoomRow> {
  const current = await getRoom(db, id);
  // An older app build leaves out the floor plan and coverage; keep the saved ones.
  const parsed = keepNewerSketchFields(RoomDesign.parse(current.survey), RoomDesign.parse(survey));
  const reopen = current.surveyStatus === "submitted" && !sameJson(current.survey, parsed);
  const [row] = await db
    .update(rooms)
    .set({ survey: parsed, surveyVersion: baseVersion + 1, updatedAt: new Date(), ...(reopen ? { surveyStatus: "surveying" as const, surveySubmittedAt: null } : {}) })
    .where(and(eq(rooms.id, id), eq(rooms.surveyVersion, baseVersion)))
    .returning();
  if (row) return row;
  const latest = await getRoom(db, id);
  throw new ConflictError(`Survey for ${id} is at version ${latest.surveyVersion}, not ${baseVersion}`, latest.surveyVersion);
}

/**
 * Keep the sketch as it is now as the next version (v1, v2…), unless it is
 * unchanged since the last one. There is no submitting: versions are made
 * when a flowmap is started from the sketch (or reviewed against it), so a
 * flowmap always points at the exact sketch it was drawn from.
 */
export async function snapshotSketch(db: Db, id: string, by = ""): Promise<{ room: RoomRow; rev: number; created: boolean }> {
  const current = await getRoom(db, id);
  const last = current.sketchRev ? await getSketchRevision(db, id, current.sketchRev) : null;
  if (last && sameJson(last.survey, current.survey)) return { room: current, rev: last.rev, created: false };
  const rev = current.sketchRev + 1;
  await db.insert(sketchRevisions).values({ roomId: id, rev, survey: current.survey, submittedBy: by || current.surveyedBy });
  const [row] = await db.update(rooms).set({ sketchRev: rev }).where(eq(rooms.id, id)).returning();
  return { room: row!, rev, created: true };
}

/**
 * Older Rigg Survey builds still "submit" a sketch. Submitting is gone: the
 * status is kept for them, and a submit keeps the sketch as a version.
 */
export async function setSurveyStatus(db: Db, id: string, to: SurveyStatus, by = ""): Promise<RoomRow & { versionCreated?: boolean }> {
  const current = await getRoom(db, id);
  if (current.surveyStatus === to) return current;
  if (!canTransition(SURVEY_TRANSITIONS, current.surveyStatus, to))
    throw new InvalidTransitionError(`Cannot move survey from ${current.surveyStatus} to ${to}`);
  const snap = to === "submitted" ? await snapshotSketch(db, id, by) : null;
  const [row] = await db
    .update(rooms)
    .set({ surveyStatus: to, surveySubmittedAt: to === "submitted" ? new Date() : null, updatedAt: new Date() })
    .where(eq(rooms.id, id))
    .returning();
  return { ...row!, versionCreated: !!snap?.created };
}

export type SketchRevisionRow = typeof sketchRevisions.$inferSelect;

/** One submitted version of a room's sketch, or null if there is no such version. */
export async function getSketchRevision(db: Db, roomId: string, rev: number): Promise<SketchRevisionRow | null> {
  const [row] = await db
    .select()
    .from(sketchRevisions)
    .where(and(eq(sketchRevisions.roomId, roomId), eq(sketchRevisions.rev, rev)));
  return row ?? null;
}

// ---------------------------------------------------------------- options

/**
 * Create an option from the room's sketch as it is now. That sketch is kept
 * as a version first (unless it is unchanged since the last one), so the
 * flowmap records exactly which sketch version it was made from.
 */
export async function createOption(
  db: Db,
  input: { id: string; roomId: string; name: string; design?: RoomDesign; status?: OptionStatus },
  by = "",
): Promise<RoomOptionRow & { versionCreated: boolean }> {
  const snap = await snapshotSketch(db, input.roomId, by);
  const design = RoomDesign.parse(input.design ?? deriveOptionDesign(snap.room.survey));
  const [row] = await db
    .insert(roomOptions)
    .values({ ...input, design, basedOnRev: snap.rev })
    .returning();
  return { ...row!, versionCreated: snap.created };
}

/**
 * The engineer has reviewed the sketch: the flowmap now counts as based on
 * that version (by default the sketch as it is now, kept as a version). Its
 * design is unchanged.
 */
export async function markOptionReviewed(db: Db, id: string, rev?: number, by = ""): Promise<RoomOptionRow & { versionCreated: boolean }> {
  const option = await getOption(db, id);
  let created = false;
  if (rev === undefined) {
    const snap = await snapshotSketch(db, option.roomId, by);
    rev = snap.rev;
    created = snap.created;
  } else if (!(await getSketchRevision(db, option.roomId, rev))) throw new NotFoundError(`Sketch v${rev} not found`);
  const [row] = await db.update(roomOptions).set({ basedOnRev: rev }).where(eq(roomOptions.id, id)).returning();
  return { ...row!, versionCreated: created };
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
  by = "",
): Promise<RoomOptionRow> {
  const parsed = RoomDesign.parse(design);
  const now = new Date();
  const [row] = await db
    .update(roomOptions)
    .set({ design: parsed, version: baseVersion + 1, updatedAt: now, editedAt: now, editedBy: by })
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
