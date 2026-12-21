import type { BillingInfo, TeamInfo, TeamProject, TeamRole } from "@signal/client";
import { DEFAULT_CABLE_ID_PATTERN, PLANS, formatCableId, isCableIdPattern } from "@signal/core";
import { useCallback, useEffect, useRef, useState } from "react";
import { api, ApiError } from "../api";
import { linkProps, navigate, useLocation } from "../router";
import { setSession, useSession } from "../session";
import { AccountMenu } from "../ui/AccountMenu";
import { AuthLayout } from "./AuthPage";
import { Icon } from "../ui/Icon";
import { toast } from "../ui/Toast";
import { RemoveMemberDialog, TeamActivity, TeamProjects } from "./TeamAdmin";
import { TeamIntegrations } from "./TeamIntegrations";
import { PricingBlock } from "./TeamPricing";
import { confirmDialog } from "../ui/Dialog";

const ROLE_LABEL: Record<TeamRole, string> = { owner: "Owner", admin: "Admin", member: "Member" };
const ROLE_HELP: Record<TeamRole, string> = {
  owner: "Everything, including roles and removing owners",
  admin: "Invite and remove members, manage every project, see the activity log",
  member: "Survey, map and edit projects",
};

export const inviteUrl = (code: string) => `${location.origin}/join?invite=${encodeURIComponent(code)}`;

type Tab = "members" | "projects" | "activity" | "integrations";
const ADMIN_TABS: Tab[] = ["projects", "activity", "integrations"];

