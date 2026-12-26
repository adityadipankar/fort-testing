import { randomUUID } from "node:crypto";
import { and, desc, eq, inArray, lt, or, sql } from "drizzle-orm";
import type { Db } from "./client";
import { ForbiddenError, avatarVersion } from "./accounts";
import { NotFoundError } from "./repo";
import { auditEvents, projectLinkVisits, projectMembers, projects, roomOptions, rooms, teamMembers, users } from "./schema";

/**
 * The kinds of things the audit log records. The part before the dot is what
 * it happened to; `AUDIT_CATEGORY` sorts them for the Team page's filters.
 */
export type AuditAction =
  | "project.created"
  | "project.renamed"
  | "project.trashed"
  | "project.restored"
  | "project.owner_changed"
  | "project.access_changed"
  | "project.shared"
  | "project.share_role_changed"
  | "project.unshared"
  | "project.exported"
  | "sketch.created"
  | "sketch.trashed"
  | "sketch.restored"
  | "sketch.submitted"
  | "sketch.version_created"
  | "sketch.reopened"
  | "sketch.moved"
  | "sketch.exported"
  | "flowmap.created"
  | "flowmap.renamed"
  | "flowmap.trashed"
  | "flowmap.restored"
  | "flowmap.status_changed"
  | "flowmap.approved"
  | "flowmap.unapproved"
  | "flowmap.exported"
  | "flowmap.version_named"
  | "flowmap.version_restored"
  | "flowmap.approval_link_created"
  | "flowmap.approval_link_revoked"
  | "flowmap.client_approved"
  | "flowmap.client_changes_requested"
  | "project.proposal_link_created"
  | "project.proposal_link_revoked"
  | "project.proposal_accepted"
  | "project.drawings_issued"
  | "project.drawings_issue_removed"
  | "project.drawings_version_saved"
  | "project.drawings_version_removed"
  | "project.drawings_shared"
  | "project.drawings_unshared"
  | "project.choice_link_created"
  | "project.choice_link_updated"
  | "project.choice_link_revoked"
  | "project.choice_received"
  | "project.choice_approved"
  | "project.choice_sent_back"
  | "project.invoice_created"
  | "project.invoice_filled"
  | "project.invoice_sent"
  | "project.invoice_voided"
  | "project.invoice_deleted"
  | "project.invoice_payment_recorded"
  | "project.invoice_payment_removed"
  | "project.billing_schedule_changed"
  | "team.invoices_exported"
  | "team.invoicing_changed"
  | "team.accounting_connected"
  | "team.accounting_disconnected"
  | "team.accounting_changed"
  | "project.invoice_pushed"
  | "flowmap.bom_unlinked"
  | "flowmap.bom_relinked"
  | "team.renamed"
  | "team.logo_changed"
  | "team.invite_created"
  | "team.invite_revoked"
  | "team.member_joined"
  | "team.role_changed"
  | "team.seat_changed"
  | "team.seat_requested"
  | "team.seat_request_declined"
  | "team.member_removed"
  | "team.member_left"
  | "team.api_key_created"
  | "team.api_key_revoked"
  | "team.agent_connected"
  | "team.agent_disconnected"
  | "team.webhook_created"
  | "team.webhook_updated"
  | "team.webhook_deleted"
  | "team.template_saved"
  | "team.template_deleted"
  | "team.font_added"
  | "team.font_removed"
  | "team.security_changed"
  | "team.price_list_imported"
  | "team.library_merged"
  | "team.catalog_sharing_changed"
  | "team.catalog_item_changed";

export type AuditCategory = "created" | "shared" | "approved" | "deleted" | "exported" | "team" | "other";

export function auditCategory(action: string): AuditCategory {
  if (action.startsWith("team.")) return "team";
  if (action.endsWith(".created")) return "created";
  if (/\.(shared|unshared|share_role_changed|access_changed|owner_changed|approval_link_created|approval_link_revoked|proposal_link_created|proposal_link_revoked|drawings_issued|drawings_issue_removed|drawings_shared|drawings_unshared|choice_link_created|choice_link_updated|choice_link_revoked)$/.test(action)) return "shared";
  if (/\.(approved|unapproved|submitted|reopened|status_changed|client_approved|client_changes_requested|proposal_accepted|choice_received|choice_approved|choice_sent_back)$/.test(action)) return "approved";
  if (/\.(trashed|restored)$/.test(action)) return "deleted";
  if (action.endsWith(".exported")) return "exported";
  return "other";
}

