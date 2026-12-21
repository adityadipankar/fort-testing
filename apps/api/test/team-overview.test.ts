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
    const row = (id: string) => (o.projects as { id: string; stage: string; track: Record<string, string> }[]).find((p) => p.id === id)!;
    expect(row(surveyed.id).stage).toBe("new");
    expect(row(designed.id).stage).toBe("flowmap");
    expect(Object.keys(row(designed.id).track)).toEqual(["flowmap"]);
    expect(o.currency).toBe("USD");
    expect(o.approvals).toEqual([]);

    // Then each step in turn: survey drawn, BOM, proposal, sent, accepted, invoiced and paid.
    const track = async () => (await json("GET", "/team/overview", owner)).projects.find((p: { id: string }) => p.id === designed.id);
    const r = await json("GET", `/rooms/${room.id}`, owner);
    const survey = r.survey ?? r.room?.survey;
    const version = r.surveyVersion ?? r.room?.surveyVersion ?? 1;
    expect((await req("PUT", `/rooms/${room.id}/survey`, owner, { baseVersion: version, survey: { ...survey, areas: [{ id: "ar1", name: "Front", kind: "wall", notes: "" }] } })).status).toBe(200);
    expect(Object.keys((await track()).track)).toEqual(["survey", "flowmap"]);
    expect((await req("POST", `/projects/${designed.id}/bom-sheets`, owner, {})).status).toBeLessThan(300);
    expect((await track()).stage).toBe("bom");
    const prop = await json("POST", `/projects/${designed.id}/proposals`, owner, {});
    expect((await track()).stage).toBe("proposal");
    const { link } = await json("POST", `/proposals/${prop.id}/client-link`, owner);
    expect((await track()).stage).toBe("sent");
    const accept = await app.request(`/p/${link.token}/accept`, { method: "POST", headers: { "Content-Type": "application/json", "x-forwarded-for": "203.0.113.9" }, body: JSON.stringify({ name: "Dana Reyes", initials: "DR", signature: "Dana Reyes", agree: true }) });
    expect(accept.status).toBe(200);
    expect((await track()).stage).toBe("accepted");
    const inv = await json("POST", `/projects/${designed.id}/invoices`, owner, { lines: [{ id: "l1", description: "Install", quantity: 1, unitAmount: 10_000 }] });
    expect((await track()).stage).toBe("accepted"); // a draft isn't invoiced yet
    const sent = await json("POST", `/invoices/${inv.id}/send`, owner, {});
    let t = await track();
    expect(t).toMatchObject({ stage: "invoiced", invoices: 1, paid: false });
    expect(Object.keys(t.track)).toEqual(["survey", "flowmap", "bom", "proposal", "sent", "accepted", "invoiced"]);
    expect((await req("POST", `/invoices/${inv.id}/payments`, owner, { amount: sent.total, date: "2026-12-22", method: "bank" })).status).toBeLessThan(300);
    t = await track();
    expect(t.paid).toBe(true);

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

describe("seat types", () => {
  const FINANCE = { sketch: "none", flowmap: "none", bom: "edit", proposal: "edit" };
  it("lets a Finance seat work on BOMs and proposals but not see sketches or flowmaps", async () => {
    const owner = (await signUp("owner@rights.test", { teamName: "Rights Co" })).token;
    const p = await json("POST", "/projects", owner, { name: "Hall" });
    const room = await json("POST", `/projects/${p.id}/rooms`, owner, { name: "Main hall" });
    const map = await json("POST", `/rooms/${room.id}/options`, owner, { name: "Option A" });

    // Invited straight onto a Finance seat: a paid editor seat.
    const { code, invite } = await json("POST", "/team/invites", owner, { role: "member", rights: FINANCE });
    expect(invite.seat).toBe("editor");
    const fin = (await signUp("fin@rights.test", { inviteCode: code })).token;
    const me = await json("GET", "/auth/me", fin);
    expect(me.rights).toEqual(FINANCE);
    const row = (await json("GET", "/team", owner)).members.find((m: { email: string }) => m.email === "fin@rights.test");
    expect(row.seatType).toBe("finance");

    // Sketches and flowmap-only routes are hidden; the project and its BOM aren't.
    expect((await req("GET", `/projects/${p.id}`, fin)).status).toBe(200);
    expect((await req("GET", `/rooms/${room.id}`, fin)).status).toBe(404);
    expect((await req("PATCH", `/options/${map.id}`, fin, { name: "Mine" })).status).toBe(404);
    expect((await req("GET", `/options/${map.id}/bom`, fin)).status).toBe(200);
    const opt = await json("GET", `/options/${map.id}`, fin);
    expect(opt.access.role).toBe("edit");
    expect(opt.access.rights).toEqual(FINANCE);
    // They may add BOM extras, but not change the drawing.
    const extras = await req("PUT", `/options/${map.id}/design`, fin, { baseVersion: opt.version, design: { ...opt.design, bomExtras: [{ id: "x1", name: "Shipping", qty: 1 }] } });
    expect(extras.status).toBe(200);
    const saved = await extras.json();
    const moved = await req("PUT", `/options/${map.id}/design`, fin, { baseVersion: saved.version, design: { ...saved.design, areas: [...saved.design.areas, { id: "ar_new", name: "North Wall", kind: "wall", notes: "" }] } });
    expect(moved.status).toBe(403);
    expect((await json("GET", `/projects/${p.id}/proposals`, fin))).toEqual([]);
    expect((await req("POST", `/projects/${p.id}/proposals`, fin, { name: "Quote" })).status).toBeLessThan(300);
    expect((await json("GET", "/me/files", fin)).recent.every((f: { kind: string }) => f.kind !== "survey" && f.kind !== "option")).toBe(true);

    // An admin moves them to Viewer: free, view only.
    const fid = row.id;
    expect((await req("PUT", `/team/members/${fid}/rights`, owner, { rights: { sketch: "view", flowmap: "view", bom: "view", proposal: "view" } })).status).toBe(200);
    const after = (await json("GET", "/team", owner)).members.find((m: { id: string }) => m.id === fid);
    expect(after.seat).toBe("viewer");
    expect(after.seatType).toBe("viewer");
    expect((await req("GET", `/rooms/${room.id}`, fin)).status).toBe(200);
    expect((await req("PATCH", `/rooms/${room.id}`, fin, { name: "X" })).status).toBe(403);
    // Admins can't be given a seat type: they always edit everything.
    const ownerId = (await json("GET", "/auth/me", owner)).user.id;
    expect((await req("PUT", `/team/members/${ownerId}/rights`, owner, { rights: FINANCE })).status).toBe(403);
  });
});
