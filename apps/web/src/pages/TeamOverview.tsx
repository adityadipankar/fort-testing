import type { AuditEvent, BillingInfo, OverviewApproval, OverviewProject, TeamInfo, TeamOverview } from "@signal/client";
import { MAX_ALLOWED_DOMAINS, PLANS, PROJECT_STAGES, cleanDomain, domainAllowed, formatMoney, isDomain, type ProjectStage } from "@signal/core";
import type { SheetTable } from "@signal/report";
import { useCallback, useEffect, useMemo, useState } from "react";
import { api, ApiError } from "../api";
import { timeAgo } from "../editor/Comments";
import { linkProps } from "../router";
import { useSession } from "../session";
import { Avatar } from "../ui/Avatar";
import { confirmDialog } from "../ui/Dialog";
import { downloadCsv, downloadXlsx } from "../ui/download";
import { Icon } from "../ui/Icon";
import { toast } from "../ui/Toast";
import { describeAudit } from "./TeamAdmin";

/**
 * The team admin area's own pages: Overview (how the team is doing and what
 * needs an admin), Reports (spreadsheets to download) and Security (who may
 * join, link sharing). Owners and admins only; see TeamPage for the shell.
 */

type Run = (f: () => Promise<unknown>) => Promise<void>;
type Member = TeamInfo["members"][number];

