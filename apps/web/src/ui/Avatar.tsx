import { useState } from "react";
import { api } from "../api";
import { initials } from "../pages/TeamPage";

/** A person's round picture, or their initials when they have none (or it fails to load). */
export function Avatar({ id, name, avatar, size }: { id?: string | null; name: string; avatar?: string | null; size?: "small" | "large" }) {
  const url = id ? api.avatarUrl(id, avatar) : null;
  const [failed, setFailed] = useState<string | null>(null);
  const cls = `avatar${size ? ` ${size}` : ""}`;
  if (url && failed !== url)
    return (
      <span className={`${cls} has-photo`}>
        <img src={url} alt="" onError={() => setFailed(url)} />
      </span>
    );
  return <span className={cls}>{initials(name)}</span>;
}
