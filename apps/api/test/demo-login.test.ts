import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { builtInLogo, DEMO_LOGO_KEY, DEMO_ACCOUNT_PROJECT_ID, DEMO_PROPOSAL_ID, openDb, seed, type DbHandle } from "@signal/db";
import { createApp, previewDemoLogin } from "../src/app";

let h: DbHandle;
beforeAll(async () => {
  h = await openDb();
  await seed(h.db);
});
afterAll(() => h.close());

const PREVIEW = { VERCEL_ENV: "preview" };

describe("demo sign-in on previews", () => {
  it("is only allowed on a Vercel preview with its own in-memory database", () => {
    expect(previewDemoLogin(PREVIEW)).toBe(true);
    expect(previewDemoLogin({ VERCEL_ENV: "production" })).toBe(false);
    expect(previewDemoLogin({ VERCEL_ENV: "development" })).toBe(false);
    expect(previewDemoLogin({})).toBe(false);
    expect(previewDemoLogin({ VERCEL_ENV: "preview", DATABASE_URL: "postgres://real" })).toBe(false);
    expect(previewDemoLogin({ VERCEL_ENV: "preview", POSTGRES_URL: "postgres://real" })).toBe(false);
  });

  it("is off unless the app asks for it, and off outside a preview even when asked", async () => {
    for (const app of [createApp(h.db, { media: false, mailer: false, env: PREVIEW }), createApp(h.db, { media: false, mailer: false, demoLogin: true, env: { VERCEL_ENV: "production" } })]) {
      expect((await app.request("/auth/demo", { method: "POST" })).status).toBe(404);
      expect((await (await app.request("/auth/providers")).json()).demo).toBe(false);
    }
  });

  it("signs in as the demo account with its own sample project and a proposal", async () => {
    const app = createApp(h.db, { media: false, mailer: false, demoLogin: true, env: PREVIEW });
    expect((await (await app.request("/auth/providers")).json()).demo).toBe(true);
    const first = await app.request("/auth/demo", { method: "POST" });
    expect(first.status).toBe(200);
    const cookie = first.headers.get("set-cookie")!.split(";")[0]!;
    const { session } = await first.json();
    expect(session.user.onboarded).toBe(true);
    const projects = await (await app.request("/projects", { headers: { cookie } })).json();
    expect(projects.map((p: { id: string }) => p.id)).toContain(DEMO_ACCOUNT_PROJECT_ID);
    expect((await app.request(`/proposals/${DEMO_PROPOSAL_ID}`, { headers: { cookie } })).status).toBe(200);
    // It works for the made-up company, whose logo needs no media storage.
    expect(session.team.name).toBe("Northline AV");
    const logo = builtInLogo(DEMO_LOGO_KEY);
    expect(logo).toMatch(/^data:image\/svg\+xml;base64,/);
    expect((await (await app.request("/team", { headers: { cookie } })).json()).logoUrl).toBe(logo);
    expect((await (await app.request(`/proposals/${DEMO_PROPOSAL_ID}`, { headers: { cookie } })).json()).logoUrl).toBe(logo);
    // A second visit signs in to the same account rather than making another.
    const again = await (await app.request("/auth/demo", { method: "POST" })).json();
    expect(again.session.user.id).toBe(session.user.id);
  });
});
