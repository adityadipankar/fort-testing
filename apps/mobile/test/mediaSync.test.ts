import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { AddressInfo } from "node:net";
import { serve, type ServerType } from "@hono/node-server";
import { openDb, seed, type DbHandle } from "@signal/db";
import { createApp } from "@signal/api/src/app";
import type { MediaStore } from "@signal/api/src/media";
import type { MediaRef } from "@signal/core";
import { createApi } from "../src/lib/api";
import { createStore, type KeyValue, type MediaFiles } from "../src/lib/store";
import { placeObject } from "../src/lib/surveyOps";
import type { Session } from "../src/lib/types";

const bucket: MediaStore = {
  uploadForm: async (key, contentType) => ({ url: "https://bucket.test/", fields: { key, "Content-Type": contentType } }),
  exists: async () => true,
  readUrl: async (key) => `https://bucket.test/${key}?signed`,
  put: async () => {},
  remove: async () => undefined,
  list: async () => [],
  copy: async () => undefined,
};

function memoryKv(): KeyValue & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem: async (k) => data.get(k) ?? null,
    setItem: async (k, v) => void data.set(k, v),
    removeItem: async (k) => void data.delete(k),
    getAllKeys: async () => [...data.keys()],
  };
}

let h: DbHandle;
let server: ServerType;
let url: string;
let token: string;
let session: Session;
let projectId: string;
beforeAll(async () => {
  h = await openDb();
  await seed(h.db);
  server = serve({ fetch: createApp(h.db, { sampleProject: false, media: bucket, mailer: false }).fetch, port: 0 });
  await new Promise((r) => setTimeout(r, 50));
  url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const out = await createApi(url, { wantsToken: true }).signUp({ name: "Asha", email: "asha-media@example.com", password: "copper meadow brick 9", teamName: "Fort AV" });
  token = out.token!;
  session = out.session;
  projectId = (await createApi(url, { token: () => token }).createProject({ name: "Media" })).id;
});
afterAll(async () => {
  server.close();
  await h.close();
});

let n = 0;
const newId = () => `mt_${Date.now()}_${++n}`;
const signedInKv = () => {
  const kv = memoryKv();
  kv.data.set("token", token);
  kv.data.set("session", JSON.stringify(session));
  return kv;
};
const media = (id: string, kind: MediaRef["kind"], uri: string): MediaRef => ({ id, kind, uri, name: id, uploaded: false });

describe("survey media upload on sync", () => {
  it("uploads files taken on this phone, keeps edits made meanwhile, and leaves failures pending", async () => {
    const sent: { key: string; uri: string; contentType: string }[] = [];
    let failVideo = true;
    let store: ReturnType<typeof createStore>;
    const files: MediaFiles = {
      has: (uri) => uri.startsWith("file:///phone/"),
      async upload(form, file) {
        if (file.contentType.startsWith("video/") && failVideo) throw new Error("connection dropped");
        sent.push({ key: form.fields.key!, uri: file.uri, contentType: file.contentType });
        // The surveyor keeps working while a file uploads.
        const r = store.getState().rooms[roomId]!;
        if (!r.survey.areas.some((a) => a.id === "during"))
          store.updateSurvey(roomId, { ...r.survey, areas: [...r.survey.areas, { id: "during", name: "Added while uploading", kind: "wall", notes: "" }] });
      },
    };
    store = createStore(signedInKv(), { apiUrl: url, userName: "Asha" }, undefined, undefined, false, files);
    await store.load();
    const roomId = newId();
    const room = store.createRoom(projectId, roomId, "Board room");
    const placed = placeObject(room.survey, "flat_panel_display", { x: 100, y: 100 }, newId);
    if ("error" in placed) throw new Error(placed.error);
    const obj = placed.design.objects[0]!;
    obj.media = [
      media("p1", "photo", "file:///phone/media/a.JPG"),
      { ...media("a1", "audio", "file:///phone/media/note.m4a"), contentType: "audio/mp4" },
      media("v1", "video", "file:///phone/media/clip.mov"),
      media("x1", "photo", "file:///other-phone/b.jpg"),
    ];
    store.updateSurvey(roomId, placed.design);
    expect(store.pendingCount()).toBe(1);

    await store.sync();
    expect(store.getState().sync.state).toBe("idle");
    expect(sent.map((s) => s.contentType)).toEqual(["image/jpeg", "audio/mp4"]);
    expect(store.getState().sync.message).toMatch(/didn't upload \(connection dropped\)/);
    expect(sent[0]!.key).toMatch(new RegExp(`^survey-media/${projectId}/${roomId}/.+\\.jpg$`));

    const remote = await createApi(url, { token: () => token }).room(roomId);
    const byId = Object.fromEntries(remote.survey.objects[0]!.media.map((m) => [m.id, m]));
    expect(byId.p1).toMatchObject({ uploaded: true, key: sent[0]!.key, contentType: "image/jpeg", uri: "file:///phone/media/a.JPG" });
    expect(byId.a1).toMatchObject({ uploaded: true, key: sent[1]!.key });
    expect(byId.v1).toMatchObject({ uploaded: false });
    expect(byId.v1!.key).toBeUndefined();
    expect(byId.x1).toMatchObject({ uploaded: false }); // not on this phone: left alone
    expect(remote.survey.areas.map((a) => a.id)).toContain("during");
    // The video is still to upload.
    expect(store.pendingCount()).toBe(1);

    // Next sync it goes through, and nothing else is sent again.
    failVideo = false;
    await store.sync();
    expect(sent.map((s) => s.contentType)).toEqual(["image/jpeg", "audio/mp4", "video/quicktime"]);
    expect(store.pendingCount()).toBe(0);
    const after = await createApi(url, { token: () => token }).room(roomId);
    expect(after.survey.objects[0]!.media.find((m) => m.id === "v1")).toMatchObject({ uploaded: true, contentType: "video/quicktime" });
    const link = await createApi(url, { token: () => token }).surveyMediaUrl("rooms", roomId, sent[2]!.key);
    expect(link.url).toContain(sent[2]!.key);
  });
});
