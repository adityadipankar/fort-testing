import { createHash, randomBytes } from "node:crypto";

/**
 * Sign in with Google (OpenID Connect, authorization code flow with PKCE).
 * Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET (a "Web application" OAuth
 * client in Google Cloud) to turn it on. The ID token comes straight from
 * Google's token endpoint over TLS with our client secret, so per OIDC Core
 * 3.1.3.7 its claims are checked (issuer, audience, expiry, nonce) without
 * fetching Google's signing keys.
 */

export interface IdClaims {
  iss: string;
  aud: string;
  sub: string;
  exp: number;
  email?: string;
  email_verified?: boolean;
  name?: string;
  nonce?: string;
}

export interface GoogleConfig {
  clientId: string;
  clientSecret: string;
  /** Override the callback URL (default: this API's /auth/google/callback). */
  redirectUri?: string;
  /** Swap the code for ID token claims (tests replace this). */
  exchangeCode?: (input: { code: string; verifier: string; redirectUri: string; config: GoogleConfig }) => Promise<IdClaims>;
}

export const AUTHORIZE_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN_URL = "https://oauth2.googleapis.com/token";
const ISSUERS = ["accounts.google.com", "https://accounts.google.com"];

export function googleFromEnv(): GoogleConfig | false {
  const clientId = process.env.GOOGLE_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
  if (!clientId || !clientSecret) return false;
  return { clientId, clientSecret, redirectUri: process.env.GOOGLE_REDIRECT_URI || undefined };
}

export const randomToken = () => randomBytes(32).toString("base64url");
export const pkceChallenge = (verifier: string) => createHash("sha256").update(verifier).digest("base64url");

export function authorizeUrl(config: GoogleConfig, p: { redirectUri: string; state: string; nonce: string; verifier: string }) {
  const u = new URL(AUTHORIZE_URL);
  u.search = new URLSearchParams({
    client_id: config.clientId,
    redirect_uri: p.redirectUri,
    response_type: "code",
    scope: "openid email profile",
    state: p.state,
    nonce: p.nonce,
    code_challenge: pkceChallenge(p.verifier),
    code_challenge_method: "S256",
    prompt: "select_account",
  }).toString();
  return u.toString();
}

const defaultExchange: NonNullable<GoogleConfig["exchangeCode"]> = async ({ code, verifier, redirectUri, config }) => {
  const res = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: config.clientId,
      client_secret: config.clientSecret,
      redirect_uri: redirectUri,
      grant_type: "authorization_code",
      code_verifier: verifier,
    }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`Google token exchange failed (${res.status})`);
  const { id_token } = (await res.json()) as { id_token?: string };
  const payload = id_token?.split(".")[1];
  if (!payload) throw new Error("Google returned no ID token");
  return JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as IdClaims;
};

/** Exchange the code and check the ID token; returns the verified profile. */
export async function finishSignIn(config: GoogleConfig, p: { code: string; verifier: string; redirectUri: string; nonce: string }) {
  const claims = await (config.exchangeCode ?? defaultExchange)({ ...p, config });
  if (!ISSUERS.includes(claims.iss)) throw new Error("Wrong issuer");
  if (claims.aud !== config.clientId) throw new Error("Wrong audience");
  if (!(claims.exp * 1000 > Date.now())) throw new Error("Expired ID token");
  if (claims.nonce !== p.nonce) throw new Error("Nonce mismatch");
  if (!claims.email || claims.email_verified !== true) throw new Error("Google did not confirm this email address");
  return { sub: claims.sub, email: claims.email, name: claims.name ?? "" };
}
