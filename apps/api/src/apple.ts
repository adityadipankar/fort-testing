import { createHash, createPublicKey, verify, type JsonWebKey } from "node:crypto";

/**
 * Sign in with Apple from the iOS app. The app gets an identity token (a JWT
 * Apple signs) and sends it here with the raw nonce it hashed into the
 * request; we check the signature against Apple's published keys, the issuer,
 * the audience (the app's bundle id), expiry and the nonce.
 *
 * APPLE_BUNDLE_IDS (comma-separated) lists the accepted audiences; it
 * defaults to the store app and the development build. APPLE_SIGN_IN=off
 * hides the button.
 *
 * RiggStudio on the web signs in with Apple's JS popup under a Services ID:
 * APPLE_WEB_CLIENT_ID (the Services ID, also accepted as an audience) and
 * APPLE_WEB_REDIRECT_URI (a return URL registered for it; the popup flow
 * never visits it). Without the Services ID the web shows no Apple button.
 */

export const APPLE_ISSUER = "https://appleid.apple.com";
const KEYS_URL = "https://appleid.apple.com/auth/keys";
const DEFAULT_BUNDLE_IDS = ["com.signalmapping.sitesurvey", "com.signalmapping.sitesurvey.dev"];

export interface AppleConfig {
  audiences: string[];
  /** Sign in with Apple on the web, when a Services ID is set up. */
  web?: { clientId: string; redirectUri: string };
  /** Apple's signing keys (tests replace this). */
  keys?: () => Promise<AppleKey[]>;
  now?: () => number;
}

export interface AppleKey extends JsonWebKey {
  kid: string;
  alg?: string;
}

export interface AppleClaims {
  iss: string;
  aud: string;
  sub: string;
  exp: number;
  iat?: number;
  nonce?: string;
  email?: string;
  email_verified?: boolean | "true" | "false";
  is_private_email?: boolean | "true" | "false";
}

export function appleFromEnv(): AppleConfig | false {
  if (process.env.APPLE_SIGN_IN === "off") return false;
  const ids = process.env.APPLE_BUNDLE_IDS?.split(",").map((s) => s.trim()).filter(Boolean);
  const audiences = ids?.length ? ids : DEFAULT_BUNDLE_IDS;
  const clientId = process.env.APPLE_WEB_CLIENT_ID?.trim();
  const redirectUri = process.env.APPLE_WEB_REDIRECT_URI?.trim();
  if (!clientId || !redirectUri) return { audiences };
  return { audiences: [...audiences, clientId], web: { clientId, redirectUri } };
}

let cache: { keys: AppleKey[]; at: number } | null = null;
const fetchKeys = async (): Promise<AppleKey[]> => {
  if (cache && Date.now() - cache.at < 60 * 60 * 1000) return cache.keys;
  const res = await fetch(KEYS_URL, { signal: AbortSignal.timeout(10_000) });
  if (!res.ok) throw new Error(`Couldn't reach Apple (${res.status})`);
  const { keys } = (await res.json()) as { keys: AppleKey[] };
  cache = { keys, at: Date.now() };
  return keys;
};

export class AppleTokenError extends Error {}

const part = <T>(s: string | undefined): T => {
  if (!s) throw new AppleTokenError("Malformed identity token");
  return JSON.parse(Buffer.from(s, "base64url").toString("utf8")) as T;
};

/** The SHA-256 of the raw nonce, hex: what the app passes to Apple and Apple puts in the token. */
export const hashNonce = (raw: string) => createHash("sha256").update(raw).digest("hex");

/** Check an identity token and return its claims, or throw AppleTokenError. */
export async function verifyAppleToken(config: AppleConfig, token: string, rawNonce: string): Promise<AppleClaims> {
  const [h, p, sig] = token.split(".");
  const header = part<{ kid?: string; alg?: string }>(h);
  if (header.alg !== "RS256" || !header.kid || !sig) throw new AppleTokenError("Unsupported identity token");
  const keys = await (config.keys ?? fetchKeys)();
  let key = keys.find((k) => k.kid === header.kid);
  if (!key && !config.keys) {
    // Apple rotated its keys: fetch them again once.
    cache = null;
    key = (await fetchKeys()).find((k) => k.kid === header.kid);
  }
  if (!key) throw new AppleTokenError("Unknown signing key");
  const ok = verify("RSA-SHA256", Buffer.from(`${h}.${p}`), createPublicKey({ key, format: "jwk" }), Buffer.from(sig, "base64url"));
  if (!ok) throw new AppleTokenError("Bad signature");
  const claims = part<AppleClaims>(p);
  const now = Math.floor((config.now?.() ?? Date.now()) / 1000);
  if (claims.iss !== APPLE_ISSUER) throw new AppleTokenError("Wrong issuer");
  if (!config.audiences.includes(claims.aud)) throw new AppleTokenError("Wrong audience");
  if (!(claims.exp > now - 60)) throw new AppleTokenError("Expired identity token");
  if (!claims.sub) throw new AppleTokenError("No account id");
  if (!rawNonce || claims.nonce !== hashNonce(rawNonce)) throw new AppleTokenError("Nonce mismatch");
  return claims;
}

/** Apple's booleans arrive as true or "true". */
export const yes = (v: boolean | "true" | "false" | undefined) => v === true || v === "true";
