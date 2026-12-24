import { and, asc, desc, eq, inArray, isNotNull, isNull, lt, or } from "drizzle-orm";
import type { Db } from "./client";
import { PackageDoc, type ProjectPricing, ProposalDoc, remapPackageDoc, remapProposalDoc } from "@signal/core";
import { copyLibraryUpdates } from "./libraryUpdates";
import { NotFoundError, nextSketchName, type ProjectRow, type RoomOptionRow, type RoomRow } from "./repo";
import { bomSheets, drawingPackages, projects, proposals, roomOptions, rooms, sketchRevisions, userItems } from "./schema";

/**
 * The Trash: projects, sketches (with their room) and flowmaps someone moved
 * there. Nothing is lost until it has sat in the Trash for TRASH_DAYS days;
 * until then a restore puts it back exactly as it was.
 */
export const TRASH_DAYS = 30;
const DAY = 24 * 60 * 60 * 1000;

/** What the menus act on: a project, a room (its sketch goes with it; "survey" by room id) or a flowmap. */
export type ItemKind = "project" | "survey" | "option";

export type TrashItem = {
  kind: ItemKind;
  id: string;
  name: string;
  projectId: string;
  projectName: string;
  roomName: string | null;
  /** For a sketch: how many flowmaps went with its room. */
  flowmapCount: number;
  deletedAt: Date;
  /** When it will be deleted for good. */
  purgeAt: Date;
};

const table = { project: projects, survey: rooms, option: roomOptions } as const;

async function exists(db: Db, kind: ItemKind, id: string): Promise<void> {
  const t = table[kind];
  const [row] = await db.select({ id: t.id }).from(t).where(eq(t.id, id));
  if (!row) throw new NotFoundError(`${kind} ${id} not found`);
}

/** Move a project, a sketch (its whole room) or a flowmap to the Trash. */
export async function moveToTrash(db: Db, kind: ItemKind, id: string, at = new Date()): Promise<void> {
  await exists(db, kind, id);
  const t = table[kind];
  await db.update(t).set({ deletedAt: at }).where(eq(t.id, id));
}

/** Take it back out of the Trash. */
export async function restoreFromTrash(db: Db, kind: ItemKind, id: string): Promise<void> {
  await exists(db, kind, id);
  const t = table[kind];
  await db.update(t).set({ deletedAt: null }).where(eq(t.id, id));
}

/**
 * A team's Trash, newest first. Something inside a trashed project or room is
 * not listed on its own: it comes back when its parent is restored.
 */
export async function listTrash(db: Db, teamId: string): Promise<TrashItem[]> {
  const purgeAt = (d: Date) => new Date(d.getTime() + TRASH_DAYS * DAY);
  const items: TrashItem[] = [];

  const ps = await db
    .select()
    .from(projects)
    .where(and(eq(projects.teamId, teamId), isNotNull(projects.deletedAt)));
  for (const p of ps) items.push({ kind: "project", id: p.id, name: p.name, projectId: p.id, projectName: p.name, roomName: null, flowmapCount: 0, deletedAt: p.deletedAt!, purgeAt: purgeAt(p.deletedAt!) });

  const rs = await db
    .select({ r: rooms, p: { id: projects.id, name: projects.name } })
    .from(rooms)
    .innerJoin(projects, eq(projects.id, rooms.projectId))
    .where(and(eq(projects.teamId, teamId), isNull(projects.deletedAt), isNotNull(rooms.deletedAt)));
  const counts = rs.length
    ? await db
        .select({ roomId: roomOptions.roomId })
        .from(roomOptions)
        .where(and(inArray(roomOptions.roomId, rs.map((x) => x.r.id)), isNull(roomOptions.deletedAt)))
    : [];
  for (const { r, p } of rs)
    items.push({
      kind: "survey",
      id: r.id,
      name: r.name,
      projectId: p.id,
      projectName: p.name,
      roomName: r.name,
      flowmapCount: counts.filter((c) => c.roomId === r.id).length,
      deletedAt: r.deletedAt!,
      purgeAt: purgeAt(r.deletedAt!),
    });

  const os = await db
    .select({ o: { id: roomOptions.id, name: roomOptions.name, deletedAt: roomOptions.deletedAt }, r: { name: rooms.name }, p: { id: projects.id, name: projects.name } })
    .from(roomOptions)
    .innerJoin(rooms, eq(rooms.id, roomOptions.roomId))
    .innerJoin(projects, eq(projects.id, rooms.projectId))
    .where(and(eq(projects.teamId, teamId), isNull(projects.deletedAt), isNull(rooms.deletedAt), isNotNull(roomOptions.deletedAt)));
  for (const { o, r, p } of os)
    items.push({ kind: "option", id: o.id, name: o.name, projectId: p.id, projectName: p.name, roomName: r.name, flowmapCount: 0, deletedAt: o.deletedAt!, purgeAt: purgeAt(o.deletedAt!) });

  return items.sort((a, b) => b.deletedAt.getTime() - a.deletedAt.getTime());
}

