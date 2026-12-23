import { randomBytes, randomUUID } from "node:crypto";
import { and, desc, eq, isNull } from "drizzle-orm";
import type { Product, RoomDesign } from "@signal/core";
import type { Db } from "./client";
import { NotFoundError, getOption, projectPricing } from "./repo";
import { keepFlowmapVersion } from "./versions";
import { approvalLinks, products, projects, roomOptions, rooms, teams, users, type ApprovalDecision, type ApprovalSnapshot } from "./schema";

/**
 * Where a client approval link stands:
 * open (waiting for the client), approved / changes_requested (the client
 * decided), superseded (the flowmap changed since, or went to the Trash),
 * revoked (the team withdrew it).
 */
export type ApprovalState = "open" | "approved" | "changes_requested" | "superseded" | "revoked";

/** A link as the team sees it in the flowmap's Client approval dialog. */
export interface ApprovalLinkSummary {
  id: string;
  token: string;
  version: number;
  state: ApprovalState;
  clientName: string;
  clientEmail: string;
  createdByName: string;
  createdAt: string;
  decision: ApprovalDecision | null;
  decidedName: string;
  decidedEmail: string;
  decidedAt: string | null;
  comment: string;
}

/** What the client's review page gets: the frozen flowmap and where the link stands. */
export interface ApprovalReview {
  state: ApprovalState;
  version: number;
  snapshot: ApprovalSnapshot;
  decision: { decision: ApprovalDecision; name: string; at: string; comment: string } | null;
}

type LinkRow = typeof approvalLinks.$inferSelect;

function stateOf(link: LinkRow, option: { version: number; deletedAt: Date | null } | null): ApprovalState {
  if (link.revokedAt) return "revoked";
  if (link.decision) return link.decision;
  if (!option || option.deletedAt || option.version !== link.version) return "superseded";
  return "open";
}

function summary(link: LinkRow, option: { version: number; deletedAt: Date | null } | null): ApprovalLinkSummary {
  return {
    id: link.id,
    token: link.token,
    version: link.version,
    state: stateOf(link, option),
    clientName: link.clientName,
    clientEmail: link.clientEmail,
    createdByName: link.createdByName,
    createdAt: link.createdAt.toISOString(),
    decision: link.decision ?? null,
    decidedName: link.decidedName,
    decidedEmail: link.decidedEmail,
    decidedAt: link.decidedAt?.toISOString() ?? null,
    comment: link.comment,
  };
}

/** Products of the retired catalog a design points at and doesn't carry itself. */
async function catalogFor(db: Db, designs: RoomDesign[]): Promise<Product[]> {
  const text = designs.map((d) => JSON.stringify(d)).join("\n");
  const own = new Set(designs.flatMap((d) => Object.keys(d.products ?? {})));
  const rows = await db.select({ id: products.id, data: products.data }).from(products);
  return rows.filter((r) => !own.has(r.id) && text.includes(`"${r.id}"`)).map((r) => r.data);
}

/** Make a link for the flowmap's current version. */
export async function createApprovalLink(
  db: Db,
  input: { optionId: string; createdBy: { id: string; name: string }; clientName?: string; clientEmail?: string },
): Promise<ApprovalLinkSummary> {
  const option = await getOption(db, input.optionId);
  if (option.deletedAt) throw new NotFoundError("This flowmap is in Recently Deleted.");
  const [ctx] = await db
    .select({ room: rooms, project: projects, teamName: teams.name })
    .from(rooms)
    .innerJoin(projects, eq(projects.id, rooms.projectId))
    .leftJoin(teams, eq(teams.id, projects.teamId))
    .where(eq(rooms.id, option.roomId));
  if (!ctx) throw new NotFoundError("Flowmap not found");
  const snapshot: ApprovalSnapshot = {
    team: { name: ctx.teamName ?? "" },
    preparedBy: input.createdBy.name,
    project: { name: ctx.project.name, client: ctx.project.client, site: ctx.project.site, description: ctx.project.description },
    room: { name: ctx.room.name, code: ctx.room.code, description: ctx.room.description, sketchRev: ctx.room.sketchRev, survey: { ...ctx.room.survey, comments: [] } },
    // The team's own comments stay with the team.
    flowmap: { name: option.name, status: option.status, version: option.version, design: { ...option.design, comments: [] } },
    catalog: await catalogFor(db, [option.design, ctx.room.survey]),
    pricing: await projectPricing(db, ctx.project.id),
  };
  const [row] = await db
    .insert(approvalLinks)
    .values({
      id: `apl_${randomUUID().replace(/-/g, "").slice(0, 16)}`,
      token: randomBytes(24).toString("base64url"),
      optionId: option.id,
      version: option.version,
      snapshot,
      clientName: input.clientName?.trim() ?? "",
      clientEmail: input.clientEmail?.trim().toLowerCase() ?? "",
      createdBy: input.createdBy.id,
      createdByName: input.createdBy.name,
    })
    .returning();
  // What the client was sent is a version to go back to.
  await keepFlowmapVersion(db, option, "sent");
  return summary(row!, option);
}

