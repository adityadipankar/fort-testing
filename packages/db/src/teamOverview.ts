import { and, desc, eq, inArray, isNull } from "drizzle-orm";
import { exchangeRate, generateBom, resolvePricing, stageOf, type OptionStatus, type ProductLookup, type TrackStep, linkedBoms } from "@signal/core";
import type { Db } from "./client";
import { approvalLinks, bomSheets, invoicePayments, invoices, projectLinkVisits, projects, proposalAcceptances, proposalLinks, proposals, roomOptions, rooms, teams, users } from "./schema";

/**
 * The team admin's Overview: every live project with the stage it has reached
 * and what its BOMs are worth, plus the client approval links. Computed in
 * TypeScript from whole-team reads (designs included, for the BOM totals);
 * fine for teams with hundreds of projects. Shapes match TeamOverview in
 * @signal/client.
 */

const OPTION_RANK: Record<OptionStatus, number> = { mapping: 0, bom_review: 1, approved: 2 };

/** Earliest of some dates, as ISO; undefined with none. */
function first(dates: (Date | string | null | undefined)[]): string | undefined {
  let best: number | undefined;
  for (const d of dates) {
    if (!d) continue;
    const t = typeof d === "string" ? Date.parse(d) : d.getTime();
    if (!Number.isNaN(t) && (best === undefined || t < best)) best = t;
  }
  return best === undefined ? undefined : new Date(best).toISOString();
}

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
        .select({ id: rooms.id, projectId: rooms.projectId, survey: rooms.survey, createdAt: rooms.createdAt, updatedAt: rooms.updatedAt })
        .from(rooms)
        .where(and(inArray(rooms.projectId, ids), isNull(rooms.deletedAt)))
    : [];
  const roomIds = roomRows.map((r) => r.id);
  const optionRows = roomIds.length
    ? await db
        .select({ id: roomOptions.id, roomId: roomOptions.roomId, name: roomOptions.name, status: roomOptions.status, version: roomOptions.version, design: roomOptions.design, createdAt: roomOptions.createdAt, updatedAt: roomOptions.updatedAt })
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

  // The later steps: BOM sheets, proposals and their client links, invoices and what's been paid on them.
  const sheetRows = ids.length ? await db.select({ projectId: bomSheets.projectId, createdAt: bomSheets.createdAt }).from(bomSheets).where(inArray(bomSheets.projectId, ids)) : [];
  const proposalRows = ids.length ? await db.select({ id: proposals.id, projectId: proposals.projectId, createdAt: proposals.createdAt }).from(proposals).where(inArray(proposals.projectId, ids)) : [];
  const proposalIds = proposalRows.map((p) => p.id);
  const sentRows = proposalIds.length
    ? await db
        .select({ proposalId: proposalLinks.proposalId, createdAt: proposalLinks.createdAt, revokedAt: proposalLinks.revokedAt, acceptedAt: proposalLinks.acceptedAt })
        .from(proposalLinks)
        .where(inArray(proposalLinks.proposalId, proposalIds))
    : [];
  const acceptanceRows = proposalIds.length
    ? await db.select({ proposalId: proposalAcceptances.proposalId, acceptedAt: proposalAcceptances.acceptedAt }).from(proposalAcceptances).where(inArray(proposalAcceptances.proposalId, proposalIds))
    : [];
  const invoiceRows = ids.length
    ? await db
        .select({ id: invoices.id, projectId: invoices.projectId, state: invoices.state, total: invoices.total, sentAt: invoices.sentAt })
        .from(invoices)
        .where(and(eq(invoices.teamId, teamId), inArray(invoices.projectId, ids)))
    : [];
  const sentInvoices = invoiceRows.filter((i) => i.state === "sent" && i.sentAt);
  const paymentRows = sentInvoices.length
    ? await db
        .select({ invoiceId: invoicePayments.invoiceId, amount: invoicePayments.amount })
        .from(invoicePayments)
        .where(
          inArray(
            invoicePayments.invoiceId,
            sentInvoices.map((i) => i.id),
          ),
        )
    : [];
  const paidOn = new Map<string, number>();
  for (const r of paymentRows) paidOn.set(r.invoiceId, (paidOn.get(r.invoiceId) ?? 0) + r.amount);
  const proposalProject = new Map(proposalRows.map((p) => [p.id, p.projectId]));

  const roomProject = new Map(roomRows.map((r) => [r.id, r.projectId]));
  const optionById = new Map(optionRows.map((o) => [o.id, o]));
  const projectById = new Map(live.map((p) => [p.id, p]));
  // A link still waiting on the client: not revoked, no decision, and the flowmap hasn't changed since.
  const isOpen = (l: (typeof linkRows)[number]) => !l.revokedAt && !l.decision && optionById.get(l.optionId)!.version === l.version;
  const waiting = new Set(linkRows.filter(isOpen).map((l) => roomProject.get(optionById.get(l.optionId)!.roomId)));

  const out = live.map((p) => {
    const myRooms = roomRows.filter((r) => r.projectId === p.id);
    const myOptions = optionRows.filter((o) => roomProject.get(o.roomId) === p.id);
    // When each step was first reached. A survey counts once something is drawn in it.
    const drawn = myRooms.filter((r) => (r.survey?.areas?.length ?? 0) > 0 || (r.survey?.objects?.length ?? 0) > 0);
    const myProposals = proposalRows.filter((x) => x.projectId === p.id);
    const myLinks = sentRows.filter((l) => proposalProject.get(l.proposalId) === p.id);
    const myInvoices = sentInvoices.filter((i) => i.projectId === p.id);
    const track: Partial<Record<TrackStep, string>> = {};
    const set = (step: TrackStep, at: string | undefined) => at && (track[step] = at);
    set("survey", first(drawn.map((r) => r.createdAt)));
    set("flowmap", first(myOptions.map((o) => o.createdAt)));
    set("bom", first([...myOptions.flatMap((o) => linkedBoms(o.design).map((b) => b.createdAt)), ...sheetRows.filter((x) => x.projectId === p.id).map((x) => x.createdAt)]));
    set("proposal", first(myProposals.map((x) => x.createdAt)));
    set("sent", first(myLinks.filter((l) => !l.revokedAt || l.acceptedAt).map((l) => l.createdAt)));
    set("accepted", first([...myLinks.map((l) => l.acceptedAt), ...acceptanceRows.filter((a) => proposalProject.get(a.proposalId) === p.id).map((a) => a.acceptedAt)]));
    set("invoiced", first(myInvoices.map((i) => i.sentAt)));
    const invoiced = myInvoices.reduce((sum, i) => sum + i.total, 0);
    const paid = myInvoices.reduce((sum, i) => sum + Math.min(i.total, paidOn.get(i.id) ?? 0), 0);
    const stage = stageOf(track);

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
      if (!total || !total.amount) continue;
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
      track,
      /** Sent invoices: how many, and whether all are paid in full. */
      invoices: myInvoices.length,
      paid: myInvoices.length > 0 && paid >= invoiced,
      /** The flowmap approval links waiting on the client. */
      awaitingApproval: waiting.has(p.id),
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
