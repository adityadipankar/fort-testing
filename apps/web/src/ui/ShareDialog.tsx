import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import type { GeneralAccess, ProjectRole, ProjectSharing } from "@signal/client";
import { ApiError, api } from "../api";
import { useSession } from "../session";
import { Avatar } from "./Avatar";
import { Icon } from "./Icon";
import { Select } from "./Select";
import { toast } from "./Toast";
import { useExitAnimation } from "./useExitAnimation";

const ROLE_LABEL: Record<ProjectRole, string> = { view: "Can view", edit: "Can edit" };

/** What to share: always a project; `item` names the room or flowmap it was opened from, and `path` is that item's address. */
export interface ShareTarget {
  projectId: string;
  item?: string;
  path?: string;
}

let openShare: ((t: ShareTarget) => void) | null = null;
/** Open the Share dialog for a project (from a card menu, a header button…). */
export function shareProject(t: ShareTarget) {
  openShare?.(t);
}

/** Mount once (in App): renders the Share dialog when something asks for it. */
export function ShareHost() {
  const [target, setTarget] = useState<ShareTarget | null>(null);
  useEffect(() => {
    openShare = setTarget;
    return () => {
      openShare = null;
    };
  }, []);
  const close = useCallback(() => setTarget(null), []);
  return target ? <ShareDialog target={target} onClose={close} /> : null;
}

/** The link to copy: the item it was opened from, else the project. */
const linkOf = (t: ShareTarget) => `${location.origin}${t.path ?? `/projects/${t.projectId}`}`;

/**
 * Who has access to a project, and what they can do: invite people by email
 * with view or edit access, change or remove them, choose who else has access
 * (only invited people, anyone in the team, or anyone with the link), and copy
 * the link. Rooms, sketches and flowmaps share their project's access.
 */
