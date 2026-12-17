import { RoomDesign, emptyDesign, type Product, type SurveyStatus } from "@signal/core";
import { ApiError, createApi, type Api } from "./api";
import { mergeDesigns } from "./merge";
import type { Option, Project, ProjectTree, Room, RoomMeta, RoomSummary } from "./types";

/**
 * Offline-first local store. Everything the app shows comes from here; the
 * server is reached only by `sync()`. Edits are saved locally at once and
 * marked dirty, then pushed with optimistic locking. On a version conflict
 * the server copy is fetched and three-way merged with the local edits.
 */

export interface KeyValue {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
  getAllKeys(): Promise<readonly string[]>;
}

export interface Settings {
  apiUrl: string;
  userName: string;
}

export interface LocalRoom {
  meta: RoomMeta;
  survey: RoomDesign;
  /** The survey as last agreed with the server (null if never synced). */
  base: RoomDesign | null;
  dirty: boolean;
  pendingCreate: boolean;
  pendingStatus: SurveyStatus | null;
}

export interface LocalOption {
  option: Option;
  base: RoomDesign;
  dirty: boolean;
}

export type SyncState = "idle" | "syncing" | "offline" | "error";

export interface State {
  loaded: boolean;
  settings: Settings;
  projects: Project[];
  trees: Record<string, ProjectTree>;
  rooms: Record<string, LocalRoom>;
  options: Record<string, LocalOption>;
  catalog: Product[];
  sync: { state: SyncState; message: string; lastSyncedAt: string | null };
}

const K = {
  settings: "settings",
  projects: "projects",
  catalog: "catalog",
  tree: (id: string) => `tree:${id}`,
  room: (id: string) => `room:${id}`,
  option: (id: string) => `option:${id}`,
};

