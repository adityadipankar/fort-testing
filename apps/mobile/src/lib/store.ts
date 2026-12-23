import { RoomDesign, emptyDesign, markMediaUploaded, pendingMedia, surveyMediaContentType, type MediaRef, type Product, type RoomType, type SurveyStatus } from "@signal/core";
import { ApiError, createApi, isNetworkError, type Api, type ApiOptions } from "./api";
import { mergeDesigns } from "./merge";
import { replay } from "./sketchHistory";
import type { Draft } from "./quickProposal";
import type { ItemKind, MyFile, MyFiles, Option, Project, ProjectSummary, ProjectTree, Room, RoomMeta, RoomSummary, Session, TrashItem } from "./types";

/**
 * Offline-first local store. Everything the app shows comes from here; the
 * server is reached only by `sync()`. Edits are saved locally at once and
 * marked dirty, then pushed with optimistic locking. On a version conflict
 * the server copy is fetched and three-way merged with the local edits.
 */

const NO_FILES: MyFiles = { recent: [], favorites: [], starredProjects: [] };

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
  /** A new room name typed on this phone, not yet sent to the server. */
  pendingName?: string;
}

export interface LocalOption {
  option: Option;
  base: RoomDesign;
  dirty: boolean;
}

export type SyncState = "idle" | "syncing" | "offline" | "error";
/** Syncs failed in a row before the app shows "Not synced" and a Sync button (Aditya, 2026-12-21). */
export const SYNC_STRUGGLING = 3;

/**
 * How the phone hands survey media to storage: `has` says whether a file is on
 * this device (media taken on another phone isn't), `upload` sends it with the
 * signed form the server gave.
 */
export interface MediaFiles {
  has(uri: string): boolean;
  upload(form: { url: string; fields: Record<string, string> }, file: { uri: string; name: string; contentType: string }): Promise<void>;
}

