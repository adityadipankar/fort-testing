import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { openDb, seed, type DbHandle } from "@signal/db";
import { createApp } from "../src/app";

// The team admin area: Overview data, last active, who may join, link sharing.
let h: DbHandle;
let app: ReturnType<typeof createApp>;
beforeAll(async () => {
  h = await openDb();
  await seed(h.db);
  app = createApp(h.db, { media: false, mailer: false });
});
afterAll(() => h.close());

const req = (method: string, path: string, token: string, body?: unknown) =>
  app.request(path, {
    method,
    headers: { Authorization: `Bearer ${token}`, ...(body === undefined ? {} : { "Content-Type": "application/json" }) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
const json = async (method: string, path: string, token: string, body?: unknown) => (await req(method, path, token, body)).json();
async function signUp(email: string, extra: Record<string, unknown> = {}) {
  const res = await app.request("/auth/signup", {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-forwarded-for": email },
    body: JSON.stringify({ email, password: "plum kettle orbit 42", name: email.split("@")[0], client: "app", ...extra }),
  });
  return { status: res.status, ...((await res.json()) as { token: string; error?: string }) };
}

describe("team overview", () => {
  it("shows each project's stage, for owners and admins only", async () => {
    const owner = (await signUp("owner@overview.test", { teamName: "Overview Co" })).token;
    const surveyed = await json("POST", "/projects", owner, { name: "Lobby" });
    const designed = await json("POST", "/projects", owner, { name: "Boardroom" });
    const room = await json("POST", `/projects/${designed.id}/rooms`, owner, { name: "Board" });
    const map = await json("POST", `/rooms/${room.id}/options`, owner, { name: "Option A" });
    expect(map.id).toBeTruthy();

    const o = await json("GET", "/team/overview", owner);
    const stage = (id: string) => o.projects.find((p: { id: string }) => p.id === id)?.stage;
    expect(stage(surveyed.id)).toBe("survey");
    expect(stage(designed.id)).toBe("design");
    expect(o.currency).toBe("USD");
    expect(o.approvals).toEqual([]);

    expect((await json("POST", `/options/${map.id}/status`, owner, { status: "bom_review" })).status).toBe("bom_review");
    expect((await json("GET", "/team/overview", owner)).projects.find((p: { id: string }) => p.id === designed.id).stage).toBe("bom_review");

    // Members get neither the overview nor when people were last active.
    const { code } = await json("POST", "/team/invites", owner, { role: "member" });
    const member = (await signUp("member@overview.test", { inviteCode: code })).token;
    expect((await req("GET", "/team/overview", member)).status).toBe(403);
    const asMember = await json("GET", "/team", member);
    expect(asMember.members.every((m: object) => !("lastActiveAt" in m))).toBe(true);
    const asOwner = await json("GET", "/team", owner);
    expect(asOwner.members.find((m: { email: string }) => m.email === "member@overview.test").lastActiveAt).toBeTruthy();
  });
});

describe("team security", () => {
  it("lets only allowed email domains join", async () => {
    const owner = (await signUp("boss@acme.test", { teamName: "Acme AV" })).token;
    expect((await req("PATCH", "/team/settings", owner, { allowedDomains: ["not a domain"] })).status).toBe(400);
    const set = await json("PATCH", "/team/settings", owner, { allowedDomains: ["@ACME.test", "https://acme-av.test/"] });
    expect(set.allowedDomains).toEqual(["acme.test", "acme-av.test"]);

    // An invite made out to an address elsewhere is refused up front…
    expect((await req("POST", "/team/invites", owner, { role: "member", email: "pal@gmail.test" })).status).toBe(400);
    // …and a link can't be used by one either, at sign-up or when already signed in.
    const { code } = await json("POST", "/team/invites", owner, { role: "member" });
    const outsider = await signUp("pal@elsewhere.test", { inviteCode: code });
    expect(outsider.status).toBe(403);
    expect(outsider.error).toMatch(/@acme\.test or @acme-av\.test/);
    const other = (await signUp("solo@elsewhere.test", { teamName: "Solo" })).token;
    expect((await req("POST", `/auth/invites/${code}/accept`, other)).status).toBe(403);
    expect((await signUp("ana@acme-av.test", { inviteCode: code })).status).toBe(200);

    // Clearing the list lets anyone with an invite in again.
    expect((await json("PATCH", "/team/settings", owner, { allowedDomains: [] })).allowedDomains).toBeUndefined();
    const { code: again } = await json("POST", "/team/invites", owner, { role: "member" });
    expect((await signUp("pal2@elsewhere.test", { inviteCode: again })).status).toBe(200);

    const log = await json("GET", "/team/audit?category=team", owner);
    expect(log.events.some((e: { action: string }) => e.action === "team.security_changed")).toBe(true);
  });

  it("turns sharing by link off, ending the links already out there", async () => {
    const owner = (await signUp("owner@links.test", { teamName: "Links Co" })).token;
    const p = await json("POST", "/projects", owner, { name: "Atrium" });
    expect((await json("PUT", `/projects/${p.id}/share`, owner, { generalAccess: "link", generalRole: "view" })).generalAccess).toBe("link");
    const visitor = (await signUp("visitor@links.test", { teamName: "Visitors" })).token;
    expect((await req("GET", `/projects/${p.id}`, visitor)).status).toBe(200);
    expect((await json("GET", "/team/overview", owner)).linkShared).toBe(1);

    expect((await json("PATCH", "/team/settings", owner, { linkSharing: false })).linkSharing).toBe(false);
    const sharing = await json("GET", `/projects/${p.id}/share`, owner);
    expect(sharing.generalAccess).toBe("team");
    expect(sharing.linkSharing).toBe(false);
    expect((await req("GET", `/projects/${p.id}`, visitor)).status).toBe(404);
    expect((await req("PUT", `/projects/${p.id}/share`, owner, { generalAccess: "link", generalRole: "view" })).status).toBe(400);

    // On again: stored as the default, and links can be made.
    expect((await json("PATCH", "/team/settings", owner, { linkSharing: true })).linkSharing).toBeUndefined();
    expect((await json("PUT", `/projects/${p.id}/share`, owner, { generalAccess: "link", generalRole: "view" })).generalAccess).toBe("link");
  });
});
