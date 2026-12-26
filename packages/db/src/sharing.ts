import { and, eq, inArray, isNull, or } from "drizzle-orm";
import { rightsOf, type SeatRights } from "@signal/core";
import type { Db } from "./client";
import { ForbiddenError, avatarVersion } from "./accounts";
import { NotFoundError } from "./repo";
import {
  projectLinkVisits,
  projectMembers,
  projects,
  roomOptions,
  rooms,
  teamMembers,
  teams,
  users,
  type GeneralAccess,
  type ProjectRole,
  type TeamRole,
} from "./schema";

export type { GeneralAccess, ProjectRole };

/** Who is asking: invitations by email count only once the email is confirmed. */
export interface Viewer {
  id: string;
  email: string;
  emailVerified?: boolean;
}

/** What one person may do with a project. */
export interface ProjectAccess {
  projectId: string;
  teamId: string;
  role: ProjectRole;
  /** May change who has access: anyone who can edit. */
  canShare: boolean;
  /** Through which way they have access, the strongest one. */
  via: "admin" | "owner" | "invited" | "team" | "link";
  /**
   * For a member of the project's team (not an owner or admin): their seat
   * type's rights per kind of file, which cap `role` (see capRight in core).
   */
  rights?: SeatRights;
}

const better = (a: ProjectRole | null, b: ProjectRole | null): ProjectRole | null => (a === "edit" || b === "edit" ? "edit" : (a ?? b));

type ProjectRow = { id: string; teamId: string | null; ownerId: string | null; generalAccess: GeneralAccess; generalRole: ProjectRole; deletedAt: Date | null };

/**
 * Access to many projects at once. The rules, strongest wins:
 *  - the owning team's owners and admins: edit;
 *  - the project's owner, while in its team: edit;
 *  - people invited by email (confirmed): their role;
 *  - anyone in the owning team, unless only invited people have access: the general role;
 *  - with link sharing on, anyone who has opened the link: the general role.
 * A member on a viewer seat sees the same projects as anyone in the team (and
 * those they own or are invited to) but only to view: seats decide who edits.
 * Projects in the Trash count too (the Trash page needs them); callers hide them.
 */
async function accessFor(db: Db, viewer: Viewer, rows: ProjectRow[], visited: Set<string>): Promise<Map<string, ProjectAccess>> {
  const out = new Map<string, ProjectAccess>();
  if (!rows.length) return out;
  const ids = rows.map((r) => r.id);
  const memberships = await db
    .select({ teamId: teamMembers.teamId, role: teamMembers.role, seat: teamMembers.seat, rights: teamMembers.rights })
    .from(teamMembers)
    .where(eq(teamMembers.userId, viewer.id));
  const myTeams = new Map(memberships.map((m) => [m.teamId, m.role as TeamRole] as const));
  const myRights = new Map(memberships.filter((m) => m.role === "member").map((m) => [m.teamId, rightsOf(m.role, m.seat, m.rights)] as const));
  // A viewer seat in a team can open its projects but never edit them, whatever else would allow it.
  const viewerSeat = new Set(memberships.filter((m) => m.role === "member" && m.seat === "viewer").map((m) => m.teamId));
  const invited = viewer.emailVerified
    ? new Map(
        (
          await db
            .select({ projectId: projectMembers.projectId, role: projectMembers.role })
            .from(projectMembers)
            .where(and(eq(projectMembers.email, viewer.email.toLowerCase()), inArray(projectMembers.projectId, ids)))
        ).map((m) => [m.projectId, m.role as ProjectRole] as const),
      )
    : new Map<string, ProjectRole>();
  for (const p of rows) {
    if (!p.teamId) continue;
    const teamRole = myTeams.get(p.teamId);
    if (teamRole === "owner" || teamRole === "admin") {
      out.set(p.id, { projectId: p.id, teamId: p.teamId, role: "edit", canShare: true, via: "admin" });
      continue;
    }
    if (teamRole && viewerSeat.has(p.teamId)) {
      const can = p.ownerId === viewer.id || invited.has(p.id) || p.generalAccess !== "invited";
      if (can) out.set(p.id, { projectId: p.id, teamId: p.teamId, role: "view", canShare: false, via: p.ownerId === viewer.id ? "owner" : invited.has(p.id) ? "invited" : "team" });
      continue;
    }
    if (teamRole && p.ownerId === viewer.id) {
      out.set(p.id, { projectId: p.id, teamId: p.teamId, role: "edit", canShare: true, via: "owner" });
      continue;
    }
    const inv = invited.get(p.id) ?? null;
    const team = teamRole && p.generalAccess !== "invited" ? p.generalRole : null;
    const link = p.generalAccess === "link" && visited.has(p.id) ? p.generalRole : null;
    const role = better(better(inv, team), link);
    if (!role) continue;
    const via = inv === role ? "invited" : team === role ? "team" : "link";
    out.set(p.id, { projectId: p.id, teamId: p.teamId, role, canShare: role === "edit", via });
  }
  // A member's seat type caps what they may do with each kind of file in their team's projects.
  for (const a of out.values()) {
    const rights = myRights.get(a.teamId);
    if (rights && Object.values(rights).some((r) => r !== "edit")) a.rights = rights;
  }
  return out;
}

