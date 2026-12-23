/** The Sign in with Rigg approval page, where ChatGPT and Claude send people. */
export const AGENT_SIGN_IN_PATH = "/oauth/authorize";

/*
 * Logging in with Google leaves the page and comes back to the dashboard, so
 * the request being approved is kept for this tab and picked up from there.
 */
const KEY = "rigg.agentSignIn";
const FOR_MS = 15 * 60 * 1000;

export function rememberAgentSignIn(search: string, now = Date.now()) {
  try {
    sessionStorage.setItem(KEY, JSON.stringify({ search, at: now }));
  } catch {
    // Private mode: only the Google path loses its place.
  }
}

/** Where to go on to after logging in, once. Null when nothing (recent) is waiting. */
export function takeAgentSignIn(now = Date.now()): string | null {
  try {
    const kept = JSON.parse(sessionStorage.getItem(KEY) ?? "null") as { search?: unknown; at?: unknown } | null;
    sessionStorage.removeItem(KEY);
    if (!kept || typeof kept.search !== "string" || typeof kept.at !== "number" || now - kept.at > FOR_MS) return null;
    return `${AGENT_SIGN_IN_PATH}${kept.search}`;
  } catch {
    return null;
  }
}
