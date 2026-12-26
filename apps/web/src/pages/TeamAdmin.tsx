import type { AuditCategory, AuditEvent, AuditFilter, TeamInfo, TeamProject } from "@signal/client";
import { SEAT_TYPE_LABEL, issuePurposeLabel, type IssuePurpose, type SeatKind } from "@signal/core";
import { useCallback, useEffect, useRef, useState } from "react";
import { api, ApiError } from "../api";
import { PlanLock } from "../billing/PlanLock";
import { usePlanIncludes } from "../billing/plan";
import { timeAgo } from "../editor/Comments";
import { linkProps, navigate, useLocation } from "../router";
import { Avatar } from "../ui/Avatar";
import { FilterChip } from "../ui/FilterChip";
import { Icon } from "../ui/Icon";
import { Select } from "../ui/Select";
import { shareProject } from "../ui/ShareDialog";
import { toast } from "../ui/Toast";
import { useExitAnimation } from "../ui/useExitAnimation";

type Member = TeamInfo["members"][number];
const who = (m: { name: string; email: string }) => m.name || m.email;

const ACCESS_LABEL: Record<string, string> = {
  invited: "Only people invited",
  team: "Anyone in the team",
  link: "Anyone with the link",
};
const ROLE_WORD: Record<string, string> = { view: "can view", edit: "can edit", owner: "Owner", admin: "Admin", member: "Member" };

/** Every project in the team, who owns it and who can open it. Owners and admins only. */
export function TeamProjects({ members, projects, reload }: { members: Member[]; projects: TeamProject[] | null; reload: () => void }) {
  const [busy, setBusy] = useState<string | null>(null);
  const handOver = async (p: TeamProject, userId: string) => {
    if (!userId || userId === p.owner?.id) return;
    const to = members.find((m) => m.id === userId);
    setBusy(p.id);
    try {
      await api.transferProject(p.id, userId);
      toast(`"${p.name}" now belongs to ${to ? who(to) : "them"}.`);
      reload();
    } catch (e) {
      toast(e instanceof ApiError ? e.message : "Couldn't hand it over. Try again.");
    } finally {
      setBusy(null);
    }
  };
  if (!projects) return <div className="empty">Loading…</div>;
  if (!projects.length) return <div className="empty">No projects in this team yet.</div>;
  return (
    <div className="card-block">
      <h3>
        Projects <span className="chip">{projects.length}</span>
      </h3>
      <p className="muted text-caption">
        As an owner or admin you can open and edit every project in the team, including ones shared only with invited people.
      </p>
      <div className="admin-projects">
        {projects.map((p) => (
          <div key={p.id} className="member-row admin-project">
            <span className="tile admin-project-icon">
              <Icon name={p.generalAccess === "invited" ? "lock" : p.generalAccess === "link" ? "link" : "folder"} size="sm" />
            </span>
            <div className="grow">
              <div className="row admin-project-name">
                {p.deletedAt ? (
                  <span className="ellipsis">{p.name}</span>
                ) : (
                  <a className="ellipsis" {...linkProps(`/projects/${encodeURIComponent(p.id)}`)}>
                    {p.name}
                  </a>
                )}
                {p.deletedAt && <span className="chip warn">Recently deleted</span>}
              </div>
              <div className="faint ellipsis text-caption">
                {[p.client, `${ACCESS_LABEL[p.generalAccess] ?? p.generalAccess} ${ROLE_WORD[p.generalRole] ?? ""}`, p.invitedCount ? `${p.invitedCount} invited` : ""]
                  .filter(Boolean)
                  .join(" · ")}
              </div>
            </div>
            <label className="admin-owner">
              <span className="faint text-caption">Owner</span>
              <Select
                inline
                value={p.owner?.id ?? ""}
                disabled={busy === p.id}
                aria-label={`Owner of ${p.name}`}
                onChange={(e) => void handOver(p, e.target.value)}
              >
                {!p.owner && <option value="">Nobody</option>}
                {members.map((m) => (
                  <option key={m.id} value={m.id}>
                    {who(m)}
                  </option>
                ))}
              </Select>
            </label>
            {!p.deletedAt && (
              <button className="btn small" title="Who has access" onClick={() => shareProject({ projectId: p.id })}>
                <Icon name="share" /> Share
              </button>
            )}
            <a className="icon-btn" title="Activity in this project" {...linkProps(`/team?tab=activity&project=${encodeURIComponent(p.id)}`)}>
              <Icon name="history" />
            </a>
          </div>
        ))}
      </div>
    </div>
  );
}

