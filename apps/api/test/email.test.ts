import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { openDb, seed, type DbHandle } from "@signal/db";
import { createApp } from "../src/app";
import type { Mail } from "../src/mail";

let h: DbHandle;
let app: ReturnType<typeof createApp>;
const outbox: Mail[] = [];

beforeAll(async () => {
  h = await openDb();
  await seed(h.db);
  app = createApp(h.db, { sampleProject: false, mailer: async (m) => void outbox.push(m), appUrl: "https://rigg.test" });
});
afterAll(() => h.close());

const post = (path: string, body: unknown, token?: string, ip = "1.1.1.1") =>
  app.request(path, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-forwarded-for": ip, ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(body),
  });
const get = (path: string, token?: string) => app.request(path, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
const lastLink = (to: string, path: string) => {
  const m = [...outbox].reverse().find((x) => x.to === to && x.text.includes(`https://rigg.test${path}?token=`));
  expect(m, `email to ${to} with ${path}`).toBeTruthy();
  return decodeURIComponent(m!.text.match(/token=([^\s]+)/)![1]!);
};
const PW = "plum kettle orbit 42";
const NEW_PW = "copper meadow brick 9";

async function signUp(email: string) {
  const res = await post("/auth/signup", { email, password: PW, name: "Sam", client: "app" });
  expect(res.status).toBe(200);
  return (await res.json()) as { token: string; session: { user: { emailVerified: boolean } } };
}

describe("email verification", () => {
  it("sends a link at sign-up and marks the email verified when it is opened", async () => {
    const a = await signUp("verify@acme.test");
    expect(a.session.user.emailVerified).toBe(false);
    const t = lastLink("verify@acme.test", "/verify");
    const res = await post("/auth/verify", { token: t });
    expect(res.status).toBe(200);
    expect((await (await get("/auth/me", a.token)).json()).user.emailVerified).toBe(true);
    // A link works once.
    expect((await post("/auth/verify", { token: t })).status).toBe(401);
  });

  it("resends only for unverified accounts, and a new link replaces the old one", async () => {
    const a = await signUp("resend@acme.test");
    const first = lastLink("resend@acme.test", "/verify");
    const r = await post("/auth/verify/resend", {}, a.token);
    expect(await r.json()).toEqual({ ok: true, sent: true });
    const second = lastLink("resend@acme.test", "/verify");
    expect(second).not.toBe(first);
    expect((await post("/auth/verify", { token: first })).status).toBe(401);
    expect((await post("/auth/verify", { token: second })).status).toBe(200);
    expect(await (await post("/auth/verify/resend", {}, a.token)).json()).toEqual({ ok: true, sent: false });
  });
});

describe("password reset", () => {
  it("answers the same for unknown emails and sends nothing", async () => {
    const before = outbox.length;
    const res = await post("/auth/password/forgot", { email: "nobody@acme.test" });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect(outbox.length).toBe(before);
  });

  it("resets the password with the emailed link, signs out old sessions and verifies the email", async () => {
    const a = await signUp("reset@acme.test");
    expect((await post("/auth/password/forgot", { email: "Reset@Acme.test" })).status).toBe(200);
    const t = lastLink("reset@acme.test", "/reset");
    expect(await (await get(`/auth/password/reset/${encodeURIComponent(t)}`)).json()).toEqual({ email: "reset@acme.test", name: "Sam" });

    // Weak passwords are refused and don't use the link up.
    const weak = await post("/auth/password/reset", { token: t, password: "short" });
    expect(weak.status).toBe(400);

    const res = await post("/auth/password/reset", { token: t, password: NEW_PW, client: "app" });
    expect(res.status).toBe(200);
    const out = await res.json();
    expect(out.token).toBeTruthy();
    expect(out.session.user.emailVerified).toBe(true);
    expect((await get("/auth/me", a.token)).status).toBe(401);
    expect((await post("/auth/login", { email: "reset@acme.test", password: PW })).status).toBe(401);
    expect((await post("/auth/login", { email: "reset@acme.test", password: NEW_PW })).status).toBe(200);
    // Used up.
    expect((await post("/auth/password/reset", { token: t, password: "amber tidal lantern 7" })).status).toBe(401);
    expect((await get(`/auth/password/reset/${encodeURIComponent(t)}`)).status).toBe(404);
  });

  it("limits how many reset emails one address can trigger", async () => {
    await signUp("spam@acme.test");
    const codes = [];
    for (let i = 0; i < 4; i++) codes.push((await post("/auth/password/forgot", { email: "spam@acme.test" }, undefined, "9.9.9.9")).status);
    expect(codes).toEqual([200, 200, 200, 429]);
  });

  it("reports that reset is offered, and refuses it when the server has no mailer", async () => {
    expect(await (await get("/auth/providers")).json()).toMatchObject({ passwordReset: true });
    const off = createApp(h.db, { sampleProject: false, mailer: false });
    expect(await (await off.request("/auth/providers")).json()).toMatchObject({ passwordReset: false });
    const res = await off.request("/auth/password/forgot", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: "a@b.test" }) });
    expect(res.status).toBe(503);
  });
});
