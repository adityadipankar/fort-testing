import { createApi } from "@signal/client";
import { track, withTracking } from "./analytics";
import { navigate } from "./router";
import { getSession, setSession } from "./session";
import { toast } from "./ui/Toast";

/**
 * Same-origin /api on Vercel and via the dev proxy; override with VITE_API_URL.
 * The session lives in an httpOnly cookie; a 401 anywhere shows the login page.
 */
export const api = withTracking(createApi(import.meta.env.VITE_API_URL ?? "/api", {
  onUnauthorized: () => setSession(null),
  // Something the team's plan doesn't include: offer the plans page.
  onPlanLimit: ({ limit }) => (
    track("plan_limit_hit", { limit }),
    toast(limit === "editors" ? "Adding editors needs a paid plan." : "You've used all the projects on the Free plan.", {
      label: "See plans",
      run: () => navigate("/billing"),
    })
  ),
}));

export const newId = (prefix: string) => `${prefix}_${crypto.randomUUID().replace(/-/g, "").slice(0, 20)}`;

const NAME_KEY = "signal.userName";
export function userName(): string {
  return getSession()?.user.name || localStorage.getItem(NAME_KEY) || "Engineer";
}
export function setUserName(name: string) {
  localStorage.setItem(NAME_KEY, name.trim());
}
export { ApiError } from "@signal/client";
