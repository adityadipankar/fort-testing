import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { AddressInfo } from "node:net";
import { serve, type ServerType } from "@hono/node-server";
import { DEMO_PROJECT_ID, openDb, seed, setProjectTeam, type DbHandle } from "@signal/db";
import { createApp } from "@signal/api/src/app";
import { createApi } from "../src/lib/api";
import { createStore, type KeyValue } from "../src/lib/store";
import { placeObject } from "../src/lib/surveyOps";
import type { Session } from "../src/lib/types";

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
let token: string;
let session: Session;
let remoteApi: ReturnType<typeof createApi>;

/** A device that is already signed in. */
function signedInKv() {
  const kv = memoryKv();
  kv.data.set("token", token);
  kv.data.set("session", JSON.stringify(session));
  return kv;
}
let server: ServerType;
let url: string;
beforeAll(async () => {
  h = await openDb();
  await seed(h.db);
  server = serve({ fetch: createApp(h.db, { sampleProject: false }).fetch, port: 0 });
  await new Promise((r) => setTimeout(r, 50));
  url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const out = await createApi(url, { wantsToken: true }).signUp({ name: "Asha", email: "asha@example.com", password: "copper meadow brick 9", teamName: "Fort AV" });
  token = out.token!;
  session = out.session;
  await setProjectTeam(h.db, DEMO_PROJECT_ID, session.team.id);
  remoteApi = createApi(url, { token: () => token });
});
afterAll(async () => {
  server.close();
  await h.close();
});

let n = 0;
const newId = () => `test_${Date.now()}_${++n}`;