/** Delete for good everything that has been in the Trash for TRASH_DAYS days (all teams). */
export async function purgeTrash(db: Db, now = new Date()): Promise<{ projects: number; rooms: number; options: number }> {
  const before = new Date(now.getTime() - TRASH_DAYS * DAY);
  const gone = {
    options: await db.delete(roomOptions).where(lt(roomOptions.deletedAt, before)).returning({ id: roomOptions.id }),
    rooms: await db.delete(rooms).where(lt(rooms.deletedAt, before)).returning({ id: rooms.id }),
    projects: await db.delete(projects).where(lt(projects.deletedAt, before)).returning({ id: projects.id }),
  };
  // People's Recent and star marks on what was deleted.
  const marks = [
    ...gone.options.map((x) => ["option", x.id] as const),
    ...gone.rooms.map((x) => ["survey", x.id] as const),
    ...gone.projects.map((x) => ["project", x.id] as const),
  ];
  if (marks.length) await db.delete(userItems).where(or(...marks.map(([kind, id]) => and(eq(userItems.kind, kind), eq(userItems.itemId, id)))));
  return { projects: gone.projects.length, rooms: gone.rooms.length, options: gone.options.length };
}

// ------------------------------------------------------------ rename, copy

export async function renameProject(db: Db, id: string, name: string): Promise<ProjectRow> {
  const [row] = await db.update(projects).set({ name, updatedAt: new Date() }).where(eq(projects.id, id)).returning();
  if (!row) throw new NotFoundError(`Project ${id} not found`);
  return row;
}

/** Set a project's currency and taxes; a field left out follows the team. */
export async function setProjectPricing(db: Db, id: string, pricing: ProjectPricing): Promise<ProjectRow> {
  const [row] = await db.update(projects).set({ pricing, updatedAt: new Date() }).where(eq(projects.id, id)).returning();
  if (!row) throw new NotFoundError(`Project ${id} not found`);
  return row;
}

/** Rename a flowmap. Leaves its design and version alone, so open editors don't conflict. */
export async function renameOption(db: Db, id: string, name: string): Promise<RoomOptionRow> {
  const [row] = await db.update(roomOptions).set({ name, updatedAt: new Date() }).where(eq(roomOptions.id, id)).returning();
  if (!row) throw new NotFoundError(`Option ${id} not found`);
  return row;
}

const copyName = (name: string) => `${name} (copy)`;

/** A copy of a flowmap in the same room, as a fresh map (status back to the start). */
export async function duplicateOption(db: Db, id: string, newId: string): Promise<RoomOptionRow> {
  const [o] = await db.select().from(roomOptions).where(eq(roomOptions.id, id));
  if (!o) throw new NotFoundError(`Option ${id} not found`);
  const [row] = await db.insert(roomOptions).values({ id: newId, roomId: o.roomId, name: copyName(o.name), design: o.design, basedOnRev: o.basedOnRev }).returning();
  await copyLibraryUpdates(db, id, newId);
  return row!;
}

/** A copied room keeps its sketch's submitted versions, so its flowmaps' "based on vN" still holds. */
async function copyRevisions(db: Db, from: string, to: string) {
  const revs = await db.select().from(sketchRevisions).where(eq(sketchRevisions.roomId, from));
  for (const r of revs) await db.insert(sketchRevisions).values({ ...r, roomId: to });
}

/**
 * A copy of a room in the same project: its sketch (with the next sketch
 * name) and its flowmaps. A sketch is never copied on its own: it is the room's.
 */
export async function duplicateRoom(db: Db, roomId: string, newId: (prefix: string) => string): Promise<RoomRow> {
  const [r] = await db.select().from(rooms).where(eq(rooms.id, roomId));
  if (!r) throw new NotFoundError(`Room ${roomId} not found`);
  const [p] = await db.select({ name: projects.name }).from(projects).where(eq(projects.id, r.projectId));
  const taken = await db.select({ n: rooms.sketchName }).from(rooms).where(eq(rooms.projectId, r.projectId));
  const [row] = await db
    .insert(rooms)
    .values({
      id: newId("rm"),
      projectId: r.projectId,
      name: copyName(r.name),
      code: r.code,
      type: r.type,
      description: r.description,
      sketchName: nextSketchName(p?.name ?? "", taken.map((t) => t.n)),
      survey: r.survey,
      surveyStatus: r.surveyStatus,
      surveySubmittedAt: r.surveySubmittedAt,
      sketchRev: r.sketchRev,
      surveyedBy: r.surveyedBy,
      assignedTo: r.assignedTo,
    })
    .returning();
  await copyRevisions(db, roomId, row!.id);
  const os = await db
    .select()
    .from(roomOptions)
    .where(and(eq(roomOptions.roomId, roomId), isNull(roomOptions.deletedAt)))
    .orderBy(asc(roomOptions.createdAt));
  for (const o of os) {
    const optionId = newId("opt");
    await db.insert(roomOptions).values({ id: optionId, roomId: row!.id, name: o.name, design: o.design, basedOnRev: o.basedOnRev });
    await copyLibraryUpdates(db, o.id, optionId);
  }
  return row!;
}

