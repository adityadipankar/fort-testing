import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { openDb, seed, type DbHandle } from "@signal/db";
import { RoomDesign, markMediaUploaded, type DeviceObject } from "@signal/core";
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

async function signUp(email: string) {
  const res = await app.request("/auth/signup", {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-forwarded-for": email },
    body: JSON.stringify({ email, password: "plum kettle orbit 42", name: "Sam", client: "app" }),
  });
  return ((await res.json()) as { token: string }).token;
}

const object = (media: DeviceObject["media"]): DeviceObject =>
  ({ id: "ob_1", ref: "FP-01", name: "Display", objectType: "flat_panel_display", placement: { kind: "room" }, notes: "", media, bomQuantity: 1, ports: [] }) as DeviceObject;

describe("survey media from Rigg Survey", () => {
  it("gives a signed form per kind and file type, and links the project's files", async () => {
    const token = await signUp("media@acme.test");
    const project = (await (await req("POST", "/projects", token, { name: "Studio" })).json()) as { id: string };
    const room = (await (await req("POST", `/projects/${project.id}/rooms`, token, { id: "rm_media", name: "Lobby" })).json()) as { id: string };

    const photo = await (await req("POST", `/rooms/${room.id}/media/upload`, token, { kind: "photo", contentType: "image/jpeg" })).json();
    expect(photo.key).toMatch(new RegExp(`^survey-media/${project.id}/rm_media/.+\\.jpg$`));
    expect(photo.maxBytes).toBe(25 * 1024 * 1024);
    const video = await (await req("POST", `/rooms/${room.id}/media/upload`, token, { kind: "video", contentType: "video/quicktime" })).json();
    expect(video.key).toMatch(/\.mov$/);
    expect(video.maxBytes).toBe(500 * 1024 * 1024);
    const audio = await (await req("POST", `/rooms/${room.id}/media/upload`, token, { kind: "audio", contentType: "audio/mp4" })).json();
    expect(audio.key).toMatch(/\.m4a$/);
    // A type that doesn't match the kind is refused.
    expect((await req("POST", `/rooms/${room.id}/media/upload`, token, { kind: "photo", contentType: "video/mp4" })).status).toBe(400);
    expect((await req("POST", `/rooms/${room.id}/media/upload`, token, { kind: "photo", contentType: "text/html" })).status).toBe(400);

    // The survey names the file once it's uploaded; RiggStudio reads it by a signed link.
    let survey = RoomDesign.parse({ objects: [object([{ id: "med_1", kind: "photo", uri: "file:///phone/a.jpg", name: "Site photo", uploaded: false }])] });
    survey = markMediaUploaded(survey, "ob_1", "med_1", photo.key, "image/jpeg");
    const saved = await (await req("PUT", `/rooms/${room.id}/survey`, token, { baseVersion: 1, survey })).json();
    expect(saved.survey.objects[0].media[0]).toMatchObject({ uploaded: true, key: photo.key, contentType: "image/jpeg" });
    const link = await (await req("GET", `/rooms/${room.id}/media?key=${encodeURIComponent(photo.key)}`, token)).json();
    expect(link.url).toBe(`https://bucket.test/${photo.key}?signed`);

    // Through a flowmap of the room too (the Site panel).
    const option = (await (await req("POST", `/rooms/${room.id}/options`, token, { id: "opt_media", name: "Option A" })).json()) as { id: string };
    expect((await req("GET", `/options/${option.id}/media?key=${encodeURIComponent(photo.key)}`, token)).status).toBe(200);

    // Another project's file, a path trick or another folder is refused.
    for (const key of ["survey-media/prj_other/x/y.jpg", `survey-media/${project.id}/../prj_other/y.jpg`, `images/${project.id}/a.png`])
      expect((await req("GET", `/rooms/${room.id}/media?key=${encodeURIComponent(key)}`, token)).status).toBe(404);

    // Someone without access to the project can't upload or read.
    const other = await signUp("media-other@acme.test");
    expect((await req("POST", `/rooms/${room.id}/media/upload`, other, { kind: "photo", contentType: "image/jpeg" })).status).toBe(404);
    expect((await req("GET", `/rooms/${room.id}/media?key=${encodeURIComponent(photo.key)}`, other)).status).toBe(404);
  });

  it("says uploads aren't available when the server has no storage", async () => {
    const bare = createApp(h.db, { mailer: false });
    const token = await signUp("media-bare@acme.test");
    const project = (await (await req("POST", "/projects", token, { name: "Studio" })).json()) as { id: string };
    await req("POST", `/projects/${project.id}/rooms`, token, { id: "rm_bare", name: "Hall" });
    const res = await bare.request("/rooms/rm_bare/media/upload", {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ kind: "photo", contentType: "image/jpeg" }),
    });
    expect(res.status).toBe(503);
  });
});