export function createStore(kv: KeyValue, defaults: Settings, apiFactory: (url: string) => Api = createApi) {
  let state: State = {
    loaded: false,
    settings: defaults,
    projects: [],
    trees: {},
    rooms: {},
    options: {},
    catalog: [],
    sync: { state: "idle", message: "", lastSyncedAt: null },
  };
  const listeners = new Set<() => void>();
  const set = (patch: Partial<State>) => {
    state = { ...state, ...patch };
    listeners.forEach((l) => l());
  };
  const save = (key: string, value: unknown) => kv.setItem(key, JSON.stringify(value));
  const api = () => apiFactory(state.settings.apiUrl);

  async function load() {
    const keys = await kv.getAllKeys();
    const read = async <T>(key: string): Promise<T | null> => {
      const raw = await kv.getItem(key);
      return raw ? (JSON.parse(raw) as T) : null;
    };
    const trees: Record<string, ProjectTree> = {};
    const rooms: Record<string, LocalRoom> = {};
    const options: Record<string, LocalOption> = {};
    for (const key of keys) {
      if (key.startsWith("tree:")) trees[key.slice(5)] = (await read<ProjectTree>(key))!;
      if (key.startsWith("room:")) rooms[key.slice(5)] = (await read<LocalRoom>(key))!;
      if (key.startsWith("option:")) options[key.slice(7)] = (await read<LocalOption>(key))!;
    }
    set({
      loaded: true,
      settings: { ...defaults, ...(await read<Settings>(K.settings)) },
      projects: (await read<Project[]>(K.projects)) ?? [],
      catalog: (await read<Product[]>(K.catalog)) ?? [],
      trees,
      rooms,
      options,
    });
  }

  function putRoom(r: LocalRoom) {
    set({ rooms: { ...state.rooms, [r.meta.id]: r } });
    void save(K.room(r.meta.id), r);
  }

  function putOption(o: LocalOption) {
    set({ options: { ...state.options, [o.option.id]: o } });
    void save(K.option(o.option.id), o);
  }

  /** Rooms of a project: server tree plus rooms created on this device. */
  function roomsOf(projectId: string): RoomSummary[] {
    const fromTree = state.trees[projectId]?.rooms ?? [];
    const known = new Set(fromTree.map((r) => r.id));
    const local = Object.values(state.rooms)
      .filter((r) => r.meta.projectId === projectId && !known.has(r.meta.id))
      .map((r) => ({ ...r.meta, areaCount: r.survey.areas.length, objectCount: r.survey.objects.length, options: [] }));
    return [...fromTree, ...local].map((summary) => {
      const lr = state.rooms[summary.id];
      return lr
        ? { ...summary, areaCount: lr.survey.areas.length, objectCount: lr.survey.objects.length, surveyStatus: lr.pendingStatus ?? lr.meta.surveyStatus }
        : summary;
    });
  }

  function pendingCount(): number {
    return (
      Object.values(state.rooms).filter((r) => r.dirty || r.pendingCreate || r.pendingStatus).length +
      Object.values(state.options).filter((o) => o.dirty).length
    );
  }

  function createRoom(projectId: string, id: string, name: string, code = ""): LocalRoom {
    const now = new Date().toISOString();
    const room: LocalRoom = {
      meta: {
        id,
        projectId,
        name,
        code,
        description: "",
        surveyVersion: 1,
        surveyStatus: "surveying",
        surveyedBy: state.settings.userName,
        assignedTo: "",
        surveySubmittedAt: null,
        createdAt: now,
        updatedAt: now,
      },
      survey: emptyDesign(),
      base: null,
      dirty: false,
      pendingCreate: true,
      pendingStatus: null,
    };
    putRoom(room);
    return room;
  }

  function updateSurvey(roomId: string, survey: RoomDesign) {
    const r = state.rooms[roomId];
    if (!r) throw new Error(`Room ${roomId} is not on this device`);
    putRoom({ ...r, survey, dirty: true });
  }

  function submitSurvey(roomId: string) {
    const r = state.rooms[roomId];
    if (!r) return;
    putRoom({ ...r, pendingStatus: "submitted" });
  }

  function updateOptionDesign(optionId: string, design: RoomDesign) {
    const o = state.options[optionId];
    if (!o) return;
    putOption({ ...o, option: { ...o.option, design }, dirty: true });
  }

  async function updateSettings(patch: Partial<Settings>) {
    const settings = { ...state.settings, ...patch };
    set({ settings });
    await save(K.settings, settings);
  }

  // ------------------------------------------------------------------ sync

  function storeServerRoom(room: Room, local?: LocalRoom) {
    const { survey, ...meta } = room;
    const parsed = RoomDesign.parse(survey);
    putRoom({
      meta,
      survey: parsed,
      base: parsed,
      dirty: false,
      pendingCreate: false,
      pendingStatus: local?.pendingStatus && local.pendingStatus !== meta.surveyStatus ? local.pendingStatus : null,
    });
  }

  async function pushRoom(client: Api, r: LocalRoom) {
    if (r.pendingCreate) {
      try {
        const created = await client.createRoom(r.meta.projectId, { id: r.meta.id, name: r.meta.name, code: r.meta.code, surveyedBy: r.meta.surveyedBy });
        r = { ...r, meta: { ...r.meta, surveyVersion: created.surveyVersion }, base: RoomDesign.parse(created.survey), pendingCreate: false, dirty: true };
      } catch (e) {
        if (!(e instanceof ApiError && e.status === 409)) throw e; // already created by an earlier attempt
        r = { ...r, pendingCreate: false };
      }
      putRoom(r);
    }
    if (r.dirty) {
      try {
        storeServerRoom(await client.saveSurvey(r.meta.id, r.meta.surveyVersion, r.survey), r);
      } catch (e) {
        if (!(e instanceof ApiError && e.status === 409)) throw e;
        const remote = await client.room(r.meta.id);
        const merged = mergeDesigns(r.base ?? emptyDesign(), r.survey, RoomDesign.parse(remote.survey));
        storeServerRoom(await client.saveSurvey(r.meta.id, remote.surveyVersion, merged), r);
      }
      r = state.rooms[r.meta.id]!;
    }
    if (r.pendingStatus && r.pendingStatus !== r.meta.surveyStatus) {
      storeServerRoom(await client.setSurveyStatus(r.meta.id, r.pendingStatus));
    } else if (r.pendingStatus) {
      putRoom({ ...r, pendingStatus: null });
    }
  }

  async function pushOption(client: Api, o: LocalOption) {
    try {
      const saved = await client.saveDesign(o.option.id, o.option.version, o.option.design);
      putOption({ option: saved, base: RoomDesign.parse(saved.design), dirty: false });
    } catch (e) {
      if (!(e instanceof ApiError && e.status === 409)) throw e;
      const remote = await client.option(o.option.id);
      const merged = mergeDesigns(o.base, o.option.design, RoomDesign.parse(remote.design));
      const saved = await client.saveDesign(o.option.id, remote.version, merged);
      putOption({ option: saved, base: RoomDesign.parse(saved.design), dirty: false });
    }
  }

  let running: Promise<void> | null = null;

  /** Push local changes, then pull projects, rooms and the catalog. */
  function sync(): Promise<void> {
    if (running) return running;
    running = (async () => {
      set({ sync: { ...state.sync, state: "syncing", message: "" } });
      const client = api();
      try {
        for (const r of Object.values(state.rooms)) if (r.dirty || r.pendingCreate || r.pendingStatus) await pushRoom(client, r);
        for (const o of Object.values(state.options)) if (o.dirty) await pushOption(client, o);

        const [projects, catalog] = await Promise.all([client.projects(), client.products()]);
        set({ projects, catalog });
        await save(K.projects, projects);
        await save(K.catalog, catalog);
        for (const p of projects) {
          const tree = await client.project(p.id);
          set({ trees: { ...state.trees, [p.id]: tree } });
          await save(K.tree(p.id), tree);
          for (const summary of tree.rooms) {
            const local = state.rooms[summary.id];
            if (local && (local.dirty || local.pendingCreate)) continue;
            if (local && local.meta.surveyVersion === summary.surveyVersion && local.meta.surveyStatus === summary.surveyStatus) continue;
            storeServerRoom(await client.room(summary.id), local);
          }
          for (const room of tree.rooms)
            for (const os of room.options) {
              const local = state.options[os.id];
              if (local?.dirty || local?.option.version === os.version) continue;
              const opt = await client.option(os.id);
              putOption({ option: opt, base: RoomDesign.parse(opt.design), dirty: false });
            }
        }
        set({ sync: { state: "idle", message: "", lastSyncedAt: new Date().toISOString() } });
      } catch (e) {
        const offline = e instanceof TypeError || (e instanceof Error && e.name === "AbortError");
        set({
          sync: {
            ...state.sync,
            state: offline ? "offline" : "error",
            message: offline ? "Offline. Changes are saved on this device." : e instanceof Error ? e.message : String(e),
          },
        });
      } finally {
        running = null;
      }
    })();
    return running;
  }

  return {
    getState: () => state,
    subscribe: (l: () => void) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    load,
    roomsOf,
    pendingCount,
    createRoom,
    updateSurvey,
    submitSurvey,
    updateOptionDesign,
    updateSettings,
    sync,
  };
}

export type Store = ReturnType<typeof createStore>;
