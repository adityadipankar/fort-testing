/**
 * Sign in with Google through the user's own browser. Google refuses or breaks
 * sign-in inside an app's window (its "Error 400" pages), so the app never
 * shows Google's pages itself:
 *
 *  1. The web app's "Continue with Google" link is caught, and opened in the
 *     default browser with a return address and a PKCE challenge whose secret
 *     (the verifier) stays in this process.
 *  2. After Google, the API sends the browser to the web app's /desktop-auth
 *     page with a one-time code, and that page opens riggstudio://auth.
 *  3. The app swaps the code and its verifier for a session, whose cookie lands
 *     in the app's own session.
 *
 * A code is useless without the verifier, and a riggstudio:// link the app
 * didn't ask for is ignored, so another page can't sign the app in.
 */
import { createHash, randomBytes } from "node:crypto";
import { classify } from "./links";

/** Also in electron-builder.yml (protocols) and the web app's DesktopAuthPage. */
export const SCHEME = "riggstudio";
/** As long as the API keeps a Google sign-in open. */
const PENDING_MS = 10 * 60 * 1000;
export const EXPIRED = "Google sign-in expired. Try again.";
export const FAILED = "Couldn't sign in with Google. Try again.";

/** Is this the web app's "Continue with Google" link? */
export function isGoogleStart(url: string, appUrl: string): boolean {
  return classify(url, appUrl) === "app" && new URL(url).pathname === "/api/auth/google";
}

/** What riggstudio://auth brought back, or null when the link is something else. */
export function readReturn(link: string): { code: string } | { error: string } | null {
  let u: URL;
  try {
    u = new URL(link);
  } catch {
    return null;
  }
  if (u.protocol !== `${SCHEME}:` || u.host !== "auth") return null;
  const error = u.searchParams.get("auth_error");
  if (error) return { error: error.slice(0, 300) };
  const code = u.searchParams.get("google_code");
  return code ? { code } : null;
}

type Fetch = (url: string, init: RequestInit) => Promise<Response>;

/** One Google sign-in at a time; starting again replaces the one before. */
export function createGoogleSignIn(appUrl: string, fetchInApp: Fetch, now: () => number = Date.now) {
  let pending: { verifier: string; until: number } | null = null;
  return {
    /** The address to open in the browser for this "Continue with Google" link. */
    start(url: string): string {
      const verifier = randomBytes(32).toString("base64url");
      pending = { verifier, until: now() + PENDING_MS };
      const to = new URL("/api/auth/google", appUrl);
      const invite = new URL(url).searchParams.get("invite");
      if (invite) to.searchParams.set("invite", invite);
      to.searchParams.set("client", "app");
      to.searchParams.set("return", new URL("/desktop-auth", appUrl).toString());
      to.searchParams.set("challenge", createHash("sha256").update(verifier).digest("base64url"));
      return to.toString();
    },
    /** Finish with the link the browser opened: the page to show next, or null to change nothing. */
    async finish(link: string): Promise<string | null> {
      const got = readReturn(link);
      const p = pending;
      if (!got || !p) return null;
      pending = null;
      const home = (key: string, value: string) => {
        const u = new URL("/", appUrl);
        u.searchParams.set(key, value);
        return u.toString();
      };
      if (now() > p.until) return home("auth_error", EXPIRED);
      if ("error" in got) return home("auth_error", got.error);
      try {
        const res = await fetchInApp(new URL("/api/auth/google/exchange", appUrl).toString(), {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ code: got.code, verifier: p.verifier }),
          credentials: "include",
          signal: AbortSignal.timeout(15_000),
        });
        if (!res.ok) return home("auth_error", res.status === 401 ? EXPIRED : FAILED);
        const { session } = (await res.json()) as { session?: { user?: { onboarded?: boolean } } };
        // The same marker the API leaves after a sign-in in a browser tab, for the web app's analytics.
        return home("signed_in", session?.user?.onboarded === false ? "google_signup" : "google");
      } catch {
        return home("auth_error", FAILED);
      }
    },
  };
}