function ShareDialog({ target, onClose }: { target: ShareTarget; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useExitAnimation(ref);
  const session = useSession();
  const [sharing, setSharing] = useState<ProjectSharing | null>(null);
  const [error, setError] = useState("");
  const [emails, setEmails] = useState("");
  const [role, setRole] = useState<ProjectRole>("edit");
  const [busy, setBusy] = useState(false);

  const fail = (err: unknown) => setError(err instanceof ApiError ? err.message : "Couldn't reach the server. Try again.");
  useEffect(() => {
    api.sharing(target.projectId).then(setSharing, fail);
  }, [target.projectId]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const run = async (p: Promise<ProjectSharing>) => {
    setBusy(true);
    setError("");
    try {
      setSharing(await p);
      return true;
    } catch (err) {
      fail(err);
      return false;
    } finally {
      setBusy(false);
    }
  };
  const invite = async (e: FormEvent) => {
    e.preventDefault();
    const list = emails.split(/[\s,;]+/).map((s) => s.trim()).filter(Boolean);
    if (!list.length) return;
    const bad = list.find((s) => !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(s));
    if (bad) return setError(`"${bad}" isn't an email address.`);
    if (await run(api.inviteToProject(target.projectId, list, role))) {
      setEmails("");
      toast(list.length === 1 ? `Invited ${list[0]}` : `Invited ${list.length} people`);
    }
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(linkOf(target));
      toast(
        sharing?.generalAccess === "link"
          ? "Link copied. Anyone signed in who has it can open the project."
          : "Link copied. It opens for people who have access.",
      );
    } catch {
      toast("Couldn't copy. Copy the address from the browser bar instead.");
    }
  };

  const can = !!sharing?.canShare;
  const me = session?.user.email.toLowerCase();
  const setGeneral = (access: GeneralAccess, r: ProjectRole) => void run(api.setGeneralAccess(target.projectId, access, r));

  return (
    <div ref={ref} className="modal-scrim" onMouseDown={onClose}>
      <div className="modal share-modal" role="dialog" aria-modal="true" aria-labelledby="share-title" onMouseDown={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <div className="grow share-title">
            <h2 id="share-title" className="text-h4 ellipsis">
              Share {sharing ? `"${sharing.projectName}"` : "project"}
            </h2>
            {target.item && <span className="muted text-caption">{target.item} shares the access of its project.</span>}
          </div>
          <button type="button" className="icon-btn" onClick={onClose} title="Close (Esc)" aria-label="Close">
            <Icon name="close" />
          </button>
        </div>

        {!sharing ? (
          <div className="muted">{error || "Loading…"}</div>
        ) : (
          <>
            {can ? (
              <form className="share-invite" onSubmit={invite}>
                <input
                  className="input grow"
                  type="text"
                  inputMode="email"
                  autoFocus
                  value={emails}
                  onChange={(e) => setEmails(e.target.value)}
                  placeholder="Add people by email, separated by commas"
                  aria-label="Email addresses to invite"
                />
                <Select value={role} onChange={(e) => setRole(e.target.value as ProjectRole)} aria-label="Access for the people you invite">
                  <option value="edit">Can edit</option>
                  <option value="view">Can view</option>
                </Select>
                <button className="btn primary" type="submit" disabled={busy || !emails.trim()}>
                  Invite
                </button>
              </form>
            ) : (
              <p className="muted share-note">You can view this project. Ask someone who can edit it to change who has access.</p>
            )}
            {error && (
              <div className="auth-error share-error" role="alert">
                {error}
              </div>
            )}

            <div className="share-section-label">People with access</div>
            <ul className="share-people">
              {sharing.owner && !sharing.admins.some((a) => a.email === sharing.owner!.email) && (
                <li className="share-person">
                  <Avatar id={sharing.owner.id} name={sharing.owner.name || sharing.owner.email} avatar={sharing.owner.avatar} />
                  <div className="share-who">
                    <span className="ellipsis">
                      {sharing.owner.name || sharing.owner.email}
                      {sharing.owner.email === me && <span className="faint"> (you)</span>}
                    </span>
                    <span className="faint text-caption ellipsis copyable">{sharing.owner.email}</span>
                  </div>
                  <span className="muted text-caption share-fixed">Owner · can edit</span>
                </li>
              )}
              {sharing.admins.map((a) => (
                <li key={`admin:${a.email}`} className="share-person">
                  <Avatar id={a.id} name={a.name || a.email} avatar={a.avatar} />
                  <div className="share-who">
                    <span className="ellipsis">
                      {a.name || a.email}
                      {a.email === me && <span className="faint"> (you)</span>}
                    </span>
                    <span className="faint text-caption ellipsis copyable">{a.email}</span>
                  </div>
                  <span className="muted text-caption share-fixed">{sharing.owner?.email === a.email ? "Owner · team admin" : "Team admin · can edit"}</span>
                </li>
              ))}
              {sharing.members
                .filter((m) => !sharing.admins.some((a) => a.email === m.email))
                .map((m) => (
                  <li key={m.email} className="share-person">
                    <Avatar id={m.id} name={m.name || m.email} avatar={m.avatar} />
                    <div className="share-who">
                      <span className="ellipsis">
                        {m.name || m.email}
                        {m.email === me && <span className="faint"> (you)</span>}
                      </span>
                      <span className="faint text-caption ellipsis">
                        {m.name && <span className="copyable">{m.email}</span>}
                        {m.name ? " · " : ""}
                        {!m.joined ? "Invited, not joined yet" : m.inTeam ? sharing.teamName : "Guest"}
                      </span>
                    </div>
                    {can ? (
                      <Select
                        value={m.role}
                        aria-label={`Access for ${m.email}`}
                        onChange={(e) =>
                          e.target.value === "remove"
                            ? void run(api.removeProjectMember(target.projectId, m.email))
                            : void run(api.setProjectMemberRole(target.projectId, m.email, e.target.value as ProjectRole))
                        }
                      >
                        <option value="edit">Can edit</option>
                        <option value="view">Can view</option>
                        <option value="remove">Remove access</option>
                      </Select>
                    ) : (
                      <span className="muted text-caption share-fixed">{ROLE_LABEL[m.role]}</span>
                    )}
                  </li>
                ))}
            </ul>

            <div className="share-section-label">General access</div>
            <div className="share-general">
              <span className={`tile share-general-icon ${sharing.generalAccess}`}>
                <Icon name={sharing.generalAccess === "invited" ? "lock" : sharing.generalAccess === "team" ? "users" : "link"} size="sm" />
              </span>
              <div className="share-who">
                {can ? (
                  <Select
                    inline
                    value={sharing.generalAccess}
                    aria-label="Who else has access"
                    onChange={(e) => setGeneral(e.target.value as GeneralAccess, sharing.generalRole)}
                  >
                    <option value="invited">Only people invited</option>
                    <option value="team">Anyone in {sharing.teamName}</option>
                    <option value="link" disabled={sharing.linkSharing === false && sharing.generalAccess !== "link"}>
                      Anyone with the link{sharing.linkSharing === false ? " (turned off by your team)" : ""}
                    </option>
                  </Select>
                ) : (
                  <strong>{sharing.generalAccess === "invited" ? "Only people invited" : sharing.generalAccess === "team" ? `Anyone in ${sharing.teamName}` : "Anyone with the link"}</strong>
                )}
                <span className="faint text-caption">
                  {sharing.generalAccess === "invited"
                    ? `Only the people above can open it. Others in ${sharing.teamName} don't see it.`
                    : sharing.generalAccess === "team"
                      ? `Everyone in ${sharing.teamName} can find and open it.`
                      : `Everyone in ${sharing.teamName}, and anyone signed in to RiggStudio who has the link.`}
                </span>
              </div>
              {sharing.generalAccess !== "invited" &&
                (can ? (
                  <Select value={sharing.generalRole} aria-label="What general access allows" onChange={(e) => setGeneral(sharing.generalAccess, e.target.value as ProjectRole)}>
                    <option value="edit">Can edit</option>
                    <option value="view">Can view</option>
                  </Select>
                ) : (
                  <span className="muted text-caption share-fixed">{ROLE_LABEL[sharing.generalRole]}</span>
                ))}
            </div>

            <div className="share-foot">
              <button type="button" className="btn" onClick={() => void copy()}>
                <Icon name="link" size="sm" /> Copy link
              </button>
              <div className="grow" />
              <button type="button" className="btn primary" onClick={onClose}>
                Done
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
