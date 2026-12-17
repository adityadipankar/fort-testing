import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { AddressInfo } from "node:net";
import { serve, type ServerType } from "@hono/node-server";
import { openDb, seed, type DbHandle } from "@signal/db";
import { createApp } from "@signal/api/src/app";
import { createApi } from "../src/lib/api";
import { createStore, type KeyValue } from "../src/lib/store";
import { placeObject } from "../src/lib/surveyOps";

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
beforeAll(async () => {
  h = await openDb();
  await seed(h.db);
  server = serve({ fetch: createApp(h.db).fetch, port: 0 });
  await new Promise((r) => setTimeout(r, 50));
  url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(async () => {
  server.close();
  await h.close();
});

let n = 0;
const newId = () => `test_${Date.now()}_${++n}`;

describe("store sync", () => {
  it("pulls projects, rooms, options and the catalog", async () => {
    const store = createStore(memoryKv(), { apiUrl: url, userName: "Asha" });
    await store.load();
    await store.sync();
    const s = store.getState();
    expect(s.sync.state).toBe("idle");
    expect(s.projects[0]!.name).toBe("Frankfurt HQ Refit");
    expect(s.rooms["rm_cr402"]!.survey.areas.length).toBe(4);
    expect(s.options["opt_cr402_a"]!.option.design.connections.length).toBeGreaterThan(0);
    expect(s.catalog.length).toBeGreaterThan(5);
  });

  it("works offline, then pushes a new room and its survey", async () => {
    const kv = memoryKv();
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

    // Reload from storage (app restart), point at the server, sync.
    const again = createStore(kv, { apiUrl: url, userName: "Asha" });
    await again.load();
    await again.updateSettings({ apiUrl: url });
    await again.sync();
    expect(again.getState().sync.state).toBe("idle");
    expect(again.pendingCount()).toBe(0);
    const server = await createApi(url).room(roomId);
    expect(server.survey.objects[0]!.ref).toBe("FP-01");
    expect(server.surveyStatus).toBe("submitted");
  });

  it("merges when someone else saved the survey first", async () => {
    const store = createStore(memoryKv(), { apiUrl: url, userName: "Asha" });
    await store.load();
    await store.sync();
    const local = store.getState().rooms["rm_training_a"]!;

    // Someone else adds an area on the server.
    const remote = await createApi(url).room("rm_training_a");
    await createApi(url).saveSurvey("rm_training_a", remote.surveyVersion, {
      ...remote.survey,
      areas: [...remote.survey.areas, { id: "remote_a", name: "Remote Wall", kind: "wall", notes: "" }],
    });

    store.updateSurvey("rm_training_a", {
      ...local.survey,
      areas: [...local.survey.areas, { id: "local_a", name: "Local Wall", kind: "wall", notes: "" }],
    });
    await store.sync();
    expect(store.getState().sync.state).toBe("idle");
    const merged = await createApi(url).room("rm_training_a");
    expect(merged.survey.areas.map((a) => a.id).sort()).toEqual(["local_a", "remote_a"]);
  });
});