/** A flowmap's approval links, newest first. */
export async function listApprovalLinks(db: Db, optionId: string): Promise<ApprovalLinkSummary[]> {
  const option = await getOption(db, optionId);
  const rows = await db.select().from(approvalLinks).where(eq(approvalLinks.optionId, optionId)).orderBy(desc(approvalLinks.createdAt));
  return rows.map((r) => summary(r, option));
}

/** Withdraw a link that hasn't been decided. Returns it, or null when there was nothing to withdraw. */
export async function revokeApprovalLink(db: Db, optionId: string, linkId: string): Promise<ApprovalLinkSummary | null> {
  const [row] = await db
    .update(approvalLinks)
    .set({ revokedAt: new Date(), updatedAt: new Date() })
    .where(and(eq(approvalLinks.id, linkId), eq(approvalLinks.optionId, optionId), isNull(approvalLinks.revokedAt), isNull(approvalLinks.decision)))
    .returning();
  if (!row) return null;
  return summary(row, await getOption(db, optionId).catch(() => null));
}

async function linkByToken(db: Db, token: string) {
  if (!/^[A-Za-z0-9_-]{20,64}$/.test(token)) return null;
  const [row] = await db
    .select({ link: approvalLinks, option: { version: roomOptions.version, deletedAt: roomOptions.deletedAt, status: roomOptions.status } })
    .from(approvalLinks)
    .innerJoin(roomOptions, eq(roomOptions.id, approvalLinks.optionId))
    .where(eq(approvalLinks.token, token));
  return row ?? null;
}

/** The client's view of a link, or null for a link that doesn't exist. */
export async function getApprovalReview(db: Db, token: string): Promise<ApprovalReview | null> {
  const row = await linkByToken(db, token);
  if (!row) return null;
  const { link, option } = row;
  return {
    state: stateOf(link, option),
    version: link.version,
    snapshot: link.snapshot,
    decision: link.decision
      ? { decision: link.decision, name: link.decidedName, at: link.decidedAt!.toISOString(), comment: link.comment }
      : null,
  };
}

export class ApprovalClosedError extends Error {
  constructor(readonly state: ApprovalState) {
    super(
      state === "revoked"
        ? "The team has withdrawn this link. Ask them for a new one."
        : state === "superseded"
          ? "The team has changed this flowmap since they sent the link. Ask them for a link to the latest version."
          : "A decision has already been recorded on this link.",
    );
  }
}

export interface DecisionInput {
  decision: ApprovalDecision;
  name: string;
  email: string;
  comment?: string;
  ip?: string;
  userAgent?: string;
}

/**
 * Record the client's decision. Approving also approves the flowmap (as the
 * in-app Approve does), which freezes it; it needs the flowmap to still be at
 * the version the link shows. Returns the link, its flowmap and the status
 * the flowmap had before.
 */
export async function decideApproval(
  db: Db,
  token: string,
  input: DecisionInput,
): Promise<{ link: ApprovalLinkSummary; optionId: string; statusBefore: string; sender: { id: string; email: string; name: string } | null }> {
  const done = await db.transaction(async (tx) => {
    const row = await linkByToken(tx as unknown as Db, token);
    if (!row) throw new NotFoundError("This link doesn't exist.");
    const state = stateOf(row.link, row.option);
    if (state !== "open") throw new ApprovalClosedError(state);
    const now = new Date();
    const [link] = await tx
      .update(approvalLinks)
      .set({
        decision: input.decision,
        decidedName: input.name.trim(),
        decidedEmail: input.email.trim().toLowerCase(),
        decidedAt: now,
        decidedIp: (input.ip ?? "").slice(0, 100),
        decidedUserAgent: (input.userAgent ?? "").slice(0, 400),
        comment: (input.comment ?? "").trim(),
        updatedAt: now,
      })
      .where(and(eq(approvalLinks.id, row.link.id), isNull(approvalLinks.decision), isNull(approvalLinks.revokedAt)))
      .returning();
    if (!link) throw new ApprovalClosedError("approved");
    if (input.decision === "approved") {
      // Only while the flowmap is still at the version the client saw.
      const [moved] = await tx
        .update(roomOptions)
        .set({ status: "approved", updatedAt: now })
        .where(and(eq(roomOptions.id, link.optionId), eq(roomOptions.version, link.version), isNull(roomOptions.deletedAt)))
        .returning({ id: roomOptions.id });
      if (!moved) throw new ApprovalClosedError("superseded");
    }
    return { link: summary(link, row.option), optionId: link.optionId, statusBefore: row.option.status, createdBy: link.createdBy };
  });
  const [sender] = done.createdBy ? await db.select({ id: users.id, email: users.email, name: users.name }).from(users).where(eq(users.id, done.createdBy)) : [];
  return { link: done.link, optionId: done.optionId, statusBefore: done.statusBefore, sender: sender ?? null };
}
