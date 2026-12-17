import { useState } from "react";
import { api } from "../api";
import { initials } from "../pages/TeamPage";
import { linkProps, navigate } from "../router";
import { setSession, useSession } from "../session";
import { Icon } from "./Icon";

/** Avatar button with the user's teams, team settings and log out. */
export function AccountMenu() {
  const session = useSession();
  const [open, setOpen] = useState(false);
  if (!session) return null;
  return (
    <div className="account">
      <button className="avatar-btn" title={`${session.user.name || session.user.email} · ${session.team.name}`} onClick={() => setOpen((o) => !o)}>
        <span className="avatar">{initials(session.user.name || session.user.email)}</span>
      </button>
      {open && (
        <>
          <div className="popover-scrim" onMouseDown={() => setOpen(false)} />
          <div className="account-menu">
            <div className="account-head">
              <div className="ellipsis" style={{ fontWeight: 600 }}>
                {session.user.name || session.user.email}
              </div>
              <div className="faint ellipsis" style={{ fontSize: 12 }}>
                {session.user.email}
              </div>
            </div>
            <div className="account-label">Teams</div>
            {session.teams.map((t) => (
              <button
                key={t.id}
                className={`account-item ${t.id === session.team.id ? "on" : ""}`}
                onClick={async () => {
                  setOpen(false);
                  if (t.id === session.team.id) return;
                  setSession(await api.switchTeam(t.id));
                  navigate("/");
                }}
              >
                <span className="grow ellipsis">{t.name}</span>
                {t.id === session.team.id && <Icon name="check" size={14} />}
              </button>
            ))}
            <div className="account-sep" />
            <a className="account-item" {...linkProps("/team")} onClick={(e) => (setOpen(false), linkProps("/team").onClick(e))}>
              Team and invites
            </a>
            <button
              className="account-item"
              onClick={async () => {
                setOpen(false);
                await api.logOut().catch(() => {});
                setSession(null);
                navigate("/", { replace: true });
              }}
            >
              Log out
            </button>
          </div>
        </>
      )}
    </div>
  );
}