/** Removing someone: their projects need a new owner. */
export function RemoveMemberDialog({
  member,
  members,
  owned,
  meId,
  teamName,
  onClose,
  onRemove,
}: {
  member: Member;
  members: Member[];
  owned: number;
  meId: string;
  teamName: string;
  onClose: () => void;
  onRemove: (transferTo: string) => Promise<void>;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useExitAnimation(ref);
  const others = members.filter((m) => m.id !== member.id);
  const [to, setTo] = useState(others.some((m) => m.id === meId) ? meId : (others[0]?.id ?? ""));
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div ref={ref} className="modal-scrim" onMouseDown={onClose}>
      <div className="modal remove-modal" role="dialog" aria-modal="true" aria-labelledby="remove-title" onMouseDown={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <h2 id="remove-title" className="grow text-h4 ellipsis">
            Remove {who(member)}?
          </h2>
          <button type="button" className="icon-btn" onClick={onClose} title="Close (Esc)" aria-label="Close">
            <Icon name="close" />
          </button>
        </div>
        <p className="muted">
          They lose access to {teamName} and its projects, including any they were invited to by email. Their work stays in the team.
        </p>
        {owned > 0 && (
          <div className="field">
            <label htmlFor="remove-to">
              Their {owned === 1 ? "project goes" : `${owned} projects go`} to
            </label>
            <Select id="remove-to" value={to} onChange={(e) => setTo(e.target.value)}>
              {others.map((m) => (
                <option key={m.id} value={m.id}>
                  {who(m)}
                  {m.id === meId ? " (you)" : ""}
                </option>
              ))}
            </Select>
          </div>
        )}
        <div className="modal-actions">
          <button className="btn" onClick={onClose}>
            Cancel
          </button>
          <button
            className="btn primary danger"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              try {
                await onRemove(to);
              } finally {
                setBusy(false);
              }
            }}
          >
            Remove
          </button>
        </div>
      </div>
    </div>
  );
}

const CATEGORIES: { value: AuditCategory; label: string }[] = [
  { value: "created", label: "Created" },
  { value: "shared", label: "Shared" },
  { value: "approved", label: "Approved and submitted" },
  { value: "deleted", label: "Deleted and restored" },
  { value: "exported", label: "Exported" },
  { value: "team", label: "Team changes" },
];

const STATUS_WORD: Record<string, string> = { mapping: "Mapping", bom_review: "BOM review", approved: "Approved" };
const KIND_WORD: Record<string, string> = { project: "project", sketch: "sketch", flowmap: "flowmap" };
const WHAT_WORD: Record<string, string> = {
  bom: "BOM",
  proposal: "proposal",
  drawings: "drawing package",
  "survey-report": "survey report",
  flowmap: "drawing",
  sketch: "drawing",
  cables: "cable schedule",
  "cable-labels": "cable labels",
  elevations: "wall elevations",
};
const str = (v: unknown) => (typeof v === "string" ? v : "");

