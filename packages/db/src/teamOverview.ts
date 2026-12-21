import { and, desc, eq, inArray, isNull } from "drizzle-orm";
import { exchangeRate, generateBom, resolvePricing, stageRank, type OptionStatus, type ProductLookup, type ProjectStage } from "@signal/core";
import type { Db } from "./client";
import { approvalLinks, projectLinkVisits, projects, roomOptions, rooms, teams, users } from "./schema";

/**
 * The team admin's Overview: every live project with the stage it has reached
 * and what its BOMs are worth, plus the client approval links. Computed in
 * TypeScript from whole-team reads (designs included, for the BOM totals);
 * fine for teams with hundreds of projects. Shapes match TeamOverview in
 * @signal/client.
 */

const OPTION_RANK: Record<OptionStatus, number> = { mapping: 0, bom_review: 1, approved: 2 };
const OPTION_STAGE: Record<OptionStatus, ProjectStage> = { mapping: "design", bom_review: "bom_review", approved: "approved" };

export async function teamOverview(db: Db, teamId: string, lookup: ProductLookup) {
  const [team] = await db.select({ settings: teams.settings }).from(teams).where(eq(teams.id, teamId));
  const teamPricing = resolvePricing(team?.settings);

  const all = await db
    .select({
      id: projects.id,
      name: projects.name,
      client: projects.client,
      pricing: projects.pricing,
      ownerId: projects.ownerId,
      ownerName: users.name,
      ownerEmail: users.email,
      generalAccess: projects.generalAccess,
      createdAt: projects.createdAt,
      updatedAt: projects.updatedAt,
      deletedAt: projects.deletedAt,
    })
    .from(projects)
    .leftJoin(users, eq(users.id, projects.ownerId))
    .where(eq(projects.teamId, teamId));
  const live = all.filter((p) => !p.deletedAt);
  const ids = live.map((p) => p.id);

  const roomRows = ids.length
    ? await db
        .select({ id: rooms.id, projectId: rooms.projectId, updatedAt: rooms.updatedAt })
        .from(rooms)
        .where(and(inArray(rooms.projectId, ids), isNull(rooms.deletedAt)))
    : [];
  const roomIds = roomRows.map((r) => r.id);
  const optionRows = roomIds.length
    ? await db
        .select({ id: roomOptions.id, roomId: roomOptions.roomId, name: roomOptions.name, status: roomOptions.status, version: roomOptions.version, design: roomOptions.design, updatedAt: roomOptions.updatedAt })
        .from(roomOptions)
        .where(and(inArray(roomOptions.roomId, roomIds), isNull(roomOptions.deletedAt)))
    : [];
  const optionIds = optionRows.map((o) => o.id);
  const linkRows = optionIds.length
    ? await db
        .select({
          id: approvalLinks.id,
          optionId: approvalLinks.optionId,
          version: approvalLinks.version,
          clientName: approvalLinks.clientName,
          sentBy: approvalLinks.createdByName,
          sentAt: approvalLinks.createdAt,
          revokedAt: approvalLinks.revokedAt,
          decision: approvalLinks.decision,
          decidedName: approvalLinks.decidedName,
          decidedAt: approvalLinks.decidedAt,
        })
        .from(approvalLinks)
        .where(inArray(approvalLinks.optionId, optionIds))
        .orderBy(desc(approvalLinks.createdAt))
    : [];

  const roomProject = new Map(roomRows.map((r) => [r.id, r.projectId]));
  const optionById = new Map(optionRows.map((o) => [o.id, o]));
  const projectById = new Map(live.map((p) => [p.id, p]));
  // A link still waiting on the client: not revoked, no decision, and the flowmap hasn't changed since.
  const isOpen = (l: (typeof linkRows)[number]) => !l.revokedAt && !l.decision && optionById.get(l.optionId)!.version === l.version;
  const waiting = new Set(linkRows.filter(isOpen).map((l) => roomProject.get(optionById.get(l.optionId)!.roomId)));
  const clientApproved = new Set(linkRows.filter((l) => l.decision === "approved").map((l) => l.optionId));

  const out = live.map((p) => {
    const myRooms = roomRows.filter((r) => r.projectId === p.id);
    const myOptions = optionRows.filter((o) => roomProject.get(o.roomId) === p.id);
    // The furthest-along stage of any of its flowmaps.
    let stage: ProjectStage = "survey";
    for (const o of myOptions) {
      const s: ProjectStage = clientApproved.has(o.id) ? "approved" : OPTION_STAGE[o.status];
      if (stageRank(s) > stageRank(stage)) stage = s;
    }
    if (waiting.has(p.id) && stageRank("with_client") > stageRank(stage)) stage = "with_client";

    // Value: per room, the BOM of its furthest-along flowmap (alternatives aren't added up).
    const pricing = resolvePricing(team?.settings, p.pricing);
    let value: number | null = null;
    let valuePartial = false;
    for (const r of myRooms) {
      const best = myOptions
        .filter((o) => o.roomId === r.id)
        .sort((a, b) => OPTION_RANK[b.status] - OPTION_RANK[a.status] || b.updatedAt.getTime() - a.updatedAt.getTime())[0];
      if (!best) continue;
      const total = generateBom(best.design, lookup, pricing).grandTotal;
      if (!total) continue;
      const rate = exchangeRate(teamPricing, total.currency, teamPricing.currency);
      if (rate === null) {
        valuePartial = true;
        continue;
      }
      value = (value ?? 0) + Math.round(total.amount * rate);
    }
    const lastTouch = Math.max(p.updatedAt.getTime(), ...myRooms.map((r) => r.updatedAt.getTime()), ...myOptions.map((o) => o.updatedAt.getTime()));
    return {
      id: p.id,
      name: p.name,
      client: p.client,
      ownerName: p.ownerId ? p.ownerName || p.ownerEmail || "" : "",
      stage,
      rooms: myRooms.length,
      flowmaps: myOptions.length,
      value,
      valuePartial,
      createdAt: p.createdAt.toISOString(),
      updatedAt: new Date(lastTouch).toISOString(),
    };
  });

  return {
    generatedAt: new Date().toISOString(),
    currency: teamPricing.currency,
    projects: out.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
    trashed: all.length - live.length,
    approvals: linkRows.map((l) => {
      const o = optionById.get(l.optionId)!;
      const p = projectById.get(roomProject.get(o.roomId)!)!;
      return {
        id: l.id,
        projectId: p.id,
        projectName: p.name,
        flowmapName: o.name,
        version: l.version,
        clientName: l.clientName,
        sentBy: l.sentBy,
        sentAt: l.sentAt.toISOString(),
        decision: l.decision,
        decidedName: l.decidedName,
        decidedAt: l.decidedAt?.toISOString() ?? null,
        revoked: !!l.revokedAt,
        /** The flowmap changed after the link was made, so the client can't decide on it any more. */
        superseded: !l.decision && !l.revokedAt && o.version !== l.version,
      };
    }),
    unowned: live.filter((p) => !p.ownerId).map((p) => ({ id: p.id, name: p.name })),
    linkShared: live.filter((p) => p.generalAccess === "link").length,
  };
}

/** Turn "Anyone with the link" off on every project in a team: they go to team access. Returns how many changed. */
export async function endLinkSharing(db: Db, teamId: string): Promise<number> {
  const changed = await db
    .update(projects)
    .set({ generalAccess: "team" })
    .where(and(eq(projects.teamId, teamId), eq(projects.generalAccess, "link")))
    .returning({ id: projects.id });
  // Like setGeneralAccess: people who only had it through the link lose it.
  if (changed.length) await db.delete(projectLinkVisits).where(inArray(projectLinkVisits.projectId, changed.map((c) => c.id)));
  return changed.length;
}
