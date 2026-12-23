import { analyticsEnabled } from "@signal/analytics";
import { useEffect, useRef, useState } from "react";
import { api } from "../api";
import { Avatar } from "./Avatar";
import { linkProps, navigate } from "../router";
import { endSession, setSession, useSession } from "../session";
import { setThemePreference, useThemePreference, type ThemePreference } from "../theme";
import { openSettings } from "./SettingsDialog";
import { Icon } from "./Icon";
import { useExitAnimation } from "./useExitAnimation";
import { HELP_CENTRE_URL } from "./HelpMenu";

const THEMES: { value: ThemePreference; label: string }[] = [
  { value: "system", label: "Auto" },
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
];

/** Avatar button with the user's teams, team settings and log out. */
export function AccountMenu() {
  const session = useSession();
  const [open, setOpen] = useState(false);
  const theme = useThemePreference();
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);
  if (!session) return null;
  return (
    <div className="account">
      <button className="avatar-btn" aria-haspopup="menu" aria-expanded={open} title={`${session.user.name || session.user.email} · ${session.team.name}`} onClick={() => setOpen((o) => !o)}>
        <Avatar id={session.user.id} name={session.user.name || session.user.email} avatar={session.user.avatar} />
      </button>
      {open && (
        <>
          <div className="popover-scrim" onMouseDown={() => setOpen(false)} />
          <AccountMenuPanel>
            <div className="account-head">
              <div className="ellipsis w-semibold">
                {session.user.name || session.user.email}
              </div>
              <div className="faint ellipsis text-caption copyable">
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
                {t.id === session.team.id && <Icon name="check" size="xs" />}
              </button>
            ))}
            <div className="account-sep" />
            <div className="account-label">Appearance</div>
            <div className="seg account-theme" role="radiogroup" aria-label="Appearance">
              {THEMES.map((t) => (
                <button key={t.value} role="radio" aria-checked={theme === t.value} className={theme === t.value ? "on" : ""} onClick={() => setThemePreference(t.value)}>
                  {t.label}
                </button>
              ))}
            </div>
            <div className="account-sep" />
            <button className="account-item" onClick={() => (setOpen(false), openSettings("account"))}>
              Settings
            </button>
            <a className="account-item" {...linkProps("/team")} onClick={(e) => (setOpen(false), linkProps("/team").onClick(e))}>
              Team and invites
            </a>
            <a className="account-item" {...linkProps("/billing")} onClick={(e) => (setOpen(false), linkProps("/billing").onClick(e))}>
              Plan and billing
            </a>
            <a className="account-item" href={HELP_CENTRE_URL} target="_blank" rel="noreferrer" onClick={() => setOpen(false)}>
              Help center
            </a>
            {analyticsEnabled() && (
              <button className="account-item" data-consent-settings="" onClick={() => setOpen(false)}>
                Cookie settings
              </button>
            )}
            {session.staff && (
              <a className="account-item" {...linkProps("/admin")} onClick={(e) => (setOpen(false), linkProps("/admin").onClick(e))}>
                Admin dashboard
              </a>
            )}
            <button
              className="account-item"
              onClick={async () => {
                setOpen(false);
                await api.logOut().catch(() => {});
                endSession();
                navigate("/", { replace: true });
              }}
            >
              Log out
            </button>

          </AccountMenuPanel>
        </>
      )}
    </div>
  );
}

/** The menu panel itself, kept separate so it can animate out after the menu closes. */
function AccountMenuPanel({ children }: { children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useExitAnimation(ref);
  return (
    <div ref={ref} className="account-menu" role="menu">
      {children}
    </div>
  );
}