/** One audit line in words: "<verb> <target><rest>". */
export function describeAudit(e: AuditEvent): { verb: string; target: string; rest: string } {
  const d = e.details;
  const t = e.target.name || "(untitled)";
  const k = KIND_WORD[e.target.kind] ?? e.target.kind;
  const [, what] = e.action.split(".");
  switch (e.action) {
    case "project.access_changed": {
      const to = d.to as { access?: string; role?: string } | undefined;
      return { verb: "changed general access of", target: t, rest: to ? ` to ${ACCESS_LABEL[to.access ?? ""] ?? to.access} (${ROLE_WORD[to.role ?? ""] ?? to.role})` : "" };
    }
    case "project.shared": {
      const emails = Array.isArray(d.emails) ? (d.emails as string[]) : [];
      return { verb: "shared", target: t, rest: ` with ${emails.join(", ")} (${ROLE_WORD[str(d.role)] ?? str(d.role)})` };
    }
    case "project.share_role_changed":
      return { verb: `changed ${str(d.email)}'s access to`, target: t, rest: ` to ${ROLE_WORD[str(d.role)] ?? str(d.role)}` };
    case "project.unshared":
      return { verb: `removed ${str(d.email)}'s access to`, target: t, rest: "" };
    case "project.owner_changed":
      return { verb: "handed", target: t, rest: ` to ${str(d.to) || "nobody"}${d.from ? ` (was ${str(d.from)})` : ""}` };
    case "sketch.version_created":
      return { verb: "kept", target: t, rest: typeof d.version === "number" ? ` as v${d.version}` : "" };
    case "sketch.submitted": // before sketch versions were kept automatically
      return { verb: "submitted", target: t, rest: typeof d.version === "number" && d.version ? ` as v${d.version}` : "" };
    case "flowmap.created":
      if (d.sketch) return { verb: "created flowmap", target: t, rest: ` from ${str(d.sketch)}${typeof d.version === "number" ? ` v${d.version}` : ""}` };
      break;
    case "sketch.reopened":
      return { verb: "reopened", target: t, rest: " for changes" };
    case "flowmap.version_named":
      return { verb: "saved a version of", target: t, rest: d.name ? ` as "${str(d.name)}"` : "" };
    case "flowmap.version_restored":
      return { verb: "restored", target: t, rest: ` to ${d.name ? `"${str(d.name)}"` : "the version"}${d.versionAt ? ` from ${new Date(str(d.versionAt)).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}` : ""}` };
    case "flowmap.approved":
      return { verb: "approved", target: t, rest: "" };
    case "flowmap.unapproved":
      return { verb: "withdrew approval of", target: t, rest: ` (back to ${STATUS_WORD[str(d.to)] ?? str(d.to)})` };
    case "project.drawings_issued":
      return { verb: `issued revision ${str(d.rev)} of`, target: str(d.package) || t, rest: ` in ${t}${d.purpose ? `, ${issuePurposeLabel(d.purpose as IssuePurpose).toLowerCase()}` : ""}` };
    case "project.drawings_issue_removed":
      return { verb: `removed revision ${str(d.rev)} from`, target: str(d.package) || t, rest: ` in ${t}` };
    case "project.drawings_version_saved":
      return { verb: "saved a version of", target: str(d.package) || t, rest: `${d.name ? ` as "${str(d.name)}"` : ""} in ${t}` };
    case "project.drawings_version_removed":
      return { verb: "deleted a version of", target: str(d.package) || t, rest: `${d.name ? `, "${str(d.name)}",` : ""} in ${t}` };
    case "project.drawings_shared":
      return { verb: "shared", target: str(d.package) || t, rest: ` in ${t} with ${str(d.email)}` };
    case "project.drawings_unshared":
      return { verb: "stopped sharing", target: str(d.package) || t, rest: ` in ${t} with ${str(d.email)}` };
    case "project.choice_link_created":
      return { verb: "sent the client a choice of budget tiers for", target: str(d.proposal) || t, rest: ` in ${t}` };
    case "project.choice_link_updated":
      return { verb: "sent the client new prices to choose from for", target: str(d.proposal) || t, rest: ` in ${t}` };
    case "project.choice_link_revoked":
      return { verb: "withdrew the client's choice link for", target: str(d.proposal) || t, rest: ` in ${t}` };
    case "project.choice_received":
      return { verb: "sent their choice for", target: str(d.proposal) || t, rest: ` in ${t}${d.ip ? ` from ${str(d.ip)}` : ""}` };
    case "project.choice_approved":
      return { verb: `approved ${str(d.client)}'s choice for`, target: str(d.proposal) || t, rest: ` in ${t}` };
    case "project.choice_sent_back":
      return { verb: `sent back ${str(d.client)}'s choice for`, target: str(d.proposal) || t, rest: ` in ${t}${d.note ? `: "${str(d.note)}"` : ""}` };
    case "flowmap.approval_link_created":
      return { verb: d.emailed ? `emailed ${str(d.email)} a client approval link for` : "made a client approval link for", target: t, rest: typeof d.version === "number" ? ` (v${d.version})` : "" };
    case "flowmap.approval_link_revoked":
      return { verb: "withdrew a client approval link for", target: t, rest: typeof d.version === "number" ? ` (v${d.version})` : "" };
    case "flowmap.client_approved":
      return { verb: "approved", target: t, rest: `${typeof d.version === "number" ? ` v${d.version}` : ""} by client link${d.ip ? ` from ${str(d.ip)}` : ""}${d.comment ? `: "${str(d.comment)}"` : ""}` };
    case "flowmap.client_changes_requested":
      return { verb: "asked for changes to", target: t, rest: `${typeof d.version === "number" ? ` v${d.version}` : ""} by client link${d.ip ? ` from ${str(d.ip)}` : ""}${d.comment ? `: "${str(d.comment)}"` : ""}` };
    case "flowmap.status_changed":
      return { verb: "moved", target: t, rest: ` to ${STATUS_WORD[str(d.to)] ?? str(d.to)}` };
    case "flowmap.bom_unlinked":
      return { verb: "unlinked the BOM of", target: t, rest: d.name ? ` into "${str(d.name)}"` : "" };
    case "flowmap.bom_relinked":
      return { verb: "linked a BOM back to", target: t, rest: `${d.name ? ` ("${str(d.name)}")` : ""}${typeof d.differences === "number" ? `, ${d.differences} difference${d.differences === 1 ? "" : "s"}` : ""}` };
    case "team.renamed":
      return { verb: "renamed the team to", target: t, rest: d.from ? ` (was ${str(d.from)})` : "" };
    case "team.invite_created":
      return { verb: "made an invite link", target: e.target.name ? `for ${e.target.name}` : "", rest: ` (${ROLE_WORD[str(d.role)] ?? str(d.role)}${d.seat === "viewer" ? ", viewer seat" : ""})` };
    case "team.invite_revoked":
      return { verb: "revoked an invite link", target: e.target.name ? `for ${e.target.name}` : "", rest: "" };
    case "team.member_joined":
      return { verb: "joined the team", target: "", rest: "" };
    case "team.member_left":
      return { verb: "left the team", target: "", rest: d.projectsMoved ? `; ${d.projectsMoved} project(s) went to ${str(d.projectsMovedTo)}` : "" };
    case "team.member_removed":
      return { verb: "removed", target: t, rest: ` from the team${d.projectsMoved ? `; ${d.projectsMoved} project(s) went to ${str(d.projectsMovedTo)}` : ""}` };
    case "team.api_key_created":
      return { verb: "made the API key", target: t, rest: d.prefix ? ` (${str(d.prefix)}…)` : "" };
    case "team.api_key_revoked":
      return { verb: "revoked the API key", target: t, rest: d.prefix ? ` (${str(d.prefix)}…)` : "" };
    case "team.agent_connected":
      return { verb: "connected", target: t, rest: " to read the team's work as them" };
    case "team.agent_disconnected":
      return { verb: "disconnected", target: t, rest: "" };
    case "team.webhook_created":
      return { verb: "added the webhook", target: t, rest: "" };
    case "team.webhook_deleted":
      return { verb: "deleted the webhook", target: t, rest: "" };
    case "team.webhook_updated":
      return {
        verb: d.secretRotated ? "made a new signing secret for the webhook" : d.active === false ? "switched off the webhook" : d.active === true ? "switched on the webhook" : "changed the webhook",
        target: t,
        rest: d.url ? ` (was ${str((d.url as { from?: string }).from)})` : "",
      };
    case "team.template_saved":
      return { verb: "saved the room template", target: t, rest: d.fromRoom ? ` from ${str(d.fromRoom)}` : "" };
    case "team.template_deleted":
      return { verb: "deleted the room template", target: t, rest: "" };
    case "team.font_added":
      return { verb: "uploaded the font", target: t, rest: `${d.licence ? ` (license: ${str(d.licence)})` : ""} and confirmed the team is licensed to use it` };
    case "team.price_list_imported":
      return {
        verb: "imported the price list",
        target: t,
        rest: ` into the team catalog${typeof d.added === "number" ? `: ${d.added} added, ${d.updated} updated` : ""}${d.fileName ? ` (${str(d.fileName)})` : ""}`,
      };
    case "team.library_merged":
      return { verb: "merged", target: t, rest: ` with ${typeof d.merged === "number" ? `${d.merged} duplicate${d.merged === 1 ? "" : "s"}` : "duplicates"} in the team catalog` };
    case "team.catalog_sharing_changed":
      return d.on
        ? { verb: "turned on sharing product facts with the Rigg catalog for", target: t, rest: `${typeof d.items === "number" ? ` (${d.items} item${d.items === 1 ? "" : "s"})` : ""} and agreed to the sharing terms` }
        : { verb: "stopped sharing product facts with the Rigg catalog for", target: t, rest: typeof d.items === "number" ? `; ${d.items} item${d.items === 1 ? "" : "s"} taken back` : "" };
    case "team.catalog_item_changed":
      return { verb: d.keepPrivate ? "kept" : "allowed", target: t, rest: d.keepPrivate ? " out of the Rigg catalog" : " in the Rigg catalog" };
    case "team.font_removed":
      return { verb: "removed the font", target: t, rest: "" };
    case "team.seat_changed": {
      const st = d.seatType as { from?: string; to?: string } | undefined;
      const name = (x?: string) => SEAT_TYPE_LABEL[x as SeatKind] ?? x ?? "";
      if (st?.to) return { verb: "changed the seat type of", target: t, rest: ` from ${name(st.from)} to ${name(st.to)}${d.from !== d.to ? (d.to === "editor" ? " (now a paid seat)" : " (now a free seat)") : ""}` };
      return { verb: d.to === "viewer" ? "moved" : "gave", target: t, rest: d.to === "viewer" ? " to a viewer seat" : " an editor seat" };
    }
    case "team.seat_requested":
      return { verb: "asked for an editor seat", target: "", rest: "" };
    case "team.seat_request_declined":
      return { verb: "declined the editor seat request from", target: t, rest: "" };
    case "team.security_changed": {
      const dom = d.allowedDomains as { from?: string[]; to?: string[] } | undefined;
      const links = d.linkSharing as { from?: boolean; to?: boolean } | undefined;
      const parts: string[] = [];
      if (dom && (dom.from ?? []).join() !== (dom.to ?? []).join()) parts.push(dom.to?.length ? `only ${dom.to.map((x) => `@${x}`).join(", ")} can join` : "anyone with an invite can join");
      if (links && links.from !== links.to) parts.push(links.to ? "sharing by link turned on" : `sharing by link turned off${d.linksEnded ? ` (${d.linksEnded} project(s) moved to team access)` : ""}`);
      return { verb: "changed security:", target: "", rest: ` ${parts.join("; ")}` };
    }
    case "team.role_changed":
      return { verb: `changed the role of`, target: t, rest: ` from ${ROLE_WORD[str(d.from)] ?? str(d.from)} to ${ROLE_WORD[str(d.to)] ?? str(d.to)}` };
  }
  switch (what) {
    case "created":
      return { verb: d.sample ? "added the sample project" : d.copyOf ? `made a copy of a ${k}:` : `created ${k}`, target: t, rest: d.fromTemplate ? ` from the template ${str(d.fromTemplate)}` : d.agent ? ` with ${str(d.agent)}` : "" };
    case "renamed":
      return { verb: `renamed ${k}`, target: str(d.from), rest: ` to ${t}` };
    case "trashed":
      return { verb: "moved", target: t, rest: " (Recently Deleted)" };
    case "restored":
      return { verb: "restored", target: t, rest: " from Recently Deleted" };
    case "exported":
      return { verb: "exported", target: t, rest: ` as ${str(d.format).toUpperCase()}${d.what ? ` (${WHAT_WORD[str(d.what)] ?? str(d.what).replace(/-/g, " ")})` : ""}` };
  }
  return { verb: e.action, target: t, rest: "" };
}

