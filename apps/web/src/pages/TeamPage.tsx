import type { BillingInfo, TeamInfo, TeamProject, TeamRole, TeamSeat } from "@signal/client";
import { DEFAULT_CABLE_ID_PATTERN, FILE_KINDS, FILE_RIGHT_LABEL, PLANS, SEAT_TYPES, SEAT_TYPE_LABEL, domainAllowed, formatCableId, isCableIdPattern, isPaidRights, seatTypeOf, type FileRight, type SeatKind, type SeatRights } from "@signal/core";
import { Fragment, useCallback, useEffect, useMemo, useState, useRef } from "react";
import { api, ApiError } from "../api";
import { linkProps, navigate, useLocation } from "../router";
import { setSession, useSession } from "../session";
import { AccountMenu } from "../ui/AccountMenu";
import { Avatar } from "../ui/Avatar";
import { AuthLayout } from "./AuthPage";
import { Icon } from "../ui/Icon";
import { toast } from "../ui/Toast";
import { RemoveMemberDialog, TeamActivity, TeamProjects } from "./TeamAdmin";
import { TeamIntegrations } from "./TeamIntegrations";
import { TeamAccounting } from "./TeamAccounting";
import { SecurityPanel, TeamOverviewPanel, TeamReports, TeamTracker } from "./TeamOverview";
import { timeAgo } from "../editor/Comments";
import { PricingBlock } from "./TeamPricing";
import { InvoicingBlock } from "../invoice/InvoicingBlock";
import { confirmDialog } from "../ui/Dialog";

const ROLE_LABEL: Record<TeamRole, string> = { owner: "Owner", admin: "Admin", member: "Member" };
const ROLE_HELP: Record<TeamRole, string> = {
  owner: "Everything, including roles and removing owners",
  admin: "Invite and remove members, manage every project, see the activity log",
  member: "Survey, map and edit projects",
};

const SEAT_LABEL: Record<TeamSeat, string> = { editor: "Editor", viewer: "Viewer" };
const SEAT_HELP: Record<TeamSeat, string> = {
  editor: "Paid seat: makes and changes surveys, flowmaps, BOMs and proposals",
  viewer: "Free seat: opens every team project and comments, but can't change anything",
};
type Member = TeamInfo["members"][number];
/** Owners and admins always have an editor seat; older servers send no seat (= editor). */
const seatOf = (m: Member): TeamSeat => (m.role === "member" && m.seat === "viewer" ? "viewer" : "editor");

export const inviteUrl = (code: string) => `${location.origin}/join?invite=${encodeURIComponent(code)}`;

/** The team admin area's sections, in the left menu's order. Members see only the plain team page. */
export type TeamSection = "overview" | "tracker" | "people" | "projects" | "activity" | "reports" | "settings" | "security" | "accounting" | "integrations";
const SECTIONS: { section: TeamSection; label: string; icon: "chart" | "list" | "users" | "folder" | "history" | "download" | "settings" | "lock" | "plugs" | "sync" }[] = [
  { section: "overview", label: "Overview", icon: "chart" },
  { section: "tracker", label: "Project tracker", icon: "list" },
  { section: "people", label: "People", icon: "users" },
  { section: "projects", label: "Projects", icon: "folder" },
  { section: "activity", label: "Activity log", icon: "history" },
  { section: "reports", label: "Reports", icon: "download" },
  { section: "settings", label: "Settings", icon: "settings" },
  { section: "security", label: "Security", icon: "lock" },
  { section: "accounting", label: "Accounting", icon: "sync" },
  { section: "integrations", label: "API and webhooks", icon: "plugs" },
];
export const TEAM_SECTIONS = SECTIONS.map((s) => s.section);
const sectionPath = (s: TeamSection) => (s === "overview" ? "/team" : `/team/${s}`);
/** Links from before the admin area (/team?tab=…) still land in the right place. */
const OLD_TABS: Record<string, TeamSection> = { members: "people", projects: "projects", activity: "activity", integrations: "integrations", accounting: "accounting" };

/**
 * The team: for owners and admins a console with a left menu (Overview,
 * People, Projects, Activity log, Reports, Settings, Security, API and
 * webhooks); for members a single page with the team's people and their seat.
 */