describe("store sync", () => {
  it("pulls projects, rooms, options and the catalog", async () => {
    const store = createStore(signedInKv(), { apiUrl: url, userName: "Asha" });
    await store.load();
    await store.sync();
    const s = store.getState();
    expect(s.sync.state).toBe("idle");
    expect(s.projects[0]!.name).toBe("Frankfurt HQ Refit");
    expect(s.rooms["rm_cr402"]!.survey.areas.length).toBe(4);
    expect(s.options["opt_cr402_a"]!.option.design.connections.length).toBeGreaterThan(0);
    expect(s.catalog.length).toBeGreaterThan(5);
  });

  it.each(["Could not connect to the server.", "The operation was aborted."])("reads Expo's own fetch error as offline, not a failed sync: %s", async (reason) => {
    // What expo/fetch throws on a phone: a plain Error, not the TypeError browsers and Node throw.
    class FetchError extends Error {}
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockRejectedValue(new FetchError(`fetch failed: ${reason}`));
    try {
      const store = createStore(signedInKv(), { apiUrl: url, userName: "Asha" });
      await store.load();
      await store.sync();
      expect(store.getState().sync.state).toBe("offline");
      expect(store.getState().sync.failures).toBe(1);
    } finally {
      fetchSpy.mockRestore();
    }
  });

  it("works offline, then pushes a new room and its survey", async () => {
    const kv = signedInKv();
    const store = createStore(kv, { apiUrl: "http://127.0.0.1:1", userName: "Asha" });
    await store.load();
    const roomId = newId();
    const room = store.createRoom("prj_frankfurt_hq", roomId, "Lobby", "LB-01");
    const survey = {
      ...room.survey,
      sketch: { ...room.survey.sketch, shapes: [{ id: "s1", kind: "rectangle" as const, closed: false, edgeLengthsMm: {}, points: [{ x: 0, y: 0 }, { x: 3000, y: 2000 }] }] },
      areas: [{ id: "a1", name: "Lobby Wall", kind: "wall" as const, shapeId: "s1", notes: "" }],
    };
    const placed = placeObject(survey, "flat_panel_display", { x: 100, y: 100 }, newId);
    if ("error" in placed) throw new Error(placed.error);
    store.updateSurvey(roomId, placed.design);
    store.submitSurvey(roomId);
    await store.sync();
    expect(store.getState().sync.state).toBe("offline");
    expect(store.pendingCount()).toBe(1);
    // Failures are counted so the app only asks for attention once syncing keeps failing.
    expect(store.getState().sync.failures).toBe(1);
    await store.sync();
    expect(store.getState().sync.failures).toBe(2);

    // Reload from storage (app restart), point at the server, sync.
    const again = createStore(kv, { apiUrl: url, userName: "Asha" });
    await again.load();
    await again.updateSettings({ apiUrl: url });
    await again.sync();
    expect(again.getState().sync.state).toBe("idle");
    expect(again.getState().sync.failures).toBe(0);
    expect(again.pendingCount()).toBe(0);
    const server = await remoteApi.room(roomId);
    expect(server.survey.objects[0]!.ref).toBe("FP-01");
    expect(server.surveyStatus).toBe("submitted");
  });

  it("renames a room on the phone and sends the name on sync", async () => {
    const store = createStore(signedInKv(), { apiUrl: url, userName: "Asha" });
    await store.load();
    await store.sync();
    store.renameRoom("rm_cr402", "Board Room 4.02");
    expect(store.getState().rooms["rm_cr402"]!.meta.name).toBe("Board Room 4.02");
    expect(store.pendingCount()).toBe(1);
    await store.sync();
    expect(store.pendingCount()).toBe(0);
    expect((await remoteApi.room("rm_cr402")).name).toBe("Board Room 4.02");
    expect(store.getState().rooms["rm_cr402"]!.meta.name).toBe("Board Room 4.02");
  });

  it("merges when someone else saved the survey first", async () => {
    const store = createStore(signedInKv(), { apiUrl: url, userName: "Asha" });
    await store.load();
    await store.sync();
    const local = store.getState().rooms["rm_training_a"]!;

    // Someone else adds an area on the server.
    const remote = await remoteApi.room("rm_training_a");
    await remoteApi.saveSurvey("rm_training_a", remote.surveyVersion, {
      ...remote.survey,
      areas: [...remote.survey.areas, { id: "remote_a", name: "Remote Wall", kind: "wall", notes: "" }],
    });

    store.updateSurvey("rm_training_a", {
      ...local.survey,
      areas: [...local.survey.areas, { id: "local_a", name: "Local Wall", kind: "wall", notes: "" }],
    });
    await store.sync();
    expect(store.getState().sync.state).toBe("idle");
    const merged = await remoteApi.room("rm_training_a");
    expect(merged.survey.areas.map((a) => a.id).sort()).toEqual(["local_a", "remote_a"]);
  });

  it("keeps an edit made while a save is on its way", async () => {
    const id = "rm_training_a";
    const note = (nid: string) => ({ id: nid, name: nid, kind: "wall" as const, notes: "" });
    let during = () => {};
    const store = createStore(signedInKv(), { apiUrl: url, userName: "Asha" }, (u, o) => {
      const client = createApi(u, o);
      return {
        ...client,
        saveSurvey: async (...args: Parameters<typeof client.saveSurvey>) => {
          const saved = await client.saveSurvey(...args);
          during();
          during = () => {};
          return saved;
        },
      };
    });
    await store.load();
    await store.sync();
    const survey = () => store.getState().rooms[id]!.survey;
    // A teammate's area makes the save a merge too.
    const remote = await remoteApi.room(id);
    await remoteApi.saveSurvey(id, remote.surveyVersion, { ...remote.survey, areas: [...remote.survey.areas, note("theirs_2")] });
    store.updateSurvey(id, { ...survey(), areas: [...survey().areas, note("sent"), note("sent_then_deleted")] });
    during = () => store.updateSurvey(id, { ...survey(), areas: [...survey().areas.filter((a) => a.id !== "sent_then_deleted"), note("late")] });
    await store.sync();

    const ids = () => survey().areas.map((a) => a.id);
    expect(ids()).toEqual(expect.arrayContaining(["theirs_2", "sent", "late"]));
    expect(ids()).not.toContain("sent_then_deleted");
    expect(store.getState().rooms[id]!.dirty).toBe(true);
    await store.sync();
    expect(store.getState().rooms[id]!.dirty).toBe(false);
    expect((await remoteApi.room(id)).survey.areas.map((a) => a.id).sort()).toEqual(ids().sort());
  });
});

describe("store login", () => {
  it("does not sync while signed out", async () => {
    const store = createStore(memoryKv(), { apiUrl: url, userName: "" });
    await store.load();
    expect(store.getState().auth).toBeNull();
    await store.sync();
    expect(store.getState().projects).toEqual([]);
  });

  it("opens signed out, with local work kept, when the keychain can't be read", async () => {
    const kv = signedInKv();
    const before = createStore(kv, { apiUrl: "http://127.0.0.1:1", userName: "Asha" });
    await before.load();
    const roomId = newId();
    before.createRoom("prj_frankfurt_hq", roomId, "Lobby", "LB-01");
    const store = createStore(kv, { apiUrl: url, userName: "" }, undefined, { ...kv, getItem: () => Promise.reject(new Error("keychain")) });
    await store.load();
    expect(store.getState().loaded).toBe(true);
    expect(store.getState().auth).toBeNull();
    expect(store.getState().rooms[roomId]?.meta.name).toBe("Lobby");
  });

  it("logs in, keeps the session on the device, and logs out clearing data", async () => {
    const kv = memoryKv();
    const store = createStore(kv, { apiUrl: url, userName: "" });
    await store.load();
    await expect(store.logIn("asha@example.com", "wrong-password")).rejects.toThrow();
    await store.logIn("asha@example.com", "copper meadow brick 9");
    expect(store.getState().auth?.session.team.name).toBe("Fort AV");
    await store.sync();
    expect(store.getState().projects.length).toBeGreaterThan(0);

    const restarted = createStore(kv, { apiUrl: url, userName: "" });
    await restarted.load();
    expect(restarted.getState().auth?.session.user.email).toBe("asha@example.com");
    expect(restarted.getState().projects.length).toBeGreaterThan(0);

    await restarted.logOut();
    expect(restarted.getState().auth).toBeNull();
    expect(restarted.getState().projects).toEqual([]);
    expect(kv.data.has("token")).toBe(false);
    expect([...kv.data.keys()].some((k) => k.startsWith("room:"))).toBe(false);
  });

  it("signs out when the server rejects the token", async () => {
    const kv = memoryKv();
    kv.data.set("token", "not-a-real-token");
    kv.data.set("session", JSON.stringify(session));
    const store = createStore(kv, { apiUrl: url, userName: "" });
    await store.load();
    await store.sync();
    expect(store.getState().auth).toBeNull();
  });
});

