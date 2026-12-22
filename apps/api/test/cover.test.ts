import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { openDb, seed, type DbHandle } from "@signal/db";
import { createApp } from "../src/app";
import type { MediaStore } from "../src/media";

/** In-memory storage: a key "exists" once the test marks it uploaded. */
const stored = new Set<string>();
const removed: string[] = [];
const media: MediaStore = {
  uploadForm: async (key, contentType, maxBytes) => ({ url: "https://bucket.test/", fields: { key, "Content-Type": contentType, max: String(maxBytes) } }),
  exists: async (key) => stored.has(key),
  readUrl: async (key) => `https://bucket.test/${key}?signed`,
  put: async (key, body) => void (stored.add(key), puts.set(key, new TextDecoder().decode(body))),
  remove: async (key) => void (stored.delete(key), removed.push(key)),
  list: async () => [],
  copy: async () => undefined,
};
const puts = new Map<string, string>();

let h: DbHandle;
let app: ReturnType<typeof createApp>;
beforeAll(async () => {
  h = await openDb();
  await seed(h.db);
  app = createApp(h.db, { media, mailer: false });
});
afterAll(() => h.close());

const req = (method: string, path: string, token: string, body?: unknown) =>
  app.request(path, {
    method,
    headers: { Authorization: `Bearer ${token}`, ...(body === undefined ? {} : { "Content-Type": "application/json" }) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

async function teamWithProject(email: string) {
  const res = await app.request("/auth/signup", {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-forwarded-for": email },
    body: JSON.stringify({ email, password: "plum kettle orbit 42", name: "Sam", client: "app" }),
  });
  const { token } = (await res.json()) as { token: string };
  const p = (await (await req("POST", "/projects", token, { name: "Studio" })).json()) as { id: string };
  return { token, id: p.id };
}

describe("project cover images", () => {
  it("uploads with a signed form, then shows a signed link to the image", async () => {
    const { token, id } = await teamWithProject("cover@acme.test");
    expect((await (await app.request("/auth/providers")).json()).uploads).toBe(true);
    const form = await (await req("POST", `/projects/${id}/cover/upload`, token, { contentType: "image/png" })).json();
    expect(form.key).toMatch(new RegExp(`^covers/${id}/.+\\.png$`));
    expect(form.fields["Content-Type"]).toBe("image/png");

    // Saving before the upload finished is refused.
    expect((await req("PUT", `/projects/${id}/cover`, token, { key: form.key })).status).toBe(400);
    stored.add(form.key);
    const saved = await (await req("PUT", `/projects/${id}/cover`, token, { key: form.key })).json();
    expect(saved.coverImageUrl).toBe(`https://bucket.test/${form.key}?signed`);
    const [listed] = await (await req("GET", "/projects", token)).json();
    expect(listed.coverImageUrl).toBe(saved.coverImageUrl);

    // Back to the map snapshot: the image is cleared and deleted.
    const cleared = await (await req("PUT", `/projects/${id}/cover`, token, { key: null })).json();
    expect(cleared.coverImageUrl).toBeNull();
    expect(removed).toContain(form.key);
  });

  it("rejects other file types and keys from another project", async () => {
    const { token, id } = await teamWithProject("cover2@acme.test");
    expect((await req("POST", `/projects/${id}/cover/upload`, token, { contentType: "image/svg+xml" })).status).toBe(400);
    stored.add("covers/prj_other/x.png");
    expect((await req("PUT", `/projects/${id}/cover`, token, { key: "covers/prj_other/x.png" })).status).toBe(400);
  });

  it("keeps other teams out", async () => {
    const a = await teamWithProject("cover3@acme.test");
    const b = await teamWithProject("cover4@acme.test");
    expect((await req("POST", `/projects/${a.id}/cover/upload`, b.token, { contentType: "image/png" })).status).toBe(404);
  });
});

describe("floor plans under a sketch", () => {
  it("uploads a plan for a room and signs a link only to the plan its sketch names", async () => {
    const { token, id } = await teamWithProject("plan@acme.test");
    const room = (await (await req("POST", `/projects/${id}/rooms`, token, { name: "Boardroom" })).json()) as { id: string; surveyVersion: number; survey: Record<string, unknown> };
    expect((await req("GET", `/rooms/${room.id}/plan`, token)).status).toBe(404);
    const form = await (await req("POST", `/rooms/${room.id}/plan/upload`, token, { contentType: "image/jpeg" })).json();
    expect(form.key).toMatch(new RegExp(`^plans/${id}/.+\\.jpg$`));
    expect(form.maxBytes).toBe(15 * 1024 * 1024);
    const background = { key: form.key, name: "L4.pdf", page: 1, widthPx: 2000, heightPx: 1000, origin: { x: 0, y: 0 }, mmPerPx: 10 };
    const survey = { ...room.survey, sketch: { shapes: [], fixtures: [], annotations: [], background } };
    const saved = await req("PUT", `/rooms/${room.id}/survey`, token, { baseVersion: room.surveyVersion, survey });
    expect(saved.status).toBe(200);
    expect((await (await req("GET", `/rooms/${room.id}`, token)).json()).survey.sketch.background).toMatchObject({ key: form.key, locked: true, scaled: false });
    expect(await (await req("GET", `/rooms/${room.id}/plan`, token)).json()).toEqual({ url: `https://bucket.test/${form.key}?signed` });

    // An older app build saves without the plan: it stays. Removing it on purpose (null) clears it.
    const v = (await (await req("GET", `/rooms/${room.id}`, token)).json()) as { surveyVersion: number };
    const old = { ...room.survey, sketch: { shapes: [], fixtures: [], annotations: [] } };
    const afterOld = await (await req("PUT", `/rooms/${room.id}/survey`, token, { baseVersion: v.surveyVersion, survey: old })).json();
    expect(afterOld.survey.sketch.background).toMatchObject({ key: form.key });
    const cleared = { ...room.survey, sketch: { shapes: [], fixtures: [], annotations: [], background: null } };
    const afterClear = await (await req("PUT", `/rooms/${room.id}/survey`, token, { baseVersion: afterOld.surveyVersion, survey: cleared })).json();
    expect(afterClear.survey.sketch.background).toBeNull();
    // Put it back for the access checks below.
    await req("PUT", `/rooms/${room.id}/survey`, token, { baseVersion: afterClear.surveyVersion, survey });

    const other = await teamWithProject("plan2@acme.test");
    expect((await req("GET", `/rooms/${room.id}/plan`, other.token)).status).toBe(404);
    expect((await req("POST", `/rooms/${room.id}/plan/upload`, other.token, { contentType: "image/png" })).status).toBe(404);
  });
});

describe("caching", () => {
  it("tells browsers and CDNs not to keep any answer", async () => {
    const { token } = await teamWithProject("cache@acme.test");
    for (const res of [await req("GET", "/projects", token), await app.request("/projects"), await app.request("/auth/providers")])
      expect(res.headers.get("Cache-Control")).toBe("private, no-store");
  });
});

describe("team logo", () => {
  it("lets owners and admins upload and remove it, not members, and puts it on proposals", async () => {
    const { token: owner, id: projectId } = await teamWithProject("logo-owner@acme.test");
    const { code } = await (await req("POST", "/team/invites", owner, { role: "member" })).json();
    const joined = await app.request("/auth/signup", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-forwarded-for": "logo-member" },
      body: JSON.stringify({ email: "logo-member@acme.test", password: "plum kettle orbit 42", name: "Mo", client: "app", inviteCode: code }),
    });
    const member = ((await joined.json()) as { token: string }).token;

    expect((await req("POST", "/team/logo/upload", member, { contentType: "image/png" })).status).toBe(403);
    expect((await req("PUT", "/team/logo", member, { key: null })).status).toBe(403);
    // Nor the company details, or the header and footer new proposals start with.
    expect((await req("PATCH", "/team/invoicing", member, { company: { address: "Elsewhere" } })).status).toBe(403);
    expect((await req("PATCH", "/team/settings", member, { proposalHeader: null })).status).toBe(403);
    expect((await req("POST", "/team/logo/upload", owner, { contentType: "image/svg+xml" })).status).toBe(400);

    const form = await (await req("POST", "/team/logo/upload", owner, { contentType: "image/png" })).json();
    expect(form.key).toMatch(/^teams\/[^/]+\/logo-.+\.png$/);
    expect((await req("PUT", "/team/logo", owner, { key: form.key })).status).toBe(400); // not uploaded yet
    expect((await req("PUT", "/team/logo", owner, { key: "teams/someone-else/logo-x.png" })).status).toBe(400);
    stored.add(form.key);
    const saved = await (await req("PUT", "/team/logo", owner, { key: form.key })).json();
    expect(saved.logoUrl).toBe(`https://bucket.test/${form.key}?signed`);
    expect((await (await req("GET", "/team", member)).json()).logoUrl).toBe(saved.logoUrl);

    // A proposal of the team carries it, for the acceptance page.
    const prop = await (await req("POST", `/projects/${projectId}/proposals`, owner, {})).json();
    expect(prop.logoUrl).toBe(saved.logoUrl);
    // So does the page a client opens from the proposal's link.
    const { link } = await (await req("POST", `/proposals/${prop.id}/client-link`, owner)).json();
    const page = await (await app.request(`/p/${link.token}`)).json();
    expect(page.html).toContain(`<img class="abs logo" src="https://bucket.test/${form.key}?signed"`);

    // An SVG goes through the API and only its cleaned drawing is stored.
    expect((await req("POST", "/team/logo/svg", member, { svg: "<svg/>" })).status).toBe(403);
    expect((await req("POST", "/team/logo/svg", owner, { svg: "<html/>" })).status).toBe(400);
    const svgSaved = await (
      await req("POST", "/team/logo/svg", owner, { svg: '<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"><script>alert(1)</script><rect width="4" height="4"/></svg>' })
    ).json();
    const svgKey = [...puts.keys()].find((k) => k.endsWith(".svg"))!;
    expect(svgKey).toMatch(/^teams\/[^/]+\/logo-.+\.svg$/);
    expect(svgSaved.logoUrl).toBe(`https://bucket.test/${svgKey}?signed`);
    expect(puts.get(svgKey)).toContain("<rect");
    expect(puts.get(svgKey)).not.toMatch(/script|onload/);
    expect(removed).toContain(form.key);

    const cleared = await (await req("PUT", "/team/logo", owner, { key: null })).json();
    expect(cleared.logoUrl).toBeNull();
    expect(removed).toContain(form.key);
  });
});
