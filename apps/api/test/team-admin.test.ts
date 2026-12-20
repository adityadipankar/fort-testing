import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { openDb, requestEmailVerification, seed, type DbHandle } from "@signal/db";
import { createApp } from "../src/app";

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
  return ((await res.json()) as { token: string }).token;
}
const verify = async (token: string) => {
  const me = await json("GET", "/auth/me", token);
  const v = await requestEmailVerification(h.db, me.user.id);
  await app.request("/auth/verify", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token: v!.token }) });
};
const userId = async (t: string) => (await json("GET", "/auth/me", t)).user.id as string;

/** A team with an owner, an admin and two members. */
async function studio(prefix: string) {
  const owner = await signUp(`${prefix}-owner@studio.test`, { teamName: "Studio" });
  const join = async (who: string, role: string) => {
    const { code } = await json("POST", "/team/invites", owner, { role });
    return signUp(`${prefix}-${who}@studio.test`, { inviteCode: code });
  };
  const admin = await join("admin", "admin");
  const anna = await join("anna", "member");
  const ben = await join("ben", "member");
  return { owner, admin, anna, ben };
}
const actions = async (t: string, q = "") => (await json("GET", `/team/audit${q}`, t)).events.map((e: { action: string }) => e.action);

describe("team admins", () => {
  it("own what they make, and admins see and hand over every project, even invite-only ones", async () => {
    const s = await studio("own");
    const p = await json("POST", "/projects", s.anna, { name: "Private" });
    // Only invited people: still Anna's (she owns it) and the admins'.
    await json("PUT", `/projects/${p.id}/share`, s.anna, { generalAccess: "invited", generalRole: "edit" });
    expect((await json("GET", `/projects/${p.id}`, s.anna)).access).toEqual({ role: "edit", canShare: true });
    expect((await req("GET", `/projects/${p.id}`, s.ben)).status).toBe(404);
    expect((await req("GET", "/team/projects", s.ben)).status).toBe(403);
    const list = await json("GET", "/team/projects", s.admin);
    const row = list.find((r: { id: string }) => r.id === p.id);
    expect(row).toMatchObject({ name: "Private", generalAccess: "invited", owner: { name: "own-anna" } });

    // Ben can't take it; the admin hands it to Ben, who can then open it, and Anna can't.
    expect((await req("PUT", `/projects/${p.id}/owner`, s.ben, { userId: await userId(s.ben) })).status).toBe(404);
    const after = await json("PUT", `/projects/${p.id}/owner`, s.admin, { userId: await userId(s.ben) });
    expect(after.owner).toMatchObject({ name: "own-ben" });
    expect((await req("GET", `/projects/${p.id}`, s.ben)).status).toBe(200);
    expect((await req("GET", `/projects/${p.id}`, s.anna)).status).toBe(404);
    // Ben can hand it on himself, but only to someone in the team.
    const outsider = await signUp("own-outsider@else.test");
    expect((await req("PUT", `/projects/${p.id}/owner`, s.ben, { userId: await userId(outsider) })).status).toBe(403);
    expect((await req("PUT", `/projects/${p.id}/owner`, s.ben, { userId: await userId(s.anna) })).status).toBe(200);
    expect(await actions(s.admin, "?category=shared")).toEqual(
      expect.arrayContaining(["project.owner_changed", "project.access_changed"]),
    );
  });

  it("hands a removed member's projects over and ends their invited access", async () => {
    const s = await studio("rm");
    const mine = await json("POST", "/projects", s.anna, { name: "Anna's" });
    const other = await json("POST", "/projects", s.ben, { name: "Ben's" });
    await verify(s.anna);
    await json("PUT", `/projects/${other.id}/share`, s.ben, { generalAccess: "invited", generalRole: "edit" });
    await json("POST", `/projects/${other.id}/share/invites`, s.ben, { emails: ["rm-anna@studio.test"], role: "edit" });
    // A member can't remove anyone else.
    expect((await req("DELETE", `/team/members/${await userId(s.ben)}`, s.anna)).status).toBe(403);
    const benId = await userId(s.ben);
    const res = await json("DELETE", `/team/members/${await userId(s.anna)}?transferTo=${benId}`, s.admin);
    expect(res).toEqual({ ok: true, projectsMoved: 1 });
    const list = await json("GET", "/team/projects", s.admin);
    expect(list.find((r: { id: string }) => r.id === mine.id).owner.id).toBe(benId);
    // The email invitation to Ben's project is gone too.
    const sharing = await json("GET", `/projects/${other.id}/share`, s.ben);
    expect(sharing.members).toEqual([]);
    const log = (await json("GET", "/team/audit?category=team", s.owner)).events;
    expect(log[0]).toMatchObject({ action: "team.member_removed", target: { name: "rm-anna" }, details: { projectsMoved: 1, projectsMovedTo: "rm-ben" } });
  });

  it("passes a leaver's projects to the team's owner", async () => {
    const s = await studio("leave");
    const p = await json("POST", "/projects", s.ben, { name: "Ben's" });
    await json("DELETE", `/team/members/${await userId(s.ben)}`, s.ben);
    const list = await json("GET", "/team/projects", s.owner);
    expect(list.find((r: { id: string }) => r.id === p.id).owner.name).toBe("leave-owner");
    expect(await actions(s.owner, "?category=team")).toContain("team.member_left");
  });
});

