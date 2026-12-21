import { createSign, generateKeyPairSync, randomBytes } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { openDb, seed, type DbHandle } from "@signal/db";
import { createApp } from "../src/app";
import { hashNonce, type AppleClaims, type AppleConfig, type AppleKey } from "../src/apple";

let h: DbHandle;
let app: ReturnType<typeof createApp>;

// A stand-in for Apple's signing key, published the way Apple publishes its own.
const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const KID = "test-kid";
const apple: AppleConfig = {
  audiences: ["com.signalmapping.sitesurvey"],
  keys: async () => [{ ...(publicKey.export({ format: "jwk" }) as AppleKey), kid: KID, alg: "RS256" }],
};

const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString("base64url");
function token(claims: Partial<AppleClaims>, opts: { kid?: string; key?: typeof privateKey } = {}) {
  const head = b64({ alg: "RS256", kid: opts.kid ?? KID });
  const body = b64({ iss: "https://appleid.apple.com", aud: "com.signalmapping.sitesurvey", exp: Math.floor(Date.now() / 1000) + 300, ...claims });
  const sig = createSign("RSA-SHA256").update(`${head}.${body}`).sign(opts.key ?? privateKey).toString("base64url");
  return `${head}.${body}.${sig}`;
}

beforeAll(async () => {
  h = await openDb();
  await seed(h.db);
  app = createApp(h.db, { sampleProject: false, apple });
});
afterAll(() => h.close());

const post = (path: string, body: unknown) =>
  app.request(`https://rigg.test${path}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

/** A sign-in as the app sends it: a fresh nonce, its hash inside the token. */
function signIn(claims: Partial<AppleClaims>, extra: Record<string, unknown> = {}) {
  const nonce = randomBytes(16).toString("hex");
  return post("/auth/apple", { identityToken: token({ nonce: hashNonce(nonce), ...claims }), nonce, ...extra });
}

describe("Sign in with Apple", () => {
  it("says whether it is available", async () => {
    expect(await (await app.request("/auth/providers")).json()).toMatchObject({ apple: true });
    const off = createApp(h.db, { apple: false });
    expect(await (await off.request("/auth/providers")).json()).toMatchObject({ apple: false });
  });

  it("creates an account on the first sign-in, with the name Apple shares then", async () => {
    const res = await signIn({ sub: "apple-1", email: "Ada@Example.com", email_verified: "true" }, { name: "Ada Lovelace" });
    expect(res.status).toBe(200);
    const json = (await res.json()) as { token: string; session: { user: { email: string; name: string } } };
    expect(json.token).toBeTruthy();
    expect(json.session.user).toMatchObject({ email: "ada@example.com", name: "Ada Lovelace" });
  });

  it("signs the same Apple id in again without an email or name", async () => {
    const res = await signIn({ sub: "apple-1" });
    expect(res.status).toBe(200);
    expect(((await res.json()) as { session: { user: { email: string } } }).session.user.email).toBe("ada@example.com");
  });

  it("makes a separate account for a private relay address", async () => {
    const res = await signIn({ sub: "apple-2", email: "x1y2z3@privaterelay.appleid.com", email_verified: true, is_private_email: true });
    expect(res.status).toBe(200);
    expect(((await res.json()) as { session: { user: { email: string; name: string } } }).session.user).toMatchObject({
      email: "x1y2z3@privaterelay.appleid.com",
      name: "x1y2z3",
    });
  });

  it("links an existing password account with the same email, and points password sign-in to Apple", async () => {
    expect((await post("/auth/signup", { email: "grace@example.com", password: "a long enough password 42", name: "Grace" })).status).toBe(200);
    expect((await signIn({ sub: "apple-3", email: "grace@example.com", email_verified: true })).status).toBe(200);
    const login = await post("/auth/login", { email: "grace@example.com", password: "a long enough password 42" });
    expect(login.status).toBe(401);
    expect(((await login.json()) as { error: string }).error).toMatch(/Apple/);
  });

  it("asks to share an email when a new Apple id comes without one", async () => {
    const res = await signIn({ sub: "apple-4" });
    expect(res.status).toBe(401);
  });

  it("refuses tokens that aren't Apple's or aren't for this app", async () => {
    const other = generateKeyPairSync("rsa", { modulusLength: 2048 }).privateKey;
    const nonce = randomBytes(16).toString("hex");
    const ok = { sub: "apple-5", email: "eve@example.com", nonce: hashNonce(nonce) };
    const tries = [
      token(ok, { key: other }), // forged signature
      token(ok, { kid: "unknown" }), // unknown key
      token({ ...ok, aud: "com.example.other" }), // another app
      token({ ...ok, iss: "https://evil.example" }), // another issuer
      token({ ...ok, exp: Math.floor(Date.now() / 1000) - 3600 }), // expired
      token({ ...ok, nonce: hashNonce("a different nonce value") }), // replayed
    ];
    for (const identityToken of tries) expect((await post("/auth/apple", { identityToken, nonce })).status).toBe(401);
  });
});

describe("Sign in with Apple on the web", () => {
  it("offers the popup only with a Services ID, and accepts tokens issued to it", async () => {
    const web = createApp(h.db, {
      sampleProject: false,
      apple: { ...apple, audiences: [...apple.audiences, "design.rigg.web"], web: { clientId: "design.rigg.web", redirectUri: "https://app.rigg.design/login" } },
    });
    expect(await (await web.request("/auth/providers")).json()).toMatchObject({ appleWeb: { clientId: "design.rigg.web", redirectUri: "https://app.rigg.design/login" } });
    expect(await (await app.request("/auth/providers")).json()).not.toHaveProperty("appleWeb");
    const nonce = randomBytes(16).toString("hex");
    const res = await web.request("https://rigg.test/auth/apple", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ identityToken: token({ aud: "design.rigg.web", sub: "web-user-1", email: "web1@privaterelay.appleid.com", nonce: hashNonce(nonce) }), nonce }),
    });
    expect(res.status).toBe(200);
  });
});
