import { randomBytes, randomUUID } from "node:crypto";
import { and, desc, eq, isNotNull, isNull } from "drizzle-orm";
import type { Db } from "./client";
import { NotFoundError } from "./repo";
import type { PricedSnapshot } from "@signal/core";
import { projects, proposalAcceptances, proposalLinks, teams } from "./schema";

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

/** A client's signed acceptance, with what they accepted. */
export interface ProposalAcceptanceRecord {
  id: string;
  linkId: string | null;
  name: string;
  initials: string;
  email: string;
  signature: string;
  terms: string;
  validUntil: string;
  ip: string;
  userAgent: string;
  htmlHash: string;
  snapshot: PricedSnapshot;
  at: string;
}
type AcceptanceRow = typeof proposalAcceptances.$inferSelect;
const record = (r: AcceptanceRow): ProposalAcceptanceRecord => ({
  id: r.id,
  linkId: r.linkId,
  name: r.name,
  initials: r.initials,
  email: r.email,
  signature: r.signature,
  terms: r.terms,
  validUntil: r.validUntil,
  ip: r.ip,
  userAgent: r.userAgent,
  htmlHash: r.htmlHash,
  snapshot: r.snapshot,
  at: r.acceptedAt.toISOString(),
});

/** Every signed acceptance of a proposal, newest first: the first is the baseline for change orders. */
export async function proposalAcceptanceHistory(db: Db, proposalId: string): Promise<ProposalAcceptanceRecord[]> {
  const rows = await db.select().from(proposalAcceptances).where(eq(proposalAcceptances.proposalId, proposalId)).orderBy(desc(proposalAcceptances.acceptedAt));
  return rows.map(record);
}

/** The latest acceptance of a proposal by any of its links, withdrawn ones too: it still happened. */
export async function proposalAcceptance(db: Db, proposalId: string): Promise<{ name: string; email: string; at: string; initials?: string; signature?: string } | null> {
  const [signed] = await db.select().from(proposalAcceptances).where(eq(proposalAcceptances.proposalId, proposalId)).orderBy(desc(proposalAcceptances.acceptedAt)).limit(1);
  if (signed) return { name: signed.name, email: signed.email, at: signed.acceptedAt.toISOString(), initials: signed.initials, signature: signed.signature };
  // Accepted before signed acceptances were kept: only the link knows.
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

/**
 * Record the client's signed acceptance on a live link. A link that's already
 * accepted can accept again only when `again` says the proposal changed since
 * (a change order); the new acceptance becomes the baseline and the old ones stay.
 */
export async function acceptProposalLink(
  db: Db,
  token: string,
  input: {
    name: string;
    initials?: string;
    email?: string;
    signature?: string;
    terms?: string;
    validUntil?: string;
    ip?: string;
    userAgent?: string;
    htmlHash: string;
    snapshot: PricedSnapshot;
    again?: boolean;
  },
): Promise<{ id: string; proposalId: string; sentBy: string | null; accepted: NonNullable<ProposalLinkSummary["accepted"]>; record: ProposalAcceptanceRecord }> {
  const link = await proposalLinkByToken(db, token);
  if (!link) throw new NotFoundError("This link is invalid or has been withdrawn.");
  if (link.accepted && !input.again) throw new ProposalAlreadyAcceptedError();
  const now = new Date();
  const name = input.name.trim();
  const email = (input.email ?? "").trim().toLowerCase();
  const ip = (input.ip ?? "").slice(0, 100);
  const userAgent = (input.userAgent ?? "").slice(0, 400);
  return db.transaction(async (tx) => {
    const [r] = await tx
      .update(proposalLinks)
      .set({ acceptedName: name, acceptedEmail: email, acceptedAt: now, acceptedIp: ip, acceptedUserAgent: userAgent, updatedAt: now })
      .where(and(eq(proposalLinks.id, link.id), isNull(proposalLinks.revokedAt), link.accepted ? eq(proposalLinks.acceptedAt, new Date(link.accepted.at)) : isNull(proposalLinks.acceptedAt)))
      .returning();
    if (!r) throw new ProposalAlreadyAcceptedError();
    const [a] = await tx
      .insert(proposalAcceptances)
      .values({
        id: `pac_${randomUUID().replace(/-/g, "").slice(0, 16)}`,
        proposalId: r.proposalId,
        linkId: r.id,
        name,
        initials: (input.initials ?? "").trim().toUpperCase().slice(0, 8),
        email,
        signature: (input.signature ?? "").trim().slice(0, 200),
        terms: (input.terms ?? "").slice(0, 20_000),
        validUntil: input.validUntil ?? "",
        ip,
        userAgent,
        htmlHash: input.htmlHash,
        snapshot: input.snapshot,
        acceptedAt: now,
      })
      .returning();
    return { id: r.id, proposalId: r.proposalId, sentBy: r.createdBy, accepted: summary(r).accepted!, record: record(a!) };
  });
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
