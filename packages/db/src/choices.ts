import { randomBytes, randomUUID } from "node:crypto";
import { and, desc, eq, isNull } from "drizzle-orm";
import type { ChoiceChange, ChoiceOffer, ChoicePicks, Money, RoomDesign } from "@signal/core";
import type { Db } from "./client";
import { NotFoundError, getOption, saveDesign, type RoomOptionRow } from "./repo";
import { choiceAnswers, choiceLinks, type ChoiceState } from "./schema";
import { keepFlowmapVersion } from "./versions";

export type ChoiceLinkRow = typeof choiceLinks.$inferSelect;
export type ChoiceAnswerRow = typeof choiceAnswers.$inferSelect;

const id = (prefix: string) => `${prefix}_${randomUUID().replace(/-/g, "").slice(0, 16)}`;

/** Answered, replaced, or offered new prices since: the choice changed under whoever was acting on it. */
export class ChoiceMovedOnError extends Error {}

/** The proposal's choice link that isn't withdrawn, if any. */
export async function activeChoiceLink(db: Db, proposalId: string): Promise<ChoiceLinkRow | null> {
  const [r] = await db
    .select()
    .from(choiceLinks)
    .where(and(eq(choiceLinks.proposalId, proposalId), isNull(choiceLinks.revokedAt)))
    .orderBy(desc(choiceLinks.createdAt))
    .limit(1);
  return r ?? null;
}

/** A live link by its token. Null when unknown or withdrawn. */
export async function choiceLinkByToken(db: Db, token: string): Promise<ChoiceLinkRow | null> {
  if (!/^[A-Za-z0-9_-]{20,64}$/.test(token)) return null;
  const [r] = await db.select().from(choiceLinks).where(and(eq(choiceLinks.token, token), isNull(choiceLinks.revokedAt)));
  return r ?? null;
}

/** Every choice sent for a proposal, by any of its links, newest first. */
export async function choiceAnswersOf(db: Db, proposalId: string): Promise<ChoiceAnswerRow[]> {
  const rows = await db.select({ a: choiceAnswers }).from(choiceAnswers).innerJoin(choiceLinks, eq(choiceLinks.id, choiceAnswers.linkId)).where(eq(choiceLinks.proposalId, proposalId)).orderBy(desc(choiceAnswers.createdAt));
  return rows.map((r) => r.a);
}

/** The newest choice sent by one link. */
export async function latestChoiceAnswer(db: Db, linkId: string): Promise<ChoiceAnswerRow | null> {
  const [r] = await db.select().from(choiceAnswers).where(eq(choiceAnswers.linkId, linkId)).orderBy(desc(choiceAnswers.createdAt)).limit(1);
  return r ?? null;
}

/** Make the proposal's choice link, or put today's prices on the one it has. A choice waiting on the old prices is replaced. */
export async function sendChoiceOffer(db: Db, input: { proposalId: string; offer: ChoiceOffer; createdBy: { id: string; name: string } }): Promise<{ link: ChoiceLinkRow; created: boolean }> {
  return db.transaction(async (tx) => {
    const had = await activeChoiceLink(tx as unknown as Db, input.proposalId);
    if (!had) {
      const [link] = await tx
        .insert(choiceLinks)
        .values({ id: id("chl"), token: randomBytes(24).toString("base64url"), proposalId: input.proposalId, offer: input.offer, createdBy: input.createdBy.id, createdByName: input.createdBy.name })
        .returning();
      return { link: link!, created: true };
    }
    const now = new Date();
    const [link] = await tx
      .update(choiceLinks)
      .set({ offer: input.offer, revision: had.revision + 1, sentAt: now, updatedAt: now })
      .where(eq(choiceLinks.id, had.id))
      .returning();
    await tx.update(choiceAnswers).set({ state: "replaced" }).where(and(eq(choiceAnswers.linkId, had.id), eq(choiceAnswers.state, "pending")));
    return { link: link!, created: false };
  });
}

