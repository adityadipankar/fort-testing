import { and, asc, eq } from "drizzle-orm";
import { ProposalDoc } from "@signal/core";
import type { Db } from "./client";
import { NotFoundError } from "./repo";
import { proposals, users } from "./schema";

/** A proposal as the gallery lists it. */
export interface ProposalSummary {
  id: string;
  projectId: string;
  name: string;
  paper: string;
  orientation: string;
  /** Number of parts (text pages, drawings, BOMs…), not printed pages. */
  blockCount: number;
  createdByName: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface ProposalRow extends ProposalSummary {
  doc: ProposalDoc;
}

const row = (r: typeof proposals.$inferSelect, by: string | null): ProposalRow => ({
  id: r.id,
  projectId: r.projectId,
  name: r.name,
  paper: r.doc.paper,
  orientation: r.doc.orientation,
  blockCount: r.doc.blocks.length,
  createdByName: by ?? "",
  createdAt: r.createdAt,
  updatedAt: r.updatedAt,
  // Stored docs are parsed again so older ones pick up new defaults.
  doc: ProposalDoc.parse(r.doc),
});

/** A project's proposals, oldest first (like flowmaps in a room). */
export async function listProposals(db: Db, projectId: string): Promise<ProposalSummary[]> {
  const rows = await db
    .select({ p: proposals, by: users.name })
    .from(proposals)
    .leftJoin(users, eq(users.id, proposals.createdBy))
    .where(eq(proposals.projectId, projectId))
    .orderBy(asc(proposals.createdAt));
  return rows.map((r) => {
    const { doc: _doc, ...s } = row(r.p, r.by);
    return s;
  });
}

export async function getProposal(db: Db, id: string): Promise<ProposalRow> {
  const [r] = await db.select({ p: proposals, by: users.name }).from(proposals).leftJoin(users, eq(users.id, proposals.createdBy)).where(eq(proposals.id, id));
  if (!r) throw new NotFoundError(`Proposal ${id} not found`);
  return row(r.p, r.by);
}

/** The project a proposal belongs to, for access checks; null when there's no such proposal. */
export async function projectOfProposal(db: Db, id: string): Promise<string | null> {
  const [r] = await db.select({ projectId: proposals.projectId }).from(proposals).where(eq(proposals.id, id));
  return r?.projectId ?? null;
}

export async function createProposal(db: Db, input: { id: string; projectId: string; name: string; doc: ProposalDoc; userId?: string }): Promise<ProposalRow> {
  await db.insert(proposals).values({ id: input.id, projectId: input.projectId, name: input.name, doc: input.doc, createdBy: input.userId ?? null });
  return getProposal(db, input.id);
}

export async function updateProposal(db: Db, id: string, patch: { name?: string; doc?: ProposalDoc }): Promise<ProposalRow> {
  const set: Partial<typeof proposals.$inferInsert> = { updatedAt: new Date() };
  if (patch.name !== undefined) set.name = patch.name;
  if (patch.doc !== undefined) set.doc = patch.doc;
  const done = await db.update(proposals).set(set).where(eq(proposals.id, id)).returning({ id: proposals.id });
  if (!done.length) throw new NotFoundError(`Proposal ${id} not found`);
  return getProposal(db, id);
}

export async function deleteProposal(db: Db, projectId: string, id: string): Promise<ProposalRow> {
  const before = await getProposal(db, id);
  await db.delete(proposals).where(and(eq(proposals.id, id), eq(proposals.projectId, projectId)));
  return before;
}