export function TeamPage({ section = "overview" }: { section?: TeamSection }) {
  const session = useSession()!;
  const { query } = useLocation();
  const [projects, setProjects] = useState<TeamProject[] | null>(null);
  const [removing, setRemoving] = useState<TeamInfo["members"][number] | null>(null);
  const [info, setInfo] = useState<TeamInfo | null>(null);
  const [error, setError] = useState("");
  const [billing, setBilling] = useState<BillingInfo | null>(null);

  const load = useCallback(() => {
    api.billing().then(setBilling, () => setBilling(null));
    return api.team().then(setInfo, (e) => setError(e instanceof ApiError ? e.message : "Couldn't load the team."));
  }, []);
  useEffect(() => {
    load();
  }, [load, session.team.id]);

  const run = async (f: () => Promise<unknown>) => {
    setError("");
    try {
      await f();
      await load();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Something went wrong. Try again.");
    }
  };

  const isAdmin = session.role !== "member";
  const oldTab = query.get("tab");
  useEffect(() => {
    if (oldTab && OLD_TABS[oldTab]) {
      const q = new URLSearchParams(query);
      q.delete("tab");
      navigate(`${sectionPath(OLD_TABS[oldTab]!)}${q.size ? `?${q}` : ""}`, { replace: true });
    }
  }, [oldTab, query]);
  const loadProjects = useCallback(() => {
    if (isAdmin) api.teamProjects().then(setProjects, () => setProjects([]));
  }, [isAdmin]);
  useEffect(() => {
    loadProjects();
  }, [loadProjects, session.team.id, section]);
  const owned = (userId: string) => (projects ?? []).filter((p) => p.owner?.id === userId).length;

  const removeDialog = info && removing && (
    <RemoveMemberDialog
      member={removing}
      members={info.members}
      owned={owned(removing.id)}
      meId={session.user.id}
      teamName={info.team.name}
      onClose={() => setRemoving(null)}
      onRemove={async (to) => {
        await run(async () => {
          const r = await api.removeMember(removing.id, to);
          if (r.projectsMoved) toast(`${r.projectsMoved} project${r.projectsMoved === 1 ? "" : "s"} handed over.`);
          loadProjects();
        });
        setRemoving(null);
      }}
    />
  );
  const errorBox = error && (
    <div className="auth-error" role="alert">
      <Icon name="alert" />
      <span>{error}</span>
    </div>
  );

  if (!isAdmin)
    return (
      <div className="page-narrow" data-clarity-mask="true">
        <div className="row page-narrow-head">
          <a className="icon-btn" title="Back to the dashboard" {...linkProps("/")}>
            <Icon name="back" />
          </a>
          <h1 className="grow text-h2">Team</h1>
          <AccountMenu />
        </div>
        {errorBox}
        {!info && !error && <div className="empty">Loading…</div>}
        {removeDialog}
        {info && (
          <>
            <TeamNameBlock info={info} canEdit={false} run={run} />
            <TeamLogoBlock logoUrl={info.logoUrl} canEdit={false} run={run} />
            {session.seat === "viewer" && <MySeatBlock requested={!!info.members.find((m) => m.id === session.user.id)?.seatRequestedAt} run={run} />}
            <CableIdBlock current={info.settings?.cableIdPattern} canEdit={false} run={run} />
            <PricingBlock settings={info.settings} canEdit={false} run={run} />
            <InvoicingBlock canEdit={false} run={run} />
            <MembersList info={info} onRemove={setRemoving} run={run} />
          </>
        )}
      </div>
    );

  const current = SECTIONS.find((s) => s.section === section) ?? SECTIONS[0]!;
  const seatRequests = info?.members.filter((m) => seatOf(m) === "viewer" && m.seatRequestedAt).length ?? 0;
  return (
    <div className="home admin-page team-admin" data-clarity-mask="true">
      <aside className="side home-side">
        <div className="side-brand">
          <span className="tile team-admin-mark" aria-hidden>
            {initials(session.team.name)}
          </span>
          <span className="grow ellipsis w-semibold" title={session.team.name}>
            {session.team.name}
          </span>
          <AccountMenu />
        </div>
        <nav className="side-nav" aria-label="Team admin">
          {SECTIONS.map((s) => (
            <a key={s.section} className={`nav-item ${current.section === s.section ? "on" : ""}`} aria-current={current.section === s.section ? "page" : undefined} {...linkProps(sectionPath(s.section))}>
              <Icon name={s.icon} /> <span className="grow">{s.label}</span>
              {s.section === "people" && info && (seatRequests ? <span className="chip warn" title="Asking for an editor seat">{seatRequests}</span> : <span className="faint">{info.members.length}</span>)}
            </a>
          ))}
          <a className="nav-item" {...linkProps("/billing")}>
            <Icon name="coins" /> <span className="grow">Plan and billing</span>
            {billing && billing.effective !== "free" && <span className="faint">{PLANS[billing.effective].name}</span>}
          </a>
        </nav>
        <div className="grow" />
        <a className="nav-item admin-back" {...linkProps("/")}>
          <Icon name="back" /> <span className="grow">Back to RiggStudio</span>
        </a>
      </aside>
      <main className="main">
        <div className={`admin-main ${current.section === "tracker" ? "full" : ""}`}>
          <div className="main-head row admin-head">
            <h1 className="text-h4 grow ellipsis">{current.label}</h1>
          </div>
          {errorBox}
          {!info && !error && <div className="empty">Loading…</div>}
          {removeDialog}
          {info && current.section === "overview" && <TeamOverviewPanel info={info} billing={billing} run={run} />}
          {info && current.section === "tracker" && <TeamTracker />}
          {info && current.section === "people" && (
            <>
              <SeatsBlock members={info.members} billing={billing} run={run} />
              <InviteBlock info={info} billing={billing} run={run} />
              <PeopleTable info={info} projects={projects} onRemove={setRemoving} run={run} />
            </>
          )}
          {info && current.section === "projects" && <TeamProjects members={info.members} projects={projects} reload={loadProjects} />}
          {info && current.section === "activity" && <TeamActivity members={info.members} projects={projects} />}
          {info && current.section === "reports" && <TeamReports info={info} />}
          {info && current.section === "settings" && (
            <>
              <TeamNameBlock info={info} canEdit run={run} />
              <TeamLogoBlock logoUrl={info.logoUrl} canEdit run={run} />
              <CableIdBlock current={info.settings?.cableIdPattern} canEdit run={run} />
              <PricingBlock settings={info.settings} canEdit run={run} />
              <InvoicingBlock canEdit run={run} />
            </>
          )}
          {info && current.section === "security" && <SecurityPanel info={info} run={run} />}
          {info && current.section === "accounting" && <TeamAccounting />}
          {info && current.section === "integrations" && <TeamIntegrations />}
        </div>
      </main>
    </div>
  );
}