describe("store dashboard (Surveys tab)", () => {
  it("keeps opens and stars, lists sketches to continue, and caches them offline", async () => {
    const kv = signedInKv();
    const store = createStore(kv, { apiUrl: url, userName: "Asha" });
    await store.load();
    await store.sync();
    expect(store.getState().shared).toEqual([]);

    store.opened("survey", "rm_cr402");
    expect(store.getState().files.recent[0]).toMatchObject({ kind: "survey", id: "rm_cr402", projectName: "Frankfurt HQ Refit" });
    expect(store.continueList().map((r) => r.meta.id)).toEqual(["rm_cr402"]);

    await store.star("survey", "rm_cr402", true);
    expect(store.getState().files.favorites.map((f) => f.id)).toEqual(["rm_cr402"]);
    // The server agrees after a sync.
    await new Promise((r) => setTimeout(r, 50));
    await store.sync();
    expect(store.getState().files.favorites.map((f) => f.id)).toEqual(["rm_cr402"]);
    expect(store.getState().files.recent.some((f) => f.id === "rm_cr402")).toBe(true);

    // A new room with unsynced changes comes first in Continue.
    const offline = createStore(kv, { apiUrl: "http://127.0.0.1:1", userName: "Asha" });
    await offline.load();
    expect(offline.getState().files.favorites.map((f) => f.id)).toEqual(["rm_cr402"]);
    const roomId = newId();
    offline.createRoom("prj_frankfurt_hq", roomId, "Lobby");
    expect(offline.continueList().map((r) => r.meta.id)).toEqual([roomId, "rm_cr402"]);
    await expect(offline.star("survey", roomId, true)).rejects.toThrow();
    expect(offline.getState().files.favorites.map((f) => f.id)).toEqual(["rm_cr402"]);
  });

  it("keeps a new sketch in Continue once it has synced", async () => {
    const kv = signedInKv();
    const store = createStore(kv, { apiUrl: url, userName: "Asha" });
    await store.load();
    await store.sync();
    // The sketch opens before the server has its room, as on a slow connection or while another sync runs.
    const roomId = newId();
    store.createRoom("prj_frankfurt_hq", roomId, "Scanned room");
    store.opened("survey", roomId);
    await new Promise((r) => setTimeout(r, 50));
    await store.sync();
    expect(store.getState().rooms[roomId]).toMatchObject({ dirty: false, pendingCreate: false });
    expect(store.continueList()[0]!.meta.id).toBe(roomId);
    // The server has it too, so it is still there on another device and after a restart.
    expect((await remoteApi.myFiles()).recent[0]!.id).toBe(roomId);
    await store.sync();
    expect(store.continueList()[0]!.meta.id).toBe(roomId);
  });

  it("sends a sketch opened offline on the next sync", async () => {
    const kv = signedInKv();
    const offline = createStore(kv, { apiUrl: "http://127.0.0.1:1", userName: "Asha" });
    await offline.load();
    const roomId = newId();
    offline.createRoom("prj_frankfurt_hq", roomId, "Basement");
    offline.opened("survey", roomId);
    await offline.sync();
    expect(offline.getState().sync.state).toBe("offline");

    const online = createStore(kv, { apiUrl: url, userName: "Asha" });
    await online.load();
    await online.updateSettings({ apiUrl: url });
    await online.sync();
    expect(online.getState().sync.state).toBe("idle");
    expect(online.continueList()[0]!.meta.id).toBe(roomId);
  });

  it("drops an open the server won't have, and still syncs", async () => {
    const store = createStore(signedInKv(), { apiUrl: url, userName: "Asha" });
    await store.load();
    store.opened("survey", "rm_not_there");
    await store.sync();
    expect(store.getState().sync.state).toBe("idle");
    expect(store.getState().files.recent.some((f) => f.id === "rm_not_there")).toBe(false);
  });
});
