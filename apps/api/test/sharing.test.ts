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
/** Confirm an account's email, the way the link in the email does. */
const verify = async (token: string) => {
  const me = await json("GET", "/auth/me", token);
  const v = await requestEmailVerification(h.db, me.user.id);
  await app.request("/auth/verify", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token: v!.token }) });
};

/** A team with an owner and a plain member, and a project with a room and a flowmap. */
async function studio(prefix: string) {
  const owner = await signUp(`${prefix}-owner@studio.test`, { teamName: "Studio" });
  const { code } = await json("POST", "/team/invites", owner, { role: "member" });
  const member = await signUp(`${prefix}-member@studio.test`, { inviteCode: code });
  const p = await json("POST", "/projects", owner, { name: "Hotel" });
  const room = await json("POST", `/projects/${p.id}/rooms`, owner, { name: "Ballroom" });
  const opt = await json("POST", `/rooms/${room.id}/options`, owner, { name: "Option A" });
  return { owner, member, projectId: p.id as string, roomId: room.id as string, optionId: opt.id as string };
}
const ids = async (t: string) => (await json("GET", "/projects", t)).map((p: { id: string }) => p.id);

describe("project sharing", () => {
  it("lets the team edit by default, and can make it view-only for the team", async () => {
    const s = await studio("default");
    expect((await json("GET", `/projects/${s.projectId}`, s.member)).access).toEqual({ role: "edit", canShare: true });
    const sharing = await json("PUT", `/projects/${s.projectId}/share`, s.owner, { generalAccess: "team", generalRole: "view" });
    expect(sharing).toMatchObject({ generalAccess: "team", generalRole: "view", teamName: "Studio" });
    expect((await json("GET", `/options/${s.optionId}`, s.member)).access).toEqual({ role: "view", canShare: false });
    // A viewer can read, star and open, but not change anything.
    expect((await req("GET", `/rooms/${s.roomId}`, s.member)).status).toBe(200);
    expect((await req("PUT", `/options/${s.optionId}/star`, s.member, { starred: true })).status).toBe(200);
    expect((await req("POST", `/options/${s.optionId}/opened`, s.member)).status).toBe(200);
    expect((await req("PATCH", `/options/${s.optionId}`, s.member, { name: "X" })).status).toBe(403);
    expect((await req("POST", `/projects/${s.projectId}/rooms`, s.member, { name: "Lobby" })).status).toBe(403);
    expect((await req("PUT", `/projects/${s.projectId}/share`, s.member, { generalAccess: "team", generalRole: "edit" })).status).toBe(403);
    expect((await req("POST", `/projects/${s.projectId}/trash`, s.member)).status).toBe(403);
    // Owners and admins can always edit.
    expect((await json("GET", `/projects/${s.projectId}`, s.owner)).access).toEqual({ role: "edit", canShare: true });
  });

  it("hides a project from the team when only invited people have access", async () => {
    const s = await studio("invited");
    await json("PUT", `/projects/${s.projectId}/share`, s.owner, { generalAccess: "invited", generalRole: "edit" });
    expect(await ids(s.member)).not.toContain(s.projectId);
    expect((await req("GET", `/projects/${s.projectId}`, s.member)).status).toBe(404);
    expect((await req("GET", `/options/${s.optionId}`, s.member)).status).toBe(404);
    expect((await json("GET", "/search?q=Hotel", s.member)).total).toBe(0);
    // Invite them: once their email is confirmed, they're in with that role.
    await json("POST", `/projects/${s.projectId}/share/invites`, s.owner, { emails: ["Invited-Member@studio.test"], role: "view" });
    expect((await req("GET", `/projects/${s.projectId}`, s.member)).status).toBe(404);
    await verify(s.member);
    expect((await json("GET", `/projects/${s.projectId}`, s.member)).access.role).toBe("view");
    expect(await ids(s.member)).toContain(s.projectId);
    const share = await json("PATCH", `/projects/${s.projectId}/share/members/${encodeURIComponent("invited-member@studio.test")}`, s.owner, { role: "edit" });
    expect(share.members).toMatchObject([{ email: "invited-member@studio.test", name: "invited-member", joined: true, role: "edit", inTeam: true }]);
    expect((await json("GET", `/projects/${s.projectId}`, s.member)).access.role).toBe("edit");
    await json("DELETE", `/projects/${s.projectId}/share/members/${encodeURIComponent("invited-member@studio.test")}`, s.owner);
    expect((await req("GET", `/projects/${s.projectId}`, s.member)).status).toBe(404);
  });

  it("shares with people outside the team by email, under Shared with me", async () => {
    const s = await studio("guest");
    const share = await json("POST", `/projects/${s.projectId}/share/invites`, s.owner, { emails: ["client@hotel.test"], role: "view" });
    expect(share.members[0]).toMatchObject({ email: "client@hotel.test", joined: false, inTeam: false });
    // They sign up later with that email and confirm it.
    const client = await signUp("client@hotel.test");
    expect((await req("GET", `/projects/${s.projectId}`, client)).status).toBe(404);
    await verify(client);
    expect((await json("GET", "/shared-projects", client)).map((p: { id: string; access: { role: string } }) => [p.id, p.access.role])).toEqual([[s.projectId, "view"]]);
    expect(await ids(client)).not.toContain(s.projectId); // their own team's list stays theirs
    const opt = await json("GET", `/options/${s.optionId}`, client);
    const moved = { ...opt.design, layout: { ...opt.design.layout, sneaky: { x: 5, y: 5 } } };
    expect((await req("PUT", `/options/${s.optionId}/design`, client, { baseVersion: opt.version, design: moved })).status).toBe(403);
    // It shows in their Recent once opened.
    await req("POST", `/options/${s.optionId}/opened`, client);
    expect((await json("GET", "/me/files", client)).recent.map((f: { id: string }) => f.id)).toContain(s.optionId);
  });

  it("gives anyone with the link the general role while link sharing is on", async () => {
    const s = await studio("link");
    const stranger = await signUp("stranger@else.test");
    expect((await req("GET", `/projects/${s.projectId}`, stranger)).status).toBe(404);
    await json("PUT", `/projects/${s.projectId}/share`, s.owner, { generalAccess: "link", generalRole: "view" });
    expect((await json("GET", `/options/${s.optionId}`, stranger)).access.role).toBe("view");
    expect((await json("GET", "/shared-projects", stranger)).map((p: { id: string }) => p.id)).toEqual([s.projectId]);
    // The team keeps the general role too.
    expect((await json("GET", `/projects/${s.projectId}`, s.member)).access.role).toBe("view");
    // Turning it off ends link access.
    await json("PUT", `/projects/${s.projectId}/share`, s.owner, { generalAccess: "team", generalRole: "edit" });
    expect((await req("GET", `/projects/${s.projectId}`, stranger)).status).toBe(404);
    expect(await json("GET", "/shared-projects", stranger)).toEqual([]);
  });

  it("keeps other teams out and rejects bad input", async () => {
    const s = await studio("iso");
    const other = await signUp("iso@else.test");
    for (const path of [`/projects/${s.projectId}`, `/projects/${s.projectId}/share`, `/rooms/${s.roomId}`, `/options/${s.optionId}`])
      expect((await req("GET", path, other)).status).toBe(404);
    expect((await req("POST", `/projects/${s.projectId}/share/invites`, other, { emails: ["x@y.test"], role: "edit" })).status).toBe(404);
    expect((await req("POST", `/projects/${s.projectId}/share/invites`, s.owner, { emails: ["not an email"], role: "edit" })).status).toBe(400);
    expect((await req("PUT", `/projects/${s.projectId}/share`, s.owner, { generalAccess: "world", generalRole: "edit" })).status).toBe(400);
  });

  it("copies a shared project into the copier's own team", async () => {
    const s = await studio("copy");
    await json("POST", `/projects/${s.projectId}/share/invites`, s.owner, { emails: ["editor@agency.test"], role: "edit" });
    const editor = await signUp("editor@agency.test");
    await verify(editor);
    const copy = await json("POST", `/projects/${s.projectId}/duplicate`, editor);
    expect(copy).toMatchObject({ name: "Hotel (copy)", access: { role: "edit" } });
    expect(await ids(editor)).toContain(copy.id);
    expect(await ids(s.owner)).not.toContain(copy.id);
  });
});

describe("viewers and comments", () => {
  it("lets a viewer add comments to a flowmap but not change the map", async () => {
    const s = await studio("comment");
    await json("PUT", `/projects/${s.projectId}/share`, s.owner, { generalAccess: "team", generalRole: "view" });
    const opt = await json("GET", `/options/${s.optionId}`, s.member);
    const comment = { id: "c1", target: { kind: "canvas", position: { x: 1, y: 1 }, pinned: true }, author: "member", text: "Is this the right rack?", createdAt: new Date().toISOString() };
    const withComment = { ...opt.design, comments: [...(opt.design.comments ?? []), comment] };
    const ok = await req("PUT", `/options/${s.optionId}/design`, s.member, { baseVersion: opt.version, design: withComment });
    expect(ok.status).toBe(200);
    const saved = await ok.json();
    const changed = { ...saved.design, layout: { ...saved.design.layout, sneaky: { x: 5, y: 5 } } };
    expect((await req("PUT", `/options/${s.optionId}/design`, s.member, { baseVersion: saved.version, design: changed })).status).toBe(403);
  });
});
