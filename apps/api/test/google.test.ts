import { createHash } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { openDb, seed, type DbHandle } from "@signal/db";
import { createApp } from "../src/app";
import type { GoogleConfig, IdClaims } from "../src/google";

let h: DbHandle;
let app: ReturnType<typeof createApp>;
/** What the fake Google returns for the next code exchange. */
let nextClaims: Partial<IdClaims> = {};
let lastExchange: { verifier: string; redirectUri: string } | null = null;

const google: GoogleConfig = {
  clientId: "client-123.apps.googleusercontent.com",
  clientSecret: "test-secret",
  exchangeCode: async ({ verifier, redirectUri }) => {
    lastExchange = { verifier, redirectUri };
    return { iss: "https://accounts.google.com", aud: google.clientId, exp: Date.now() / 1000 + 300, email_verified: true, ...nextClaims } as IdClaims;
  },
};

beforeAll(async () => {
  h = await openDb();
  await seed(h.db);
  app = createApp(h.db, { sampleProject: false, google });
});
afterAll(() => h.close());

const BASE = "https://rigg.test";
const cookieOf = (res: Response, name: string) =>
  res.headers.getSetCookie().find((c) => c.startsWith(`${name}=`))?.split(";")[0] ?? "";

/** Run the browser side of the flow: start, "Google" redirects back, callback. */
async function googleSignIn(claims: Partial<IdClaims>, query = "", headers: Record<string, string> = {}) {
  const start = await app.request(`${BASE}/auth/google${query}`, { headers });
  expect(start.status).toBe(302);
  const to = new URL(start.headers.get("Location")!);
  expect(to.origin + to.pathname).toBe("https://accounts.google.com/o/oauth2/v2/auth");
  const state = to.searchParams.get("state")!;
  nextClaims = { nonce: to.searchParams.get("nonce")!, ...claims };
  const cb = await app.request(`${BASE}/auth/google/callback?state=${state}&code=abc`, {
    headers: { Cookie: cookieOf(start, "signal_google"), ...headers },
  });
  expect(cb.status).toBe(302);
  return { start, to, cb, location: new URL(cb.headers.get("Location")!) };
}

const post = (path: string, body: unknown, headers: Record<string, string> = {}) =>
  app.request(`${BASE}${path}`, { method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify(body) });

