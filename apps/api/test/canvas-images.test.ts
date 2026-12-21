import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { openDb, seed, type DbHandle } from "@signal/db";
import { RoomDesign, setCanvasImages, type CanvasImage } from "@signal/core";
import { createApp } from "../src/app";
import type { MediaStore } from "../src/media";

const media: MediaStore = {
  uploadForm: async (key, contentType, maxBytes) => ({ url: "https://bucket.test/", fields: { key, "Content-Type": contentType, max: String(maxBytes) } }),
  exists: async () => true,
  readUrl: async (key) => `https://bucket.test/${key}?signed`,
  put: async () => {},
  remove: async () => undefined,
  list: async () => [],
  copy: async () => undefined,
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

const pic = (key: string): CanvasImage => ({ id: "im_1", key, name: "photo.png", widthPx: 400, heightPx: 300, x: 0, y: 0, w: 400, h: 300 });

describe("pictures on a canvas", () => {
  it("uploads under images/<project>/ with a 15 MB form, and links only pictures the saved design names", async () => {
    const email = "pictures@acme.test";
    const signup = await app.request("/auth/signup", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-forwarded-for": email },
      body: JSON.stringify({ email, password: "plum kettle orbit 42", name: "Sam", client: "app" }),
    });
    const { token } = (await signup.json()) as { token: string };
    const project = (await (await req("POST", "/projects", token, { name: "Studio" })).json()) as { id: string };
    const room = (await (await req("POST", `/projects/${project.id}/rooms`, token, { id: "rm_pics", name: "Lobby" })).json()) as { id: string; version: number };

    const form = await (await req("POST", `/rooms/${room.id}/images/upload`, token, { contentType: "image/webp" })).json();
    expect(form.key).toMatch(new RegExp(`^images/${project.id}/.+\\.webp$`));
    expect(form.maxBytes).toBe(15 * 1024 * 1024);
    expect((await req("POST", `/rooms/${room.id}/images/upload`, token, { contentType: "image/gif" })).status).toBe(400);

    // Not linked until the sketch names it.
    const link = `/rooms/${room.id}/image?key=${encodeURIComponent(form.key)}`;
    expect((await req("GET", link, token)).status).toBe(404);
    const survey = setCanvasImages(RoomDesign.parse({}), "sketch", [pic(form.key)]);
    expect((await req("PUT", `/rooms/${room.id}/survey`, token, { baseVersion: 1, survey })).status).toBe(200);
    expect((await (await req("GET", link, token)).json()).url).toBe(`https://bucket.test/${form.key}?signed`);
    // Another project's key, or a plan, is refused.
    expect((await req("GET", `/rooms/${room.id}/image?key=${encodeURIComponent("plans/x/y.png")}`, token)).status).toBe(404);

    // A flowmap: its own upload form, linked once its design names the picture.
    const option = (await (await req("POST", `/rooms/${room.id}/options`, token, { id: "opt_pics", name: "Option A" })).json()) as { id: string; version: number; design: RoomDesign };
    const mapForm = await (await req("POST", `/options/${option.id}/images/upload`, token, { contentType: "image/png" })).json();
    expect(mapForm.key).toMatch(new RegExp(`^images/${project.id}/.+\\.png$`));
    const mapLink = `/options/${option.id}/image?key=${encodeURIComponent(mapForm.key)}`;
    expect((await req("GET", mapLink, token)).status).toBe(404);
    const design = setCanvasImages(RoomDesign.parse(option.design), "map", [pic(mapForm.key)]);
    expect((await req("PUT", `/options/${option.id}/design`, token, { baseVersion: 1, design })).status).toBe(200);
    expect((await (await req("GET", mapLink, token)).json()).url).toBe(`https://bucket.test/${mapForm.key}?signed`);
  });

  it("keeps saved pictures when an older app saves the sketch without them", async () => {
    const email = "pictures-old@acme.test";
    const signup = await app.request("/auth/signup", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-forwarded-for": email },
      body: JSON.stringify({ email, password: "plum kettle orbit 42", name: "Sam", client: "app" }),
    });
    const { token } = (await signup.json()) as { token: string };
    const project = (await (await req("POST", "/projects", token, { name: "Studio" })).json()) as { id: string };
    const room = (await (await req("POST", `/projects/${project.id}/rooms`, token, { id: "rm_pics2", name: "Hall" })).json()) as { id: string; version: number };
    const withPic = setCanvasImages(RoomDesign.parse({}), "sketch", [pic(`images/${project.id}/a.png`)]);
    const saved = (await (await req("PUT", `/rooms/${room.id}/survey`, token, { baseVersion: 1, survey: withPic })).json()) as { surveyVersion: number };
    const old = RoomDesign.parse({});
    delete (old.sketch as { images?: unknown }).images;
    const after = (await (await req("PUT", `/rooms/${room.id}/survey`, token, { baseVersion: saved.surveyVersion, survey: old })).json()) as { survey: RoomDesign };
    expect(after.survey.sketch.images?.map((i) => i.key)).toEqual([`images/${project.id}/a.png`]);
  });
});