/** Withdraw the proposal's choice link. Returns it, or null when there was none. */
export async function revokeChoiceLink(db: Db, proposalId: string): Promise<ChoiceLinkRow | null> {
  const now = new Date();
  const [r] = await db
    .update(choiceLinks)
    .set({ revokedAt: now, updatedAt: now })
    .where(and(eq(choiceLinks.proposalId, proposalId), isNull(choiceLinks.revokedAt)))
    .returning();
  return r ?? null;
}

/** Keep a client's choice. The newest is the one to answer; one still waiting is replaced. */
export async function recordChoice(
  db: Db,
  link: Pick<ChoiceLinkRow, "id" | "revision">,
  input: { picks: ChoicePicks; changes: ChoiceChange[]; total: Money; name: string; email: string; note: string; ip: string; userAgent: string },
): Promise<ChoiceAnswerRow> {
  return db.transaction(async (tx) => {
    // Holding the link's row makes two people sending at once take turns, and stops new prices landing in between.
    const [held] = await tx
      .update(choiceLinks)
      .set({ updatedAt: new Date() })
      .where(and(eq(choiceLinks.id, link.id), eq(choiceLinks.revision, link.revision), isNull(choiceLinks.revokedAt)))
      .returning({ id: choiceLinks.id });
    if (!held) throw new ChoiceMovedOnError("The prices on this page have been updated. Look through them and send your choice again.");
    const last = await latestChoiceAnswer(tx as unknown as Db, link.id);
    if (last?.state === "approved") throw new ChoiceMovedOnError("The team has already approved a choice for this proposal.");
    await tx.update(choiceAnswers).set({ state: "replaced" }).where(and(eq(choiceAnswers.linkId, link.id), eq(choiceAnswers.state, "pending")));
    const [r] = await tx
      .insert(choiceAnswers)
      .values({ id: id("cha"), linkId: link.id, revision: link.revision, ...input, ip: input.ip.slice(0, 100), userAgent: input.userAgent.slice(0, 400) })
      .returning();
    return r!;
  });
}

const answer = async (db: Db, answerId: string, set: { state: ChoiceState; reply?: string; by: string }): Promise<ChoiceAnswerRow> => {
  const [r] = await db
    .update(choiceAnswers)
    .set({ state: set.state, reply: set.reply ?? "", answeredByName: set.by, answeredAt: new Date() })
    .where(and(eq(choiceAnswers.id, answerId), eq(choiceAnswers.state, "pending")))
    .returning();
  if (!r) throw new ChoiceMovedOnError("This choice was answered or replaced while you were looking at it. Reload to see where it stands.");
  return r;
};

/** Send a choice back to the client with a note; they can change it and send it again. */
export const sendBackChoice = (db: Db, answerId: string, input: { reply: string; by: string }) => answer(db, answerId, { state: "sent_back", ...input });

/**
 * Approve a choice: every flowmap it changes is saved with the chosen products,
 * all of them or none. How each was before is kept as a named version, so the
 * tiers can be brought back. `designs` were worked out on the versions given.
 */
export async function approveChoice(db: Db, answerId: string, input: { designs: { optionId: string; version: number; design: RoomDesign }[]; by: string; client: string }): Promise<{ answer: ChoiceAnswerRow; saved: RoomOptionRow[] }> {
  return db.transaction(async (t) => {
    const tx = t as unknown as Db;
    const done = await answer(tx, answerId, { state: "approved", by: input.by });
    const saved: RoomOptionRow[] = [];
    for (const d of input.designs) {
      const before = await getOption(tx, d.optionId);
      if (before.deletedAt) throw new NotFoundError(`${before.name} is in Recently Deleted. Restore it first.`);
      await keepFlowmapVersion(tx, before, "saved", { name: "Before the client's choice", description: "With every budget tier." });
      const row = await saveDesign(tx, d.optionId, d.version, d.design, input.by);
      await keepFlowmapVersion(tx, row, "saved", { name: `${input.client}'s choice`, description: `Approved by ${input.by}.` });
      saved.push(row);
    }
    return { answer: done, saved };
  });
}
