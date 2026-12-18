import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { openDb, seed, type DbHandle } from "@signal/db";
import { createApp } from "../src/app";

let h: DbHandle;
let app: ReturnType<typeof createApp>;
beforeAll(async () => {
  h = await openDb();
  await seed(h.db);
  app = createApp(h.db);
});
afterAll(() => h.close());

const post = (path: string, body: unknown, token?: string) =>
  app.request(path, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(body),
  });
const get = (path: string, token?: string) => app.request(path, { headers: token ? { Authorization: `Bearer ${token}` } : {} });

async function signUp(email: string, extra: Record<string, unknown> = {}) {
  const res = await post("/auth/signup", { email, password: "plum kettle orbit 42", name: email.split("@")[0], client: "app", ...extra });
  expect(res.status).toBe(200);
  return (await res.json()) as { token: string; session: { team: { id: string; name: string }; role: string; user: { id: string } } };
}

describe("auth", () => {
  it("keeps everything but health and auth behind a login", async () => {
    expect((await get("/health")).status).toBe(200);
    for (const p of ["/projects", "/catalog/products", "/options/opt_cr402_a", "/team", "/auth/me"]) expect((await get(p)).status).toBe(401);
    expect((await get("/projects", "not-a-token")).status).toBe(401);
  });

  it("signs up with a new, empty team that can add the sample project", async () => {
    const a = await signUp("owner@acme.test", { teamName: "Acme AV" });
    expect(a.session.team.name).toBe("Acme AV");
    expect(a.session.role).toBe("owner");
    expect(await (await get("/projects", a.token)).json()).toEqual([]);
    const sample = await post("/sample-project", {}, a.token);
    expect(sample.status).toBe(201);
    expect((await sample.json()).name).toBe("Frankfurt HQ Refit");
    const projects = await (await get("/projects", a.token)).json();
    expect(projects.map((p: { name: string }) => p.name)).toEqual(["Frankfurt HQ Refit"]);
    // The legacy seeded demo (no team) is not visible.
    expect((await get("/projects/prj_frankfurt_hq", a.token)).status).toBe(404);
    const me = await (await get("/auth/me", a.token)).json();
    expect(me.user.email).toBe("owner@acme.test");
  });

  it("uses an httpOnly cookie for browsers and no token in the body", async () => {
    const res = await post("/auth/signup", { email: "Web@Acme.test", password: "plum kettle orbit 42", name: "Web" });
    const out = await res.json();
    expect(out.token).toBeUndefined();
    const cookie = res.headers.get("set-cookie")!;
    expect(cookie).toMatch(/signal_session=/);
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/SameSite=Lax/i);
    const me = await app.request("/auth/me", { headers: { Cookie: cookie.split(";")[0]! } });
    expect((await me.json()).user.email).toBe("web@acme.test");
  });

  it("rejects duplicate emails, weak passwords and wrong passwords", async () => {
    await signUp("dup@acme.test");
    expect((await post("/auth/signup", { email: "DUP@acme.test", password: "plum kettle orbit 42", name: "x" })).status).toBe(401);
    expect((await post("/auth/signup", { email: "short@acme.test", password: "short", name: "x" })).status).toBe(400);
    expect((await post("/auth/login", { email: "dup@acme.test", password: "wrong password" })).status).toBe(401);
    expect((await post("/auth/login", { email: "nobody@acme.test", password: "wrong password" })).status).toBe(401);
    const ok = await (await post("/auth/login", { email: "Dup@Acme.test", password: "plum kettle orbit 42", client: "app" })).json();
    expect(ok.token).toBeTruthy();
  });

  it("enforces strong passwords on sign-up (NIST 800-63B)", async () => {
    const tryPw = async (password: string, extra: Record<string, unknown> = {}) => {
      const res = await post("/auth/signup", { email: "pw@acme.test", password, name: "Priya Nair", teamName: "Acme AV", ...extra });
      return { status: res.status, error: ((await res.json()) as { error?: string }).error ?? "" };
    };
    expect(await tryPw("fourteen chars")).toMatchObject({ status: 400, error: expect.stringMatching(/15/) });
    expect((await tryPw("passwordpassword1")).status).toBe(400);
    expect((await tryPw("abcdefghijklmnop")).status).toBe(400);
    expect((await tryPw("priyanair2024acme")).status).toBe(400);
    expect((await tryPw("riggstudio123456")).status).toBe(400);
    // No composition rules: a long passphrase of plain words is fine.
    expect((await tryPw("violet harbour engine tulip")).status).toBe(200);
  });

  it("rejects passwords found in known breaches", async () => {
    const seen: string[] = [];
    const strict = createApp(h.db, {
      sampleProject: false,
      breachCheck: async (pw) => (seen.push(pw), pw === "leaked but long phrase 1"),
    });
    const res = await strict.request("/auth/signup", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "leak@acme.test", password: "leaked but long phrase 1", name: "L" }),
    });
    expect(res.status).toBe(400);
    expect(((await res.json()) as { error: string }).error).toMatch(/breach/);
    expect(seen).toEqual(["leaked but long phrase 1"]);
  });

  it("keeps teams apart", async () => {
    const a = await signUp("a@one.test");
    const b = await signUp("b@two.test");
    const mine = await (await post("/projects", { name: "Secret Lobby" }, a.token)).json();
    expect((await get(`/projects/${mine.id}`, b.token)).status).toBe(404);
    expect((await post(`/projects/${mine.id}/rooms`, { name: "x" }, b.token)).status).toBe(404);
    const bProjects = await (await get("/projects", b.token)).json();
    expect(bProjects.some((p: { id: string }) => p.id === mine.id)).toBe(false);
    // Options of A's sample project are hidden from B too.
    const sample = await (await post("/sample-project", {}, a.token)).json();
    const tree = await (await get(`/projects/${sample.id}`, a.token)).json();
    const optionId = tree.rooms.flatMap((r: { options: { id: string }[] }) => r.options)[0].id;
    expect((await get(`/options/${optionId}`, a.token)).status).toBe(200);
    expect((await get(`/options/${optionId}`, b.token)).status).toBe(404);
    expect((await get(`/options/${optionId}/bom`, b.token)).status).toBe(404);
  });

  it("invites teammates with a link", async () => {
    const owner = await signUp("lead@studio.test", { teamName: "Studio" });
    const created = await post("/team/invites", { role: "member", email: "new@studio.test" }, owner.token);
    expect(created.status).toBe(201);
    const { code, invite } = await created.json();
    expect(invite.codeHash).toBeUndefined();
    expect(await (await get(`/auth/invites/${code}`)).json()).toMatchObject({ teamName: "Studio", role: "member" });

    const joiner = await signUp("new@studio.test", { inviteCode: code });
    expect(joiner.session.team.id).toBe(owner.session.team.id);
    expect(joiner.session.role).toBe("member");
    // Used invites can't be reused.
    expect((await post("/auth/signup", { email: "x@studio.test", password: "plum kettle orbit 42", name: "x", inviteCode: code })).status).toBe(401);

    const team = await (await get("/team", owner.token)).json();
    expect(team.members.map((m: { email: string }) => m.email).sort()).toEqual(["lead@studio.test", "new@studio.test"]);
    // Members can't invite or change roles; the last owner can't step down.
    expect((await post("/team/invites", {}, joiner.token)).status).toBe(403);
    const patch = (userId: string, role: string, t: string) =>
      app.request(`/team/members/${userId}`, { method: "PATCH", headers: { "Content-Type": "application/json", Authorization: `Bearer ${t}` }, body: JSON.stringify({ role }) });
    expect((await patch(owner.session.user.id, "admin", joiner.token)).status).toBe(403);
    expect((await patch(owner.session.user.id, "member", owner.token)).status).toBe(403);
    expect((await patch(joiner.session.user.id, "admin", owner.token)).status).toBe(200);

    // An existing user can accept an invite and switch between teams.
    const other = await signUp("solo@else.test");
    const { code: code2 } = await (await post("/team/invites", {}, owner.token)).json();
    const after = await (await post(`/auth/invites/${code2}/accept`, {}, other.token)).json();
    expect(after.team.id).toBe(owner.session.team.id);
    expect(after.teams).toHaveLength(2);
    const back = await (await post("/auth/team", { teamId: other.session.team.id }, other.token)).json();
    expect(back.team.id).toBe(other.session.team.id);
    expect((await post("/auth/team", { teamId: "team_nope" }, other.token)).status).toBe(403);
  });

  it("logs out", async () => {
    const u = await signUp("bye@acme.test");
    expect((await post("/auth/logout", {}, u.token)).status).toBe(200);
    expect((await get("/auth/me", u.token)).status).toBe(401);
  });

  it("slows down password guessing", async () => {
    await signUp("target@acme.test");
    const codes: number[] = [];
    for (let i = 0; i < 12; i++) codes.push((await post("/auth/login", { email: "target@acme.test", password: `guess-${i}-xx` })).status);
    expect(codes.slice(0, 9).every((c) => c === 401)).toBe(true);
    expect(codes.at(-1)).toBe(429);
  });
});