const CATEGORY_ACTIONS = (c: AuditCategory) =>
  (
    [
      "project.created", "project.renamed", "project.trashed", "project.restored", "project.owner_changed", "project.access_changed",
      "project.shared", "project.share_role_changed", "project.unshared", "project.exported", "sketch.created", "sketch.trashed",
      "sketch.restored", "sketch.submitted", "sketch.version_created", "sketch.reopened", "sketch.moved", "sketch.exported", "flowmap.created", "flowmap.renamed",
      "flowmap.trashed", "flowmap.restored", "flowmap.status_changed", "flowmap.approved", "flowmap.unapproved", "flowmap.exported", "flowmap.version_named", "flowmap.version_restored",
      "flowmap.approval_link_created", "flowmap.approval_link_revoked", "flowmap.client_approved", "flowmap.client_changes_requested",
      "project.proposal_link_created", "project.proposal_link_revoked", "project.proposal_accepted",
      "project.drawings_issued", "project.drawings_issue_removed", "project.drawings_version_saved", "project.drawings_version_removed", "project.drawings_shared", "project.drawings_unshared",
      "project.choice_link_created", "project.choice_link_updated", "project.choice_link_revoked", "project.choice_received", "project.choice_approved", "project.choice_sent_back",
      "project.invoice_created", "project.invoice_filled", "project.invoice_sent", "project.invoice_voided", "project.invoice_deleted", "project.invoice_payment_recorded", "project.invoice_payment_removed", "project.billing_schedule_changed", "team.invoices_exported", "team.invoicing_changed",
      "team.accounting_connected", "team.accounting_disconnected", "team.accounting_changed", "project.invoice_pushed",
      "flowmap.bom_unlinked", "flowmap.bom_relinked", "team.renamed", "team.logo_changed", "team.invite_created", "team.invite_revoked", "team.member_joined", "team.role_changed", "team.seat_changed",
      "team.seat_requested", "team.seat_request_declined", "team.member_removed",
      "team.member_left", "team.api_key_created", "team.api_key_revoked", "team.agent_connected", "team.agent_disconnected", "team.webhook_created", "team.webhook_updated",
      "team.webhook_deleted", "team.template_saved", "team.template_deleted", "team.font_added", "team.font_removed", "team.security_changed",
      "team.price_list_imported", "team.library_merged", "team.catalog_sharing_changed", "team.catalog_item_changed",
    ] as AuditAction[]
  ).filter((a) => auditCategory(a) === c);

export type AuditTargetKind = "project" | "sketch" | "flowmap" | "member" | "invite" | "team" | "api_key" | "agent" | "webhook" | "template" | "font";

export interface AuditActor {
  id: string;
  name: string;
  email: string;
}

export interface AuditInput {
  teamId: string;
  actor: AuditActor | null;
  action: AuditAction;
  target: { kind: AuditTargetKind; id?: string; name?: string };
  project?: { id: string; name: string } | null;
  details?: Record<string, unknown>;
  at?: Date;
}

export interface AuditEvent {
  id: string;
  at: string;
  /** `avatar` is their picture now, not when it happened. */
  actor: { id: string | null; name: string; email: string; avatar: string | null };
  action: string;
  category: AuditCategory;
  target: { kind: string; id: string; name: string };
  project: { id: string; name: string } | null;
  details: Record<string, unknown>;
}

/** Add one line to a team's audit log. */
export async function recordAudit(db: Db, e: AuditInput): Promise<void> {
  await db.insert(auditEvents).values({
    id: `aud_${randomUUID().replace(/-/g, "").slice(0, 20)}`,
    teamId: e.teamId,
    actorId: e.actor?.id || null,
    actorName: e.actor?.name ?? "",
    actorEmail: e.actor?.email ?? "",
    action: e.action,
    targetKind: e.target.kind,
    targetId: e.target.id ?? "",
    targetName: e.target.name ?? "",
    projectId: e.project?.id ?? null,
    projectName: e.project?.name ?? "",
    details: e.details ?? {},
    ...(e.at ? { createdAt: e.at } : {}),
  });
}

/**
 * What a project, sketch (by room id) or flowmap is called and where it
 * lives, for an audit line. Null when it doesn't exist or has no team.
 */
