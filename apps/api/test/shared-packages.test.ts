import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { SAMPLE_PRODUCTS, embedProducts, productLookup, sampleDesign } from "@signal/core";
import { GUEST_CODE_TRIES, openDb, pruneGuests, schema, seed, type DbHandle } from "@signal/db";
import { createApp } from "../src/app";
import type { Mail } from "../src/mail";

let h: DbHandle;
let app: ReturnType<typeof createApp>;
const sent: Mail[] = [];
beforeAll(async () => {
  h = await openDb();
  await seed(h.db);
  app = createApp(h.db, { media: false, mailer: async (m) => void sent.push(m), appUrl: "https://app.test" });
});
afterAll(() => h.close());

interface As {
  /** A Rigg account's session. */
  token?: string;
  /** A client's cookie. */
  cookie?: string;
  /** Each has their own limits. */
  ip?: string;
}
const req = (method: string, path: string, as: As = {}, body?: unknown) =>
  app.request(path, {
    method,
    headers: {
      ...(as.token ? { Authorization: `Bearer ${as.token}` } : {}),
      ...(as.cookie ? { Cookie: as.cookie } : {}),
      "x-forwarded-for": as.ip ?? "10.0.0.1",
      ...(body === undefined ? {} : { "Content-Type": "application/json" }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
const json = async (method: string, path: string, as?: As, body?: unknown) => (await req(method, path, as, body)).json();
const status = async (method: string, path: string, as?: As, body?: unknown) => (await req(method, path, as, body)).status;
async function signUp(email: string, inviteCode?: string): Promise<As> {
  const res = await app.request("/auth/signup", {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-forwarded-for": email },
    body: JSON.stringify({ email, password: "plum kettle orbit 42", name: email.split("@")[0], client: "app", ...(inviteCode ? { inviteCode } : { teamName: `${email} team` }) }),
  });
  return { token: ((await res.json()) as { token: string }).token };
}
async function shared(email: string) {
  const me = await signUp(email);
  const p = await json("POST", "/projects", me, { name: "HQ", client: "Acme" });
  const hall = await json("POST", `/projects/${p.id}/rooms`, me, { name: "Hall" });
  const o = await json("POST", `/rooms/${hall.id}/options`, me, { name: "Option A" });
  const design = embedProducts(sampleDesign(), productLookup(SAMPLE_PRODUCTS));
  const saved = await json("PUT", `/options/${o.id}/design`, me, { baseVersion: o.version, design });
  const pkg = await json("POST", `/projects/${p.id}/drawing-packages`, me, {});
  return { me, p, o: { ...o, version: saved.version }, design, pkg, at: `/drawing-packages/${pkg.id}`, page: `/d/${pkg.id}` };
}
const mailTo = (to: string) => sent.filter((m) => m.to === to).at(-1)!;
const keyIn = (m: Mail) => /[?&]key=([\w-]+)/.exec(m.text)![1]!;
const codeIn = (m: Mail) => /page: (\d{6})/.exec(m.text)![1]!;
const cookieOf = (res: Response) => /rigg_guest=[^;]+/.exec(res.headers.get("set-cookie") ?? "")![0];
/** Invite someone and sign them in with the link they get. */
async function invite(s: Awaited<ReturnType<typeof shared>>, email: string, name?: string): Promise<As> {
  expect(await status("POST", `${s.at}/shares`, s.me, { email })).toBe(201);
  const as = { cookie: cookieOf(await req("POST", `${s.page}/sign-in`, { ip: email }, { key: keyIn(mailTo(email)) })) };
  if (name) expect(await status("POST", `${s.page}/name`, as, { name })).toBe(200);
  return as;
}
let n = 0;
const cm = () => `cm_${String(++n).padStart(12, "0")}`;
const spot = { part: null, page: 0, x: 0.4, y: 0.6, number: "AV-001", title: "Cover and sheet index" };
const flush = () => new Promise((r) => setTimeout(r, 50));

describe("signing in to a shared package", () => {
  it("sends a link and a code, either of which works once and uses up the other", async () => {
    const s = await shared("share-link@studio.test");
    expect(await json("GET", s.page)).toEqual({ access: "none" });
    await req("POST", `${s.at}/shares`, s.me, { email: "Dana@Client.test", message: "Have a look" });
    const mail = mailTo("dana@client.test");
    expect(mail.subject).toBe("share-link shared Drawing package with you");
    expect(mail.text).toContain("Have a look");
    const [key, code] = [keyIn(mail), codeIn(mail)];
    // A mail scanner that opens the link doesn't use it up.
    for (let i = 0; i < 2; i++) expect(await json("POST", `${s.page}/sign-in/check`, {}, { key })).toEqual({ email: "dana@client.test" });
    const res = await req("POST", `${s.page}/sign-in`, {}, { key });
    expect(res.headers.get("set-cookie")).toMatch(/HttpOnly/i);
    expect(await status("POST", `${s.page}/sign-in`, {}, { key })).toBe(401);
    expect(await status("POST", `${s.page}/sign-in`, {}, { email: "dana@client.test", code })).toBe(401);
    expect(await status("POST", `${s.page}/sign-in/check`, {}, { key })).toBe(410);
    expect(await json("GET", s.page, { cookie: cookieOf(res) })).toMatchObject({ access: "client", me: { email: "dana@client.test", name: "", guest: true } });

    // Later they ask for a new one themselves, and type the code.
    expect(await json("POST", `${s.page}/link`, {}, { email: "dana@client.test" })).toEqual({ ok: true });
    await vi.waitFor(() => expect(mailTo("dana@client.test").subject).toBe("Your link to Drawing package"));
    expect((await req("POST", `${s.page}/sign-in`, {}, { email: "dana@client.test", code: codeIn(mailTo("dana@client.test")) })).status).toBe(200);
  });

  it("turns off a code after too many wrong ones, but not the link", async () => {
    const s = await shared("share-tries@studio.test");
    await req("POST", `${s.at}/shares`, s.me, { email: "tries@client.test" });
    const mail = mailTo("tries@client.test");
    const code = codeIn(mail);
    const wrong = code === "000000" ? "000001" : "000000";
    for (let i = 0; i < GUEST_CODE_TRIES; i++) expect(await status("POST", `${s.page}/sign-in`, { ip: "tries" }, { email: "tries@client.test", code: wrong })).toBe(401);
    expect(await status("POST", `${s.page}/sign-in`, { ip: "tries" }, { email: "tries@client.test", code })).toBe(401);
    expect(await status("POST", `${s.page}/sign-in`, { ip: "tries" }, { key: keyIn(mail) })).toBe(200);
  });

  it("answers the same for an email it isn't shared with, and sends that nothing", async () => {
    const s = await shared("share-stranger@studio.test");
    const before = sent.length;
    expect(await json("POST", `${s.page}/link`, { ip: "stranger" }, { email: "stranger@client.test" })).toEqual({ ok: true });
    expect(await json("POST", `/d/dp_nothing/link`, { ip: "stranger" }, { email: "stranger@client.test" })).toEqual({ ok: true });
    await flush();
    expect(sent.length).toBe(before);
    // One package's link is no use on another.
    const t = await shared("share-stranger-2@studio.test");
    await req("POST", `${s.at}/shares`, s.me, { email: "one@client.test" });
    expect(await status("POST", `${t.page}/sign-in`, { ip: "stranger" }, { key: keyIn(mailTo("one@client.test")) })).toBe(401);
  });

  it("stops at once when the access is removed or the project goes to the Trash", async () => {
    const s = await shared("share-remove@studio.test");
    const dana = await invite(s, "gone@client.test", "Dana");
    await req("POST", `${s.at}/shares`, s.me, { email: "gone@client.test" });
    const key = keyIn(mailTo("gone@client.test"));
    const { shares } = await json("GET", `${s.at}/shares`, s.me);
    expect(shares).toHaveLength(1);
    expect(shares[0]).toMatchObject({ email: "gone@client.test", name: "Dana" });
    await json("GET", s.page, dana);
    expect((await json("GET", `${s.at}/shares`, s.me)).shares[0].lastOpenedAt).toBeTruthy();
    expect((await json("DELETE", `${s.at}/shares/${shares[0].id}`, s.me)).shares).toEqual([]);
    expect(await json("GET", s.page, dana)).toEqual({ access: "none" });
    expect(await status("GET", `${s.page}/comments`, dana)).toBe(403);
    expect(await status("POST", `${s.page}/comments`, dana, { id: cm(), text: "Hi", spot })).toBe(403);
    expect(await status("POST", `${s.page}/sign-in`, { ip: "gone" }, { key })).toBe(401);

    const again = await invite(s, "gone@client.test");
    expect((await json("GET", s.page, again)).access).toBe("client");
    await h.db.update(schema.projects).set({ deletedAt: new Date() });
    expect(await json("GET", s.page, again)).toEqual({ access: "none" });
    await h.db.update(schema.projects).set({ deletedAt: null });
  });

  it("clears out what has expired", async () => {
    const s = await shared("share-prune@studio.test");
    const dana = await invite(s, "prune@client.test");
    await h.db.update(schema.guestSessions).set({ expiresAt: new Date(Date.now() - 1000) });
    expect(await json("GET", s.page, dana)).toEqual({ access: "none" });
    await pruneGuests(h.db);
    expect(await h.db.select().from(schema.guestSessions)).toEqual([]);
  });
});

describe("what a client can reach", () => {
  it("sees the drawings as they are now, without prices, and nothing else in Rigg", async () => {
    const s = await shared("share-see@studio.test");
    const other = await shared("share-see-other@studio.test");
    const dana = await invite(s, "see@client.test", "Dana");
    const seen = await json("GET", s.page, dana);
    expect(seen).toMatchObject({ access: "client", name: "Drawing package", project: "HQ", me: { name: "Dana" } });
    expect(seen.pages.length).toBeGreaterThan(3);
    expect(Object.keys(seen).sort()).toEqual(["access", "changedAt", "comments", "company", "head", "heightMm", "me", "name", "pages", "people", "project", "stamp", "widthMm"]);
    expect(JSON.stringify(seen)).not.toMatch(/unitPrice|unitCost|Draft/);

    // The next change shows, and the sheets say when it was.
    const [first, ...rest] = s.design.objects;
    await req("PUT", `/options/${s.o.id}/design`, s.me, { baseVersion: s.o.version, design: { ...s.design, objects: [{ ...first!, name: "Moved on" }, ...rest] } });
    const then = await json("GET", s.page, dana);
    expect(JSON.stringify(then.pages)).toContain("Moved on");
    expect(then.stamp).not.toBe(seen.stamp);
    expect(new Date(then.changedAt).getTime()).toBeGreaterThan(new Date(seen.changedAt).getTime());
    expect((await json("GET", `${s.page}/comments`, dana)).stamp).toBe(then.stamp);

    expect(await json("GET", other.page, dana)).toEqual({ access: "none" });
    const asToken = { token: dana.cookie!.split("=")[1] };
    for (const as of [dana, asToken])
      for (const path of ["/projects", `/projects/${s.p.id}`, s.at, `${s.at}/comments`, `${s.at}/shares`, `${s.at}/people`, `${s.at}/versions/x`, `/options/${s.o.id}`, "/auth/me", "/me/notifications", "/library", "/team"])
        expect([path, await status("GET", path, as)]).toEqual([path, 401]);
    for (const as of [dana, asToken]) {
      expect(await status("PATCH", s.at, as, { name: "Mine" })).toBe(401);
      expect(await status("POST", `${s.at}/shares`, as, { email: "friend@client.test" })).toBe(401);
    }
  });

  it("someone with a Rigg account logs in to it, once their email is confirmed", async () => {
    const s = await shared("share-account@studio.test");
    const pat = await signUp("pat@client.test");
    await req("POST", `${s.at}/shares`, s.me, { email: "pat@client.test" });
    // Anyone can sign up with an address that isn't theirs, so an unconfirmed account opens nothing.
    expect(await json("GET", s.page, pat)).toEqual({ access: "none" });
    await h.db.update(schema.users).set({ emailVerifiedAt: new Date() });
    expect(await json("GET", s.page, pat)).toMatchObject({ access: "client", me: { name: "pat", guest: false } });
    await req("POST", `${s.at}/shares`, s.me, { email: "pat@client.test" });
    expect(mailTo("pat@client.test").text).toContain("?login=1");
    expect(mailTo("pat@client.test").text).not.toMatch(/key=|code/);
    expect(await status("GET", s.at, pat)).toBe(404);
    // The team goes to the package itself.
    expect(await json("GET", s.page, s.me)).toEqual({ access: "team" });
    const inside = await req("POST", `${s.at}/shares`, s.me, { email: "share-account@studio.test" });
    expect(inside.status).toBe(409);
  });

  it("only people who can edit the project share it, and see who it is shared with", async () => {
    const s = await shared("share-rights@studio.test");
    const view = await signUp("share-viewer@studio.test");
    await h.db.update(schema.users).set({ emailVerifiedAt: new Date() });
    expect((await req("POST", `/projects/${s.p.id}/share/invites`, s.me, { emails: ["share-viewer@studio.test"], role: "view" })).status).toBeLessThan(300);
    expect(await status("GET", s.at, view)).toBe(200);
    expect(await status("GET", `${s.at}/shares`, view)).toBe(403);
    expect(await status("POST", `${s.at}/shares`, view, { email: "x@client.test" })).toBe(403);
    expect(await status("POST", `${s.at}/versions`, view, { name: "V", date: "2026-12-26" })).toBe(403);
    // They can comment, as on a flowmap.
    expect(await status("POST", `${s.at}/comments`, view, { id: cm(), text: "Looks good", spot })).toBe(201);
  });
});

describe("comments on a package", () => {
  it("go both ways, with real names, and only their author changes them", async () => {
    const s = await shared("talk@studio.test");
    const dana = await invite(s, "talk@client.test");
    const first = { id: cm(), text: "Can this be higher?", spot };
    expect(await status("POST", `${s.page}/comments`, dana, first)).toBe(422);
    await req("POST", `${s.page}/name`, dana, { name: "Dana Cole" });
    const { comments } = await json("POST", `${s.page}/comments`, dana, { ...first, author: "The boss", authorId: "usr_1" });
    expect(comments[0]).toMatchObject({ id: first.id, author: "Dana Cole", spot, resolved: false });
    expect(comments[0].authorId).toMatch(/^gst_/);

    const reply = { id: cm(), text: "Yes, we'll move it.", parentId: first.id };
    expect((await json("POST", `${s.at}/comments`, s.me, reply)).comments).toHaveLength(2);
    // A reply to a reply stays in the thread.
    const third = { id: cm(), text: "Thanks", parentId: reply.id };
    expect((await json("POST", `${s.page}/comments`, dana, third)).comments[2].parentId).toBe(first.id);

    expect(await status("PATCH", `${s.page}/comments/${reply.id}`, dana, { text: "No" })).toBe(404);
    expect(await status("DELETE", `${s.page}/comments/${reply.id}`, dana)).toBe(404);
    expect(await status("DELETE", `${s.at}/comments/${first.id}`, s.me)).toBe(404);
    expect((await json("PATCH", `${s.page}/comments/${first.id}`, dana, { text: "Could it be higher?" })).comments[0]).toMatchObject({ text: "Could it be higher?", editedAt: expect.any(String) });
    expect((await json("PATCH", `${s.at}/comments/${first.id}`, s.me, { resolved: true })).comments[0]).toMatchObject({ resolved: true, resolvedBy: "talk" });
    expect((await json("PATCH", `${s.page}/comments/${first.id}`, dana, { resolved: false })).comments[0].resolved).toBe(false);
    expect((await json("DELETE", `${s.page}/comments/${first.id}`, dana)).comments).toEqual([]);
  });

  it("stay when their sheet goes, and don't start on one that isn't there", async () => {
    const s = await shared("sheet@studio.test");
    const part = s.pkg.doc.parts.find((x: { kind: string }) => x.kind === "devices").id;
    const on = { ...spot, part, number: "AV-601", title: "Device schedule" };
    await req("POST", `${s.at}/comments`, s.me, { id: cm(), text: "Check this", spot: on });
    await req("PATCH", s.at, s.me, { doc: { ...s.pkg.doc, parts: s.pkg.doc.parts.filter((x: { id: string }) => x.id !== part) } });
    expect((await json("GET", `${s.at}/comments`, s.me)).comments[0].spot).toEqual(on);
    expect(await status("POST", `${s.at}/comments`, s.me, { id: cm(), text: "And this", spot: on })).toBe(404);
    expect(await status("POST", `${s.at}/comments`, s.me, { id: cm(), text: "Off it", spot: { ...spot, x: 2 } })).toBe(400);
  });

  it("tell the team in the inbox, and clients by email when it is meant for them", async () => {
    const s = await shared("tell@studio.test");
    const meId = (await json("GET", "/auth/me", s.me)).user.id;
    const dana = await invite(s, "tell-dana@client.test", "Dana");
    const lee = await invite(s, "tell-lee@client.test", "Lee");
    const root = { id: cm(), text: "Is this the final spot?", spot };
    await req("POST", `${s.page}/comments`, dana, root);
    const inbox = await json("GET", "/me/notifications", s.me);
    const items = inbox.items ?? inbox;
    expect(items[0]).toMatchObject({ reason: "comment", actorName: "Dana", packageId: s.pkg.id, optionId: null, commentId: root.id, title: "Drawing package" });

    sent.length = 0;
    await req("POST", `${s.at}/comments`, s.me, { id: cm(), text: "Yes it is", parentId: root.id });
    expect(sent.map((m) => m.to)).toEqual(["tell-dana@client.test"]);
    expect(sent[0]!.text).toContain(`https://app.test/d/${s.pkg.id}?comment=${root.id}`);

    // Clients can mention the people on the package, and are never given an email address.
    const { people } = await json("GET", s.page, lee);
    expect(people.map((p: { name: string }) => p.name).sort()).toEqual(["Dana", "Lee", "tell"]);
    expect(people.every((p: { email: string }) => p.email === "")).toBe(true);
    const danaId = people.find((p: { name: string }) => p.name === "Dana").id;
    sent.length = 0;
    const out = await json("POST", `${s.page}/comments`, lee, { id: cm(), text: "@Dana @tell see this", mentions: [danaId, meId, "usr_someone_else"], spot });
    expect(out.comments.at(-1).mentions).toEqual([danaId, meId]);
    expect(sent.map((m) => m.to).sort()).toEqual(["tell-dana@client.test", "tell@studio.test"]);
    expect(sent.find((m) => m.to === "tell@studio.test")!.text).toContain(`https://app.test/drawings/${s.pkg.id}?comment=`);

    // The team can mention everyone on it.
    expect((await json("GET", `${s.at}/people`, s.me)).map((p: { email: string }) => p.email).sort()).toEqual(["tell-dana@client.test", "tell-lee@client.test", "tell@studio.test"]);
    // Someone it is no longer shared with hears nothing more.
    const share = (await json("GET", `${s.at}/shares`, s.me)).shares.find((x: { name: string }) => x.name === "Dana");
    await req("DELETE", `${s.at}/shares/${share.id}`, s.me);
    sent.length = 0;
    await req("POST", `${s.at}/comments`, s.me, { id: cm(), text: "One more thing", parentId: root.id });
    expect(sent).toEqual([]);
  });
});
