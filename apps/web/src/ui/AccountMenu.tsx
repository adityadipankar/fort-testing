import { analyticsEnabled } from "@signal/analytics";
import { useEffect, useRef, useState } from "react";
import { api } from "../api";
import { initials } from "../pages/TeamPage";
import { linkProps, navigate } from "../router";
import { setSession, useSession } from "../session";
import { setThemePreference, useThemePreference, type ThemePreference } from "../theme";
import { noticeDialog, promptDialog } from "./Dialog";
import { Icon } from "./Icon";
import { useExitAnimation } from "./useExitAnimation";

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
        <span className="avatar">{initials(session.user.name || session.user.email)}</span>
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
            <a className="account-item" {...linkProps("/team")} onClick={(e) => (setOpen(false), linkProps("/team").onClick(e))}>
              Team and invites
            </a>
            <a className="account-item" {...linkProps("/billing")} onClick={(e) => (setOpen(false), linkProps("/billing").onClick(e))}>
              Plan and billing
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
                setSession(null);
                navigate("/", { replace: true });
              }}
            >
              Log out
            </button>
            <button className="account-item faint" onClick={() => (setOpen(false), void deleteAccount())}>
              Delete account…
            </button>
          </AccountMenuPanel>
        </>
      )}
    </div>
  );
}

const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

/**
 * Delete account: says what goes with it and what blocks it, asks for DELETE
 * typed out, then deletes it for good (the same as in Rigg Survey's Profile).
 */
async function deleteAccount() {
  try {
    const plan = await api.deletionPlan();
    if (plan.blockers.length) {
      await noticeDialog({ title: "You can't delete your account yet", body: `${plan.blockers.join(" ")} Change roles in Team and invites.` });
      return;
    }
    const lines = [
      ...plan.teamsDeleted.map(
        (t) => `${t.name} is deleted too, with ${plural(t.projects, "project")}.${t.subscriptionId ? " Its subscription is cancelled now, with no refund for the rest of the period." : ""}`,
      ),
      ...plan.teamsLeft.map((t) => `You leave ${t.name}.${t.projects ? ` Your ${plural(t.projects, "project")} there pass to its owner.` : ""}`),
      "You can't undo this. Type DELETE to confirm.",
    ];
    const typed = await promptDialog({ title: "Delete your account?", body: lines.join(" "), label: "Type DELETE", action: "Delete account" });
    if (typed === null) return;
    if (typed.trim() !== "DELETE") {
      await noticeDialog({ title: "Account not deleted", body: "Type DELETE exactly to delete your account." });
      return;
    }
    await api.deleteAccount();
    setSession(null);
    navigate("/", { replace: true });
  } catch (e) {
    await noticeDialog({ title: "Couldn't delete your account", body: e instanceof Error ? e.message : String(e) });
  }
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
