import { and, asc, eq } from "drizzle-orm";
import { nextRevision, PackageDoc, versionName, type PackageContent, type PackageVersionInfo, type VersionInput } from "@signal/core";
import type { Db } from "./client";
import { NotFoundError } from "./repo";
import { drawingPackageIssues, drawingPackages, users } from "./schema";

/** A version of a package someone named, without the drawings it kept. */
export interface PackageVersionSummary extends PackageVersionInfo {
  id: string;
  createdAt: Date;
}

/** A drawing package as the gallery lists it. */
export interface DrawingPackageSummary {
  id: string;
  projectId: string;
  name: string;
  paper: string;
  /** The newest version; null while none has been named. */
  latestVersion: PackageVersionSummary | null;
  createdByName: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface DrawingPackageRow extends DrawingPackageSummary {
  doc: PackageDoc;
  /** Oldest first. */
  versions: PackageVersionSummary[];
}

const versionColumns = {
  id: drawingPackageIssues.id,
  packageId: drawingPackageIssues.packageId,
  rev: drawingPackageIssues.rev,
  date: drawingPackageIssues.date,
  name: drawingPackageIssues.name,
  purpose: drawingPackageIssues.purpose,
  description: drawingPackageIssues.description,
  by: drawingPackageIssues.by,
  createdAt: drawingPackageIssues.createdAt,
};
type VersionRow = PackageVersionSummary & { packageId: string };
const summary = ({ packageId: _p, ...v }: VersionRow): PackageVersionSummary => ({ ...v, name: versionName(v) });

const row = (r: typeof drawingPackages.$inferSelect, by: string | null, versions: VersionRow[]): DrawingPackageRow => {
  const mine = versions.filter((i) => i.packageId === r.id).map(summary);
  // Stored docs are parsed again so older ones pick up new defaults.
  const doc = PackageDoc.parse(r.doc);
  return {
    id: r.id,
    projectId: r.projectId,
    name: r.name,
    paper: doc.paper,
    latestVersion: mine[mine.length - 1] ?? null,
    createdByName: by ?? "",
    createdAt: r.createdAt,
    updatedAt: r.updatedAt,
    doc,
    versions: mine,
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
  const versions = await db
    .select(versionColumns)
    .from(drawingPackageIssues)
    .innerJoin(drawingPackages, eq(drawingPackages.id, drawingPackageIssues.packageId))
    .where(eq(drawingPackages.projectId, projectId))
    .orderBy(asc(drawingPackageIssues.createdAt));
  return rows.map((r) => {
    const { doc: _doc, versions: _versions, ...s } = row(r.p, r.by, versions);
    return s;
  });
}

export async function getDrawingPackage(db: Db, id: string): Promise<DrawingPackageRow> {
  const [r] = await db.select({ p: drawingPackages, by: users.name }).from(drawingPackages).leftJoin(users, eq(users.id, drawingPackages.createdBy)).where(eq(drawingPackages.id, id));
  if (!r) throw new NotFoundError(`Drawing package ${id} not found`);
  const versions = await db.select(versionColumns).from(drawingPackageIssues).where(eq(drawingPackageIssues.packageId, id)).orderBy(asc(drawingPackageIssues.createdAt));
  return row(r.p, r.by, versions);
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

/** Keep the package as it is now under a name, with what its sheets show. It gets the next free letter. */
export async function savePackageVersion(db: Db, packageId: string, input: VersionInput & { id: string; by: string; content: PackageContent; userId?: string }): Promise<PackageVersionSummary> {
  const { userId, ...values } = input;
  for (let tries = 1; ; tries++) {
    const had = await db.select({ rev: drawingPackageIssues.rev }).from(drawingPackageIssues).where(eq(drawingPackageIssues.packageId, packageId)).orderBy(asc(drawingPackageIssues.createdAt));
    const taken = new Set(had.map((v) => v.rev));
    const after = (rev?: string) => nextRevision(rev === undefined ? [] : [{ id: "", rev, date: "", description: "", by: "" }]);
    let rev = after(had[had.length - 1]?.rev);
    while (taken.has(rev)) rev = after(rev);
    const [made] = await db
      .insert(drawingPackageIssues)
      .values({ ...values, rev, packageId, createdBy: userId ?? null })
      .onConflictDoNothing()
      .returning(versionColumns);
    if (made) return summary(made);
    // Someone else saved one in the same moment.
    if (tries >= 5) throw new Error("Couldn't number the version");
  }
}

/** What a version's sheets were drawn from. */
export async function getPackageVersion(db: Db, packageId: string, versionId: string): Promise<PackageVersionSummary & { content: PackageContent }> {
  const [r] = await db
    .select({ ...versionColumns, content: drawingPackageIssues.content })
    .from(drawingPackageIssues)
    .where(and(eq(drawingPackageIssues.id, versionId), eq(drawingPackageIssues.packageId, packageId)));
  if (!r) throw new NotFoundError("That version doesn't exist.");
  const { content, ...rest } = r;
  return { ...summary(rest), content };
}

export async function labelPackageVersion(db: Db, packageId: string, versionId: string, label: { name: string; description: string }): Promise<void> {
  const done = await db
    .update(drawingPackageIssues)
    .set(label)
    .where(and(eq(drawingPackageIssues.id, versionId), eq(drawingPackageIssues.packageId, packageId)))
    .returning({ id: drawingPackageIssues.id });
  if (!done.length) throw new NotFoundError("That version doesn't exist.");
}

export async function deletePackageVersion(db: Db, packageId: string, versionId: string): Promise<PackageVersionSummary> {
  const [gone] = await db
    .delete(drawingPackageIssues)
    .where(and(eq(drawingPackageIssues.id, versionId), eq(drawingPackageIssues.packageId, packageId)))
    .returning(versionColumns);
  if (!gone) throw new NotFoundError("That version doesn't exist.");
  return summary(gone);
}