const projectRow = {
  id: projects.id,
  teamId: projects.teamId,
  ownerId: projects.ownerId,
  generalAccess: projects.generalAccess,
  generalRole: projects.generalRole,
  deletedAt: projects.deletedAt,
};

/**
 * What this person may do with one project, or null when they have no access
 * (callers answer "not found", so a project's existence isn't revealed).
 * `openedByLink`: they are opening it now; with link sharing on, that grants
 * the general role and lists it under their Shared with me.
 */
export async function projectAccess(db: Db, viewer: Viewer, projectId: string, openedByLink = false): Promise<ProjectAccess | null> {
  const [p] = await db.select(projectRow).from(projects).where(eq(projects.id, projectId));
  if (!p) return null;
  const visited = new Set<string>();
  if (p.generalAccess === "link") {
    const [v] = await db
      .select({ p: projectLinkVisits.projectId })
      .from(projectLinkVisits)
      .where(and(eq(projectLinkVisits.projectId, projectId), eq(projectLinkVisits.userId, viewer.id)));
    if (v) visited.add(projectId);
    else if (openedByLink) {
      await db.insert(projectLinkVisits).values({ projectId, userId: viewer.id }).onConflictDoNothing();
      visited.add(projectId);
    }
  }
  return (await accessFor(db, viewer, [p as ProjectRow], visited)).get(projectId) ?? null;
}

/** Every project this person can open, in any team, with their access. */
export async function accessibleProjects(db: Db, viewer: Viewer): Promise<Map<string, ProjectAccess>> {
  const teamIds = (await db.select({ t: teamMembers.teamId }).from(teamMembers).where(eq(teamMembers.userId, viewer.id))).map((m) => m.t);
  const invitedIds = viewer.emailVerified
    ? (await db.select({ p: projectMembers.projectId }).from(projectMembers).where(eq(projectMembers.email, viewer.email.toLowerCase()))).map((m) => m.p)
    : [];
  const visitedIds = (await db.select({ p: projectLinkVisits.projectId }).from(projectLinkVisits).where(eq(projectLinkVisits.userId, viewer.id))).map(
    (v) => v.p,
  );
  const conds = [
    teamIds.length ? inArray(projects.teamId, teamIds) : undefined,
    invitedIds.length ? inArray(projects.id, invitedIds) : undefined,
    visitedIds.length ? inArray(projects.id, visitedIds) : undefined,
  ].filter((c) => c !== undefined);
  if (!conds.length) return new Map();
  const rows = await db.select(projectRow).from(projects).where(or(...conds));
  return accessFor(db, viewer, rows as ProjectRow[], new Set(visitedIds));
}

/** When the project was moved to the Trash; null while it isn't there. */
export async function getProjectDeletedAt(db: Db, projectId: string): Promise<Date | null> {
  const [p] = await db.select({ at: projects.deletedAt }).from(projects).where(eq(projects.id, projectId));
  return p?.at ?? null;
}

export async function projectOfRoom(db: Db, roomId: string): Promise<string | null> {
  const [r] = await db.select({ p: rooms.projectId }).from(rooms).where(eq(rooms.id, roomId));
  return r?.p ?? null;
}
export async function projectOfOption(db: Db, optionId: string): Promise<string | null> {
  const [r] = await db
    .select({ p: rooms.projectId })
    .from(roomOptions)
    .innerJoin(rooms, eq(rooms.id, roomOptions.roomId))
    .where(eq(roomOptions.id, optionId));
  return r?.p ?? null;
}

/** One row in the Share dialog's list of people. */
export interface ShareMember {
  email: string;
  name: string;
  /** Has an account with this email (confirmed). False: they get access when they sign up and confirm it. */
  joined: boolean;
  role: ProjectRole;
  /** In the project's team. */
  inTeam: boolean;
}

export interface ProjectSharing {
  projectId: string;
  projectName: string;
  teamName: string;
  /** False when the team turned off "Anyone with the link" (TeamSettings.linkSharing). */
  linkSharing: boolean;
  generalAccess: GeneralAccess;
  generalRole: ProjectRole;
  members: ShareMember[];
  /** The team's owners and admins, who can always edit. */
  admins: { id: string; email: string; name: string; avatar: string | null }[];
  /** Who owns the project (null for an old project nobody owns). */
  owner: { id: string; email: string; name: string; avatar: string | null } | null;
}