/** A file extension from a local file URI ("" if none). */
const extOf = (uri: string) => /\.([a-z0-9]{2,5})(?:[?#]|$)/i.exec(uri)?.[1]?.toLowerCase() ?? "";
/** The MIME type to upload a media file as, or null if the server won't take it. */
export const uploadTypeOf = (m: MediaRef) => m.contentType ?? surveyMediaContentType(m.kind, extOf(m.uri));

/** The signed-in account, kept on the device so the app opens offline. */
export interface Auth {
  token: string;
  session: Session;
}

export interface State {
  loaded: boolean;
  settings: Settings;
  projects: Project[];
  /** Projects other teams shared with this person (the Shared tab). */
  shared: ProjectSummary[];
  /** Recent and starred files, as on the dashboard (the Recent tab). */
  files: MyFiles;
  trees: Record<string, ProjectTree>;
  rooms: Record<string, LocalRoom>;
  options: Record<string, LocalOption>;
  /** The latest budget proposal made from each sketch on this phone, by room, to go on with. */
  drafts: Record<string, Draft>;
  catalog: Product[];
  /** null: signed out (show the login screen). */
  auth: Auth | null;
  /** `failures`: syncs failed in a row (offline included); the app only asks for attention after a few. */
  sync: { state: SyncState; message: string; lastSyncedAt: string | null; failures?: number };
}

const K = {
  settings: "settings",
  session: "session",
  projects: "projects",
  shared: "shared",
  files: "files",
  opens: "opens",
  drafts: "drafts",
  catalog: "catalog",
  tree: (id: string) => `tree:${id}`,
  room: (id: string) => `room:${id}`,
  option: (id: string) => `option:${id}`,
};

/**
 * `secrets` holds the session token (the device keychain in the app); it
 * defaults to `kv`. `apiFactory` is swappable for tests.
 */
export function createStore(
  kv: KeyValue,
  defaults: Settings,
  apiFactory: (url: string, opts: ApiOptions) => Api = createApi,
  secrets: Pick<KeyValue, "getItem" | "setItem" | "removeItem"> = kv,
  /** Release builds: always use defaults.apiUrl, even if another server was saved before (that setting is development-only). */
  fixedApiUrl = false,
  /** Uploads survey photos, videos and voice notes; without it they stay on the device. */
  mediaFiles?: MediaFiles,
) {
  let state: State = {
    loaded: false,
    settings: defaults,
    projects: [],
    shared: [],
    files: NO_FILES,
    trees: {},
    rooms: {},
    options: {},
    drafts: {},
    catalog: [],
    auth: null,
    sync: { state: "idle", message: "", lastSyncedAt: null },
  };
  /** Files opened here that the server hasn't noted yet (offline, or a room it doesn't have yet), oldest first; sync sends them. */
  let unsentOpens: { kind: "survey" | "option"; id: string }[] = [];
  const listeners = new Set<() => void>();
  const set = (patch: Partial<State>) => {
    state = { ...state, ...patch };
    listeners.forEach((l) => l());
  };
  const save = (key: string, value: unknown) => kv.setItem(key, JSON.stringify(value));
  const api = () =>
    apiFactory(state.settings.apiUrl, {
      token: () => state.auth?.token,
      wantsToken: true,
      // The session was revoked or expired: ask to log in again. Local edits stay on the device.
      onUnauthorized: () => state.auth && set({ auth: null }),
    });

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
    // An unreadable keychain counts as signed out: the app would otherwise stay on the splash. Local edits stay.
    const token = await secrets.getItem("token").catch(() => null);
    const session = await read<Session>(K.session);
    unsentOpens = (await read<typeof unsentOpens>(K.opens)) ?? [];
    set({
      loaded: true,
      auth: token && session ? { token, session } : null,
      settings: { ...defaults, ...(await read<Settings>(K.settings)), ...(fixedApiUrl ? { apiUrl: defaults.apiUrl } : {}) },
      projects: (await read<Project[]>(K.projects)) ?? [],
      shared: (await read<ProjectSummary[]>(K.shared)) ?? [],
      files: (await read<MyFiles>(K.files)) ?? NO_FILES,
      catalog: (await read<Product[]>(K.catalog)) ?? [],
      trees,
      rooms,
      options,
      drafts: (await read<State["drafts"]>(K.drafts)) ?? {},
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

  /** Media in a room taken on this phone and not uploaded yet. */
  const toUpload = (r: LocalRoom) => (mediaFiles ? pendingMedia(r.survey).filter(({ media }) => uploadTypeOf(media) && mediaFiles.has(media.uri)) : []);

  function pendingCount(): number {
    return (
      Object.values(state.rooms).filter((r) => r.dirty || r.pendingCreate || r.pendingStatus || r.pendingName !== undefined || toUpload(r).length > 0).length +
      Object.values(state.options).filter((o) => o.dirty).length
    );
  }

  function createRoom(projectId: string, id: string, name: string, code = "", type: RoomType = "room"): LocalRoom {
    const now = new Date().toISOString();
    const room: LocalRoom = {
      meta: {
        id,
        projectId,
        name,
        code,
        type,
        sketchName: "", // named by the server when the room syncs
        description: "",
        surveyVersion: 1,
        surveyStatus: "surveying",
        surveyedBy: state.settings.userName,
        assignedTo: "",
        surveySubmittedAt: null,
        sketchRev: 0,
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

  /** Renames the room on this phone now; the server gets the name on the next sync. */
  function renameRoom(roomId: string, name: string) {
    const r = state.rooms[roomId];
    const trimmed = name.trim();
    if (!r || !trimmed || trimmed === r.meta.name) return;
    putRoom({ ...r, meta: { ...r.meta, name: trimmed }, pendingName: trimmed });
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

  /** Keep a flowmap the server just made or changed. */
  const keepOption = (option: LocalOption["option"]) => storeServerOption(option);

  /** Send one flowmap's edits now, without a whole sync. Throws when they can't be saved. */
  async function saveOption(optionId: string): Promise<void> {
    await running; // it may be sending the same edits
    // Edited again while a save was out: that save's reply leaves it to be sent once more.
    for (let i = 0; i < 5 && state.options[optionId]?.dirty; i++) await pushOption(api(), state.options[optionId]!);
  }

  /** Remember (or forget) the budget proposal made from a room's sketch. */
  function setDraft(roomId: string, draft: Draft | null) {
    const { [roomId]: _old, ...rest } = state.drafts;
    const drafts = draft ? { ...rest, [roomId]: draft } : rest;
    set({ drafts });
    void save(K.drafts, drafts);
  }

  async function updateSettings(patch: Partial<Settings>) {
    const settings = { ...state.settings, ...patch };
    set({ settings });
    await save(K.settings, settings);
  }

  // ------------------------------------------------------------------ sync

  /**
   * Keep the server's copy of a room. `asked` is the room as it was when the
   * request went out: anything edited here since is put on top and stays to be
   * saved, instead of being overwritten by the reply.
   */
  function storeServerRoom(room: Room, asked?: LocalRoom) {
    const { survey, ...meta } = room;
    const parsed = RoomDesign.parse(survey);
    const local = state.rooms[meta.id];
    const edited = !!asked && !!local && local.survey !== asked.survey;
    const pendingName = local?.pendingName;
    putRoom({
      meta: pendingName !== undefined ? { ...meta, name: pendingName } : meta,
      pendingName,
      survey: edited ? replay(asked.survey, local.survey, parsed) : parsed,
      base: parsed,
      dirty: edited,
      pendingCreate: false,
      pendingStatus: local?.pendingStatus && local.pendingStatus !== meta.surveyStatus ? local.pendingStatus : null,
    });
  }

  async function pushRoom(client: Api, r: LocalRoom) {
    if (r.pendingCreate) {
      try {
        const created = await client.createRoom(r.meta.projectId, { id: r.meta.id, name: r.meta.name, code: r.meta.code, type: r.meta.type, surveyedBy: r.meta.surveyedBy });
        r = state.rooms[r.meta.id] ?? r; // with anything edited while the request was out
        r = { ...r, meta: { ...r.meta, surveyVersion: created.surveyVersion }, base: RoomDesign.parse(created.survey), pendingCreate: false, dirty: true };
      } catch (e) {
        if (!(e instanceof ApiError && e.status === 409)) throw e; // already created by an earlier attempt
        r = { ...(state.rooms[r.meta.id] ?? r), pendingCreate: false };
      }
      putRoom(r);
    }
    if (r.pendingName !== undefined) {
      const name = r.pendingName;
      await client.renameRoom(r.meta.id, name);
      r = state.rooms[r.meta.id]!;
      // Typed again while the request was out: keep the newer name pending.
      if (r.pendingName === name) {
        r = { ...r, pendingName: undefined };
        putRoom(r);
      }
    }
    r = await uploadMedia(client, r);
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
      storeServerRoom(await client.setSurveyStatus(r.meta.id, r.pendingStatus), r);
    } else if (r.pendingStatus) {
      putRoom({ ...r, pendingStatus: null });
    }
  }

  /**
   * Upload the room's photos, videos and voice notes taken on this phone, one
   * file at a time, marking each in the survey as it lands (on the survey as it
   * is then, so edits made meanwhile are kept). A file that fails stays pending
   * for the next sync and doesn't hold up the survey itself.
   */
  async function uploadMedia(client: Api, r: LocalRoom): Promise<LocalRoom> {
    const id = r.meta.id;
    for (const { objectId, media } of toUpload(r)) {
      const contentType = uploadTypeOf(media)!;
      try {
        const form = await client.surveyMediaUpload(id, media.kind, contentType);
        await mediaFiles!.upload(form, { uri: media.uri, name: form.key.split("/").pop()!, contentType });
        const cur = state.rooms[id]!;
        putRoom({ ...cur, survey: markMediaUploaded(cur.survey, objectId, media.id, form.key, contentType), dirty: true });
      } catch (e) {
        // No storage on this server, or the phone went offline: try again next sync.
        if (isNetworkError(e) || (e instanceof ApiError && e.status === 503)) break;
        console.warn("media upload", e);
        mediaError = e instanceof Error ? e.message : String(e);
      }
    }
    return state.rooms[id]!;
  }

  /** Keep the server's copy of a flowmap, with anything edited here since the request went out (see storeServerRoom). */
  function storeServerOption(option: LocalOption["option"], asked?: LocalOption) {
    const design = RoomDesign.parse(option.design);
    const local = state.options[option.id];
    // The reply to a save leaves the currency and taxes out.
    if (!option.pricing && local?.option.pricing) option = { ...option, pricing: local.option.pricing };
    const edited = !!asked && !!local && local.option.design !== asked.option.design;
    putOption({
      option: edited ? { ...option, design: replay(asked.option.design, local.option.design, design) } : option,
      base: design,
      dirty: edited,
    });
  }

  async function pushOption(client: Api, o: LocalOption) {
    try {
      storeServerOption(await client.saveDesign(o.option.id, o.option.version, o.option.design), o);
    } catch (e) {
      if (!(e instanceof ApiError && e.status === 409)) throw e;
      const remote = await client.option(o.option.id);
      const merged = mergeDesigns(o.base, o.option.design, RoomDesign.parse(remote.design));
      storeServerOption(await client.saveDesign(o.option.id, remote.version, merged), o);
    }
  }

  let running: Promise<void> | null = null;
  /** Why a photo, video or voice note failed to upload in this sync, shown with the sync status. */
  let mediaError = "";

  /** Push local changes, then pull projects, rooms and the catalog. */
  function sync(): Promise<void> {
    if (running) return running;
    if (!state.auth) return Promise.resolve();
    running = (async () => {
      mediaError = "";
      set({ sync: { ...state.sync, state: "syncing", message: "" } });
      const client = api();
      try {
        for (const r of Object.values(state.rooms)) if (r.dirty || r.pendingCreate || r.pendingStatus || r.pendingName !== undefined || toUpload(r).length > 0) await pushRoom(client, r);
        for (const o of Object.values(state.options)) if (o.dirty) await pushOption(client, o);

        await sendOpens(client);
        const asked = new Date().toISOString();
        const [projects, shared, catalog, serverFiles] = await Promise.all([client.projects(), client.sharedProjects(), client.products(), client.myFiles()]);
        const files = withOpensSince(asked, serverFiles);
        set({ projects, shared, catalog, files });
        await save(K.projects, projects);
        await save(K.shared, shared);
        await save(K.catalog, catalog);
        await save(K.files, files);
        // Shared projects are kept on the device too, so they open offline.
        for (const p of [...projects, ...shared]) {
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
              storeServerOption(await client.option(os.id), local);
            }
        }
        const message = mediaError ? `A photo or voice note didn't upload (${mediaError}). It will try again on the next sync.` : "";
        set({ sync: { state: "idle", message, lastSyncedAt: new Date().toISOString(), failures: 0 } });
        // Keep the cached session fresh (name, team, role changes).
        const session = await client.me().catch(() => null);
        if (session && state.auth) await setAuth({ token: state.auth.token, session });
      } catch (e) {
        const offline = isNetworkError(e);
        const relogin = e instanceof ApiError && e.status === 401;
        set({
          sync: {
            ...state.sync,
            // Signed out needs the person now; anything else is retried quietly first.
            failures: relogin ? SYNC_STRUGGLING : (state.sync.failures ?? 0) + 1,
            state: offline ? "offline" : "error",
            message: offline
              ? "Offline. Changes are saved on this device."
              : e instanceof ApiError && e.status === 401
                ? "Please log in again to sync."
                : e instanceof Error
                  ? e.message
                  : String(e),
          },
        });
      } finally {
        running = null;
      }
    })();
    return running;
  }

  // ------------------------------------------------------------ dashboard

  function putFiles(files: MyFiles) {
    set({ files });
    void save(K.files, files);
  }

  /** A survey (room id) or flowmap as a dashboard file, from what is on this device. */
  function fileOf(kind: "survey" | "option", id: string): MyFile | null {
    const known = [...state.files.recent, ...state.files.favorites].find((f) => f.kind === kind && f.id === id);
    const roomId = kind === "survey" ? id : state.options[id]?.option.roomId;
    const room = roomId ? state.rooms[roomId] : undefined;
    if (!room) return known ?? null;
    const project = state.trees[room.meta.projectId] ?? [...state.projects, ...state.shared].find((p) => p.id === room.meta.projectId);
    const base = {
      projectId: room.meta.projectId,
      projectName: project?.name ?? known?.projectName ?? "",
      roomId: room.meta.id,
      roomName: room.meta.name,
      roomCode: room.meta.code,
      openedAt: known?.openedAt ?? null,
      starred: known?.starred ?? false,
    };
    if (kind === "survey")
      return { ...base, kind, id, name: room.meta.sketchName || "Sketch", version: room.meta.surveyVersion, status: room.pendingStatus ?? room.meta.surveyStatus, editedAt: room.meta.updatedAt };
    const o = state.options[id]!.option;
    return { ...base, kind, id, name: o.name, version: o.version, status: o.status, editedAt: o.updatedAt };
  }

  /** Note that a survey or flowmap was opened: it moves to the top of Recent, here and on the server. */
  function opened(kind: "survey" | "option", id: string) {
    const file = fileOf(kind, id);
    if (file) {
      const now = { ...file, openedAt: new Date().toISOString() };
      putFiles({ ...state.files, recent: [now, ...state.files.recent.filter((f) => !(f.kind === kind && f.id === id))] });
    }
    setUnsentOpens([...unsentOpens.filter((o) => !(o.kind === kind && o.id === id)), { kind, id }]);
    // A room made on this device has to reach the server first; the sync that sends it sends this too.
    if (state.auth && !(kind === "survey" && state.rooms[id]?.pendingCreate)) void sendOpen(api(), kind, id).catch(() => {});
  }

  function setUnsentOpens(opens: typeof unsentOpens) {
    unsentOpens = opens;
    void save(K.opens, opens);
  }

  /** Tell the server one file was opened. Unsent if there's no connection; dropped if the server won't have it (deleted, no access). */
  async function sendOpen(client: Api, kind: "survey" | "option", id: string) {
    try {
      await client.opened(kind, id);
    } catch (e) {
      if (!(e instanceof ApiError && (e.status === 403 || e.status === 404))) throw e;
    }
    setUnsentOpens(unsentOpens.filter((o) => !(o.kind === kind && o.id === id)));
  }

  /** Opens the server hasn't noted yet, sent before its list is fetched so that list has them. Rooms are pushed by then. */
  async function sendOpens(client: Api) {
    for (const o of [...unsentOpens]) {
      if (o.kind === "survey" && state.rooms[o.id]?.pendingCreate) continue;
      await sendOpen(client, o.kind, o.id);
    }
  }

  /** The server's files, keeping on top what was opened here after they were asked for or still isn't sent. */
  function withOpensSince(asked: string, files: MyFiles): MyFiles {
    const unsent = new Set(unsentOpens.map((o) => `${o.kind}:${o.id}`));
    const newer = state.files.recent.filter((f) => unsent.has(`${f.kind}:${f.id}`) || (f.openedAt ?? "") >= asked);
    const kept = new Set(newer.map((f) => `${f.kind}:${f.id}`));
    return { ...files, recent: [...newer, ...files.recent.filter((f) => !kept.has(`${f.kind}:${f.id}`))] };
  }

  /** Star or unstar a project, survey or flowmap. Shown at once; undone if the server says no. */
  async function star(kind: ItemKind, id: string, starred: boolean) {
    const before = state.files;
    const mark = (f: MyFile) => (f.kind === kind && f.id === id ? { ...f, starred } : f);
    const others = before.favorites.filter((f) => !(f.kind === kind && f.id === id));
    const file = kind === "project" ? null : fileOf(kind, id);
    putFiles({
      recent: before.recent.map(mark),
      favorites: starred && file ? [{ ...file, starred }, ...others] : others,
      starredProjects: kind !== "project" ? before.starredProjects : starred ? [...new Set([id, ...before.starredProjects])] : before.starredProjects.filter((p) => p !== id),
    });
    try {
      await api().star(kind, id, starred);
    } catch (e) {
      putFiles(before);
      throw e;
    }
  }

  /**
   * Sketches to pick up again on the Sketches tab: ones with changes not yet on
   * the server, then the ones opened lately (newest first), each once.
   */
  function continueList(limit = 12): LocalRoom[] {
    const out: LocalRoom[] = [];
    const seen = new Set<string>();
    const add = (r: LocalRoom | undefined) => {
      if (!r || seen.has(r.meta.id)) return;
      seen.add(r.meta.id);
      out.push(r);
    };
    Object.values(state.rooms)
      .filter((r) => r.dirty || r.pendingCreate || r.pendingStatus)
      .sort((a, b) => b.meta.updatedAt.localeCompare(a.meta.updatedAt))
      .forEach(add);
    state.files.recent.filter((f) => f.kind === "survey").forEach((f) => add(state.rooms[f.id]));
    return out.slice(0, limit);
  }

  /** Name of a project on this device (own team's or shared). */
  const projectName = (id: string) => (state.trees[id] ?? [...state.projects, ...state.shared].find((p) => p.id === id))?.name ?? "";

  /** Start a project from the phone (needs the server), then sync it down. */
  async function createProject(name: string): Promise<string> {
    const project = await api().createProject({ name });
    await sync();
    return project.id;
  }

  /** The team's Trash (online only: it isn't kept on the device). */
  const trash = (): Promise<TrashItem[]> => api().trash();

  /** Bring something back from the Trash, then sync so it shows up again. */
  async function restore(item: Pick<TrashItem, "kind" | "id">) {
    await api().restore(item.kind, item.id);
    void sync();
  }

  async function setAuth(auth: Auth | null) {
    set({ auth });
    if (auth) {
      await secrets.setItem("token", auth.token);
      await save(K.session, auth.session);
    } else {
      await secrets.removeItem("token");
      await kv.removeItem(K.session);
    }
  }

  /** Forget the team's cached projects (on sign out, or signing in to another team). */
  async function clearData() {
    for (const key of await kv.getAllKeys()) if (/^(tree|room|option):/.test(key) || key === K.projects || key === K.shared || key === K.files || key === K.drafts) await kv.removeItem(key);
    set({ projects: [], shared: [], files: NO_FILES, trees: {}, rooms: {}, options: {}, drafts: {} });
  }

  async function signedIn(out: { session: Session; token?: string }) {
    if (!out.token) throw new Error("The server did not return a session token.");
    const previousTeam = (await kv.getItem(K.session).then((r) => (r ? (JSON.parse(r) as Session).team.id : null))) ?? state.auth?.session.team.id;
    // Same team as last time: keep unsynced edits made while signed out. Another team: start clean.
    if (previousTeam && previousTeam !== out.session.team.id) await clearData();
    await setAuth({ token: out.token, session: out.session });
    void sync();
  }

  async function logIn(email: string, password: string) {
    await signedIn(await api().logIn(email, password));
  }

  async function signUp(input: { name: string; email: string; password: string; teamName?: string; inviteCode?: string }) {
    await signedIn(await api().signUp(input));
    if (!state.settings.userName) await updateSettings({ userName: input.name });
  }

  /** Finish a Google sign-in: swap the one-time code from the server for a session. */
  async function logInWithGoogle(code: string, verifier: string) {
    const out = await api().googleExchange(code, verifier);
    await signedIn(out);
    if (!state.settings.userName && out.session.user.name) await updateSettings({ userName: out.session.user.name });
  }

  async function logInWithApple(p: { identityToken: string; nonce: string; name?: string; inviteCode?: string }) {
    const out = await api().appleSignIn(p);
    await signedIn(out);
    if (!state.settings.userName && out.session.user.name) await updateSettings({ userName: out.session.user.name });
  }

  /** Sign out and remove the team's data from this device. */
  async function logOut() {
    await api()
      .logOut()
      .catch(() => {});
    await clearData();
    await kv.removeItem(K.session);
    await setAuth(null);
  }

  /** Delete the account on the server for good, then everything of it on this phone. */
  async function deleteAccount() {
    await api().deleteAccount();
    await clearData();
    await kv.removeItem(K.session);
    await setAuth(null);
  }

  return {
    getState: () => state,
    logIn,
    signUp,
    logInWithGoogle,
    logInWithApple,
    /** The current server's client, for sign-in screens (providers, Google URL). */
    api,
    logOut,
    deleteAccount,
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
    renameRoom,
    updateOptionDesign,
    keepOption,
    saveOption,
    setDraft,
    updateSettings,
    sync,
    opened,
    star,
    continueList,
    projectName,
    createProject,
    trash,
    restore,
  };
}

export type Store = ReturnType<typeof createStore>;
