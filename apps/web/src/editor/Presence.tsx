import { initials } from "../pages/TeamPage";
import type { LiveStatus, Peer } from "./live";

const STATUS: Record<Exclude<LiveStatus, "off" | "live">, { label: string; tip: string }> = {
  connecting: { label: "Connecting…", tip: "Joining this map's live session" },
  retrying: { label: "Reconnecting…", tip: "Lost the live connection. Your changes still save; trying to reconnect" },
};

/** Whether this tab is in the map's live session (hidden where the server has none). */
export function LiveBadge({ status }: { status: LiveStatus }) {
  // Connected is the normal state: the teammates' avatars already say so. Only a problem gets a badge.
  if (status === "off" || status === "live") return null;
  const s = STATUS[status];
  return (
    <span className={`live-badge ${status}`} title={s.tip}>
      <span className="live-dot" aria-hidden />
      {s.label}
    </span>
  );
}

/**
 * Avatars of the teammates who have this map open, in their cursor colours
 * (most recent first, up to 4). Click one to follow them; click again to stop.
 */
export function Presence({ peers, following, onFollow }: { peers: Peer[]; following?: string | null; onFollow?: (peerId: string) => void }) {
  // One avatar per person: their most recent tab.
  const people = [...new Map(peers.map((p) => [p.user.id, p])).values()].reverse();
  if (!people.length) return null;
  const shown = people.slice(0, 4);
  const names = people.map((p) => p.user.name).join(", ");
  return (
    <div className="presence" aria-label={`Also editing: ${names}`}>
      {shown.map((p) =>
        onFollow ? (
          <button
            key={p.user.id}
            className={`avatar peer-avatar peer-${p.color}${following === p.id ? " following" : ""}`}
            title={following === p.id ? `Stop following ${p.user.name}` : `Follow ${p.user.name}`}
            aria-pressed={following === p.id}
            onClick={() => onFollow(p.id)}
          >
            {initials(p.user.name)}
          </button>
        ) : (
          <span key={p.user.id} className={`avatar peer-avatar peer-${p.color}`} title={p.user.name}>
            {initials(p.user.name)}
          </span>
        ),
      )}
      {people.length > shown.length && (
        <span className="avatar peer-avatar more" title={people.slice(shown.length).map((p) => p.user.name).join(", ")}>
          +{people.length - shown.length}
        </span>
      )}
    </div>
  );
}
