import { createApi } from "@signal/client";
import { getSession, setSession } from "./session";

/**
 * Same-origin /api on Vercel and via the dev proxy; override with VITE_API_URL.
 * The session lives in an httpOnly cookie; a 401 anywhere shows the login page.
 */
export const api = createApi(import.meta.env.VITE_API_URL ?? "/api", { onUnauthorized: () => setSession(null) });

export const newId = (prefix: string) => `${prefix}_${crypto.randomUUID().replace(/-/g, "").slice(0, 20)}`;

const NAME_KEY = "signal.userName";
export function userName(): string {
  return getSession()?.user.name || localStorage.getItem(NAME_KEY) || "Engineer";
}
export function setUserName(name: string) {
  localStorage.setItem(NAME_KEY, name.trim());
}
export { ApiError } from "@signal/client";
