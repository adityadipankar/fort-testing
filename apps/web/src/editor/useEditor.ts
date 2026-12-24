import { ApiError, mergeDesigns, type Option, type ProjectTree, type Room } from "@signal/client";
import { acceptLibraryChanges, libraryChanges, takeAttributes, type LibraryAttribute, type LibraryUpdate,
  DEFAULT_CABLE_ID_PATTERN,
  resolvePricing,
  type Pricing,
  OPTION_TRANSITIONS,
  RoomDesign,
  CABLE_TYPES,
  ITEM_TYPES,
  isItemType,
  rekeyProduct,
  assignCableIds,
  keepLockedIds,
  canTransition,
  designLookup,
  holdPins,
  pinAttached,
  productLookup,
  validateDesign,
  type OptionStatus,
  type Comment,
  type Product,
  updateProduct,
} from "@signal/core";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api, newId } from "../api";
import { LiveRoom, type LiveStatus, type Peer, type ServerMessage } from "./live";

export type SaveState = "saved" | "unsaved" | "saving" | "offline" | "error";

/** One of my own edits. Undo puts back `before` only where I changed things, so teammates' edits stay. */
interface Step {
  before: RoomDesign;
  after: RoomDesign;
  /** One edit made in several goes (a number being typed): changes with the same key stay one step. */
  key?: string;
}

/** Add a change to the undo history, or to the last step when it goes on with the same edit. */
export function pushStep(past: Step[], present: RoomDesign, next: RoomDesign, key?: string): Step[] {
  const last = past[past.length - 1];
  // Only straight after it: with a teammate's edit in between, undoing one long step would take theirs back too.
  if (key && last?.key === key && last.after === present) {
    const rest = past.slice(0, -1);
    return same(last.before, next) ? rest : [...rest, { ...last, after: next }];
  }
  return [...past, { before: present, after: next, ...(key ? { key } : {}) }].slice(-100);
}

interface History {
  past: Step[];
  present: RoomDesign;
  future: Step[];
}

/** Short, so teammates see each change about half a second after it's made. */
const SAVE_DELAY_MS = 300;

const same = (a: RoomDesign, b: RoomDesign) => a === b || JSON.stringify(a) === JSON.stringify(b);

/** Replays a step's change (from → to) onto `present`, keeping everything else in `present`. */
function replay(from: RoomDesign, to: RoomDesign, present: RoomDesign): RoomDesign {
  return present === from ? to : mergeDesigns(from, to, present);
}

/**
 * Loads an option with everything around it and keeps its design editable:
 * undo/redo history, autosave with optimistic locking, and a three-way merge
 * when someone else saved in between. With a live room, teammates' saves
 * arrive as they happen and merge into what's on screen, item by item.
 */