/** The team's audit log. Owners and admins only, on the Team plan. */
export function TeamActivity(p: { members: Member[]; projects: TeamProject[] | null }) {
  const open = usePlanIncludes("auditLog");
  return open ? <ActivityLog {...p} /> : <PlanLock feature="auditLog" keeps="Rigg keeps recording in the meantime, so the log is complete when you do." />;
}

/** The log, with filters, paging and a CSV download. */
function ActivityLog({ members, projects }: { members: Member[]; projects: TeamProject[] | null }) {
  const { query } = useLocation();
  const filter: AuditFilter = {
    category: (query.get("kind") as AuditCategory) || undefined,
    actorId: query.get("person") || undefined,
    projectId: query.get("project") || undefined,
  };
  const key = `${filter.category}|${filter.actorId}|${filter.projectId}`;
  const [events, setEvents] = useState<AuditEvent[] | null>(null);
  const [next, setNext] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const load = useCallback(
    async (before?: string) => {
      setLoading(true);
      setError("");
      try {
        const page = await api.auditLog({ ...filter, before, limit: 50 });
        setEvents((cur) => (before ? [...(cur ?? []), ...page.events] : page.events));
        setNext(page.next);
      } catch (e) {
        setError(e instanceof ApiError ? e.message : "Couldn't load the activity log.");
      } finally {
        setLoading(false);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [key],
  );
  useEffect(() => {
    setEvents(null);
    void load();
  }, [load]);

  const setQuery = (k: string, v: string) => {
    const q = new URLSearchParams(query);
    if (v) q.set(k, v);
    else q.delete(k);
    navigate(`/team/activity${q.size ? `?${q}` : ""}`, { replace: true });
  };
  const download = async () => {
    try {
      const csv = await api.auditCsv(filter);
      const a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
      a.download = `RiggStudio activity ${new Date().toISOString().slice(0, 10)}.csv`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    } catch (e) {
      toast(e instanceof ApiError ? e.message : "Couldn't download the log. Try again.");
    }
  };

  return (
    <div className="card-block">
      <div className="row audit-head">
        <h3 className="grow">Activity log</h3>
        <button className="btn small" onClick={() => void download()} title="Download what's shown, as a spreadsheet">
          <Icon name="download" /> CSV
        </button>
      </div>
      <p className="muted text-caption">Who created, shared, approved, deleted or exported what, and when. Only owners and admins see this.</p>
      <div className="row wrap audit-filters">
        <FilterChip label="Activity" value={filter.category ?? ""} options={CATEGORIES} onChange={(v) => setQuery("kind", v)} />
        <FilterChip label="Person" value={filter.actorId ?? ""} options={members.map((m) => ({ value: m.id, label: who(m) }))} onChange={(v) => setQuery("person", v)} />
        <FilterChip
          label="Project"
          value={filter.projectId ?? ""}
          options={(projects ?? []).map((p) => ({ value: p.id, label: p.name }))}
          onChange={(v) => setQuery("project", v)}
        />
      </div>
      {error && <div className="auth-error">{error}</div>}
      {!events && !error && <div className="empty">Loading…</div>}
      {events && !events.length && <div className="empty">Nothing here yet.</div>}
      {events && events.length > 0 && (
        <ul className="audit-list">
          {events.map((e) => {
            const { verb, target, rest } = describeAudit(e);
            const showProject = e.project && e.target.kind !== "project";
            return (
              <li key={e.id} className="audit-row">
                <Avatar id={e.actor.id} name={e.actor.name || e.actor.email || "?"} avatar={e.actor.avatar} size="small" />
                <div className="grow">
                  <div className="audit-text">
                    <strong>{e.actor.name || e.actor.email || "RiggStudio"}</strong> {verb} {target && <strong>{target}</strong>}
                    {rest}
                  </div>
                  <div className="faint text-caption ellipsis">
                    <span title={new Date(e.at).toLocaleString()}>{timeAgo(e.at)}</span>
                    {showProject && ` · ${e.project!.name}`}
                    {e.actor.email && e.actor.name ? ` · ${e.actor.email}` : ""}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {next && (
        <div className="audit-more">
          <button className="btn small" disabled={loading} onClick={() => void load(next)}>
            {loading ? "Loading…" : "Show older"}
          </button>
        </div>
      )}
    </div>
  );
}
