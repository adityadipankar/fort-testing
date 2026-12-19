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
    expect((await req("GET", `/options/${optionId}`, s.token)).status).toBe(200);

    const me = (await (await req("GET", "/auth/me", s.token)).json()) as { user: { onboarded: boolean } };
    expect(me.user.onboarded).toBe(true);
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

  it("rejects answers that aren't one of the options", async () => {
    const s = await signUp("onb-bad@acme.test");
    expect((await req("POST", "/me/onboarding", s.token, { teamSize: "6-10" })).status).toBe(400);
  });
});