/** `kind`: which file the page shows. A flowmap's BOM page saves the same document, but a seat type may edit one and not the other. */
export function useEditor(optionId: string, kind: "flowmap" | "bom" = "flowmap") {
  const [option, setOption] = useState<Option | null>(null);
  const [room, setRoom] = useState<Room | null>(null);
  const [tree, setTree] = useState<ProjectTree | null>(null);
  // The project's BOM currency and taxes (kept apart: a save's reply doesn't carry them).
  const [pricing, setPricing] = useState<Pricing>(() => resolvePricing(undefined));
  // The retired built-in catalog, only to resolve products older designs point at.
  const [legacy, setLegacy] = useState<Product[]>([]);
  // The team's own library of devices, racks and cables.
  const [library, setLibrary] = useState<Product[]>([]);
  const [history, setHistory] = useState<History | null>(null);
  const [saveState, setSaveState] = useState<SaveState>("saved");
  const [loadError, setLoadError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  // What the server last confirmed, for optimistic locking and merges.
  const server = useRef<{ version: number; design: RoomDesign } | null>(null);
  const pending = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latest = useRef<RoomDesign | null>(null);
  const saving = useRef(false);
  // A teammate's save that arrived while mine was in flight; merged once mine lands.
  const incoming = useRef<Extract<ServerMessage, { type: "saved" }> | null>(null);
  const live = useRef<LiveRoom | null>(null);
  const [peers, setPeers] = useState<Peer[]>([]);
  const [liveStatus, setLiveStatus] = useState<LiveStatus>("connecting");

  const flashTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const flash = useCallback((m: string) => {
    setMessage(m);
    // Said again, it stays its full time from now.
    clearTimeout(flashTimer.current);
    flashTimer.current = setTimeout(() => setMessage(null), 3000);
  }, []);

  const load = useCallback(async () => {
    try {
      const [opt, products, lib] = await Promise.all([api.option(optionId), api.products().catch(() => []), api.library().catch(() => [])]);
      const design = RoomDesign.parse(opt.design);
      server.current = { version: opt.version, design };
      latest.current = design;
      setOption(opt);
      if (opt.pricing) setPricing(opt.pricing);
      setLegacy(products);
      setLibrary(lib);
      setHistory({ past: [], present: design, future: [] });
      setSaveState("saved");
      const r = await api.room(opt.roomId);
      setRoom(r);
      setTree(await api.project(r.projectId));
    } catch (e) {
      setLoadError(e instanceof ApiError && e.status === 404 ? "This flowmap doesn't exist." : "Couldn't reach the server.");
    }
  }, [optionId]);

  useEffect(() => {
    void load();
  }, [load]);

  const save = useCallback(async () => {
    pending.current = null;
    if (saving.current || !server.current || !latest.current) return;
    const design = latest.current;
    if (design === server.current.design) return;
    saving.current = true;
    setSaveState("saving");
    try {
      let base = server.current;
      try {
        const saved = await api.saveDesign(optionId, base.version, design, live.current?.id ?? undefined);
        // Saves answer with the flowmap alone: what came with opening it (access, plan, ID pattern) is kept below.
        // The server may have changed it (locked IDs put back, deleted IDs retired): take its copy when nothing moved on here.
        const stored = RoomDesign.parse(saved.design);
        if (latest.current === design && !same(stored, RoomDesign.parse(design))) {
          server.current = { version: saved.version, design: stored };
          latest.current = stored;
          setHistory((h) => (h ? { ...h, present: stored } : h));
        } else server.current = { version: saved.version, design };
        setOption((o) => ({ ...o, ...saved }));
      } catch (e) {
        if (!(e instanceof ApiError && e.status === 409)) throw e;
        // Someone else saved: merge their changes with ours and try once more.
        // Merge into what's on screen now, which may have moved on while saving.
        const remote = await api.option(optionId);
        const mine = latest.current ?? design;
        const merged = mergeDesigns(base.design, mine, RoomDesign.parse(remote.design));
        base = { version: remote.version, design: RoomDesign.parse(remote.design) };
        const saved = await api.saveDesign(optionId, base.version, merged, live.current?.id ?? undefined);
        server.current = { version: saved.version, design: merged };
        if (latest.current === mine) {
          latest.current = merged;
          setHistory((h) => (h ? { ...h, present: merged } : h));
        }
        setOption((o) => ({ ...o, ...saved }));
        if (!live.current?.id) flash("Merged changes made elsewhere");
      }
      setSaveState(latest.current === server.current.design ? "saved" : "unsaved");
    } catch (e) {
      setSaveState(e instanceof TypeError ? "offline" : "error");
    } finally {
      saving.current = false;
      const waiting = incoming.current;
      incoming.current = null;
      if (waiting) receive.current(waiting);
      if (latest.current !== server.current?.design) {
        if (pending.current) clearTimeout(pending.current);
        pending.current = setTimeout(() => void save(), SAVE_DELAY_MS * 3);
      }
    }
  }, [optionId, flash]);

  /** Save what is still unsaved now, and wait for it. False when it can't be saved (offline). */
  const flush = useCallback(async () => {
    const saved = () => !saving.current && latest.current === server.current?.design;
    for (let goes = 0, waits = 0; !saved(); ) {
      if (saving.current) {
        if (++waits > 100) return false;
        await new Promise((r) => setTimeout(r, 100));
      } else {
        if (++goes > 3) return false;
        if (pending.current) clearTimeout(pending.current);
        await save();
      }
    }
    return true;
  }, [save]);

  const schedule = useCallback(() => {
    setSaveState("unsaved");
    if (pending.current) clearTimeout(pending.current);
    pending.current = setTimeout(() => void save(), SAVE_DELAY_MS);
  }, [save]);

  /**
   * A teammate saved: take their version as the new base and merge it into
   * what's on screen. Edits not yet saved here stay, and go out on the next save.
   */
  const receive = useRef<(m: Extract<ServerMessage, { type: "saved" }>) => void>(() => {});
  receive.current = (m) => {
    if (m.status) setOption((o) => (o && o.status !== m.status ? { ...o, status: m.status as OptionStatus } : o));
    const base = server.current;
    if (!base || m.version <= base.version) return;
    if (saving.current) {
      if (!incoming.current || incoming.current.version < m.version) incoming.current = m;
      return;
    }
    const parsed = RoomDesign.safeParse(m.design);
    if (!parsed.success) return;
    const remote = parsed.data;
    const local = latest.current ?? base.design;
    let next = local === base.design ? remote : mergeDesigns(base.design, local, remote);
    if (same(next, remote)) next = remote;
    server.current = { version: m.version, design: remote };
    latest.current = next;
    setHistory((h) => (h ? { ...h, present: next } : h));
    setOption((o) => (o ? { ...o, version: m.version, design: remote, ...(m.status ? { status: m.status as OptionStatus } : {}) } : o));
    if (next !== remote) schedule();
    else if (!pending.current) setSaveState("saved");
  };

  /**
   * Put the map back to a version from its history. The server saves it on top
   * of the flowmap as it is now (which it keeps as a version); here it is one
   * step that undo takes back.
   */
  const restoreVersion = useCallback(
    async (versionId: string) => {
      if (!(await flush())) throw new Error("Your last changes aren't saved yet. Check the connection and try again.");
      const before = latest.current;
      const saved = await api.restoreFlowmapVersion(optionId, versionId, live.current?.id ?? undefined);
      receive.current({ type: "saved", version: saved.version, design: saved.design, status: saved.status, by: null });
      setOption((o) => (o ? { ...o, basedOnRev: saved.basedOnRev } : o));
      setHistory((h) => (h && before ? { past: pushStep(h.past, before, h.present), present: h.present, future: [] } : h));
    },
    [optionId, flush],
  );

  // The map's live room, once it has loaded.
  const loaded = option?.id === optionId;
  useEffect(() => {
    if (!loaded) return;
    const room = new LiveRoom(optionId, {
      onPeers: setPeers,
      onStatus: setLiveStatus,
      onSaved: (m) => receive.current(m),
      // After a reconnect, fetch the latest copy in case saves were missed.
      onConnected: () => {
        const v = server.current?.version ?? 0;
        api
          .option(optionId)
          .then((o) => o.version > v && receive.current({ type: "saved", version: o.version, design: o.design, status: o.status, by: null }))
          .catch(() => {});
      },
    });
    live.current = room;
    return () => {
      room.close();
      live.current = null;
      setPeers([]);
    };
  }, [optionId, loaded]);

  /** Share my pointer (map coordinates, null = off the map) and selection with the room. */
  const share = useCallback((next: { cursor?: Peer["cursor"]; selection?: Peer["selection"]; view?: Peer["view"]; chat?: Peer["chat"] }) => live.current?.update(next), []);

  // Save before the tab closes.
  useEffect(() => {
    const onUnload = (e: BeforeUnloadEvent) => {
      if (latest.current !== server.current?.design) {
        void save();
        e.preventDefault();
      }
    };
    window.addEventListener("beforeunload", onUnload);
    return () => window.removeEventListener("beforeunload", onUnload);
  }, [save]);

  /** Shared with this person to view: they may look and comment, not edit. */
  const rights = option?.access?.rights;
  const viewOnly = option?.access?.role === "view" || (!!rights && rights[kind] !== "edit");
  const readOnly = option?.status === "approved" || viewOnly;

  const apply = useCallback(
    (change: RoomDesign, key?: string) => {
      if (readOnly) return;
      // Locked cable and device IDs stay as issued (the server holds to it too).
      const next = latest.current ? keepLockedIds(latest.current, change) : change;
      latest.current = next;
      setHistory((h) => (h ? { past: pushStep(h.past, h.present, next, key), present: next, future: [] } : h));
      schedule();
    },
    [schedule, readOnly],
  );

  /**
   * Every cable gets its ID (C-012…) as soon as it exists: new connections,
   * pasted copies, and older flowmaps made before cable IDs, so the IDs on
   * printed labels never shift. Not an undo step of its own.
   */
  const cableIdPattern = option?.cableIdPattern ?? DEFAULT_CABLE_ID_PATTERN;
  const present = history?.present;
  useEffect(() => {
    if (!present || readOnly) return;
    const tagged = assignCableIds(present, cableIdPattern);
    if (tagged === present) return;
    latest.current = tagged;
    setHistory((h) => (h && h.present === present ? { ...h, present: tagged, past: h.past.map((s, i) => (i === h.past.length - 1 && s.after === present ? { ...s, after: tagged } : s)) } : h));
    schedule();
  }, [present, readOnly, cableIdPattern, schedule]);

  /**
   * Change the comments. Like Figma, comments sit outside undo/redo, and they
   * can be added even when the map itself is view-only (approved).
   */
  const updateComments = useCallback(
    (change: (comments: Comment[]) => Comment[]) => {
      setHistory((h) => {
        if (!h) return h;
        const present = { ...h.present, comments: change(h.present.comments) };
        latest.current = present;
        return { ...h, present };
      });
      schedule();
    },
    [schedule],
  );

  /**
   * Older comments attached to things take their place on the map. Not an edit:
   * opening a flowmap saves nothing, and the pins go out with the next real save.
   */
  const settleComments = useCallback((spots: ReadonlyMap<string, Comment["target"]>) => {
    const now = latest.current;
    if (!now) return;
    const comments = pinAttached(now.comments, spots);
    if (comments === now.comments) return;
    const next = { ...now, comments };
    if (server.current?.design === now) server.current = { ...server.current, design: next };
    latest.current = next;
    setHistory((h) => (h ? { ...h, present: next } : h));
  }, []);

  /**
   * Record-keeping outside undo/redo that is allowed on an approved flowmap
   * too (not for viewers): the revision table, and locking the IDs.
   */
  const updateRecords = useCallback(
    (patch: Pick<RoomDesign, "revisions" | "idLock">) => {
      if (viewOnly) return;
      setHistory((h) => {
        if (!h) return h;
        const present = { ...h.present, ...patch };
        latest.current = present;
        return { ...h, present };
      });
      schedule();
    },
    [schedule, viewOnly],
  );

  const undo = useCallback(() => {
    setHistory((h) => {
      if (!h || h.past.length === 0) return h;
      const step = h.past[h.past.length - 1]!;
      // Undo never takes back a comment (or brings back a deleted one).
      const back = replay(step.after, step.before, h.present);
      const present = { ...back, comments: holdPins(h.present.comments, h.present.layout, back.layout) };
      latest.current = present;
      return { past: h.past.slice(0, -1), present, future: [step, ...h.future] };
    });
    schedule();
  }, [schedule]);

  const redo = useCallback(() => {
    setHistory((h) => {
      if (!h || h.future.length === 0) return h;
      const step = h.future[0]!;
      const again = replay(step.before, step.after, h.present);
      const present = { ...again, comments: holdPins(h.present.comments, h.present.layout, again.layout) };
      latest.current = present;
      return { past: [...h.past, step], present, future: h.future.slice(1) };
    });
    schedule();
  }, [schedule]);

  const setStatus = useCallback(
    async (to: OptionStatus) => {
      if (!option || !canTransition(OPTION_TRANSITIONS, option.status, to)) return;
      await save();
      try {
        const saved = await api.setOptionStatus(optionId, to);
        setOption((o) => ({ ...o, ...saved }));
      } catch {
        flash("Couldn't change the status");
      }
    },
    [option, optionId, save, flash],
  );

  const rename = useCallback(
    async (name: string) => {
      const before = option?.name ?? "";
      if (!name.trim() || name === before) return;
      setOption((o) => (o ? { ...o, name } : o));
      try {
        await api.renameOption(optionId, name);
      } catch {
        setOption((o) => (o ? { ...o, name: before } : o));
        flash("Couldn't rename the flowmap");
      }
    },
    [option?.name, optionId, flash],
  );

  const design = history?.present ?? null;
  const designProducts = design?.products;
  // Products in the design first, then the retired catalog for older designs.
  const lookup = useMemo(() => designLookup({ products: designProducts }, productLookup(legacy)), [designProducts, legacy]);
  // What can go on an object, rack or cable: what the design already uses, the team's
  // library, then the built-in item types. One entry per id, the design's own copy first.
  const catalog = useMemo(() => {
    const seen = new Set<string>();
    return [...Object.values(designProducts ?? {}), ...library, ...ITEM_TYPES, ...CABLE_TYPES].filter((p) => !seen.has(p.id) && seen.add(p.id));
  }, [designProducts, library]);
  const issues = useMemo(() => (design ? validateDesign(design, lookup) : []), [design, lookup]);

  /** Save a product (with its current details) to the team's library, or update the library's copy. */
  const saveToLibrary = useCallback(
    async (product: Product) => {
      try {
        // A device started from a built-in type still has the type's id, which every team and every
        // design shares: give it its own before it goes in the library, here and in the design.
        const own = isItemType(product.id) && !library.some((x) => x.id === product.id) ? newId("lib") : product.id;
        const saved = await api.saveLibraryItem({ ...product, id: own });
        if (own !== product.id && latest.current) apply(rekeyProduct(latest.current, product.id, own));
        setLibrary((l) => [...l.filter((x) => x.id !== saved.id), saved]);
        flash(`Saved ${[saved.brand, saved.model].filter(Boolean).join(" ") || saved.name} to your team library`);
      } catch {
        flash("Couldn't save to the library");
      }
    },
    [flash, library, apply],
  );
  /**
   * Library items used here that were edited since this flowmap last took or
   * turned down their values. Only for someone who can change the flowmap.
   */
  const [libraryUpdates, setLibraryUpdates] = useState<LibraryUpdate[]>([]);
  const canReview = loaded && kind === "flowmap" && !readOnly;
  const loadLibraryUpdates = useCallback(async () => {
    if (!canReview) return setLibraryUpdates([]);
    // Not worth a message: they're asked for again when the window is next looked at.
    await api.libraryUpdates(optionId).then(setLibraryUpdates, () => undefined);
  }, [canReview, optionId]);
  useEffect(() => {
    void loadLibraryUpdates();
    const onFocus = () => void loadLibraryUpdates();
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [loadLibraryUpdates]);
  const rates = option?.pricing?.labourRates;
  const libraryChanged = useMemo(() => (design && canReview ? libraryChanges(design, libraryUpdates, rates) : []), [design, canReview, libraryUpdates, rates]);
  /** Accept changes made in the catalog (one step undo takes back), or ignore them: this flowmap isn't asked about them again. */
  const reviewLibrary = useCallback(
    async (picks: { update: LibraryUpdate; attributes: LibraryAttribute[] }[], accept: boolean) => {
      if (!latest.current) return;
      if (accept) apply(picks.reduce((d, p) => acceptLibraryChanges(d, p.update, p.attributes), latest.current));
      setLibraryUpdates((all) =>
        all.map((u) => {
          const pick = picks.find((p) => p.update.productId === u.productId);
          return pick ? { ...u, before: takeAttributes(u.before, pick.update.item, pick.attributes) } : u;
        }),
      );
      try {
        // Accepted values are saved first, so they can't be marked as reviewed and then lost.
        if (accept && !(await flush())) throw new Error("not saved");
        await Promise.all(picks.map((p) => api.reviewLibraryUpdate(optionId, { productId: p.update.productId, attributes: p.attributes, seen: p.update.item })));
      } catch {
        flash("Couldn't save your answer. Check the connection and try again.");
        await loadLibraryUpdates();
      }
    },
    [apply, flush, optionId, flash, loadLibraryUpdates],
  );
  /** Save an item edited in the catalog's window. The flowmaps that use it, this one too, are asked to review what changed. */
  const saveCatalogItem = useCallback(
    async (item: Product, fresh: boolean) => {
      try {
        const [saved] = await api.saveLibraryItems([item]);
        const title = [saved!.brand, saved!.model].filter(Boolean).join(" ") || saved!.name;
        setLibrary((l) => [...l.filter((x) => x.id !== saved!.id), saved!]);
        flash(fresh ? `Added ${title} to the catalog` : `Saved ${title} to the catalog`);
        void loadLibraryUpdates();
        return true;
      } catch {
        return false;
      }
    },
    [flash, loadLibraryUpdates],
  );
  /** Read the library again after items were removed, merged or marked in the catalog. */
  const libraryEdited = useCallback(
    async (changed: ReadonlySet<string>) => {
      if (changed.size) await api.library().then(setLibrary, () => flash("Couldn't read the catalog again. Refresh to see your changes."));
      void loadLibraryUpdates();
    },
    [flash, loadLibraryUpdates],
  );
  /** Put a Rigg catalog product in the team's library and hand back the item, or null when it failed. */
  const takeFromCatalog = useCallback(
    async (id: string) => {
      try {
        const { item } = await api.takeFromCatalog(id);
        setLibrary((l) => [...l.filter((x) => x.id !== item.id), item]);
        return item;
      } catch {
        flash("Couldn't add it from the Rigg catalog");
        return null;
      }
    },
    [flash],
  );

  return {
    option,
    room,
    tree,
    catalog,
    library,
    saveToLibrary,
    saveCatalogItem,
    libraryChanged,
    reviewLibrary,
    libraryEdited,
    takeFromCatalog,
    lookup,
    design,
    cableIdPattern,
    /** The currency and taxes this flowmap's BOM is shown in. */
    pricing,
    setPricing,
    issues,
    readOnly,
    viewOnly,
    updateComments,
    settleComments,
    saveState,
    loadError,
    message,
    flash,
    canUndo: (history?.past.length ?? 0) > 0,
    canRedo: (history?.future.length ?? 0) > 0,
    apply,
    updateRecords,
    undo,
    redo,
    setStatus,
    flush,
    restoreVersion,
    rename,
    reload: load,
    /** Fetch the room (its sketch, media) and project again, leaving the map alone. */
    refreshRoom: useCallback(async () => {
      const roomId = option?.roomId;
      if (!roomId) return;
      const r = await api.room(roomId);
      setRoom(r);
      setTree(await api.project(r.projectId));
    }, [option?.roomId]),
    /** Teammates with this map open (live rooms only). */
    peers,
    liveStatus,
    share,
  };
}

export type Editor = ReturnType<typeof useEditor>;