export async function auditTarget(
  db: Db,
  kind: "project" | "sketch" | "flowmap",
  id: string,
): Promise<{ teamId: string; project: { id: string; name: string }; target: { kind: AuditTargetKind; id: string; name: string } } | null> {
  if (kind === "project") {
    const [p] = await db.select({ id: projects.id, name: projects.name, teamId: projects.teamId }).from(projects).where(eq(projects.id, id));
    if (!p?.teamId) return null;
    return { teamId: p.teamId, project: { id: p.id, name: p.name }, target: { kind, id: p.id, name: p.name } };
  }
  if (kind === "sketch") {
    const [r] = await db
      .select({ id: rooms.id, name: rooms.name, sketchName: rooms.sketchName, projectId: projects.id, projectName: projects.name, teamId: projects.teamId })
      .from(rooms)
      .innerJoin(projects, eq(projects.id, rooms.projectId))
      .where(eq(rooms.id, id));
    if (!r?.teamId) return null;
    return { teamId: r.teamId, project: { id: r.projectId, name: r.projectName }, target: { kind, id: r.id, name: r.sketchName ? `${r.sketchName} (${r.name})` : r.name } };
  }
  const [o] = await db
    .select({ id: roomOptions.id, name: roomOptions.name, roomName: rooms.name, projectId: projects.id, projectName: projects.name, teamId: projects.teamId })
    .from(roomOptions)
    .innerJoin(rooms, eq(rooms.id, roomOptions.roomId))
    .innerJoin(projects, eq(projects.id, rooms.projectId))
    .where(eq(roomOptions.id, id));
  if (!o?.teamId) return null;
  return { teamId: o.teamId, project: { id: o.projectId, name: o.projectName }, target: { kind, id: o.id, name: `${o.name} (${o.roomName})` } };
}

export interface AuditQuery {
  /** Only lines older than this cursor (the last line's `id` from the previous page). */
  before?: string;
  limit?: number;
  category?: AuditCategory;
  actorId?: string;
  projectId?: string;
  /** Only lines about these things (sketch, flowmap or project ids): an item's own history. */
  targetIds?: string[];
}

/** A team's audit log, newest first, a page at a time. */
export async function listAudit(db: Db, teamId: string, q: AuditQuery = {}): Promise<{ events: AuditEvent[]; next: string | null }> {
  const limit = Math.min(Math.max(q.limit ?? 50, 1), 1000);
  let cursor: { at: Date; id: string } | undefined;
  if (q.before) {
    const [b] = await db.select({ at: auditEvents.createdAt, id: auditEvents.id }).from(auditEvents).where(eq(auditEvents.id, q.before));
    if (b) cursor = b;
  }
  const actions = q.category ? CATEGORY_ACTIONS(q.category) : null;
  const rows = await db
    .select()
    .from(auditEvents)
    .where(
      and(
        eq(auditEvents.teamId, teamId),
        cursor ? or(lt(auditEvents.createdAt, cursor.at), and(eq(auditEvents.createdAt, cursor.at), lt(auditEvents.id, cursor.id))) : undefined,
        actions ? (actions.length ? inArray(auditEvents.action, actions) : sql`false`) : undefined,
        q.actorId ? eq(auditEvents.actorId, q.actorId) : undefined,
        q.projectId ? eq(auditEvents.projectId, q.projectId) : undefined,
        q.targetIds ? (q.targetIds.length ? inArray(auditEvents.targetId, q.targetIds) : sql`false`) : undefined,
      ),
    )
    .orderBy(desc(auditEvents.createdAt), desc(auditEvents.id))
    .limit(limit + 1);
  const page = rows.slice(0, limit);
  const actorIds = [...new Set(page.flatMap((r) => (r.actorId ? [r.actorId] : [])))];
  const people = actorIds.length ? await db.select({ id: users.id, avatarKey: users.avatarKey }).from(users).where(inArray(users.id, actorIds)) : [];
  const avatars = new Map(people.map((p) => [p.id, avatarVersion(p.avatarKey)]));
  return {
    events: page.map((r) => ({
      id: r.id,
      at: r.createdAt.toISOString(),
      actor: { id: r.actorId, name: r.actorName, email: r.actorEmail, avatar: (r.actorId && avatars.get(r.actorId)) || null },
      action: r.action,
      category: auditCategory(r.action),
      target: { kind: r.targetKind, id: r.targetId, name: r.targetName },
      project: r.projectId ? { id: r.projectId, name: r.projectName } : null,
      details: r.details,
    })),
    next: rows.length > limit ? page[page.length - 1]!.id : null,
  };
}

const csvCell = (v: unknown) => {
  const s = v === undefined || v === null ? "" : typeof v === "string" ? v : JSON.stringify(v);
  // Cells starting with = + - @ would run as formulas in a spreadsheet.
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};

export function auditToCsv(events: AuditEvent[]): string {
  const head = ["Time (UTC)", "Person", "Email", "Action", "What", "Name", "Project", "Details"];
  const lines = events.map((e) =>
    [e.at, e.actor.name, e.actor.email, e.action, e.target.kind, e.target.name, e.project?.name ?? "", Object.keys(e.details).length ? e.details : ""]
      .map(csvCell)
      .join(","),
  );
  return [head.join(","), ...lines].join("\r\n") + "\r\n";
}

