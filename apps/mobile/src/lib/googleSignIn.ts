import * as Crypto from "expo-crypto";
import * as Linking from "expo-linking";
import * as WebBrowser from "expo-web-browser";
import { Platform } from "react-native";
import type { Api } from "./api";

/**
 * Sign in with Google from the survey app. The API runs the Google side; the
 * app opens it in the system's sign-in browser, gets back a one-time code on
 * its own URL scheme, and swaps it (with a secret only this app knows, PKCE
 * style) for a session token. On the web build the page itself goes to Google
 * and comes back to the same address.
 */

const VERIFIER_KEY = "google-verifier";
const toB64url = (b64: string) => b64.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

async function newVerifier() {
  const bytes = Crypto.getRandomBytes(32);
  const verifier = toB64url(btoa(String.fromCharCode(...bytes)));
  const challenge = toB64url(await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, verifier, { encoding: Crypto.CryptoEncoding.BASE64 }));
  return { verifier, challenge };
}

export type GoogleResult = { code: string; verifier: string } | { error: string } | null;

/** Start a Google sign-in. Native: resolves when the user comes back (null if they closed it). Web: navigates away. */
export async function startGoogleSignIn(api: Api, invite?: string): Promise<GoogleResult> {
  const { verifier, challenge } = await newVerifier();
  if (Platform.OS === "web") {
    const returnUrl = window.location.origin + window.location.pathname;
    sessionStorage.setItem(VERIFIER_KEY, verifier);
    window.location.assign(api.googleUrl({ invite, app: { returnUrl, challenge } }));
    return null;
  }
  const returnUrl = Linking.createURL("auth");
  const res = await WebBrowser.openAuthSessionAsync(api.googleUrl({ invite, app: { returnUrl, challenge } }), returnUrl);
  if (res.type !== "success") return null;
  return readResult(res.url, verifier);
}

function readResult(url: string, verifier: string): GoogleResult {
  const q = new URL(url).searchParams;
  const error = q.get("auth_error");
  if (error) return { error };
  const code = q.get("google_code");
  return code ? { code, verifier } : null;
}

/** Web build: pick up the result when Google sends the browser back here. */
export function pendingWebGoogleResult(): GoogleResult {
  if (Platform.OS !== "web" || typeof window === "undefined") return null;
  const q = new URLSearchParams(window.location.search);
  if (!q.has("google_code") && !q.has("auth_error")) return null;
  const verifier = sessionStorage.getItem(VERIFIER_KEY) ?? "";
  sessionStorage.removeItem(VERIFIER_KEY);
  const result = readResult(window.location.href, verifier);
  window.history.replaceState(null, "", window.location.pathname);
  return result;
}
