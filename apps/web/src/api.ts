import { ApiError, createApi } from "@signal/client";
import { track, withTracking } from "./analytics";
import { navigate } from "./router";
import { getSession, setSession } from "./session";
import { noteWrite } from "./ui/RemoteUpdates";
import { toast } from "./ui/Toast";

/**
 * Same-origin /api on Vercel and via the dev proxy; override with VITE_API_URL.
 * The session lives in an httpOnly cookie; a 401 anywhere shows the login page.
 */
export const api = withTracking(createApi(import.meta.env.VITE_API_URL ?? "/api", {
  onUnauthorized: () => setSession(null),
  // Our own saves and renames move the server's fingerprints too: not "New updates".
  onWrite: noteWrite,
  // Something the team's plan doesn't include: offer the plans page.
  // The server's message says what the limit is and what upgrading gives.
  onPlanLimit: ({ limit, error }) => (
    track("plan_limit_hit", { limit }),
    toast(error || "Your plan doesn't include this.", {
      label: "See plans",
      run: () => navigate("/billing"),
    })
  ),
}));

/** True for the API's 402: the plan doesn't allow it, and onPlanLimit has already said so with a way to upgrade. */
export const isPlanLimit = (e: unknown) => e instanceof ApiError && e.status === 402;

export const newId = (prefix: string) => `${prefix}_${crypto.randomUUID().replace(/-/g, "").slice(0, 20)}`;

const NAME_KEY = "signal.userName";
export function userName(): string {
  return getSession()?.user.name || localStorage.getItem(NAME_KEY) || "Engineer";
}
export function setUserName(name: string) {
  localStorage.setItem(NAME_KEY, name.trim());
}
export { ApiError } from "@signal/client";
