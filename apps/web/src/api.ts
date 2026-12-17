import { createApi } from "@signal/client";

/** Same-origin /api on Vercel and via the dev proxy; override with VITE_API_URL. */
export const api = createApi(import.meta.env.VITE_API_URL ?? "/api");

export const newId = (prefix: string) => `${prefix}_${crypto.randomUUID().replace(/-/g, "").slice(0, 20)}`;

const NAME_KEY = "signal.userName";
export function userName(): string {
  return localStorage.getItem(NAME_KEY) || "Engineer";
}
export function setUserName(name: string) {
  localStorage.setItem(NAME_KEY, name.trim());
}