function TeamNameBlock({ info, canEdit, run }: { info: TeamInfo; canEdit: boolean; run: (f: () => Promise<unknown>) => Promise<void> }) {
  const [name, setName] = useState<string | null>(null);
  return (
    <div className="card-block">
      <div className="field">
        <label>Team name</label>
        <div className="row">
          <input className="input" disabled={!canEdit} value={name ?? info.team.name} onChange={(e) => setName(e.target.value)} />
          {canEdit && name !== null && name.trim() && name !== info.team.name && (
            <button
              className="btn primary"
              onClick={() =>
                run(async () => {
                  await api.renameTeam(name.trim());
                  setSession(await api.me());
                  setName(null);
                })
              }
            >
              Save
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

/** Owners and admins: make an invite link with a role and a seat; the open invites. */
function InviteBlock({ info, billing, run }: { info: TeamInfo; billing: BillingInfo | null; run: (f: () => Promise<unknown>) => Promise<void> }) {
  const session = useSession()!;
  const isOwner = session.role === "owner";
  const [link, setLink] = useState<{ url: string; copied: boolean } | null>(null);
  const [inviteRole, setInviteRole] = useState<TeamRole>("member");
  const [inviteType, setInviteType] = useState<Exclude<SeatKind, "custom">>("design");
  const [inviteEmail, setInviteEmail] = useState("");
  const domains = info.settings.allowedDomains ?? [];
  return (
    <div className="card-block">
      <h3>Invite a teammate</h3>
      <p className="muted text-caption">
        Make a link and send it to them however you like. It works once and expires in 14 days.
        {domains.length > 0 && <> Only {domains.map((d) => `@${d}`).join(" or ")} addresses can join (Security).</>}
      </p>
      {billing?.enabled && (billing.effective !== "free" || billing.limits.editors !== null) && (
        <p className="muted text-caption">
          {billing.effective === "free" ? (
            <>
              The Free plan has 1 editor. <a className="link-btn" {...linkProps("/billing")}>Upgrade</a> to add teammates; people you share a project with stay free.
            </>
          ) : billing.trialing ? (
            <>
              Add as many teammates as you like during your free trial. After it, the Free plan has 1 editor unless you{" "}
              <a className="link-btn" {...linkProps("/billing")}>upgrade</a>.
            </>
          ) : (
            <>Each editor seat adds an editor to your {PLANS[billing.effective].name} plan, prorated. Viewer seats, and people you share a project with, are free.</>
          )}
        </p>
      )}
      <div className="row wrap">
        <input className="input wide" type="email" placeholder="Their email (optional, just a reminder)" value={inviteEmail} onChange={(e) => setInviteEmail(e.target.value)} />
        <select className="input auto" value={inviteRole} aria-label="Role" onChange={(e) => setInviteRole(e.target.value as TeamRole)}>
          <option value="member">Member</option>
          <option value="admin">Admin</option>
          {isOwner && <option value="owner">Owner</option>}
        </select>
        <select
          className="input auto"
          aria-label="Seat type"
          title={inviteRole === "member" ? SEAT_TYPES.find((t) => t.type === inviteType)!.help : "Owners and admins can always edit everything"}
          disabled={inviteRole !== "member"}
          value={inviteRole === "member" ? inviteType : "design"}
          onChange={(e) => setInviteType(e.target.value as Exclude<SeatKind, "custom">)}
        >
          {SEAT_TYPES.map((t) => (
            <option key={t.type} value={t.type}>
              {t.label} seat{isPaidRights(t.rights) ? "" : " (free)"}
            </option>
          ))}
        </select>
        <button
          className="btn primary"
          onClick={() =>
            run(async () => {
              const rights = SEAT_TYPES.find((t) => t.type === inviteType)!.rights;
              const { code } = await api.createInvite({
                role: inviteRole,
                seat: inviteRole === "member" && !isPaidRights(rights) ? "viewer" : "editor",
                rights: inviteRole === "member" ? rights : undefined,
                email: inviteEmail.trim() || undefined,
              });
              setLink({ url: inviteUrl(code), copied: false });
              setInviteEmail("");
            })
          }
        >
          <Icon name="link" /> Create invite link
        </button>
      </div>
      {link && (
        <div className="invite-link">
          <input className="input mono" readOnly value={link.url} onFocus={(e) => e.target.select()} />
          <button
            className="btn"
            onClick={async () => {
              await navigator.clipboard?.writeText(link.url).catch(() => {});
              setLink({ ...link, copied: true });
            }}
          >
            {link.copied ? <Icon name="check" /> : null}
            {link.copied ? "Copied" : "Copy"}
          </button>
        </div>
      )}
      {info.invites.length > 0 && (
        <div className="invite-list">
          <div className="muted text-caption">Open invites</div>
          {info.invites.map((inv) => (
            <div key={inv.id} className="member-row">
              <span className="grow">{inv.email || <span className="faint">Anyone with the link</span>}</span>
              <span className="chip">{ROLE_LABEL[inv.role]}</span>
              <span className="chip" title={SEAT_HELP[inv.seat ?? "editor"]}>
                {SEAT_LABEL[inv.role === "member" ? (inv.seat ?? "editor") : "editor"]}
              </span>
              <span className="faint text-caption">expires {new Date(inv.expiresAt).toLocaleDateString()}</span>
              <button className="btn ghost small danger" onClick={() => run(() => api.revokeInvite(inv.id))}>
                Revoke
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/** What a member sees: everyone in the team, their seat and role; leave the team. */
function MembersList({ info, onRemove, run }: { info: TeamInfo; onRemove: (m: Member) => void; run: (f: () => Promise<unknown>) => Promise<void> }) {
  const session = useSession()!;
  return (
    <div className="card-block">
      <h3>
        Members <span className="chip">{info.members.length}</span>
      </h3>
      <p className="muted text-caption">
        The seat decides what someone can do: editors make and change designs; viewers open every team project and comment, for free. The role decides who manages the team.
      </p>
      {info.members.map((m) => {
        const me = m.id === session.user.id;
        return (
          <div key={m.id} className="member-row">
            <Avatar id={m.id} name={m.name || m.email} avatar={m.avatar} />
            <div className="grow min-w-0">
              <div className="ellipsis">
                {m.name || m.email} {me && <span className="faint">(you)</span>}
              </div>
              <div className="faint ellipsis text-caption copyable">{m.email}</div>
            </div>
            <span className={`chip${seatOf(m) === "editor" ? " match" : ""}`} title={m.role === "member" ? rightsText(m) : "Owners and admins can always edit everything"}>
              {m.seatType ? SEAT_TYPE_LABEL[m.seatType] : SEAT_LABEL[seatOf(m)]}
            </span>
            <span className="chip" title={ROLE_HELP[m.role]}>
              {ROLE_LABEL[m.role]}
            </span>
            {me && <LeaveButton info={info} run={run} onRemove={() => onRemove(m)} />}
          </div>
        );
      })}
    </div>
  );
}

function LeaveButton({ info, run }: { info: TeamInfo; run: (f: () => Promise<unknown>) => Promise<void>; onRemove: () => void }) {
  const session = useSession()!;
  return (
    <button
      className="btn ghost small danger"
      onClick={async () => {
        if (!(await confirmDialog({ title: `Leave ${info.team.name}?`, body: "Projects you own here go to one of its owners.", action: "Leave team", danger: true }))) return;
        run(async () => {
          await api.removeMember(session.user.id);
          setSession(await api.me().catch(() => null));
        });
      }}
    >
      Leave
    </button>
  );
}

const lastActiveWords = (iso: string | null | undefined) => (iso ? timeAgo(iso) : "Not recently");

/**
 * Owners and admins: everyone in the team in one table, with when they were
 * last active and how many projects they own; change seats and roles, remove.
 */
function PeopleTable({ info, projects, onRemove, run }: { info: TeamInfo; projects: TeamProject[] | null; onRemove: (m: Member) => void; run: (f: () => Promise<unknown>) => Promise<void> }) {
  const session = useSession()!;
  const isOwner = session.role === "owner";
  const [q, setQ] = useState("");
  const [seat, setSeat] = useState<"" | TeamSeat>("");
  const [customFor, setCustomFor] = useState<string | null>(null);
  const domains = info.settings.allowedDomains ?? [];
  const shown = useMemo(() => {
    const t = q.trim().toLowerCase();
    return info.members.filter((m) => (!t || `${m.name} ${m.email}`.toLowerCase().includes(t)) && (!seat || seatOf(m) === seat));
  }, [info.members, q, seat]);
  const ownedBy = (id: string) => (projects ?? []).filter((p) => !p.deletedAt && p.owner?.id === id).length;
  return (
    <section className="card-block">
      <div className="row admin-table-head">
        <h3 className="grow">
          Members <span className="chip">{info.members.length}</span>
        </h3>
        <select className="input auto" aria-label="Seat" value={seat} onChange={(e) => setSeat(e.target.value as "" | TeamSeat)}>
          <option value="">All seats</option>
          <option value="editor">Editors</option>
          <option value="viewer">Viewers</option>
        </select>
        <input className="input admin-search" type="search" placeholder="Search name or email" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search members" />
      </div>
      <p className="text-caption">
        The seat type decides what someone can do with each kind of file: Design edits everything, Finance works on BOMs and proposals only, Survey edits sketches, Viewer opens and comments. Any right to edit is a paid seat. The role decides who manages the team; owners and admins can do everything.
      </p>
      <div className="admin-table-wrap">
        <table className="admin-table">
          <thead>
            <tr>
              <th>Person</th>
              <th>Seat type</th>
              <th>Role</th>
              <th className="num">Projects</th>
              <th>Last active</th>
              <th>Joined</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {shown.map((m) => {
              const me = m.id === session.user.id;
              const outside = domains.length > 0 && !domainAllowed(domains, m.email);
              return (
                <Fragment key={m.id}>
                <tr>
                  <td>
                    <div className="row team-person">
                      <Avatar id={m.id} name={m.name || m.email} avatar={m.avatar} />
                      <div className="min-w-0">
                        <div className="ellipsis">
                          {m.name || m.email} {me && <span className="faint">(you)</span>}
                        </div>
                        <div className="faint ellipsis text-caption copyable">
                          {m.email}
                          {outside && (
                            <span className="chip warn team-person-chip" title="Not at one of the team's allowed domains (Security). They keep access until you remove them.">
                              Outside domains
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  </td>
                  <td>
                    {m.role === "member" ? (
                      <div className="row seat-cell">
                        <select
                          className="input auto"
                          aria-label={`Seat type for ${m.name || m.email}`}
                          value={customFor === m.id ? "custom" : (m.seatType ?? (seatOf(m) === "viewer" ? "viewer" : "design"))}
                          title={rightsText(m)}
                          onChange={(e) => {
                            const t = e.target.value as SeatKind;
                            if (t === "custom") return setCustomFor(m.id);
                            setCustomFor(null);
                            run(() => api.setRights(m.id, SEAT_TYPES.find((x) => x.type === t)!.rights));
                          }}
                        >
                          {SEAT_TYPES.map((t) => (
                            <option key={t.type} value={t.type}>
                              {t.label}
                            </option>
                          ))}
                          <option value="custom">Custom…</option>
                        </select>
                        <span className="faint text-caption">{seatOf(m) === "editor" ? "Paid" : "Free"}</span>
                      </div>
                    ) : (
                      <span className="chip match" title="Owners and admins can always edit everything">
                        Everything
                      </span>
                    )}
                    {m.seatRequestedAt && seatOf(m) === "viewer" && (
                      <span className="chip warn team-person-chip" title={`Asked ${new Date(m.seatRequestedAt).toLocaleDateString()}`}>
                        Asked for editor
                      </span>
                    )}
                  </td>
                  <td>
                    {isOwner ? (
                      <select className="input auto" aria-label={`Role for ${m.name || m.email}`} value={m.role} title={ROLE_HELP[m.role]} onChange={(e) => run(() => api.setRole(m.id, e.target.value as TeamRole))}>
                        {(["owner", "admin", "member"] as const).map((r) => (
                          <option key={r} value={r}>
                            {ROLE_LABEL[r]}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <span className="chip" title={ROLE_HELP[m.role]}>
                        {ROLE_LABEL[m.role]}
                      </span>
                    )}
                  </td>
                  <td className="num">{projects ? ownedBy(m.id) : "…"}</td>
                  <td className="faint" title={m.lastActiveAt ? new Date(m.lastActiveAt).toLocaleString() : "No session in use since they last signed out"}>
                    {lastActiveWords(m.lastActiveAt)}
                  </td>
                  <td className="faint">{new Date(m.joinedAt).toLocaleDateString()}</td>
                  <td className="num">
                    {me ? (
                      <LeaveButton info={info} run={run} onRemove={() => onRemove(m)} />
                    ) : (
                      (m.role !== "owner" || isOwner) && (
                        <button className="btn ghost small danger" onClick={() => onRemove(m)}>
                          Remove
                        </button>
                      )
                    )}
                  </td>
                </tr>
                {customFor === m.id && (
                  <tr className="rights-row">
                    <td colSpan={7}>
                      <RightsEditor
                        initial={m.rights ?? SEAT_TYPES[0]!.rights}
                        onCancel={() => setCustomFor(null)}
                        onSave={(rights) => run(async () => {
                          await api.setRights(m.id, rights);
                          setCustomFor(null);
                        })}
                      />
                    </td>
                  </tr>
                )}
                </Fragment>
              );
            })}
          </tbody>
        </table>
        {!shown.length && <div className="empty compact">No one matches.</div>}
      </div>
    </section>
  );
}

export function initials(s: string) {
  const parts = s.replace(/@.*/, "").split(/[\s._-]+/).filter(Boolean);
  return ((parts[0]?.[0] ?? "?") + (parts[1]?.[0] ?? "")).toUpperCase();
}

/** Signed in and opened an invite link: join that team. */
export function JoinPage() {
  const { query } = useLocation();
  const code = query.get("invite") ?? "";
  const [invite, setInvite] = useState<{ teamName: string } | null | undefined>(undefined);
  const [error, setError] = useState("");
  useEffect(() => {
    api.invite(code).then(setInvite, () => setInvite(null));
  }, [code]);
  return (
    <AuthLayout>
      <div className="auth-join">
        {invite === undefined && <div className="empty">Checking the invite…</div>}
        {invite === null && (
          <>
            <div className="auth-error" role="alert">
              <Icon name="alert" />
              <span>This invite link is invalid or has expired. Ask your teammate for a new one.</span>
            </div>
            <a className="btn" {...linkProps("/")}>
              Back to projects
            </a>
          </>
        )}
        {invite && (
          <>
            <h1 className="auth-title">Join {invite.teamName}?</h1>
            <p className="auth-sub">You'll see its projects and can switch teams from the account menu.</p>
            {error && (
              <div className="auth-error" role="alert">
                <Icon name="alert" />
                <span>{error}</span>
              </div>
            )}
            <div className="auth-actions">
              <button
                className="auth-submit"
                onClick={async () => {
                  try {
                    setSession(await api.acceptInvite(code));
                    navigate("/", { replace: true });
                  } catch (e) {
                    setError(e instanceof ApiError ? e.message : "Couldn't join. Try again.");
                  }
                }}
              >
                Join {invite.teamName}
              </button>
              <a className="auth-secondary" {...linkProps("/")}>
                Not now
              </a>
            </div>
          </>
        )}
      </div>
    </AuthLayout>
  );
}

/** How the team's new cables are numbered: a pattern where # is the number. */
function CableIdBlock({ current, canEdit, run }: { current?: string; canEdit: boolean; run: (f: () => Promise<unknown>) => Promise<void> }) {
  const saved = current ?? DEFAULT_CABLE_ID_PATTERN;
  const [draft, setDraft] = useState<string | null>(null);
  const value = draft ?? saved;
  const valid = isCableIdPattern(value);
  return (
    <div className="card-block">
      <h3>Cable IDs</h3>
      <p className="muted text-caption">
        Every new cable on a flowmap gets the next ID, for the cable schedule and the printed labels. Use # for the number: more # pads with zeros. IDs already given don't change.
      </p>
      <div className="row">
        <input className="input mono" disabled={!canEdit} value={value} maxLength={24} onChange={(e) => setDraft(e.target.value)} aria-label="Cable ID pattern" />
        {canEdit && draft !== null && draft.trim() !== saved && (
          <button
            className="btn primary"
            disabled={!valid}
            onClick={() =>
              run(async () => {
                await api.updateTeamSettings({ cableIdPattern: draft.trim() === DEFAULT_CABLE_ID_PATTERN ? null : draft.trim() });
                setDraft(null);
              })
            }
          >
            Save
          </button>
        )}
      </div>
      <div className={`text-caption mt-xs ${valid ? "muted" : "pattern-error"}`}>
        {valid ? (
          <>
            Gives <span className="mono copyable">{formatCableId(value.trim(), 1)}</span>, <span className="mono copyable">{formatCableId(value.trim(), 2)}</span> … <span className="mono copyable">{formatCableId(value.trim(), 12)}</span>
          </>
        ) : (
          "Put one run of # where the number goes, e.g. C-### or CBL-####"
        )}
      </div>
    </div>
  );
}

/**
 * Seats at a glance for owners and admins, like Figma's admin page: editor
 * seats used against the plan's limit, free viewer seats, and anyone who has
 * asked for an editor seat.
 */
function SeatsBlock({ members, billing, run }: { members: Member[]; billing: BillingInfo | null; run: (f: () => Promise<unknown>) => Promise<void> }) {
  const editors = members.filter((m) => seatOf(m) === "editor").length;
  const viewers = members.length - editors;
  const plan = billing ? PLANS[billing.effective] : null;
  const limit = billing?.editorSeats ? billing.editorSeats.limit : (plan?.maxEditors ?? null);
  const over = limit !== null && editors > limit;
  const full = limit !== null && editors >= limit;
  const requests = members.filter((m) => seatOf(m) === "viewer" && m.seatRequestedAt);
  return (
    <div className="card-block">
      <div className="row">
        <h3 className="grow">Seats</h3>
        {plan && (
          <a className="link-btn text-caption" {...linkProps("/billing")}>
            {plan.name} plan{billing?.trialing ? " (trial)" : ""}
          </a>
        )}
      </div>
      <div className="seat-summary">
        <div>
          <div className="faint text-caption">Editor seats</div>
          <div className="text-body">
            {limit === null ? `${editors} used, no limit` : `${editors} of ${limit} used`}
          </div>
          {limit !== null && (
            <span className="seat-meter" aria-hidden="true">
              <span className={over ? "over" : ""} style={{ width: `${Math.min(100, (editors / Math.max(1, limit)) * 100)}%` }} />
            </span>
          )}
        </div>
        <div>
          <div className="faint text-caption">Viewer seats</div>
          <div className="text-body">{viewers} (free)</div>
        </div>
        {billing && billing.effective !== "free" && !billing.trialing && billing.seats > 0 && (
          <div>
            <div className="faint text-caption">Billed</div>
            <div className="text-body">
              {billing.seats} editor {billing.seats === 1 ? "seat" : "seats"}
            </div>
          </div>
        )}
      </div>
      {over ? (
        <p className="billing-note warn">
          You have more editors than the {plan?.name} plan includes. Everyone keeps their seat, but no one else can get an editor seat until you move some people to viewer seats or{" "}
          <a className="link-btn" {...linkProps("/billing")}>upgrade</a>.
        </p>
      ) : full ? (
        <p className="billing-note">
          Every editor seat on the {plan?.name} plan is taken. Add teammates as viewers for free, or <a className="link-btn" {...linkProps("/billing")}>upgrade</a> for more editor seats.
        </p>
      ) : null}
      {requests.length > 0 && (
        <div className="seat-requests">
          <div className="muted text-caption">Asking for an editor seat</div>
          {requests.map((m) => (
            <div key={m.id} className="member-row">
              <Avatar id={m.id} name={m.name || m.email} avatar={m.avatar} />
              <div className="grow" style={{ minWidth: 0 }}>
                <div className="ellipsis">{m.name || m.email}</div>
                <div className="faint ellipsis text-caption">asked {new Date(m.seatRequestedAt!).toLocaleDateString()}</div>
              </div>
              <button className="btn ghost small" onClick={() => run(() => api.declineSeatRequest(m.id))}>
                Decline
              </button>
              <button className="btn primary small" disabled={full && billing?.limits.editors !== null} title={full ? "No editor seats left on this plan" : undefined} onClick={() => run(() => api.setSeat(m.id, "editor"))}>
                Give editor seat
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/** For someone on a viewer seat: what it means, and a way to ask for an editor seat. */
function MySeatBlock({ requested, run }: { requested: boolean; run: (f: () => Promise<unknown>) => Promise<void> }) {
  return (
    <div className="card-block">
      <h3>You have a viewer seat</h3>
      <p className="muted text-caption">
        You can open every project your team shares and leave comments. To make or change surveys, flowmaps and BOMs, a team owner or admin needs to give you an editor seat.
      </p>
      {requested ? (
        <div className="row">
          <span className="chip match">Request sent</span>
          <button className="btn ghost small" onClick={() => run(async () => setSession(await api.requestSeat(false)))}>
            Withdraw request
          </button>
        </div>
      ) : (
        <button className="btn primary" onClick={() => run(async () => setSession(await api.requestSeat(true)))}>
          Ask for an editor seat
        </button>
      )}
    </div>
  );
}

/** "Sketches: Hidden · Flowmaps: Hidden · BOMs: Can edit · Proposals: Can edit" */
function rightsText(m: Member): string {
  if (m.role !== "member") return "Owners and admins can always edit everything";
  const r = m.rights;
  if (!r) return SEAT_HELP[seatOf(m)];
  return FILE_KINDS.map((k) => `${k.label}: ${FILE_RIGHT_LABEL[r[k.kind]].toLowerCase()}`).join(" · ");
}

/** Set a member's rights one kind of file at a time (a Custom seat type). */
function RightsEditor({ initial, onSave, onCancel }: { initial: SeatRights; onSave: (r: SeatRights) => void; onCancel: () => void }) {
  const [r, setR] = useState<SeatRights>(initial);
  const type = seatTypeOf(r);
  return (
    <div className="rights-editor">
      {FILE_KINDS.map((k) => (
        <label key={k.kind} className="field rights-field">
          <span className="text-caption">{k.label}</span>
          <select className="input auto" value={r[k.kind]} onChange={(e) => setR({ ...r, [k.kind]: e.target.value as FileRight })}>
            {(["edit", "view", "none"] as const).map((v) => (
              <option key={v} value={v}>
                {FILE_RIGHT_LABEL[v]}
              </option>
            ))}
          </select>
        </label>
      ))}
      <div className="row rights-actions">
        <span className="faint text-caption grow">
          {type !== "custom" ? `Same as ${SEAT_TYPE_LABEL[type]}. ` : ""}
          {isPaidRights(r) ? "Paid editor seat." : "Free viewer seat."}
        </span>
        <button className="btn ghost small" onClick={onCancel}>
          Cancel
        </button>
        <button className="btn primary small" onClick={() => onSave(r)}>
          Save
        </button>
      </div>
    </div>
  );
}

const LOGO_TYPES = ["image/png", "image/jpeg", "image/webp", "image/svg+xml"];

/** The team's logo: shown bottom right on the acceptance page of its proposals. */
function TeamLogoBlock({ logoUrl, canEdit, run }: { logoUrl: string | null; canEdit: boolean; run: (f: () => Promise<unknown>) => Promise<void> }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const upload = async (file: File) => {
    setError("");
    const svg = file.type === "image/svg+xml" || /\.svg$/i.test(file.name);
    if (!svg && !LOGO_TYPES.includes(file.type)) return setError("Use an SVG, PNG, JPG or WebP image. An SVG or a PNG with a transparent background looks best.");
    setBusy(true);
    try {
      if (svg) {
        if (file.size > 1024 * 1024) throw new Error("SVG logos can be up to 1 MB.");
        const text = await file.text();
        await run(() => api.setTeamSvgLogo(text));
        toast("Logo saved");
        return;
      }
      const form = await api.teamLogoUpload(file.type);
      if (file.size > form.maxBytes) throw new Error(`Logos can be up to ${Math.round(form.maxBytes / 1024 / 1024)} MB.`);
      const data = new FormData();
      for (const [k, v] of Object.entries(form.fields)) data.append(k, v);
      data.append("file", file);
      const res = await fetch(form.url, { method: "POST", body: data });
      if (!res.ok) throw new Error("The upload failed. Try again.");
      await run(() => api.setTeamLogo(form.key));
      toast("Logo saved");
    } catch (e) {
      setError(e instanceof ApiError || e instanceof Error ? e.message : "The upload failed. Try again.");
    } finally {
      setBusy(false);
    }
  };
  const remove = async () => {
    if (!(await confirmDialog({ title: "Remove the team logo?", body: "Proposals show the team's name in its place.", action: "Remove logo", danger: true }))) return;
    setBusy(true);
    await run(() => api.setTeamLogo(null));
    setBusy(false);
  };
  return (
    <div className="card-block">
      <h3>Logo</h3>
      <p className="text-caption">Shown bottom right on the acceptance page of your proposals. Without one, they show the team's name. SVG, PNG, JPG or WebP; SVGs are cleaned of scripts and links when you upload them.</p>
      <div className="team-logo">
        <div className="team-logo-preview">{logoUrl ? <img src={logoUrl} alt="Team logo" /> : <span className="text-caption">No logo</span>}</div>
        {canEdit && (
          <div className="row">
            <input ref={input} type="file" accept={[...LOGO_TYPES, ".svg"].join(",")} hidden onChange={(e) => (e.target.files?.[0] && void upload(e.target.files[0]), (e.target.value = ""))} />
            <button className="btn" disabled={busy} onClick={() => input.current?.click()}>
              <Icon name="plan" size="sm" /> {busy ? "Saving…" : logoUrl ? "Change logo" : "Upload logo"}
            </button>
            {logoUrl && (
              <button className="btn ghost danger" disabled={busy} onClick={() => void remove()}>
                Remove
              </button>
            )}
          </div>
        )}
      </div>
      {error && (
        <div className="auth-error mt-sm" role="alert">
          {error}
        </div>
      )}
    </div>
  );
}
