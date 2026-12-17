import { useEffect, useState, type FormEvent } from "react";
import { api, ApiError } from "../api";
import { navigate, useLocation } from "../router";
import { setSession } from "../session";
import { Icon } from "../ui/Icon";

type Invite = { teamName: string; email: string; role: string };

/** Log in, or create an account (a new team, or joining one from an invite link). */
export function AuthPage() {
  const { query } = useLocation();
  const inviteCode = query.get("invite") ?? undefined;
  const [mode, setMode] = useState<"login" | "signup">(inviteCode ? "signup" : "login");
  const [invite, setInvite] = useState<Invite | null | undefined>(inviteCode ? undefined : null);
  const [form, setForm] = useState({ name: "", email: "", password: "", teamName: "" });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!inviteCode) return;
    api.invite(inviteCode).then(
      (inv) => {
        setInvite(inv);
        if (inv.email) setForm((f) => ({ ...f, email: f.email || inv.email }));
      },
      () => setInvite(null),
    );
  }, [inviteCode]);

  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      const out =
        mode === "login"
          ? await api.logIn(form.email, form.password)
          : await api.signUp({ name: form.name, email: form.email, password: form.password, teamName: invite ? undefined : form.teamName, inviteCode: invite ? inviteCode : undefined });
      if (inviteCode && mode === "login") {
        // Already have an account: join the team from the link.
        setSession(await api.acceptInvite(inviteCode).catch(() => out.session));
      } else setSession(out.session);
      navigate(location.pathname === "/join" ? "/" : location.pathname + location.search.replace(/[?&]invite=[^&]*/, ""), { replace: true });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Couldn't reach the server. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="auth-wrap">
      <form className="auth-card" onSubmit={submit}>
        <div className="row" style={{ gap: 10, marginBottom: 18 }}>
          <span className="tile flow" style={{ width: 32, height: 32 }}>
            <Icon name="flow" />
          </span>
          <div>
            <h1 style={{ margin: 0, fontSize: 20 }}>Signal Mapping</h1>
            <div className="muted" style={{ fontSize: 13 }}>
              {invite ? `Join ${invite.teamName}` : mode === "login" ? "Log in to your team" : "Create an account and a team"}
            </div>
          </div>
        </div>
        {inviteCode && invite === null && <div className="auth-error">This invite link is invalid or has expired. Ask your teammate for a new one.</div>}
        {mode === "signup" && (
          <label className="auth-field">
            <span>Your name</span>
            <input className="input" autoComplete="name" required value={form.name} onChange={set("name")} autoFocus />
          </label>
        )}
        <label className="auth-field">
          <span>Email</span>
          <input className="input" type="email" autoComplete="email" required value={form.email} onChange={set("email")} autoFocus={mode === "login"} />
        </label>
        <label className="auth-field">
          <span>Password</span>
          <input
            className="input"
            type="password"
            autoComplete={mode === "login" ? "current-password" : "new-password"}
            required
            minLength={mode === "signup" ? 8 : 1}
            value={form.password}
            onChange={set("password")}
          />
          {mode === "signup" && <small className="faint">At least 8 characters.</small>}
        </label>
        {mode === "signup" && !invite && (
          <label className="auth-field">
            <span>Team or company name</span>
            <input className="input" placeholder="e.g. Acme AV Integration" value={form.teamName} onChange={set("teamName")} />
          </label>
        )}
        {error && <div className="auth-error">{error}</div>}
        <button className="btn primary auth-submit" disabled={busy}>
          {busy ? "One moment…" : mode === "login" ? (invite ? `Log in and join ${invite.teamName}` : "Log in") : invite ? `Join ${invite.teamName}` : "Create account"}
        </button>
        <div className="muted" style={{ fontSize: 13, marginTop: 14, textAlign: "center" }}>
          {mode === "login" ? "New here? " : "Already have an account? "}
          <button type="button" className="link-btn" onClick={() => (setMode(mode === "login" ? "signup" : "login"), setError(""))}>
            {mode === "login" ? "Create an account" : "Log in"}
          </button>
        </div>
      </form>
    </div>
  );
}