describe("Sign in with Google", () => {
  it("says whether it is available", async () => {
    expect(await (await app.request("/auth/providers")).json()).toMatchObject({ google: true });
    const off = createApp(h.db, { google: false });
    expect(await (await off.request("/auth/providers")).json()).toMatchObject({ google: false });
    expect((await off.request("/auth/google")).status).toBe(404);
  });

  it("restarts on the public host when opened on another host", async () => {
    process.env.PUBLIC_API_URL = "https://app.rigg.test/api";
    try {
      const pub = createApp(h.db, { sampleProject: false, google });
      const other = await pub.request(`${BASE}/auth/google?invite=abc`, { headers: { "x-forwarded-host": "rigg.test" } });
      expect(other.status).toBe(302);
      expect(other.headers.get("Location")).toBe("https://app.rigg.test/api/auth/google?invite=abc");
      expect(cookieOf(other, "signal_google")).toBe("");
      const same = await pub.request(`${BASE}/auth/google`, { headers: { "x-forwarded-host": "app.rigg.test" } });
      expect(new URL(same.headers.get("Location")!).origin).toBe("https://accounts.google.com");
      const direct = await pub.request(`${BASE}/auth/google`);
      expect(new URL(direct.headers.get("Location")!).origin).toBe("https://accounts.google.com");
    } finally {
      delete process.env.PUBLIC_API_URL;
    }
  });

  it("creates an account and a team on first sign-in (web)", async () => {
    const { to, cb, location } = await googleSignIn({ sub: "g-1", email: "Mira@Gmail.test", name: "Mira Shah" });
    expect(to.searchParams.get("code_challenge_method")).toBe("S256");
    expect(to.searchParams.get("redirect_uri")).toBe(`${BASE}/auth/google/callback`);
    expect(lastExchange?.redirectUri).toBe(`${BASE}/auth/google/callback`);
    expect(location.toString()).toBe(`${BASE}/?signed_in=google_signup`);
    const session = cookieOf(cb, "signal_session");
    expect(session).toBeTruthy();
    const me = await (await app.request(`${BASE}/auth/me`, { headers: { Cookie: session } })).json();
    expect(me.user).toMatchObject({ email: "mira@gmail.test", name: "Mira Shah" });
    expect(me.team.name).toBe("Mira Shah's team");
    // Second sign-in: same account, no new team.
    const again = await googleSignIn({ sub: "g-1", email: "mira@gmail.test", name: "Mira Shah" });
    const me2 = await (await app.request(`${BASE}/auth/me`, { headers: { Cookie: cookieOf(again.cb, "signal_session") } })).json();
    expect(me2.user.id).toBe(me.user.id);
    expect(me2.teams).toHaveLength(1);
    // No password to log in with.
    const pw = await post("/auth/login", { email: "mira@gmail.test", password: "anything at all here" });
    expect(((await pw.json()) as { error: string }).error).toMatch(/Google/);
  });

  it("links an existing password account and signs out its old sessions", async () => {
    const res = await post("/auth/signup", { email: "sam@acme.test", password: "plum kettle orbit 42", name: "Sam", client: "app" });
    const { token } = (await res.json()) as { token: string };
    await googleSignIn({ sub: "g-2", email: "sam@acme.test", name: "Sam Lee" });
    expect((await app.request(`${BASE}/auth/me`, { headers: { Authorization: `Bearer ${token}` } })).status).toBe(401);
    expect((await post("/auth/login", { email: "sam@acme.test", password: "plum kettle orbit 42" })).status).toBe(401);
  });

  it("joins the team from an invite", async () => {
    const owner = (await (await post("/auth/signup", { email: "own@studio.test", password: "plum kettle orbit 42", name: "Own", client: "app" })).json()) as { token: string; session: { team: { id: string } } };
    const { code } = (await (await post("/team/invites", { role: "member" }, { Authorization: `Bearer ${owner.token}` })).json()) as { code: string };
    const { cb } = await googleSignIn({ sub: "g-3", email: "new@gmail.test", name: "New" }, `?invite=${code}`);
    const me = await (await app.request(`${BASE}/auth/me`, { headers: { Cookie: cookieOf(cb, "signal_session") } })).json();
    expect(me.team.id).toBe(owner.session.team.id);
    expect(me.teams).toHaveLength(1);
  });

  it("rejects bad state, unverified emails and wrong audiences", async () => {
    const start = await app.request(`${BASE}/auth/google`);
    const bad = await app.request(`${BASE}/auth/google/callback?state=nope&code=abc`, { headers: { Cookie: cookieOf(start, "signal_google") } });
    expect(new URL(bad.headers.get("Location")!).searchParams.get("auth_error")).toMatch(/expired/);
    for (const claims of [{ email_verified: false }, { aud: "someone-else" }, { iss: "https://evil.test" }]) {
      const { cb, location } = await googleSignIn({ sub: "g-4", email: "x@gmail.test", name: "X", ...claims });
      expect(location.searchParams.get("auth_error")).toBeTruthy();
      expect(cookieOf(cb, "signal_session")).toBe("");
    }
  });

  it("hands the mobile app a one-time code bound to its verifier", async () => {
    const verifier = "v".repeat(50);
    const challenge = createHash("sha256").update(verifier).digest("base64url");
    const ret = "sitesurvey://auth";
    const { location } = await googleSignIn({ sub: "g-5", email: "field@gmail.test", name: "Field Tech" }, `?client=app&return=${encodeURIComponent(ret)}&challenge=${challenge}`);
    expect(location.protocol).toBe("sitesurvey:");
    const code = location.searchParams.get("google_code")!;
    expect(code).toBeTruthy();
    expect((await post("/auth/google/exchange", { code, verifier: "w".repeat(50) })).status).toBe(401);
    // A failed attempt burns the code.
    expect((await post("/auth/google/exchange", { code, verifier })).status).toBe(401);

    const second = await googleSignIn({ sub: "g-5", email: "field@gmail.test", name: "Field Tech" }, `?client=app&return=${encodeURIComponent(ret)}&challenge=${challenge}`);
    const ok = await post("/auth/google/exchange", { code: second.location.searchParams.get("google_code"), verifier });
    expect(ok.status).toBe(200);
    const out = (await ok.json()) as { token: string; session: { user: { email: string } } };
    expect(out.token).toBeTruthy();
    expect(out.session.user.email).toBe("field@gmail.test");
    expect((await post("/auth/google/exchange", { code: second.location.searchParams.get("google_code"), verifier })).status).toBe(401);
  });

  it("only returns to the app's own scheme or this site", async () => {
    const challenge = "c".repeat(43);
    expect((await app.request(`${BASE}/auth/google?client=app&return=${encodeURIComponent("https://evil.test/x")}&challenge=${challenge}`)).status).toBe(400);
    expect((await app.request(`${BASE}/auth/google?client=app&return=${encodeURIComponent(`${BASE}/survey/`)}&challenge=${challenge}`)).status).toBe(302);
  });

  it("builds the callback URL behind the /api prefix", async () => {
    const { to } = await googleSignIn({ sub: "g-6", email: "p@gmail.test", name: "P" }, "", { "x-api-prefix": "/api" });
    expect(to.searchParams.get("redirect_uri")).toBe(`${BASE}/api/auth/google/callback`);
  });
});