describe("audit log", () => {
  it("records who created, shared, approved, deleted and exported what", async () => {
    const s = await studio("log");
    const p = await json("POST", "/projects", s.anna, { name: "Hotel" });
    const room = await json("POST", `/projects/${p.id}/rooms`, s.anna, { name: "Ballroom" });
    await json("POST", `/rooms/${room.id}/survey/status`, s.anna, { status: "submitted" });
    const opt = await json("POST", `/rooms/${room.id}/options`, s.anna, { name: "Option A" });
    await json("POST", `/projects/${p.id}/share/invites`, s.anna, { emails: ["client@else.test"], role: "view" });
    await json("POST", `/options/${opt.id}/status`, s.ben, { status: "bom_review" });
    await json("POST", `/options/${opt.id}/status`, s.ben, { status: "approved" });
    await req("GET", `/options/${opt.id}/bom?format=csv`, s.ben);
    expect((await req("POST", `/projects/${p.id}/exported`, s.anna, { format: "pdf", what: "proposal" })).status).toBe(200);
    await req("POST", `/options/${opt.id}/trash`, s.anna);
    await req("POST", `/options/${opt.id}/restore`, s.anna);

    // Members can't read it.
    expect((await req("GET", "/team/audit", s.anna)).status).toBe(403);
    const { events } = await json("GET", "/team/audit", s.admin);
    expect(events.map((e: { action: string }) => e.action)).toEqual(
      expect.arrayContaining([
        "project.created",
        "sketch.created",
        "sketch.version_created",
        "flowmap.created",
        "project.shared",
        "flowmap.status_changed",
        "flowmap.approved",
        "flowmap.exported",
        "project.exported",
        "flowmap.trashed",
        "flowmap.restored",
      ]),
    );
    const approved = events.find((e: { action: string }) => e.action === "flowmap.approved");
    expect(approved).toMatchObject({
      category: "approved",
      actor: { name: "log-ben", email: "log-ben@studio.test" },
      target: { kind: "flowmap", name: "Option A (Ballroom)" },
      project: { id: p.id, name: "Hotel" },
      details: { from: "bom_review", to: "approved" },
    });
    const shared = events.find((e: { action: string }) => e.action === "project.shared");
    expect(shared.details).toEqual({ emails: ["client@else.test"], role: "view" });

    // Filters: by kind, by person, by project.
    expect(await actions(s.admin, "?category=exported")).toEqual(["project.exported", "flowmap.exported"]);
    const benId = await userId(s.ben);
    expect(new Set(await actions(s.admin, `?actorId=${benId}`))).toEqual(new Set(["flowmap.status_changed", "flowmap.approved", "flowmap.exported", "team.member_joined"]));
    // Pages: newest first, a cursor for the next.
    const first = await json("GET", "/team/audit?limit=3", s.admin);
    expect(first.events).toHaveLength(3);
    const second = await json("GET", `/team/audit?limit=3&before=${first.next}`, s.admin);
    expect(second.events[0].id).not.toBe(first.events[2].id);
    expect(second.events[0].at <= first.events[2].at).toBe(true);
    // CSV download.
    const csv = await (await req("GET", "/team/audit?format=csv", s.owner)).text();
    expect(csv.split("\r\n")[0]).toBe("Time (UTC),Person,Email,Action,What,Name,Project,Details");
    expect(csv).toContain("flowmap.approved");
  });

  it("keeps teams' logs apart, and logs team changes", async () => {
    const a = await studio("apart-a");
    const b = await studio("apart-b");
    await json("POST", "/projects", a.anna, { name: "Only A" });
    const bLog = (await json("GET", "/team/audit", b.owner)).events;
    expect(bLog.some((e: { project: { name: string } | null }) => e.project?.name === "Only A")).toBe(false);
    await json("PATCH", "/team", a.owner, { name: "Studio A" });
    await json("PATCH", `/team/members/${await userId(a.ben)}`, a.owner, { role: "admin" });
    const teamLog = (await json("GET", "/team/audit?category=team", a.owner)).events;
    expect(teamLog.slice(0, 2).map((e: { action: string }) => e.action)).toEqual(["team.role_changed", "team.renamed"]);
    expect(teamLog[0].details).toMatchObject({ from: "member", to: "admin" });
  });

  it("lets viewers report exports, but nobody without access", async () => {
    const s = await studio("view");
    const p = await json("POST", "/projects", s.anna, { name: "Seen" });
    await json("PUT", `/projects/${p.id}/share`, s.anna, { generalAccess: "team", generalRole: "view" });
    expect((await req("POST", `/projects/${p.id}/exported`, s.ben, { format: "pdf" })).status).toBe(200);
    const stranger = await signUp("view-stranger@else.test");
    expect((await req("POST", `/projects/${p.id}/exported`, stranger, { format: "pdf" })).status).toBe(404);
  });
});