const DAY = 24 * 60 * 60 * 1000;
const STAGE_LABEL = Object.fromEntries(PROJECT_STAGES.map((s) => [s.stage, s.label])) as Record<ProjectStage, string>;
const seatOf = (m: Member) => (m.role === "member" && m.seat === "viewer" ? "viewer" : "editor");
const activeWithin = (m: Member, days: number) => !!m.lastActiveAt && Date.now() - new Date(m.lastActiveAt).getTime() <= days * DAY;
const money = (amount: number | null, currency: string) => (amount === null ? "–" : formatMoney({ amount, currency }));
const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString()} ${n === 1 ? one : many}`;

/** The team's overview data, fetched once per page. */
function useOverview() {
  const [data, setData] = useState<TeamOverview | null>(null);
  const [error, setError] = useState("");
  const load = useCallback(() => {
    setError("");
    api.teamOverview().then(setData, (e) => setError(e instanceof ApiError ? e.message : "Couldn't load the overview. Try again."));
  }, []);
  useEffect(load, [load]);
  return { data, error, reload: load };
}

function Stat({ label, value, children }: { label: string; value: string; children?: React.ReactNode }) {
  return (
    <div className="admin-stat">
      <div className="admin-stat-label">{label}</div>
      <div className="admin-stat-value">{value}</div>
      <div className="admin-stat-foot">{children}</div>
    </div>
  );
}

function StageChip({ stage }: { stage: ProjectStage }) {
  return <span className={`chip stage-chip ${stage}`}>{STAGE_LABEL[stage]}</span>;
}

// ------------------------------------------------------------------ Overview

interface Attention {
  key: string;
  icon: "users" | "coins" | "link" | "alert" | "clock" | "folder";
  text: React.ReactNode;
  action?: React.ReactNode;
}

/** How the team is doing at a glance, and anything an owner or admin should act on. */
export function TeamOverviewPanel({ info, billing, run }: { info: TeamInfo; billing: BillingInfo | null; run: Run }) {
  const { data, error, reload } = useOverview();
  const [recent, setRecent] = useState<AuditEvent[] | null>(null);
  useEffect(() => {
    api.auditLog({ limit: 6 }).then(
      (r) => setRecent(r.events),
      () => setRecent([]),
    );
  }, []);
  const act: Run = (f) => run(f).then(reload);

  const members = info.members;
  const editors = members.filter((m) => seatOf(m) === "editor").length;
  const viewers = members.length - editors;
  const plan = billing ? PLANS[billing.effective] : null;
  const limit = billing?.editorSeats ? billing.editorSeats.limit : (plan?.maxEditors ?? null);
  const active7 = members.filter((m) => activeWithin(m, 7)).length;
  const active30 = members.filter((m) => activeWithin(m, 30)).length;

  const attention: Attention[] = [];
  for (const m of members.filter((m) => seatOf(m) === "viewer" && m.seatRequestedAt))
    attention.push({
      key: `seat-${m.id}`,
      icon: "users",
      text: (
        <>
          <strong>{m.name || m.email}</strong> asked for an editor seat {timeAgo(m.seatRequestedAt!)}.
        </>
      ),
      action: (
        <>
          <button className="btn ghost small" onClick={() => act(() => api.declineSeatRequest(m.id))}>
            Decline
          </button>
          <button className="btn primary small" disabled={limit !== null && editors >= limit && billing?.limits.editors !== null} onClick={() => act(() => api.setSeat(m.id, "editor"))}>
            Give editor seat
          </button>
        </>
      ),
    });
  if (billing?.status === "past_due")
    attention.push({ key: "past-due", icon: "coins", text: "The last payment didn't go through. Update the card before the plan is paused.", action: <a className="btn small" {...linkProps("/billing")}>Open billing</a> });
  if (billing?.cancelAt && billing.effective !== "free")
    attention.push({ key: "cancel", icon: "coins", text: `The ${plan?.name} plan ends on ${new Date(billing.cancelAt).toLocaleDateString()}.`, action: <a className="btn small" {...linkProps("/billing")}>Keep it</a> });
  if (billing?.trialing && billing.trialEndsAt && new Date(billing.trialEndsAt).getTime() - Date.now() < 7 * DAY)
    attention.push({ key: "trial", icon: "clock", text: `The free trial ends ${new Date(billing.trialEndsAt).toLocaleDateString()}. After it, the team has 1 editor unless you choose a plan.`, action: <a className="btn small" {...linkProps("/billing")}>Choose a plan</a> });
  if (limit !== null && editors > limit)
    attention.push({ key: "over", icon: "users", text: `${editors} people have editor seats but the ${plan?.name} plan includes ${limit}.`, action: <a className="btn small" {...linkProps("/team/people")}>Review seats</a> });
  for (const inv of info.invites.filter((i) => new Date(i.expiresAt).getTime() - Date.now() < 3 * DAY))
    attention.push({ key: `inv-${inv.id}`, icon: "link", text: <>The invite {inv.email ? <>for <strong>{inv.email}</strong> </> : ""}expires on {new Date(inv.expiresAt).toLocaleDateString()}.</>, action: <a className="btn small" {...linkProps("/team/people")}>Invites</a> });
  if (data) {
    for (const a of data.approvals.filter((a) => a.decision === "changes_requested" && a.decidedAt && Date.now() - new Date(a.decidedAt).getTime() < 14 * DAY))
      attention.push({
        key: `chg-${a.id}`,
        icon: "alert",
        text: (
          <>
            {a.decidedName || "The client"} asked for changes to <strong>{a.flowmapName}</strong> in {a.projectName} {timeAgo(a.decidedAt!)}.
          </>
        ),
        action: <a className="btn small" {...linkProps(`/projects/${a.projectId}`)}>Open project</a>,
      });
    for (const a of data.approvals.filter((a) => !a.decision && !a.revoked && !a.superseded && Date.now() - new Date(a.sentAt).getTime() > 7 * DAY))
      attention.push({
        key: `wait-${a.id}`,
        icon: "clock",
        text: (
          <>
            {a.clientName || "The client"} hasn't answered on <strong>{a.flowmapName}</strong> ({a.projectName}), sent {timeAgo(a.sentAt)}.
          </>
        ),
        action: <a className="btn small" {...linkProps(`/projects/${a.projectId}`)}>Open project</a>,
      });
    if (data.unowned.length)
      attention.push({ key: "unowned", icon: "folder", text: `${plural(data.unowned.length, "project")} ${data.unowned.length === 1 ? "has" : "have"} no owner.`, action: <a className="btn small" {...linkProps("/team/projects")}>Hand over</a> });
  }

  const live = data?.projects ?? [];
  const created30 = live.filter((p) => Date.now() - new Date(p.createdAt).getTime() <= 30 * DAY).length;
  const open = live.filter((p) => p.stage !== "approved");
  const openValue = open.reduce((s, p) => s + (p.value ?? 0), 0);
  const won = live.filter((p) => p.stage === "approved");
  const wonValue = won.reduce((s, p) => s + (p.value ?? 0), 0);
  const partial = live.some((p) => p.valuePartial);

  return (
    <>
      <div className="admin-stats">
        <Stat label="Editor seats" value={limit === null ? `${editors}` : `${editors} of ${limit}`}>
          <span className="faint">
            {plural(viewers, "viewer")} free{plan ? ` · ${plan.name}${billing?.trialing ? " trial" : ""}` : ""}
          </span>
        </Stat>
        <Stat label="Active this week" value={`${active7}`}>
          <span className="faint">
            {active30} of {plural(members.length, "person", "people")} in the last 30 days
          </span>
        </Stat>
        <Stat label="Projects" value={data ? live.length.toLocaleString() : "…"}>
          <span className="faint">{data ? `${created30} started in the last 30 days` : ""}</span>
        </Stat>
        <Stat label="Open pipeline" value={data ? money(openValue, data.currency) : "…"}>
          <span className="faint">{data ? `${plural(open.length, "project")} not yet approved${partial ? " · some left out" : ""}` : ""}</span>
        </Stat>
      </div>

      {error && (
        <div className="auth-error" role="alert">
          <Icon name="alert" />
          <span>{error}</span>
        </div>
      )}

      <div className="admin-grid">
        <section className="card-block admin-span-2">
          <h3>
            Needs you {attention.length > 0 && <span className="chip warn">{attention.length}</span>}
          </h3>
          {attention.length ? (
            <ul className="attention-list">
              {attention.map((a) => (
                <li key={a.key} className="attention-row">
                  <span className="tile attention-icon">
                    <Icon name={a.icon} size="sm" />
                  </span>
                  <span className="grow">{a.text}</span>
                  {a.action && <span className="row attention-actions">{a.action}</span>}
                </li>
              ))}
            </ul>
          ) : (
            <div className="empty compact">Nothing needs you right now.</div>
          )}
        </section>
        <section className="card-block">
          <h3>Pipeline</h3>
          <p className="text-caption">Projects by their furthest-along flowmap, with BOM totals in {data?.currency ?? "the team currency"}.</p>
          {data ? <Pipeline projects={live} currency={data.currency} /> : <div className="empty compact">Loading…</div>}
          {data && won.length > 0 && <p className="text-caption mt-sm">{plural(won.length, "project")} approved, worth {money(wonValue, data.currency)}.</p>}
        </section>
      </div>

      <div className="admin-grid">
        <section className="card-block admin-span-2">
          <div className="row admin-table-head">
            <h3 className="grow">Recently worked on</h3>
            <a className="link-btn text-caption" {...linkProps("/team/projects")}>
              All projects
            </a>
          </div>
          {!data ? (
            <div className="empty compact">Loading…</div>
          ) : live.length ? (
            <ProjectsTable projects={live.slice(0, 8)} currency={data.currency} />
          ) : (
            <div className="empty compact">No projects yet.</div>
          )}
        </section>
        <section className="card-block">
          <div className="row admin-table-head">
            <h3 className="grow">Latest activity</h3>
            <a className="link-btn text-caption" {...linkProps("/team/activity")}>
              Activity log
            </a>
          </div>
          {!recent ? (
            <div className="empty compact">Loading…</div>
          ) : recent.length ? (
            <ul className="audit-list compact">
              {recent.map((e) => {
                const { verb, target, rest } = describeAudit(e);
                return (
                  <li key={e.id} className="audit-row">
                    <div className="grow">
                      <div className="audit-text">
                        <strong>{e.actor.name || e.actor.email || "RiggStudio"}</strong> {verb} {target && <strong>{target}</strong>}
                        {rest}
                      </div>
                      <div className="faint text-caption">{timeAgo(e.at)}</div>
                    </div>
                  </li>
                );
              })}
            </ul>
          ) : (
            <div className="empty compact">Nothing yet.</div>
          )}
        </section>
      </div>

      <section className="card-block">
        <div className="row admin-table-head">
          <h3 className="grow">Who's active</h3>
          <a className="link-btn text-caption" {...linkProps("/team/people")}>
            People
          </a>
        </div>
        <ActivePeople members={members} />
      </section>
    </>
  );
}

/** One bar per stage: how many projects, and what they're worth. */
function Pipeline({ projects, currency }: { projects: OverviewProject[]; currency: string }) {
  const rows = PROJECT_STAGES.map((s) => {
    const ps = projects.filter((p) => p.stage === s.stage);
    return { ...s, n: ps.length, value: ps.some((p) => p.value !== null) ? ps.reduce((sum, p) => sum + (p.value ?? 0), 0) : null };
  });
  const top = Math.max(1, ...rows.map((r) => r.n));
  return (
    <div className="admin-funnel">
      {rows.map((r) => (
        <div key={r.stage} className="admin-funnel-step" title={r.help}>
          <div className="row">
            <span className="grow">{r.label}</span>
            <span className="admin-legend-value">{r.n.toLocaleString()}</span>
            <span className="faint pipeline-value">{r.value === null ? "" : money(r.value, currency)}</span>
          </div>
          <span className="admin-hbar-track">
            <span className={`admin-hbar stage-bar ${r.stage}`} style={{ width: `${(r.n / top) * 100}%` }} />
          </span>
        </div>
      ))}
    </div>
  );
}

function ProjectsTable({ projects, currency }: { projects: OverviewProject[]; currency: string }) {
  return (
    <div className="admin-table-wrap">
      <table className="admin-table compact">
        <thead>
          <tr>
            <th>Project</th>
            <th>Stage</th>
            <th>Owner</th>
            <th className="num">Value</th>
            <th className="num">Updated</th>
          </tr>
        </thead>
        <tbody>
          {projects.map((p) => (
            <tr key={p.id}>
              <td>
                <a className="link-btn ellipsis" {...linkProps(`/projects/${p.id}`)}>
                  {p.name}
                </a>
                {p.client && <div className="faint text-caption ellipsis">{p.client}</div>}
              </td>
              <td>
                <StageChip stage={p.stage} />
              </td>
              <td className="ellipsis">{p.ownerName || <span className="faint">No owner</span>}</td>
              <td className="num" title={p.valuePartial ? "Some BOMs are in a currency with no exchange rate (Settings > Pricing)" : undefined}>
                {money(p.value, currency)}
                {p.valuePartial && "*"}
              </td>
              <td className="num faint">{timeAgo(p.updatedAt)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Everyone, most recently active first; who hasn't been in for a month stands out. */
function ActivePeople({ members }: { members: Member[] }) {
  const sorted = [...members].sort((a, b) => (b.lastActiveAt ?? "").localeCompare(a.lastActiveAt ?? ""));
  return (
    <div className="active-people">
      {sorted.map((m) => (
        <div key={m.id} className={`active-person ${activeWithin(m, 30) ? "" : "idle"}`} title={m.lastActiveAt ? `Last active ${new Date(m.lastActiveAt).toLocaleString()}` : "Not active recently"}>
          <Avatar id={m.id} name={m.name || m.email} avatar={m.avatar} />
          <div className="grow">
            <div className="ellipsis">{m.name || m.email}</div>
            <div className="faint text-caption ellipsis">{m.lastActiveAt ? timeAgo(m.lastActiveAt) : "Not recently"}</div>
          </div>
        </div>
      ))}
    </div>
  );
}

// ------------------------------------------------------------------- Reports

const REPORT_RANGES: { days: number | null; label: string }[] = [
  { days: 30, label: "30 days" },
  { days: 90, label: "90 days" },
  { days: 365, label: "12 months" },
  { days: null, label: "All time" },
];
const day = (iso: string | null | undefined) => (iso ? iso.slice(0, 10) : "");
const ROLE: Record<string, string> = { owner: "Owner", admin: "Admin", member: "Member" };
const DECISION: Record<string, string> = { approved: "Approved", changes_requested: "Changes requested" };
const approvalState = (a: OverviewApproval) => (a.decision ? DECISION[a.decision]! : a.revoked ? "Withdrawn" : a.superseded ? "Out of date" : "Waiting");

/** Spreadsheets of the team: people, invites, projects with stage and value, client approvals. */
export function TeamReports({ info }: { info: TeamInfo }) {
  const { data, error } = useOverview();
  const [days, setDays] = useState<number | null>(90);
  const since = days === null ? 0 : Date.now() - days * DAY;
  const inRange = (iso: string | null | undefined) => !!iso && new Date(iso).getTime() >= since;
  const stamp = new Date().toISOString().slice(0, 10);

  const reports = useMemo(() => {
    if (!data) return [];
    const list: { id: string; title: string; about: string; table: () => SheetTable; count: number }[] = [
      {
        id: "people",
        title: "People",
        about: "Everyone in the team: seat, role, when they joined and were last active.",
        count: info.members.length,
        table: () => ({
          name: "People",
          header: ["Name", "Email", "Seat", "Role", "Joined", "Last active", `Active in range`],
          rows: info.members.map((m) => [m.name, m.email, seatOf(m) === "editor" ? "Editor" : "Viewer", ROLE[m.role], day(m.joinedAt), day(m.lastActiveAt), inRange(m.lastActiveAt) ? "Yes" : "No"]),
        }),
      },
      {
        id: "invites",
        title: "Open invites",
        about: "Invite links nobody has used yet.",
        count: info.invites.length,
        table: () => ({
          name: "Open invites",
          header: ["Email", "Role", "Seat", "Made", "Expires"],
          rows: info.invites.map((i) => [i.email, ROLE[i.role], i.role === "member" && i.seat === "viewer" ? "Viewer" : "Editor", day(i.createdAt), day(i.expiresAt)]),
        }),
      },
      {
        id: "projects",
        title: "Projects",
        about: `Projects worked on in the range, with their stage and BOM value in ${data.currency}.`,
        count: data.projects.filter((p) => inRange(p.updatedAt)).length,
        table: () => ({
          name: "Projects",
          header: ["Project", "Client", "Owner", "Stage", "Rooms", "Flowmaps", `Value (${data.currency})`, "Started", "Last updated"],
          rows: data.projects
            .filter((p) => inRange(p.updatedAt))
            .map((p) => [p.name, p.client, p.ownerName, STAGE_LABEL[p.stage], p.rooms, p.flowmaps, p.value === null ? null : p.value / 100, day(p.createdAt), day(p.updatedAt)]),
        }),
      },
      {
        id: "approvals",
        title: "Client approvals",
        about: "Approval links sent in the range and what the client decided.",
        count: data.approvals.filter((a) => inRange(a.sentAt)).length,
        table: () => ({
          name: "Client approvals",
          header: ["Project", "Flowmap", "Version", "Client", "Sent by", "Sent", "State", "Decided by", "Decided"],
          rows: data.approvals
            .filter((a) => inRange(a.sentAt))
            .map((a) => [a.projectName, a.flowmapName, a.version, a.clientName, a.sentBy, day(a.sentAt), approvalState(a), a.decidedName, day(a.decidedAt)]),
        }),
      },
    ];
    return list;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, info, days]);

  const file = (title: string, ext: string) => `${info.team.name} ${title} ${stamp}.${ext}`.replace(/[\\/:*?"<>|]/g, "-");
  const activityCsv = async () => {
    try {
      const csv = await api.auditCsv({});
      const a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
      a.download = file("Activity log", "csv");
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    } catch (e) {
      toast(e instanceof ApiError ? e.message : "Couldn't download the log. Try again.");
    }
  };

  return (
    <>
      <div className="row admin-filters">
        <div className="seg" role="radiogroup" aria-label="Time range">
          {REPORT_RANGES.map((r) => (
            <button key={r.label} role="radio" aria-checked={days === r.days} className={days === r.days ? "on" : ""} onClick={() => setDays(r.days)}>
              {r.label}
            </button>
          ))}
        </div>
        <span className="grow" />
        <button className="btn primary" disabled={!data} onClick={() => downloadXlsx(file("Team report", "xlsx"), reports.map((r) => r.table()))}>
          <Icon name="download" /> Everything as one Excel file
        </button>
      </div>
      {error && (
        <div className="auth-error" role="alert">
          <Icon name="alert" />
          <span>{error}</span>
        </div>
      )}
      <section className="card-block">
        {!data && !error && <div className="empty compact">Loading…</div>}
        <ul className="report-list">
          {reports.map((r) => (
            <li key={r.id} className="report-row">
              <span className="tile attention-icon">
                <Icon name="list" size="sm" />
              </span>
              <div className="grow">
                <div>
                  {r.title} <span className="chip">{r.count.toLocaleString()}</span>
                </div>
                <div className="faint text-caption">{r.about}</div>
              </div>
              <button className="btn small" onClick={() => downloadCsv(file(r.title, "csv"), r.table())}>
                CSV
              </button>
              <button className="btn small" onClick={() => downloadXlsx(file(r.title, "xlsx"), r.table())}>
                Excel
              </button>
            </li>
          ))}
          {data && (
            <li className="report-row">
              <span className="tile attention-icon">
                <Icon name="history" size="sm" />
              </span>
              <div className="grow">
                <div>Activity log</div>
                <div className="faint text-caption">
                  Every change, share, approval and export, all time. Filter it first on the{" "}
                  <a className="link-btn" {...linkProps("/team/activity")}>
                    Activity log
                  </a>{" "}
                  page.
                </div>
              </div>
              <button className="btn small" onClick={() => void activityCsv()}>
                CSV
              </button>
            </li>
          )}
        </ul>
      </section>
    </>
  );
}

// ------------------------------------------------------------------ Security

/** Who may join the team, and whether projects can be shared by link. */
export function SecurityPanel({ info, run }: { info: TeamInfo; run: Run }) {
  const session = useSession()!;
  const { data } = useOverview();
  const saved = info.settings.allowedDomains ?? [];
  const [draft, setDraft] = useState("");
  const linksOn = info.settings.linkSharing !== false;
  const myDomain = session.user.email.split("@")[1]?.toLowerCase() ?? "";
  const outside = saved.length ? info.members.filter((m) => !domainAllowed(saved, m.email)) : [];

  const add = () => {
    const d = cleanDomain(draft);
    if (!isDomain(d)) return toast("Enter a domain like acme.com");
    if (saved.includes(d)) return setDraft("");
    run(async () => {
      await api.updateTeamSettings({ allowedDomains: [...saved, d] });
      setDraft("");
    });
  };
  const remove = (d: string) => run(() => api.updateTeamSettings({ allowedDomains: saved.filter((x) => x !== d) }));
  const toggleLinks = async () => {
    if (linksOn) {
      const n = data?.linkShared ?? 0;
      const ok = await confirmDialog({
        title: "Turn off sharing by link?",
        body: n
          ? `${plural(n, "project is", "projects are")} shared with anyone who has the link. They'll switch to "Anyone in ${info.team.name}", and people outside the team who opened them by link lose access. Email invites keep working.`
          : `No one will be able to share a project with "Anyone with the link". Email invites keep working.`,
        action: "Turn off",
      });
      if (!ok) return;
    }
    run(() => api.updateTeamSettings({ linkSharing: !linksOn }));
  };

  return (
    <>
      <section className="card-block">
        <h3>Who can join</h3>
        <p className="muted text-caption">
          Limit the team to email addresses at your company's domains. Invite links then only work for those addresses, including sign-ups with Google or Apple. People already in the team stay until you remove them.
        </p>
        {saved.length ? (
          <div className="row wrap domain-list">
            {saved.map((d) => (
              <span key={d} className="chip domain-chip">
                @{d}
                <button className="icon-btn small" title={`Remove ${d}`} aria-label={`Remove ${d}`} onClick={() => remove(d)}>
                  <Icon name="close" size="xs" />
                </button>
              </span>
            ))}
          </div>
        ) : (
          <p className="text-caption">Anyone you send an invite link to can join.</p>
        )}
        <div className="row">
          <input
            className="input"
            placeholder={myDomain ? `e.g. ${myDomain}` : "e.g. acme.com"}
            value={draft}
            aria-label="Email domain"
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && add()}
          />
          <button className="btn" disabled={!draft.trim() || saved.length >= MAX_ALLOWED_DOMAINS} onClick={add}>
            Add domain
          </button>
        </div>
        {!saved.length && myDomain && !["gmail.com", "outlook.com", "hotmail.com", "icloud.com", "yahoo.com"].includes(myDomain) && (
          <p className="text-caption mt-xs">
            <button className="link-btn" onClick={() => run(() => api.updateTeamSettings({ allowedDomains: [myDomain] }))}>
              Only allow @{myDomain}
            </button>
          </p>
        )}
        {outside.length > 0 && (
          <p className="billing-note warn">
            {plural(outside.length, "person", "people")} in the team {outside.length === 1 ? "isn't" : "aren't"} at these domains: {outside.map((m) => m.email).join(", ")}. They keep access; remove them on{" "}
            <a className="link-btn" {...linkProps("/team/people")}>
              People
            </a>{" "}
            if they should go.
          </p>
        )}
      </section>

      <section className="card-block">
        <div className="row">
          <div className="grow">
            <h3>Sharing by link</h3>
            <p className="muted text-caption">
              Lets anyone with a project's link and a RiggStudio account open it. Turn it off to keep projects inside the team and the people invited by email. Client approval links aren't affected.
            </p>
          </div>
          <label className="row admin-toggle">
            <input type="checkbox" checked={linksOn} onChange={() => void toggleLinks()} />
            Allow
          </label>
        </div>
        {linksOn && data && data.linkShared > 0 && <p className="text-caption">{plural(data.linkShared, "project is", "projects are")} shared by link now.</p>}
      </section>

    </>
  );
}
