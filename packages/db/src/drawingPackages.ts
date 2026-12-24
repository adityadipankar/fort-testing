import { and, asc, desc, eq } from "drizzle-orm";
import { PackageDoc, type IssueInput, type PackageContent } from "@signal/core";
import type { Db } from "./client";
import { NotFoundError } from "./repo";
import { drawingPackageIssues, drawingPackages, users } from "./schema";

/** One time a package was sent out, without the drawings it kept. */
export interface PackageIssueSummary extends IssueInput {
  id: string;
  createdAt: Date;
}

/** A drawing package as the gallery lists it. */
export interface DrawingPackageSummary {
  id: string;
  projectId: string;
  name: string;
  paper: string;
  /** The newest issue; null while nothing has been sent out. */
  latestIssue: PackageIssueSummary | null;
  createdByName: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface DrawingPackageRow extends DrawingPackageSummary {
  doc: PackageDoc;
  /** Oldest first. */
  issues: PackageIssueSummary[];
}

const issueColumns = {
  id: drawingPackageIssues.id,
  packageId: drawingPackageIssues.packageId,
  rev: drawingPackageIssues.rev,
  date: drawingPackageIssues.date,
  purpose: drawingPackageIssues.purpose,
  description: drawingPackageIssues.description,
  by: drawingPackageIssues.by,
  createdAt: drawingPackageIssues.createdAt,
};
type IssueRow = PackageIssueSummary & { packageId: string };
const summary = ({ packageId: _p, ...i }: IssueRow): PackageIssueSummary => i;

const row = (r: typeof drawingPackages.$inferSelect, by: string | null, issues: IssueRow[]): DrawingPackageRow => {
  const mine = issues.filter((i) => i.packageId === r.id).map(summary);
  // Stored docs are parsed again so older ones pick up new defaults.
  const doc = PackageDoc.parse(r.doc);
  return {
    id: r.id,
    projectId: r.projectId,
    name: r.name,
    paper: doc.paper,
    latestIssue: mine[mine.length - 1] ?? null,
    createdByName: by ?? "",
    createdAt: r.createdAt,
    updatedAt: r.updatedAt,
    doc,
    issues: mine,
  };
};

/** A project's drawing packages, oldest first. */
export async function listDrawingPackages(db: Db, projectId: string): Promise<DrawingPackageSummary[]> {
  const rows = await db
    .select({ p: drawingPackages, by: users.name })
    .from(drawingPackages)
    .leftJoin(users, eq(users.id, drawingPackages.createdBy))
    .where(eq(drawingPackages.projectId, projectId))
    .orderBy(asc(drawingPackages.createdAt));
  if (!rows.length) return [];
  const issues = await db
    .select(issueColumns)
    .from(drawingPackageIssues)
    .innerJoin(drawingPackages, eq(drawingPackages.id, drawingPackageIssues.packageId))
    .where(eq(drawingPackages.projectId, projectId))
    .orderBy(asc(drawingPackageIssues.createdAt));
  return rows.map((r) => {
    const { doc: _doc, issues: _issues, ...s } = row(r.p, r.by, issues);
    return s;
  });
}

export async function getDrawingPackage(db: Db, id: string): Promise<DrawingPackageRow> {
  const [r] = await db.select({ p: drawingPackages, by: users.name }).from(drawingPackages).leftJoin(users, eq(users.id, drawingPackages.createdBy)).where(eq(drawingPackages.id, id));
  if (!r) throw new NotFoundError(`Drawing package ${id} not found`);
  const issues = await db.select(issueColumns).from(drawingPackageIssues).where(eq(drawingPackageIssues.packageId, id)).orderBy(asc(drawingPackageIssues.createdAt));
  return row(r.p, r.by, issues);
}

/** The project a drawing package belongs to, for access checks; null when there's no such package. */
export async function projectOfDrawingPackage(db: Db, id: string): Promise<string | null> {
  const [r] = await db.select({ projectId: drawingPackages.projectId }).from(drawingPackages).where(eq(drawingPackages.id, id));
  return r?.projectId ?? null;
}

export async function createDrawingPackage(db: Db, input: { id: string; projectId: string; name: string; doc: PackageDoc; userId?: string }): Promise<DrawingPackageRow> {
  await db.insert(drawingPackages).values({ id: input.id, projectId: input.projectId, name: input.name, doc: input.doc, createdBy: input.userId ?? null });
  return getDrawingPackage(db, input.id);
}

export async function updateDrawingPackage(db: Db, id: string, patch: { name?: string; doc?: PackageDoc }): Promise<DrawingPackageRow> {
  const set: Partial<typeof drawingPackages.$inferInsert> = { updatedAt: new Date() };
  if (patch.name !== undefined) set.name = patch.name;
  if (patch.doc !== undefined) set.doc = patch.doc;
  const done = await db.update(drawingPackages).set(set).where(eq(drawingPackages.id, id)).returning({ id: drawingPackages.id });
  if (!done.length) throw new NotFoundError(`Drawing package ${id} not found`);
  return getDrawingPackage(db, id);
}

export async function deleteDrawingPackage(db: Db, projectId: string, id: string): Promise<void> {
  await db.delete(drawingPackages).where(and(eq(drawingPackages.id, id), eq(drawingPackages.projectId, projectId)));
}

/** Keep an issue with what its sheets show. False when the package already has that revision. */
export async function issueDrawingPackage(db: Db, packageId: string, input: IssueInput & { id: string; content: PackageContent; userId?: string }): Promise<boolean> {
  const { userId, ...values } = input;
  const done = await db
    .insert(drawingPackageIssues)
    .values({ ...values, packageId, createdBy: userId ?? null })
    .onConflictDoNothing()
    .returning({ id: drawingPackageIssues.id });
  if (done.length) await db.update(drawingPackages).set({ updatedAt: new Date() }).where(eq(drawingPackages.id, packageId));
  return done.length > 0;
}

/** What an issue's sheets were drawn from. */
export async function getPackageIssue(db: Db, packageId: string, issueId: string): Promise<PackageIssueSummary & { content: PackageContent }> {
  const [r] = await db
    .select({ ...issueColumns, content: drawingPackageIssues.content })
    .from(drawingPackageIssues)
    .where(and(eq(drawingPackageIssues.id, issueId), eq(drawingPackageIssues.packageId, packageId)));
  if (!r) throw new NotFoundError(`Issue ${issueId} not found`);
  const { content, ...rest } = r;
  return { ...summary(rest), content };
}

/** Take back the newest issue, made by mistake. Null when it isn't the newest one: the ones after it count on from it. */
export async function removeLatestIssue(db: Db, packageId: string, issueId: string): Promise<PackageIssueSummary | null> {
  const [last] = await db.select(issueColumns).from(drawingPackageIssues).where(eq(drawingPackageIssues.packageId, packageId)).orderBy(desc(drawingPackageIssues.createdAt)).limit(1);
  if (!last || last.id !== issueId) return null;
  await db.delete(drawingPackageIssues).where(eq(drawingPackageIssues.id, issueId));
  await db.update(drawingPackages).set({ updatedAt: new Date() }).where(eq(drawingPackages.id, packageId));
  return summary(last);
}
