import type { BillingInfo, TeamInfo, TeamRole } from "@signal/client";
import { PLANS } from "@signal/core";
import { useCallback, useEffect, useState } from "react";
import { api, ApiError } from "../api";
import { linkProps, navigate, useLocation } from "../router";
import { setSession, useSession } from "../session";
import { AccountMenu } from "../ui/AccountMenu";
import { AuthLayout } from "./AuthPage";
import { Icon } from "../ui/Icon";

const ROLE_LABEL: Record<TeamRole, string> = { owner: "Owner", admin: "Admin", member: "Member" };
const ROLE_HELP: Record<TeamRole, string> = {
  owner: "Everything, including roles and removing owners",
  admin: "Invite and remove members",
  member: "Survey, map and edit projects",
};

export const inviteUrl = (code: string) => `${location.origin}/join?invite=${encodeURIComponent(code)}`;

/** Team settings: members and their roles, invite links. */
export function TeamPage() {
  const session = useSession()!;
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

  return (
    <div className="page-narrow">
      <div className="row page-narrow-head">
        <a className="icon-btn" title="Back to the dashboard" {...linkProps("/")}>
          <Icon name="back" />
        </a>
        <h1 className="grow text-h2">
          Team
        </h1>
        <AccountMenu />
      </div>
      {error && <div className="auth-error">{error}</div>}
      {!info && !error && <div className="empty">Loading…</div>}
      {info && (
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

          {isAdmin && (
            <div className="card-block">
              <h3>Invite a teammate</h3>
              <p className="muted text-caption">
                Make a link and send it to them however you like. It works once and expires in 14 days.
              </p>
              {billing?.enabled && (
                <p className="muted text-caption">
                  {billing.effective === "free" ? (
                    <>
                      The Free plan has 1 editor. <a className="link-btn" {...linkProps("/billing")}>Upgrade</a> to add teammates; people you share a project with stay free.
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
                    <div className="faint ellipsis text-caption">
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
                      onClick={() => {
                        if (!window.confirm(me ? `Leave ${info.team.name}?` : `Remove ${m.name || m.email} from ${info.team.name}?`)) return;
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
