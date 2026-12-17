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
  remove: async (key) => void (stored.delete(key), removed.push(key)),
};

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

describe("caching", () => {
  it("tells browsers and CDNs not to keep any answer", async () => {
    const { token } = await teamWithProject("cache@acme.test");
    for (const res of [await req("GET", "/projects", token), await app.request("/projects"), await app.request("/auth/providers")])
      expect(res.headers.get("Cache-Control")).toBe("private, no-store");
  });
});
