import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getOnboarding, openDb, seed, type DbHandle } from "@signal/db";
import { createApp } from "../src/app";

let h: DbHandle;
let app: ReturnType<typeof createApp>;
beforeAll(async () => {
  h = await openDb();
  await seed(h.db);
  app = createApp(h.db, { media: false, mailer: false, sampleProject: false });
});
afterAll(() => h.close());

const req = (method: string, path: string, token: string, body?: unknown) =>
  app.request(path, {
    method,
    headers: { Authorization: `Bearer ${token}`, ...(body === undefined ? {} : { "Content-Type": "application/json" }) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

async function signUp(email: string) {
  const res = await app.request("/auth/signup", {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-forwarded-for": email },
    body: JSON.stringify({ email, password: "plum kettle orbit 42", name: "Sam", client: "app" }),
  });
  return (await res.json()) as { token: string; session: { user: { id: string; onboarded: boolean } } };
}

describe("onboarding", () => {
  it("asks new accounts, saves the answers, makes the first design and opens what they chose", async () => {
    const s = await signUp("onb-flow@acme.test");
    expect(s.session.user.onboarded).toBe(false);

    const answers = { teamSize: "3-5", organization: "higher_ed", explore: "bom", roomType: "classroom" };
    const res = await req("POST", "/me/onboarding", s.token, answers);
    expect(res.status).toBe(200);
    const out = (await res.json()) as { next: string; session: { user: { onboarded: boolean } } };
    expect(out.session.user.onboarded).toBe(true);
    expect(out.next).toMatch(/^\/options\/opt_\w+\/bom$/);
    expect((await getOnboarding(h.db, s.session.user.id)).answers).toEqual(answers);

    // The first design is a project with a Classroom room and a flowmap.
    const projects = (await (await req("GET", "/projects", s.token)).json()) as { id: string; name: string }[];
    expect(projects.map((p) => p.name)).toEqual(["My first classroom"]);
    const optionId = out.next.split("/")[2]!;
    // It's the finished classroom from the templates, under the room's plain name: devices in place and cabled.
    const option = await (await req("GET", `/options/${optionId}`, s.token)).json();
    expect(option.design.objects.length).toBeGreaterThan(3);
    expect(option.design.connections.length).toBeGreaterThan(2);

    const me = (await (await req("GET", "/auth/me", s.token)).json()) as { user: { onboarded: boolean } };
    expect(me.user.onboarded).toBe(true);
  });

  it("remembers which guided tours were shown, once each", async () => {
    const s = await signUp("onb-tours@acme.test");
    const seen = async () => ((await (await req("GET", "/auth/me", s.token)).json()) as { user: { toursSeen: string[] } }).user.toursSeen;
    expect(await seen()).toEqual([]);
    for (const tour of ["flowmap", "sketch", "flowmap"]) expect((await req("POST", "/me/tours", s.token, { tour })).status).toBe(200);
    expect(await seen()).toEqual(["flowmap", "sketch"]);
    expect((await req("POST", "/me/tours", s.token, { tour: "nope" })).status).toBe(400);
  });

  it("opens the sketch or flowmap when that is what they picked", async () => {
    const a = await signUp("onb-sketch@acme.test");
    const sketch = (await (await req("POST", "/me/onboarding", a.token, { explore: "sketch", roomType: "auditorium" })).json()) as { next: string };
    expect(sketch.next).toMatch(/^\/rooms\/rm_\w+\/survey$/);
    const b = await signUp("onb-flow2@acme.test");
    const flow = (await (await req("POST", "/me/onboarding", b.token, { explore: "flowmap", roomType: "meeting_room" })).json()) as { next: string };
    expect(flow.next).toMatch(/^\/options\/opt_\w+$/);
  });

  it("skipping marks them onboarded without making anything", async () => {
    const s = await signUp("onb-skip@acme.test");
    const out = (await (await req("POST", "/me/onboarding", s.token, { skipped: true, teamSize: "1-2" })).json()) as { next: string };
    expect(out.next).toBe("/");
    expect((await getOnboarding(h.db, s.session.user.id)).answers).toEqual({});
    expect(await (await req("GET", "/projects", s.token)).json()).toEqual([]);
  });

  it("skips onboarding for people who join from a teammate's invite", async () => {
    const owner = await signUp("onb-owner@acme.test");
    const invite = async () => ((await (await req("POST", "/team/invites", owner.token, { role: "member" })).json()) as { code: string }).code;

    // Signing up from the invite link.
    const res = await app.request("/auth/signup", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-forwarded-for": "onb-joiner" },
      body: JSON.stringify({ email: "onb-joiner@acme.test", password: "plum kettle orbit 42", name: "Jo", client: "app", inviteCode: await invite() }),
    });
    expect(((await res.json()) as { session: { user: { onboarded: boolean } } }).session.user.onboarded).toBe(true);

    // A new account that then accepts an invite.
    const later = await signUp("onb-later@acme.test");
    expect(later.session.user.onboarded).toBe(false);
    const joined = (await (await req("POST", `/auth/invites/${await invite()}/accept`, later.token)).json()) as { user: { onboarded: boolean } };
    expect(joined.user.onboarded).toBe(true);
  });

  it("skips onboarding for people a project was shared with, or with a team invite for their email", async () => {
    const owner = await signUp("onb-sharer@acme.test");
    const projectId = (await (await req("POST", "/projects", owner.token, { name: "Hotel lobby" })).json()) as { id: string };
    expect((await req("POST", `/projects/${projectId.id}/share/invites`, owner.token, { emails: ["Onb-Guest@Else.test"], role: "view" })).status).toBe(200);
    // Signs up from the "shared a project with you" email: no invite code.
    expect((await signUp("onb-guest@else.test")).session.user.onboarded).toBe(true);

    expect((await req("POST", "/team/invites", owner.token, { role: "member", email: "onb-emailed@acme.test" })).status).toBe(201);
    expect((await signUp("onb-emailed@acme.test")).session.user.onboarded).toBe(true);

    // Someone nobody invited still gets the questions.
    expect((await signUp("onb-stranger@else.test")).session.user.onboarded).toBe(false);
  });

  it("rejects answers that aren't one of the options", async () => {
    const s = await signUp("onb-bad@acme.test");
    expect((await req("POST", "/me/onboarding", s.token, { teamSize: "6-10" })).status).toBe(400);
  });
});