/** Team settings: members and their roles, invite links; for owners and admins also every project and the activity log. */
export function TeamPage() {
  const session = useSession()!;
  const { query } = useLocation();
  const [projects, setProjects] = useState<TeamProject[] | null>(null);
  const [removing, setRemoving] = useState<TeamInfo["members"][number] | null>(null);
  const [info, setInfo] = useState<TeamInfo | null>(null);
  const [error, setError] = useState("");
  const [link, setLink] = useState<{ url: string; copied: boolean } | null>(null);
  const [inviteRole, setInviteRole] = useState<TeamRole>("member");
  const [inviteEmail, setInviteEmail] = useState("");
  const [name, setName] = useState<string | null>(null);
  const [billing, setBilling] = useState<BillingInfo | null>(null);

  const load = useCallback(() => api.team().then(setInfo, (e) => setError(e instanceof ApiError ? e.message : "Couldn't load the team.")), []);
  useEffect(() => {
    load();
    api.billing().then(setBilling, () => setBilling(null));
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
  const isOwner = session.role === "owner";
  const tab: Tab = isAdmin && ADMIN_TABS.includes(query.get("tab") as Tab) ? (query.get("tab") as Tab) : "members";
  const loadProjects = useCallback(() => {
    if (isAdmin) api.teamProjects().then(setProjects, () => setProjects([]));
  }, [isAdmin]);
  useEffect(() => {
    loadProjects();
  }, [loadProjects, session.team.id, tab]);
  const owned = (userId: string) => (projects ?? []).filter((p) => p.owner?.id === userId).length;

  return (
    <div className="page-narrow" data-clarity-mask="true">
      <div className="row page-narrow-head">
        <a className="icon-btn" title="Back to the dashboard" {...linkProps("/")}>
          <Icon name="back" />
        </a>
        <h1 className="grow text-h2">
          Team
        </h1>
        <AccountMenu />
      </div>
      {isAdmin && (
        <div className="seg team-tabs" role="tablist">
          {(
            [
              ["members", "Members", "users"],
              ["projects", "Projects", "folder"],
              ["activity", "Activity log", "history"],
              ["integrations", "API and webhooks", "plugs"],
            ] as const
          ).map(([t, label, icon]) => (
            <a key={t} role="tab" aria-selected={tab === t} className={tab === t ? "on" : ""} {...linkProps(t === "members" ? "/team" : `/team?tab=${t}`)}>
              <Icon name={icon} /> {label}
            </a>
          ))}
        </div>
      )}
      {error && <div className="auth-error">{error}</div>}
      {!info && !error && <div className="empty">Loading…</div>}
      {info && tab === "projects" && <TeamProjects members={info.members} projects={projects} reload={loadProjects} />}
      {info && tab === "activity" && <TeamActivity members={info.members} projects={projects} />}
      {info && tab === "integrations" && <TeamIntegrations />}
      {info && removing && (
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
      )}
      {info && tab === "members" && (
        <>
          <div className="card-block">
            <div className="field">
              <label>Team name</label>
              <div className="row">
                <input className="input" disabled={!isAdmin} value={name ?? info.team.name} onChange={(e) => setName(e.target.value)} />
                {isAdmin && name !== null && name.trim() && name !== info.team.name && (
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

          <TeamLogoBlock logoUrl={info.logoUrl} canEdit={isAdmin} run={run} />

          <CableIdBlock current={info.settings?.cableIdPattern} canEdit={isAdmin} run={run} />
          <PricingBlock settings={info.settings} canEdit={isAdmin} run={run} />

          {isAdmin && (
            <div className="card-block">
              <h3>Invite a teammate</h3>
              <p className="muted text-caption">
                Make a link and send it to them however you like. It works once and expires in 14 days.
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
                    <>Each teammate adds an editor to your {PLANS[billing.effective].name} plan, prorated. People you share a project with are free.</>
                  )}
                </p>
              )}
              <div className="row wrap">
                <input className="input wide" type="email" placeholder="Their email (optional, just a reminder)" value={inviteEmail} onChange={(e) => setInviteEmail(e.target.value)} />
                <select className="input auto" value={inviteRole} onChange={(e) => setInviteRole(e.target.value as TeamRole)}>
                  <option value="member">Member</option>
                  <option value="admin">Admin</option>
                  {isOwner && <option value="owner">Owner</option>}
                </select>
                <button
                  className="btn primary"
                  onClick={() =>
                    run(async () => {
                      const { code } = await api.createInvite({ role: inviteRole, email: inviteEmail.trim() || undefined });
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
                  <div className="muted text-caption">
                    Open invites
                  </div>
                  {info.invites.map((inv) => (
                    <div key={inv.id} className="member-row">
                      <span className="grow">{inv.email || <span className="faint">Anyone with the link</span>}</span>
                      <span className="chip">{ROLE_LABEL[inv.role]}</span>
                      <span className="faint text-caption">
                        expires {new Date(inv.expiresAt).toLocaleDateString()}
                      </span>
                      <button className="btn ghost small danger" onClick={() => run(() => api.revokeInvite(inv.id))}>
                        Revoke
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          <div className="card-block">
            <h3>
              Members <span className="chip">{info.members.length}</span>
            </h3>
            {info.members.map((m) => {
              const me = m.id === session.user.id;
              return (
                <div key={m.id} className="member-row">
                  <span className="avatar">{initials(m.name || m.email)}</span>
                  <div className="grow" style={{ minWidth: 0 }}>
                    <div className="ellipsis">
                      {m.name || m.email} {me && <span className="faint">(you)</span>}
                    </div>
                    <div className="faint ellipsis text-caption copyable">
                      {m.email}
                    </div>
                  </div>
                  {isOwner ? (
                    <select className="input auto" value={m.role} title={ROLE_HELP[m.role]} onChange={(e) => run(() => api.setRole(m.id, e.target.value as TeamRole))}>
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
                  {(me || (isAdmin && (m.role !== "owner" || isOwner))) && (
                    <button
                      className="btn ghost small danger"
                      onClick={async () => {
                        if (!me) return setRemoving(m);
                        if (!(await confirmDialog({ title: `Leave ${info.team.name}?`, body: "Projects you own here go to one of its owners.", action: "Leave team", danger: true }))) return;
                        run(async () => {
                          await api.removeMember(m.id);
                          if (me) setSession(await api.me().catch(() => null));
                        });
                      }}
                    >
                      {me ? "Leave" : "Remove"}
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </>
      )}
    </div>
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

const LOGO_TYPES = ["image/png", "image/jpeg", "image/webp"];

/** The team's logo: shown bottom right on the acceptance page of its proposals. */
function TeamLogoBlock({ logoUrl, canEdit, run }: { logoUrl: string | null; canEdit: boolean; run: (f: () => Promise<unknown>) => Promise<void> }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const upload = async (file: File) => {
    setError("");
    if (!LOGO_TYPES.includes(file.type)) return setError("Use a PNG, JPG or WebP image. A PNG with a transparent background looks best.");
    setBusy(true);
    try {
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
      <p className="text-caption">Shown bottom right on the acceptance page of your proposals. Without one, they show the team's name.</p>
      <div className="team-logo">
        <div className="team-logo-preview">{logoUrl ? <img src={logoUrl} alt="Team logo" /> : <span className="text-caption">No logo</span>}</div>
        {canEdit && (
          <div className="row">
            <input ref={input} type="file" accept={LOGO_TYPES.join(",")} hidden onChange={(e) => (e.target.files?.[0] && void upload(e.target.files[0]), (e.target.value = ""))} />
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
