import { initials } from "../pages/TeamPage";
import type { Peer } from "./live";

/** Avatars of the teammates who have this map open, in their cursor colours (most recent first, up to 4). */
export function Presence({ peers }: { peers: Peer[] }) {
  const people = [...new Map(peers.map((p) => [p.user.id, p])).values()].reverse();
  if (!people.length) return null;
  const shown = people.slice(0, 4);
  const names = people.map((p) => p.user.name).join(", ");
  return (
    <div className="presence" title={`Also here: ${names}`} aria-label={`Also editing: ${names}`}>
      {shown.map((p) => (
        <span key={p.user.id} className={`avatar peer-avatar peer-${p.color}`}>
          {initials(p.user.name)}
        </span>
      ))}
      {people.length > shown.length && <span className="avatar peer-avatar more">+{people.length - shown.length}</span>}
    </div>
  );
}
