import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import type { DrawingPackage, PackageShare, PackageShares } from "@signal/client";
import type { packageWarnings } from "@signal/core";
import { ApiError, api } from "../api";
import { ago } from "../pages/HomePage";
import { linkProps } from "../router";
import { Avatar } from "../ui/Avatar";
import { confirmDialog } from "../ui/Dialog";
import { Icon } from "../ui/Icon";
import { toast } from "../ui/Toast";
import { useExitAnimation } from "../ui/useExitAnimation";

const list = new Intl.ListFormat("en-US");
const devices = (n: number) => `${n} ${n === 1 ? "device" : "devices"}`;

/**
 * Share a package with clients by email (Aditya, 2026-12-26): they see it as it
 * is now, each time they open it, and comment on its sheets. Nothing is issued
 * or kept aside for them.
 */
export function SharePackageDialog({ pkg, name, warnings, onClose }: { pkg: DrawingPackage; name: string; warnings: ReturnType<typeof packageWarnings>; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useExitAnimation(ref);
  const [state, setState] = useState<PackageShares | null>(null);
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const fail = (e: unknown) => setError(e instanceof ApiError ? e.message : "Couldn't reach the server. Check the connection and try again.");
  useEffect(() => void api.packageShares(pkg.id).then(setState, fail), [pkg.id]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      e.preventDefault();
      onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const run = useCallback(async (f: () => Promise<PackageShares>, done: string) => {
    setError("");
    setBusy(true);
    try {
      setState(await f());
      toast(done);
      return true;
    } catch (e) {
      fail(e);
      return false;
    } finally {
      setBusy(false);
    }
  }, []);
  const canEmail = state?.canEmail !== false;
  const invite = async (e: FormEvent) => {
    e.preventDefault();
    const to = email.trim();
    if (!to || busy) return;
    if (await run(() => api.sharePackage(pkg.id, { email: to, message: message.trim() || undefined }), canEmail ? `Invitation sent to ${to}` : `Shared with ${to}`)) (setEmail(""), setMessage(""));
  };
  const remove = async (s: PackageShare) => {
    const who = s.name || s.email;
    if (!(await confirmDialog({ title: `Stop sharing with ${who}?`, body: "They can no longer open the drawings. Their comments stay.", action: "Stop sharing", danger: true }))) return;
    await run(() => api.unsharePackage(pkg.id, s.id), `${who} can no longer open it`);
  };
  const copy = () =>
    navigator.clipboard.writeText(`${location.origin}/d/${encodeURIComponent(pkg.id)}`).then(
      () => toast("Link copied. It opens only for the people listed here."),
      () => toast("Couldn't copy the link. Try again."),
    );
  return (
    <div ref={ref} className="modal-scrim" onMouseDown={onClose}>
      <div className="modal share-modal" role="dialog" aria-modal="true" aria-labelledby="dp-share-title" onMouseDown={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <div className="grow share-title">
            <h2 id="dp-share-title" className="text-h4 ellipsis">
              Share {name}
            </h2>
            <span className="muted text-caption">Clients see the drawings as they are now, without prices. They can comment, but not change anything.</span>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} title="Close (Esc)" aria-label="Close">
            <Icon name="close" />
          </button>
        </div>
        <form className="col gap-sm" onSubmit={(e) => void invite(e)}>
          <div className="share-invite">
            <input className="input grow" type="email" inputMode="email" autoCapitalize="none" spellCheck={false} autoFocus value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Client's email" aria-label="Client's email" maxLength={254} />
            <button type="submit" className="btn primary" disabled={busy || !state || !email.trim()}>
              {canEmail ? "Send invitation" : "Share"}
            </button>
          </div>
          {email.trim() && canEmail && <textarea className="textarea" value={message} onChange={(e) => setMessage(e.target.value)} placeholder="Add a note (optional)" aria-label="Note" maxLength={1000} />}
        </form>
        {!canEmail && <p className="muted share-note">Rigg can't send email from this server, so nobody can sign in to a shared package yet.</p>}
        {error && (
          <div className="auth-error share-error" role="alert">
            <Icon name="alert" />
            <span>{error}</span>
          </div>
        )}
        {warnings.length > 0 && (
          <div className="pp-warn">
            <Icon name="alert" size="sm" />
            <div className="dp-warn-list">
              {warnings.map((w) => (
                <div key={w.optionId}>
                  <a className="link-btn" {...linkProps(`/options/${w.optionId}`)}>
                    {w.roomName} · {w.name}
                  </a>{" "}
                  {list.format(
                    [
                      !w.approved && "isn't approved yet",
                      w.noPlan && "has no floor plan yet, so that sheet is left out",
                      w.toChoose > 0 && `has ${devices(w.toChoose)} with no product`,
                      w.toPlace > 0 && `has ${devices(w.toPlace)} not on the floor plan`,
                      w.toHang > 0 && `has ${devices(w.toHang)} not on the ceiling plan`,
                      w.typical > 0 && `has ${devices(w.typical)} drawn at a typical size`,
                    ].filter((x) => x !== false),
                  )}
                  .
                </div>
              ))}
            </div>
          </div>
        )}
        <div className="share-section-label">Clients with access</div>
        {!state ? (
          !error && <div className="muted">Loading…</div>
        ) : !state.shares.length ? (
          <p className="muted share-note">Not shared with any clients yet.</p>
        ) : (
          <ul className="share-people">
            {state.shares.map((s) => (
              <li key={s.id} className="share-person">
                <Avatar name={s.name || s.email} />
                <div className="share-who">
                  <span className="ellipsis">{s.name || s.email}</span>
                  <span className="faint text-caption ellipsis">{[s.name && s.email, s.lastOpenedAt ? `Last opened ${ago(s.lastOpenedAt)}` : "Not opened yet"].filter(Boolean).join(" · ")}</span>
                </div>
                {canEmail && (
                  <button type="button" className="icon-btn" disabled={busy} title="Send the invitation again" aria-label={`Send ${s.email} the invitation again`} onClick={() => void run(() => api.sharePackage(pkg.id, { email: s.email }), `Invitation sent to ${s.email}`)}>
                    <Icon name="send" />
                  </button>
                )}
                <button type="button" className="icon-btn" disabled={busy} title="Stop sharing" aria-label={`Stop sharing with ${s.email}`} onClick={() => void remove(s)}>
                  <Icon name="trash" />
                </button>
              </li>
            ))}
          </ul>
        )}
        <div className="share-foot">
          <button type="button" className="btn" onClick={() => void copy()}>
            <Icon name="link" size="sm" /> Copy link
          </button>
          <span className="grow" />
          <button type="button" className="btn" onClick={onClose}>
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
