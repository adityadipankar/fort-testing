/**
 * Sign in with Apple on the web: Apple's JS opens its own popup and hands
 * back an identity token. The token carries the SHA-256 of a random nonce
 * made here; the server checks it against the raw nonce, as for the iOS app.
 */

const SCRIPT = "https://appleid.cdn-apple.com/appleauth/static/jsapi/appleid/1/en_US/appleid.auth.js";

interface AppleSignInResponse {
  authorization: { id_token: string };
  user?: { name?: { firstName?: string; lastName?: string } };
}
interface AppleIDAuth {
  init(c: { clientId: string; scope: string; redirectURI: string; usePopup: boolean; nonce: string; state: string }): void;
  signIn(): Promise<AppleSignInResponse>;
}
declare global {
  interface Window {
    AppleID?: { auth: AppleIDAuth };
  }
}

let loading: Promise<void> | null = null;
function loadScript(): Promise<void> {
  if (window.AppleID) return Promise.resolve();
  loading ??= new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = SCRIPT;
    s.async = true;
    s.onload = () => resolve();
    s.onerror = () => {
      loading = null;
      reject(new Error("Couldn't reach Apple. Check your connection and try again."));
    };
    document.head.appendChild(s);
  });
  return loading;
}

const randomHex = (bytes: number) => Array.from(crypto.getRandomValues(new Uint8Array(bytes)), (b) => b.toString(16).padStart(2, "0")).join("");
async function sha256Hex(s: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

/** Open Apple's sign-in popup. Null if the person closed it. */
export async function appleSignIn(config: { clientId: string; redirectUri: string }): Promise<{ identityToken: string; nonce: string; name?: string } | null> {
  await loadScript();
  const nonce = randomHex(32);
  window.AppleID!.auth.init({ clientId: config.clientId, scope: "name email", redirectURI: config.redirectUri, usePopup: true, nonce: await sha256Hex(nonce), state: randomHex(16) });
  try {
    const res = await window.AppleID!.auth.signIn();
    const name = [res.user?.name?.firstName, res.user?.name?.lastName].filter(Boolean).join(" ").trim();
    return { identityToken: res.authorization.id_token, nonce, ...(name ? { name } : {}) };
  } catch (e) {
    // Apple rejects with { error: "popup_closed_by_user" } (or "user_cancelled_authorize") when the person backs out.
    const code = (e as { error?: string } | null)?.error;
    if (code === "popup_closed_by_user" || code === "user_cancelled_authorize") return null;
    throw new Error("Couldn't sign in with Apple. Try again.");
  }
}
