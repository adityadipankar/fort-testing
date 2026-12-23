import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { defaultAvatarOf } from "@signal/core";
import { openDb, seed, type DbHandle } from "@signal/db";
import { createApp } from "../src/app";
import type { Mail } from "../src/mail";

// Settings (Account, Notifications, Security), the inbox and @mentions.
const sent: Mail[] = [];
let h: DbHandle;
let app: ReturnType<typeof createApp>;
beforeAll(async () => {
  h = await openDb();
  await seed(h.db);
  app = createApp(h.db, { media: false, mailer: async (m) => void sent.push(m), appUrl: "https://app.test" });
});
afterAll(() => h.close());

const req = (method: string, path: string, token: string, body?: unknown, headers: Record<string, string> = {}) =>
  app.request(path, {
    method,
    headers: { Authorization: `Bearer ${token}`, ...headers, ...(body === undefined ? {} : { "Content-Type": "application/json" }) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
const json = async (method: string, path: string, token: string, body?: unknown) => (await req(method, path, token, body)).json();
const PASSWORD = "plum kettle orbit 42";
async function signUp(email: string, extra: Record<string, unknown> = {}) {
  const res = await app.request("/auth/signup", {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-forwarded-for": email, "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) Chrome/130.0" },
    body: JSON.stringify({ email, password: PASSWORD, name: email.split("@")[0], client: "app", ...extra }),
  });
  return (await res.json()) as { token: string; session: { user: { id: string; avatar: string | null } } };
}
const logIn = async (email: string, password = PASSWORD) =>
  (await (await app.request("/auth/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email, password, client: "app" }) })).json()) as { token: string };

describe("account", () => {
  it("renames, changes email with the password, and keeps the address unique", async () => {
    const a = await signUp("ana@settings.test");
    await signUp("taken@settings.test");
    const renamed = await json("PATCH", "/me", a.token, { name: "Ana Ruiz" });
    expect(renamed.user.name).toBe("Ana Ruiz");

    expect((await req("PUT", "/me/email", a.token, { email: "ana2@settings.test", password: "wrong password here" })).status).toBe(400);
    expect((await req("PUT", "/me/email", a.token, { email: "taken@settings.test", password: PASSWORD })).status).toBe(403);
    sent.length = 0;
    const moved = await json("PUT", "/me/email", a.token, { email: "Ana2@Settings.test", password: PASSWORD });
    expect(moved.user).toMatchObject({ email: "ana2@settings.test", emailVerified: false });
    // A confirmation to the new address, a heads-up to the old one.
    expect(sent.map((m) => m.to).sort()).toEqual(["ana2@settings.test", "ana@settings.test"]);
    expect((await logIn("ana2@settings.test")).token).toBeTruthy();
  });

  it("starts new accounts with a built-in picture, which they can remove", async () => {
    const a = await signUp("pic@settings.test");
    const preset = defaultAvatarOf(a.session.user.avatar);
    expect(preset).toBeTruthy();
    // Tabs open from before the apps knew these pictures still get one.
    const shown = await req("GET", `/users/${a.session.user.id}/avatar`, a.token);
    expect([shown.status, shown.headers.get("location")]).toEqual([302, `https://app.test/default-avatars/${preset}.webp`]);

    const removed = await json("PUT", "/me/avatar", a.token, { key: null });
    expect(removed.user.avatar).toBeNull();
    expect((await req("GET", `/users/${a.session.user.id}/avatar`, a.token)).status).toBe(404);
  });

  it("refuses picture uploads without storage, and serves no picture for strangers", async () => {
    const a = await signUp("upload@settings.test");
    const stranger = await signUp("stranger@settings.test");
    expect((await req("POST", "/me/avatar/upload", a.token, { contentType: "image/png" })).status).toBe(503);
    expect((await req("GET", `/users/${a.session.user.id}/avatar`, stranger.token)).status).toBe(404);
  });
});

describe("security", () => {
  it("lists sessions with where they were used, signs others out, and changes the password", async () => {
    const a = await signUp("sec@settings.test");
    const other = await logIn("sec@settings.test");
    await req("GET", "/auth/me", other.token, undefined, { "x-forwarded-for": "203.0.113.9", "x-vercel-ip-city": "Bengaluru", "x-vercel-ip-country": "IN" });
    const list = (await json("GET", "/me/sessions", a.token)) as { id: string; current: boolean; ip: string; location: string }[];
    expect(list).toHaveLength(2);
    expect(list.find((s) => !s.current)).toMatchObject({ ip: "203.0.113.9", location: "Bengaluru, IN" });

    const third = await logIn("sec@settings.test");
    const otherId = list.find((s) => !s.current)!.id;
    expect((await json("DELETE", `/me/sessions/${otherId}`, a.token)).ended).toBe(1);
    expect((await req("GET", "/auth/me", other.token)).status).toBe(401);

    expect((await req("PUT", "/me/password", a.token, { current: "nope nope nope nope", password: "a brand new passphrase 7" })).status).toBe(400);
    expect((await req("PUT", "/me/password", a.token, { current: PASSWORD, password: "a brand new passphrase 7" })).status).toBe(200);
    // Every other session is signed out; this one stays.
    expect((await req("GET", "/auth/me", third.token)).status).toBe(401);
    expect((await req("GET", "/auth/me", a.token)).status).toBe(200);
    expect((await logIn("sec@settings.test", "a brand new passphrase 7")).token).toBeTruthy();
  });
});

describe("notifications", () => {
  it("puts comments, mentions and replies in inboxes, and emails as each person's settings allow", async () => {
    const owner = await signUp("owner@notify.test", { teamName: "Notify Co" });
    const { code } = await json("POST", "/team/invites", owner.token, { role: "member" });
    const bo = await signUp("bo@notify.test", { inviteCode: code });
    const { code: code2 } = await json("POST", "/team/invites", owner.token, { role: "member" });
    const cy = await signUp("cy@notify.test", { inviteCode: code2 });

    // Defaults: email for mentions and replies only.
    expect(await json("GET", "/me/notification-prefs", cy.token)).toMatchObject({ desktop: true, desktopComments: "all", email: true, emailComments: "mentions" });
    await json("PUT", "/me/notification-prefs", cy.token, { email: false });

    const project = await json("POST", "/projects", owner.token, { name: "Lobby" });
    const room = await json("POST", `/projects/${project.id}/rooms`, owner.token, { name: "Lobby" });
    const option = await json("POST", `/rooms/${room.id}/options`, owner.token, { name: "Lobby flowmap" });
    const people = (await json("GET", `/options/${option.id}/people`, bo.token)) as { id: string }[];
    expect(people.map((p) => p.id).sort()).toEqual([owner.session.user.id, bo.session.user.id, cy.session.user.id].sort());

    const opt = await json("GET", `/options/${option.id}`, owner.token);
    sent.length = 0;
    const comment = { id: "cm_1", target: { kind: "canvas", position: { x: 0, y: 0 }, pinned: true }, author: "owner", authorId: owner.session.user.id, text: "@bo check the rack", mentions: [bo.session.user.id], createdAt: new Date().toISOString(), resolved: false };
    const saved = await json("PUT", `/options/${option.id}/design`, owner.token, { baseVersion: opt.version, design: { ...opt.design, comments: [comment] } });
    expect(saved.version).toBe(opt.version + 1);

    const boInbox = await json("GET", "/me/notifications", bo.token);
    expect(boInbox).toHaveLength(1);
    expect(boInbox[0]).toMatchObject({ reason: "mention", actorName: "owner", title: "Lobby flowmap", body: "@bo check the rack", optionId: option.id, commentId: "cm_1" });
    expect((await json("GET", "/me/notifications", cy.token))[0]).toMatchObject({ reason: "comment" });
    expect(await json("GET", "/me/notifications", owner.token)).toEqual([]);
    // Bo is emailed about the mention; Cy turned email off.
    expect(sent.map((m) => m.to)).toEqual(["bo@notify.test"]);
    expect(sent[0]!.subject).toBe("owner mentioned you in Lobby flowmap");

    // Bo replies: the owner hears about the reply.
    sent.length = 0;
    const reply = { ...comment, id: "cm_2", parentId: "cm_1", author: "bo", authorId: bo.session.user.id, text: "On it", mentions: undefined };
    await json("PUT", `/options/${option.id}/design`, bo.token, { baseVersion: saved.version, design: { ...saved.design, comments: [comment, reply] } });
    expect((await json("GET", "/me/notifications", owner.token))[0]).toMatchObject({ reason: "reply", body: "On it" });
    expect(sent.map((m) => m.to)).toEqual(["owner@notify.test"]);

    expect(await json("GET", "/me/notifications/counts", bo.token)).toEqual({ unread: 1, requests: 0 });
    await json("POST", "/me/notifications/read", bo.token, {});
    expect(await json("GET", "/me/notifications/counts", bo.token)).toEqual({ unread: 0, requests: 0 });
  });

  it("tells admins about seat requests, and invited people about shares", async () => {
    const owner = await signUp("owner@requests.test", { teamName: "Req Co" });
    const { code } = await json("POST", "/team/invites", owner.token, { role: "member", seat: "viewer" });
    const viewer = await signUp("viewer@requests.test", { inviteCode: code });
    await json("POST", "/team/seat-request", viewer.token, { asked: true });
    expect(await json("GET", "/me/notifications/counts", owner.token)).toEqual({ unread: 1, requests: 1 });
    expect((await json("GET", "/me/notifications", owner.token))[0]).toMatchObject({ reason: "seat_request", actorName: "viewer", title: "Req Co" });

    sent.length = 0;
    const outsider = await signUp("outsider@requests.test");
    const token = /token=([^\s"&]+)/.exec(sent.find((m) => m.to === "outsider@requests.test")!.text)![1]!;
    await app.request("/auth/verify", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token: decodeURIComponent(token) }) });
    await json("PUT", "/me/notification-prefs", outsider.token, { emailRequests: "mine" });
    const project = await json("POST", "/projects", owner.token, { name: "Atrium" });
    sent.length = 0;
    await json("POST", `/projects/${project.id}/share/invites`, owner.token, { emails: ["outsider@requests.test", "new@requests.test"], role: "view" });
    expect((await json("GET", "/me/notifications", outsider.token))[0]).toMatchObject({ reason: "shared", title: "Atrium", body: "Can view" });
    // "Only requests that need my answer": no email for a share; someone without an account still gets theirs.
    expect(sent.map((m) => m.to)).toEqual(["new@requests.test"]);
  });
});

describe("team fonts", () => {
  it("lists fonts for everyone, lets only admins add them, and needs storage", async () => {
    const owner = await signUp("owner@fonts.test", { teamName: "Fonts Co" });
    const { code } = await json("POST", "/team/invites", owner.token, { role: "member" });
    const member = await signUp("member@fonts.test", { inviteCode: code });
    expect(await json("GET", "/team/fonts", member.token)).toEqual([]);
    expect((await req("POST", "/team/fonts/upload", member.token, { format: "woff2" })).status).toBe(403);
    expect((await req("POST", "/team/fonts/upload", owner.token, { format: "woff2" })).status).toBe(503);
    const noLicence = await req("POST", "/team/fonts", owner.token, { id: "fnt_0123456789abcdef", key: "x", family: "Brand", weight: 400, style: "normal", format: "woff2", licensed: false });
    expect(noLicence.status).toBe(400);
  });
});