// ------------------------------------------------------------- team admin

export interface TeamProject {
  id: string;
  name: string;
  client: string;
  owner: { id: string; name: string; email: string } | null;
  generalAccess: string;
  generalRole: string;
  /** People invited by email. */
  invitedCount: number;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
}

/** Every project in a team, in the Trash too, with its owner: the admin view. */
export async function listTeamProjects(db: Db, teamId: string): Promise<TeamProject[]> {
  const rows = await db
    .select({
      id: projects.id,
      name: projects.name,
      client: projects.client,
      ownerId: projects.ownerId,
      ownerName: users.name,
      ownerEmail: users.email,
      generalAccess: projects.generalAccess,
      generalRole: projects.generalRole,
      createdAt: projects.createdAt,
      updatedAt: projects.updatedAt,
      deletedAt: projects.deletedAt,
    })
    .from(projects)
    .leftJoin(users, eq(users.id, projects.ownerId))
    .where(eq(projects.teamId, teamId))
    .orderBy(projects.name);
  const counts = rows.length
    ? await db
        .select({ projectId: projectMembers.projectId, n: sql<number>`count(*)::int` })
        .from(projectMembers)
        .where(inArray(projectMembers.projectId, rows.map((r) => r.id)))
        .groupBy(projectMembers.projectId)
    : [];
  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    client: r.client,
    owner: r.ownerId ? { id: r.ownerId, name: r.ownerName ?? "", email: r.ownerEmail ?? "" } : null,
    generalAccess: r.generalAccess,
    generalRole: r.generalRole,
    invitedCount: counts.find((c) => c.projectId === r.id)?.n ?? 0,
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt.toISOString(),
    deletedAt: r.deletedAt?.toISOString() ?? null,
  }));
}

async function isMember(db: Db, teamId: string, userId: string) {
  const [m] = await db.select({ u: teamMembers.userId }).from(teamMembers).where(and(eq(teamMembers.teamId, teamId), eq(teamMembers.userId, userId)));
  return !!m;
}

/** Hand a project to another member of its team. Returns who had it. */
export async function transferProject(db: Db, projectId: string, toUserId: string): Promise<{ from: string | null; teamId: string }> {
  const [p] = await db.select({ teamId: projects.teamId, ownerId: projects.ownerId }).from(projects).where(eq(projects.id, projectId));
  if (!p?.teamId) throw new NotFoundError("Project not found");
  if (!(await isMember(db, p.teamId, toUserId))) throw new ForbiddenError("Projects can only be handed to someone in the team.");
  await db.update(projects).set({ ownerId: toUserId, updatedAt: new Date() }).where(eq(projects.id, projectId));
  return { from: p.ownerId, teamId: p.teamId };
}

/**
 * Before someone leaves a team (or is removed): their projects there pass to
 * `toUserId`, and the access they had to the team's projects by email
 * invitation or by link ends. Returns how many projects changed hands.
 */
export async function handOverProjects(db: Db, teamId: string, userId: string, toUserId: string | null): Promise<number> {
  if (toUserId && (toUserId === userId || !(await isMember(db, teamId, toUserId))))
    throw new ForbiddenError("Their projects can only go to someone who stays in the team.");
  const moved = await db
    .update(projects)
    .set({ ownerId: toUserId })
    .where(and(eq(projects.teamId, teamId), eq(projects.ownerId, userId)))
    .returning({ id: projects.id });
  const teamProjectIds = (await db.select({ id: projects.id }).from(projects).where(eq(projects.teamId, teamId))).map((p) => p.id);
  if (teamProjectIds.length) {
    const [u] = await db.select({ email: users.email }).from(users).where(eq(users.id, userId));
    if (u) await db.delete(projectMembers).where(and(inArray(projectMembers.projectId, teamProjectIds), eq(projectMembers.email, u.email)));
    await db.delete(projectLinkVisits).where(and(inArray(projectLinkVisits.projectId, teamProjectIds), eq(projectLinkVisits.userId, userId)));
  }
  return moved.length;
}

/** The team member who should get a leaver's projects when nobody chose: its longest-standing owner who stays. */
export async function defaultHeir(db: Db, teamId: string, leaving: string): Promise<string | null> {
  const ms = await db
    .select({ userId: teamMembers.userId, role: teamMembers.role, at: teamMembers.createdAt })
    .from(teamMembers)
    .where(eq(teamMembers.teamId, teamId))
    .orderBy(teamMembers.createdAt);
  const stay = ms.filter((m) => m.userId !== leaving);
  return (stay.find((m) => m.role === "owner") ?? stay.find((m) => m.role === "admin") ?? stay[0])?.userId ?? null;
}

