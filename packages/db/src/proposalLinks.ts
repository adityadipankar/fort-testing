import { randomBytes, randomUUID } from "node:crypto";
import { and, desc, eq, isNotNull, isNull } from "drizzle-orm";
import type { Db } from "./client";
import { NotFoundError } from "./repo";
import { projects, proposalLinks, teams } from "./schema";

/** A proposal's client link as the team sees it. */
export interface ProposalLinkSummary {
  id: string;
  token: string;
  createdByName: string;
  createdAt: string;
  accepted: { name: string; email: string; at: string } | null;
}

type Row = typeof proposalLinks.$inferSelect;
const summary = (r: Row): ProposalLinkSummary => ({
  id: r.id,
  token: r.token,
  createdByName: r.createdByName,
  createdAt: r.createdAt.toISOString(),
  accepted: r.acceptedAt ? { name: r.acceptedName, email: r.acceptedEmail, at: r.acceptedAt.toISOString() } : null,
});

/** The proposal's link that isn't withdrawn, if any. */
export async function activeProposalLink(db: Db, proposalId: string): Promise<ProposalLinkSummary | null> {
  const [r] = await db
    .select()
    .from(proposalLinks)
    .where(and(eq(proposalLinks.proposalId, proposalId), isNull(proposalLinks.revokedAt)))
    .orderBy(desc(proposalLinks.createdAt))
    .limit(1);
  return r ? summary(r) : null;
}

/** The latest acceptance of a proposal by any of its links, withdrawn ones too: it still happened. */
export async function proposalAcceptance(db: Db, proposalId: string): Promise<{ name: string; email: string; at: string } | null> {
  const [r] = await db
    .select()
    .from(proposalLinks)
    .where(and(eq(proposalLinks.proposalId, proposalId), isNotNull(proposalLinks.acceptedAt)))
    .orderBy(desc(proposalLinks.acceptedAt))
    .limit(1);
  return r ? summary(r).accepted : null;
}

/** Make the proposal's client link, or return the one it has. */
export async function createProposalLink(db: Db, input: { proposalId: string; createdBy: { id: string; name: string } }): Promise<{ link: ProposalLinkSummary; created: boolean }> {
  const had = await activeProposalLink(db, input.proposalId);
  if (had) return { link: had, created: false };
  const [r] = await db
    .insert(proposalLinks)
    .values({
      id: `ppl_${randomUUID().replace(/-/g, "").slice(0, 16)}`,
      token: randomBytes(24).toString("base64url"),
      proposalId: input.proposalId,
      createdBy: input.createdBy.id,
      createdByName: input.createdBy.name,
    })
    .returning();
  return { link: summary(r!), created: true };
}

/** Withdraw the proposal's link. Returns it, or null when there was none. */
export async function revokeProposalLink(db: Db, proposalId: string): Promise<ProposalLinkSummary | null> {
  const [r] = await db
    .update(proposalLinks)
    .set({ revokedAt: new Date(), updatedAt: new Date() })
    .where(and(eq(proposalLinks.proposalId, proposalId), isNull(proposalLinks.revokedAt)))
    .returning();
  return r ? summary(r) : null;
}

/** A live link by its token: the proposal it shows and whether it's accepted. Null when unknown or withdrawn. */
export async function proposalLinkByToken(db: Db, token: string): Promise<{ id: string; proposalId: string; createdBy: string | null; accepted: ProposalLinkSummary["accepted"] } | null> {
  if (!/^[A-Za-z0-9_-]{20,64}$/.test(token)) return null;
  const [r] = await db
    .select()
    .from(proposalLinks)
    .where(and(eq(proposalLinks.token, token), isNull(proposalLinks.revokedAt)));
  return r ? { id: r.id, proposalId: r.proposalId, createdBy: r.createdBy, accepted: summary(r).accepted } : null;
}

export class ProposalAlreadyAcceptedError extends Error {
  constructor() {
    super("This proposal has already been accepted.");
  }
}

/** Record the client's acceptance on a live link. */
export async function acceptProposalLink(
  db: Db,
  token: string,
  input: { name: string; email?: string; ip?: string; userAgent?: string },
): Promise<{ id: string; proposalId: string; accepted: NonNullable<ProposalLinkSummary["accepted"]> }> {
  const link = await proposalLinkByToken(db, token);
  if (!link) throw new NotFoundError("This link is invalid or has been withdrawn.");
  if (link.accepted) throw new ProposalAlreadyAcceptedError();
  const now = new Date();
  const [r] = await db
    .update(proposalLinks)
    .set({
      acceptedName: input.name.trim(),
      acceptedEmail: (input.email ?? "").trim().toLowerCase(),
      acceptedAt: now,
      acceptedIp: (input.ip ?? "").slice(0, 100),
      acceptedUserAgent: (input.userAgent ?? "").slice(0, 400),
      updatedAt: now,
    })
    .where(and(eq(proposalLinks.id, link.id), isNull(proposalLinks.acceptedAt), isNull(proposalLinks.revokedAt)))
    .returning();
  if (!r) throw new ProposalAlreadyAcceptedError();
  return { id: r.id, proposalId: r.proposalId, accepted: summary(r).accepted! };
}

/** The name of the team a project belongs to ("" when it has none). */
export async function teamNameOfProject(db: Db, projectId: string): Promise<string> {
  return (await teamBrandOfProject(db, projectId)).name;
}
/** The name and logo key of the team that owns a project, for its proposals. */
export async function teamBrandOfProject(db: Db, projectId: string): Promise<{ name: string; logoKey: string | null }> {
  const [r] = await db.select({ name: teams.name, logoKey: teams.logoKey }).from(projects).leftJoin(teams, eq(teams.id, projects.teamId)).where(eq(projects.id, projectId));
  return { name: r?.name ?? "", logoKey: r?.logoKey ?? null };
}
