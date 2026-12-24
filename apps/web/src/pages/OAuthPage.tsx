import type { AgentSignInRequest } from "@signal/client";
import { useEffect, useState } from "react";
import { api, ApiError } from "../api";
import { setSession, useSession } from "../session";
import { Icon } from "../ui/Icon";
import { AuthLayout } from "./AuthPage";

const failure = (e: unknown) => (e instanceof ApiError ? e.message : "Couldn't reach the server. Check your connection and try again.");

/**
 * Sign in with Rigg: ChatGPT, Claude or another agent asks to read a team's
 * work, and usually to add flowmaps to it, and the person allows it or not. The request is in the address and the
 * API checks it (apps/api/src/oauth.ts); either answer goes back to the app.
 */
export function OAuthPage({ search }: { search: string }) {
  const session = useSession()!;
  const [request] = useState(() => Object.fromEntries(new URLSearchParams(search)));
  const [app, setApp] = useState<AgentSignInRequest | null>(null);
  const [teamId, setTeamId] = useState(session.team.id);
  const [blocked, setBlocked] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api.agentSignIn(request).then(
      (r) => (r.redirect ? location.replace(r.redirect) : setApp(r)),
      (e) => setBlocked(failure(e)),
    );
  }, [request]);

  const answer = async (allow: boolean) => {
    setError("");
    setBusy(true);
    try {
      // Stays busy: the browser is on its way back to the app.
      location.replace((await api.answerAgentSignIn(request, teamId, allow)).redirect);
    } catch (e) {
      setError(failure(e));
      setBusy(false);
    }
  };

  if (blocked)
    return (
      <AuthLayout>
        <h1 className="auth-title">This sign-in can&apos;t go ahead</h1>
        <p className="auth-sub">{blocked}</p>
      </AuthLayout>
    );
  if (!app)
    return (
      <AuthLayout>
        <p className="auth-sub" role="status">
          Loading…
        </p>
      </AuthLayout>
    );
  return (
    <AuthLayout>
      <h1 className="auth-title">{app.write ? `Let ${app.name} read your Rigg projects and add flowmaps?` : `Let ${app.name} read your Rigg projects?`}</h1>
      <p className="auth-sub">You&apos;re signed in as {session.user.email}.</p>
      <div className="auth-form">
        {session.teams.length > 1 ? (
          <label className="auth-field">
            <span className="auth-label">{app.write ? "Team it can work in" : "Team it can read"}</span>
            <select className="input" value={teamId} onChange={(e) => setTeamId(e.target.value)}>
              {session.teams.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </label>
        ) : null}
        <ul className="oauth-can">
          <li>
            <Icon name="check" size="sm" />
            <span>
              Reads the projects, sketches, flowmaps, BOMs and cable schedules you can open in {session.teams.find((t) => t.id === teamId)?.name ?? "your team"}, and its library
            </span>
          </li>
          {app.write && (
            <li>
              <Icon name="plus" size="sm" />
              <span>Adds new flowmaps, and rooms for them, in projects you can edit</span>
            </li>
          )}
          <li>
            <Icon name="lock" size="sm" />
            <span>{app.write ? "Can't change, share or delete anything that's already there" : "Can't change, share or delete anything"}</span>
          </li>
          <li>
            <Icon name="plugs" size="sm" />
            <span>Stays connected until you disconnect it under Connect your agent</span>
          </li>
        </ul>
        {app.local && (
          <div className="auth-error" role="note">
            <Icon name="alert" />
            <span>This app runs on your computer, and Rigg can&apos;t check who made it. Only allow it if you just started connecting it yourself.</span>
          </div>
        )}
        {error && (
          <div className="auth-error" role="alert">
            <Icon name="alert" />
            <span>{error}</span>
          </div>
        )}
        <button type="button" className="auth-submit" disabled={busy} onClick={() => void answer(true)}>
          {busy && <span className="auth-spinner" aria-hidden="true" />}
          Allow
        </button>
        <button type="button" className="auth-secondary" disabled={busy} onClick={() => void answer(false)}>
          Cancel
        </button>
      </div>
      <p className="auth-switch">
        You&apos;ll go back to {app.host}.{" "}
        <button type="button" className="auth-link" onClick={() => void api.logOut().finally(() => setSession(null))}>
          Use another account
        </button>
      </p>
    </AuthLayout>
  );
}