/**
 * Move a room, with its sketch, versions and flowmaps, to another project of
 * the same team. Returns the room as it is after the move.
 */
export async function moveRoom(db: Db, roomId: string, projectId: string): Promise<RoomRow> {
  const [r] = await db.select().from(rooms).where(eq(rooms.id, roomId));
  if (!r) throw new NotFoundError(`Room ${roomId} not found`);
  if (r.projectId === projectId) return r;
  const [from] = await db.select({ teamId: projects.teamId }).from(projects).where(eq(projects.id, r.projectId));
  const [to] = await db.select({ teamId: projects.teamId, deletedAt: projects.deletedAt }).from(projects).where(eq(projects.id, projectId));
  if (!to || to.deletedAt || to.teamId !== from?.teamId) throw new NotFoundError(`Project ${projectId} not found`);
  const [row] = await db.update(rooms).set({ projectId, updatedAt: new Date() }).where(eq(rooms.id, roomId)).returning();
  return row!;
}

/**
 * A copy of a whole project: its rooms, sketches, flowmaps, BOM sheets, proposals and drawing packages (not
 * what is in its Trash). The copied proposals show the copied rooms and
 * flowmaps, and keep their pictures. Who made them is the copier, when known.
 */
export async function duplicateProject(db: Db, id: string, newId: (prefix: string) => string, teamId?: string, ownerId?: string): Promise<ProjectRow> {
  const [p] = await db.select().from(projects).where(eq(projects.id, id));
  if (!p) throw new NotFoundError(`Project ${id} not found`);
  const copyId = newId("prj");
  const [row] = await db
    .insert(projects)
    .values({ id: copyId, teamId: teamId ?? p.teamId, ownerId: ownerId ?? p.ownerId, name: copyName(p.name), client: p.client, site: p.site, description: p.description,
      // Tax picks are the team's own rates: a copy into another team keeps only the currency.
      pricing: !teamId || teamId === p.teamId ? p.pricing : p.pricing.currency ? { currency: p.pricing.currency } : {} })
    .returning();
  const rs = await db
    .select()
    .from(rooms)
    .where(and(eq(rooms.projectId, id), isNull(rooms.deletedAt)))
    .orderBy(asc(rooms.createdAt));
  const roomIds = new Map<string, string>();
  const optionIds = new Map<string, string>();
  for (const r of rs) {
    const roomId = newId("rm");
    roomIds.set(r.id, roomId);
    await db.insert(rooms).values({
      id: roomId,
      projectId: copyId,
      name: r.name,
      code: r.code,
      type: r.type,
      description: r.description,
      sketchName: r.sketchName,
      survey: r.survey,
      surveyVersion: 1,
      surveyStatus: r.surveyStatus,
      surveyedBy: r.surveyedBy,
      assignedTo: r.assignedTo,
      surveySubmittedAt: r.surveySubmittedAt,
      sketchRev: r.sketchRev,
    });
    await copyRevisions(db, r.id, roomId);
    const os = await db
      .select()
      .from(roomOptions)
      .where(and(eq(roomOptions.roomId, r.id), isNull(roomOptions.deletedAt)))
      .orderBy(desc(roomOptions.createdAt));
    for (const o of os) {
      const optionId = newId("opt");
      optionIds.set(o.id, optionId);
      await db.insert(roomOptions).values({ id: optionId, roomId, name: o.name, status: o.status, design: o.design, basedOnRev: o.basedOnRev });
      await copyLibraryUpdates(db, o.id, optionId);
    }
  }
  // Independent BOMs: copies keep pointing at the copied flowmap they were unlinked from.
  const bs = await db.select().from(bomSheets).where(eq(bomSheets.projectId, id)).orderBy(asc(bomSheets.createdAt));
  const sheetIds = new Map<string, string>();
  for (const b of bs) {
    const sheetId = newId("bm");
    sheetIds.set(b.id, sheetId);
    await db.insert(bomSheets).values({ id: sheetId, projectId: copyId, name: b.name, doc: b.doc, sourceOptionId: b.sourceOptionId ? (optionIds.get(b.sourceOptionId) ?? null) : null, createdBy: ownerId ?? b.createdBy });
  }
  const ps = await db.select().from(proposals).where(eq(proposals.projectId, id)).orderBy(asc(proposals.createdAt));
  for (const pr of ps) {
    const doc = remapProposalDoc(ProposalDoc.parse(pr.doc), roomIds, optionIds, sheetIds);
    await db.insert(proposals).values({ id: newId("pr"), projectId: copyId, name: pr.name, doc, createdBy: ownerId ?? pr.createdBy });
  }
  // The issues stay behind: nothing of the copy has been sent out.
  const dps = await db.select().from(drawingPackages).where(eq(drawingPackages.projectId, id)).orderBy(asc(drawingPackages.createdAt));
  for (const dp of dps) {
    const doc = remapPackageDoc(PackageDoc.parse(dp.doc), optionIds);
    await db.insert(drawingPackages).values({ id: newId("dp"), projectId: copyId, name: dp.name, doc, createdBy: ownerId ?? dp.createdBy });
  }
  return row!;
}