export async function getSharing(db: Db, projectId: string): Promise<ProjectSharing> {
  const [p] = await db
    .select({ id: projects.id, name: projects.name, teamId: projects.teamId, ownerId: projects.ownerId, teamName: teams.name, teamSettings: teams.settings, generalAccess: projects.generalAccess, generalRole: projects.generalRole })
    .from(projects)
    .innerJoin(teams, eq(teams.id, projects.teamId))
    .where(eq(projects.id, projectId));
  if (!p) throw new NotFoundError(`Project ${projectId} not found`);
  const rows = await db
    .select({ email: projectMembers.email, role: projectMembers.role, createdAt: projectMembers.createdAt })
    .from(projectMembers)
    .where(eq(projectMembers.projectId, projectId))
    .orderBy(projectMembers.createdAt);
  const accounts = rows.length
    ? await db
        .select({ id: users.id, email: users.email, name: users.name, avatarKey: users.avatarKey, verified: users.emailVerifiedAt })
        .from(users)
        .where(inArray(users.email, rows.map((r) => r.email)))
    : [];
  const team = await db
    .select({ userId: teamMembers.userId, role: teamMembers.role, email: users.email, name: users.name, avatarKey: users.avatarKey })
    .from(teamMembers)
    .innerJoin(users, eq(users.id, teamMembers.userId))
    .where(eq(teamMembers.teamId, p.teamId!));
  const teamEmails = new Set(team.map((t) => t.email));
  return {
    projectId: p.id,
    projectName: p.name,
    teamName: p.teamName,
    linkSharing: p.teamSettings.linkSharing !== false,
    generalAccess: p.generalAccess as GeneralAccess,
    generalRole: p.generalRole as ProjectRole,
    members: rows.map((r) => {
      const a = accounts.find((x) => x.email === r.email);
      return { id: a?.verified ? a.id : null, avatar: a?.verified ? avatarVersion(a.avatarKey) : null, email: r.email, name: a?.name ?? "", joined: !!a?.verified, role: r.role as ProjectRole, inTeam: teamEmails.has(r.email) };
    }),
    admins: team.filter((t) => t.role !== "member").map((t) => ({ id: t.userId, email: t.email, name: t.name, avatar: avatarVersion(t.avatarKey) })),
    owner: (() => {
      const o = team.find((t) => t.userId === p.ownerId);
      return o ? { id: o.userId, email: o.email, name: o.name, avatar: avatarVersion(o.avatarKey) } : null;
    })(),
  };
}

export async function setGeneralAccess(db: Db, projectId: string, generalAccess: GeneralAccess, generalRole: ProjectRole): Promise<void> {
  await db.update(projects).set({ generalAccess, generalRole }).where(eq(projects.id, projectId));
  // Turning link sharing off ends the access people had from the link.
  if (generalAccess !== "link") await db.delete(projectLinkVisits).where(eq(projectLinkVisits.projectId, projectId));
}

/** Invite people by email, or change their role if already invited. Returns the emails newly invited. */
export async function inviteToProject(db: Db, projectId: string, emails: string[], role: ProjectRole, by: string): Promise<string[]> {
  const clean = [...new Set(emails.map((e) => e.trim().toLowerCase()).filter(Boolean))];
  if (!clean.length) throw new ForbiddenError("Add at least one email address.");
  const existing = new Set(
    (await db.select({ e: projectMembers.email }).from(projectMembers).where(and(eq(projectMembers.projectId, projectId), inArray(projectMembers.email, clean)))).map(
      (r) => r.e,
    ),
  );
  for (const email of clean)
    await db
      .insert(projectMembers)
      .values({ projectId, email, role, invitedBy: by })
      .onConflictDoUpdate({ target: [projectMembers.projectId, projectMembers.email], set: { role, updatedAt: new Date() } });
  return clean.filter((e) => !existing.has(e));
}

export async function setProjectMemberRole(db: Db, projectId: string, email: string, role: ProjectRole): Promise<void> {
  const r = await db
    .update(projectMembers)
    .set({ role, updatedAt: new Date() })
    .where(and(eq(projectMembers.projectId, projectId), eq(projectMembers.email, email.toLowerCase())))
    .returning();
  if (!r.length) throw new NotFoundError(`${email} isn't invited to this project`);
}

export async function removeProjectMember(db: Db, projectId: string, email: string): Promise<void> {
  await db.delete(projectMembers).where(and(eq(projectMembers.projectId, projectId), eq(projectMembers.email, email.toLowerCase())));
}

/** Projects shared with this person from teams they aren't in (their "Shared with me"). Not in the Trash. */
export async function sharedWithMe(db: Db, viewer: Viewer): Promise<Map<string, ProjectAccess>> {
  const mine = new Set((await db.select({ t: teamMembers.teamId }).from(teamMembers).where(eq(teamMembers.userId, viewer.id))).map((m) => m.t));
  const all = await accessibleProjects(db, viewer);
  const ids = [...all.values()].filter((a) => !mine.has(a.teamId)).map((a) => a.projectId);
  if (!ids.length) return new Map();
  const live = new Set((await db.select({ id: projects.id }).from(projects).where(and(inArray(projects.id, ids), isNull(projects.deletedAt)))).map((r) => r.id));
  return new Map([...all].filter(([id]) => live.has(id)));
}
