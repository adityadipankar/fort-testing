import { and, eq, inArray, isNotNull, isNull, or, sql } from "drizzle-orm";
import type { OptionStatus, SurveyStatus } from "@signal/core";
import type { Db } from "./client";
import { projects, roomOptions, rooms, userItems, type UserItemKind } from "./schema";

/**
 * A file on the dashboard: a room's site survey or one of its flowmaps, with
 * where it lives and what this person last did with it.
 */
export type MyFile = {
  kind: "survey" | "option";
  /** Room id for a survey, option id for a flowmap. */
  id: string;
  name: string;
  projectId: string;
  projectName: string;
  roomId: string;
  roomName: string;
  roomCode: string;
  version: number;
  status: SurveyStatus | OptionStatus;
  editedAt: Date;
  openedAt: Date | null;
  starred: boolean;
};

export type MyFiles = {
  /** Files this person opened, most recent first. */
  recent: MyFile[];
  /** Files they starred, most recently starred first. */
  favorites: MyFile[];
  /** Projects they starred, most recently starred first. */
  starredProjects: string[];
};

const RECENT_LIMIT = 24;

const key = (userId: string, kind: UserItemKind, itemId: string) =>
  and(eq(userItems.userId, userId), eq(userItems.kind, kind), eq(userItems.itemId, itemId));

/** Note that a person just opened a project or file (feeds Recent). */
export async function markOpened(db: Db, userId: string, kind: UserItemKind, itemId: string, at = new Date()): Promise<void> {
  await db
    .insert(userItems)
    .values({ userId, kind, itemId, openedAt: at })
    .onConflictDoUpdate({ target: [userItems.userId, userItems.kind, userItems.itemId], set: { openedAt: at } });
}

/** Take a project or file off this person's Recent list (their star stays). */
export async function clearOpened(db: Db, userId: string, kind: UserItemKind, itemId: string): Promise<void> {
  await db.update(userItems).set({ openedAt: null }).where(key(userId, kind, itemId));
}

/** Star or unstar a project or file for one person. */
export async function setStarred(db: Db, userId: string, kind: UserItemKind, itemId: string, starred: boolean): Promise<void> {
  if (!starred) {
    await db.update(userItems).set({ starredAt: null }).where(key(userId, kind, itemId));
    return;
  }
  const at = new Date();
  await db
    .insert(userItems)
    .values({ userId, kind, itemId, starredAt: at })
    .onConflictDoUpdate({ target: [userItems.userId, userItems.kind, userItems.itemId], set: { starredAt: at } });
}

/**
 * One person's Recent and Favorites in one team. Marks on things that were
 * deleted, or that belong to another of their teams, are left out.
 */
export async function listMyFiles(db: Db, userId: string, teamId: string, allowed?: ReadonlySet<string>): Promise<MyFiles> {
  // With `allowed` (the projects this person can open, in any team), that decides; otherwise the team does.
  const inScope = allowed ? (allowed.size ? inArray(projects.id, [...allowed]) : sql`false`) : eq(projects.teamId, teamId);
  const marks = await db
    .select()
    .from(userItems)
    .where(and(eq(userItems.userId, userId), or(isNotNull(userItems.openedAt), isNotNull(userItems.starredAt))));
  const ids = (kind: UserItemKind) => marks.filter((m) => m.kind === kind).map((m) => m.itemId);
  const optionIds = ids("option");
  const roomIds = ids("survey");
  const projectIds = ids("project");

  const files: MyFile[] = [];
  const mark = (kind: UserItemKind, id: string) => marks.find((m) => m.kind === kind && m.itemId === id)!;
  if (optionIds.length) {
    const rows = await db
      .select({ o: { id: roomOptions.id, name: roomOptions.name, version: roomOptions.version, status: roomOptions.status, updatedAt: roomOptions.updatedAt }, r: { id: rooms.id, name: rooms.name, code: rooms.code }, p: { id: projects.id, name: projects.name } })
      .from(roomOptions)
      .innerJoin(rooms, eq(rooms.id, roomOptions.roomId))
      .innerJoin(projects, eq(projects.id, rooms.projectId))
      .where(and(inArray(roomOptions.id, optionIds), inScope, isNull(roomOptions.deletedAt), isNull(rooms.deletedAt), isNull(projects.deletedAt)));
    for (const { o, r, p } of rows) {
      const m = mark("option", o.id);
      files.push({ kind: "option", id: o.id, name: o.name, projectId: p.id, projectName: p.name, roomId: r.id, roomName: r.name, roomCode: r.code, version: o.version, status: o.status, editedAt: o.updatedAt, openedAt: m.openedAt, starred: !!m.starredAt });
    }
  }
  if (roomIds.length) {
    const rows = await db
      .select({ r: { id: rooms.id, name: rooms.name, code: rooms.code, sketchName: rooms.sketchName, version: rooms.surveyVersion, status: rooms.surveyStatus, updatedAt: rooms.updatedAt }, p: { id: projects.id, name: projects.name } })
      .from(rooms)
      .innerJoin(projects, eq(projects.id, rooms.projectId))
      .where(and(inArray(rooms.id, roomIds), inScope, isNull(rooms.deletedAt), isNull(projects.deletedAt)));
    for (const { r, p } of rows) {
      const m = mark("survey", r.id);
      files.push({ kind: "survey", id: r.id, name: r.sketchName || "Sketch", projectId: p.id, projectName: p.name, roomId: r.id, roomName: r.name, roomCode: r.code, version: r.version, status: r.status, editedAt: r.updatedAt, openedAt: m.openedAt, starred: !!m.starredAt });
    }
  }
  const time = (d: Date | null) => d?.getTime() ?? 0;
  const starredAt = (f: MyFile) => time(mark(f.kind, f.id).starredAt);

  const teamProjects = projectIds.length
    ? new Set((await db.select({ id: projects.id }).from(projects).where(and(inArray(projects.id, projectIds), inScope, isNull(projects.deletedAt)))).map((p) => p.id))
    : new Set<string>();
  const starredProjects = marks
    .filter((m) => m.kind === "project" && m.starredAt && teamProjects.has(m.itemId))
    .sort((a, b) => time(b.starredAt) - time(a.starredAt))
    .map((m) => m.itemId);

  return {
    recent: files
      .filter((f) => f.openedAt)
      .sort((a, b) => time(b.openedAt) - time(a.openedAt))
      .slice(0, RECENT_LIMIT),
    favorites: files.filter((f) => f.starred).sort((a, b) => starredAt(b) - starredAt(a)),
    starredProjects,
  };
}
