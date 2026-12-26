import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import type { DrawingPackage, PackageVersion, Person, ProjectTree } from "@signal/client";
import { FLOWMAP_PARTS, LENGTH_UNITS, MOST_DIMS, applyPlaces, carryFills, carryReplaced, defaultPackageFlowmaps, designLookup, insertInRooms, isEmptyPatch, mergePlaces, moveRoom, packagePart, packageParts, packageWarnings, partLabel, placesPatch, planDevices, planOfPart, takeCeiling, withCeilingParts, withRoomOrder, withViewParts, withNotes, withPlanOfPart, type FloorPlan, type LengthUnit, type TipId, type PackageContent, type PackageDoc, type PackagePart, type PackagePartKind, type SheetDim, type SheetNote, type Placing, type PlacesPatch, type RoomDesign, versionName, withFloorParts, type Replaced } from "@signal/core";
import { canView, changedSheets, drawsRoom, isClean, packageCloseUps, planInPlace, planLanded as landPlan, planSheet, renderPackage, roomDims, sheetsDocument, type PackageRenderInput } from "@signal/report";
import { palette, cursor } from "@signal/tokens";
import { api, newId } from "../api";
import { exportElevations } from "../editor/exports";
import { ShortcutsModal } from "../editor/ShortcutsModal";
import { currentCommenter, MentionPeople } from "../editor/Comments";
import { Field } from "../editor/PropertiesPanel";
import { VersionDialog } from "../editor/VersionHistory";
import { useTabTitle } from "../desktopTabs";
import { ago } from "../pages/HomePage";
import { fileLinkProps, navigate, openFile, useLocation } from "../router";
import { AccountMenu } from "../ui/AccountMenu";
import { ContextMenu, type MenuItem } from "../ui/ContextMenu";
import { confirmDialog } from "../ui/Dialog";
import { EditorHeader } from "../ui/EditorHeader";
import { EditorLoading } from "../ui/EditorLoading";
import { FileName } from "../ui/FileMenu";
import { HelpMenu } from "../ui/HelpMenu";
import { Icon } from "../ui/Icon";
import { PageList, Preview, PX_PER_MM, groupPages, thumbWidth, type PreviewHandle, type Selection } from "../ui/PageView";
import { PanelHandle, usePanelWidths } from "../ui/PanelResize";
import { printHtml } from "../ui/printFrame";
import { SaveStatus } from "../ui/SaveStatus";
import { DeviceIcon } from "../ui/DeviceIcon";
import { Select } from "../ui/Select";
import { toast } from "../ui/Toast";
import { useDocSave } from "../ui/useDocSave";
import { deleteDrawings } from "./actions";
import { DrawingGuide } from "./DrawingGuide";
import { DRAWING_SHORTCUTS } from "./guide";
import { CloseUpChoices } from "./CloseUpChoices";
import { CornerChoice, CoverPicture } from "./RoomViewChoices";
import { cleansUp, PlanBar, TRACE_TOOLS, traceButtons, type BarTool, type TraceTool } from "./PlanBar";
import { insideOf } from "./planClean";
import { NoRooms, type Size } from "./NoRooms";
import { PlanEditor, type PlanTool } from "./PlanEditor";
import { PlanLanding, type Landed } from "./PlanLanding";
import { FloorPlanSteps, isCad, type PlanSource, type PlanStep } from "./FloorPlanSteps";
import { FloorDevices } from "./FloorDevices";
import { OnSheet } from "./OnSheet";
import { NO_HISTORY, recorded, redone, runTag, shownBy, undone, type History, type Step } from "./packageHistory";
import { isPdf, isPicture, PLAN_FILES } from "./planFile";
import { SheetSizeSelect } from "./SheetSizeSelect";
import { PLACING_CSS, usePlanPlacing } from "./usePlanPlacing";
import { PlanTools } from "./PlanTools";
import { useSketchView } from "../survey/viewPrefs";
import { COMMENTS_CSS, SheetCommentsPanel, useLinkedComment, useSheetComments } from "./SheetComments";
import { SharePackageDialog } from "./SharePackageDialog";
import { ReadToolbar, SheetToolbar } from "./SheetToolbar";
import { usePackageComments } from "./usePackageComments";
import { CROP_CSS, usePlanCrop } from "./usePlanCrop";
import { FILLS_CSS, useSheetFills } from "./useSheetFills";
import { OPENINGS_CSS, useSheetOpenings } from "./useSheetOpenings";
import { ROOMS_CSS, useSheetRooms } from "./useSheetRooms";
import { MOVE_CSS, usePlanMove } from "./usePlanMove";
import { DROP_CSS, usePlanDrop } from "./usePlanDrop";
import { useWallPlacing } from "./useWallPlacing";
import { NOTES_CSS, useSheetNotes } from "./useSheetNotes";
import { TOOLS_CSS, useSheetTools, type SheetTool } from "./useSheetTools";
import { ExportElevations, WallSheets } from "./WallSheets";

const partId = () => newId("dp");
/** A picked sheet stands out (Aditya, 2026-12-25), but not while something on it is what is picked. */
/** The picked sheet stands out clearly (Aditya, 2026-12-25); thinner while something on it is picked, so that it doesn't vie with that. */
const PICKED_CSS = `.page.sel{outline:calc(2px / var(--z,1)) solid ${palette.azure[600]};}.page.sel:not(:has(.fp-tools,.fp-turn,.note.on)){outline-width:calc(4px / var(--z,1));}`;
// The sheets show the same arrow as the flowmap's canvas while nothing is picked (Aditya, 2026-12-25); the tools set their own.
const SHEET_CSS = `html,body,.page{cursor:${cursor.select};}` + PICKED_CSS + PLACING_CSS + CROP_CSS + MOVE_CSS + DROP_CSS + TOOLS_CSS + NOTES_CSS + OPENINGS_CSS + ROOMS_CSS + FILLS_CSS + COMMENTS_CSS;
const day = (date: string) => new Date(`${date}T12:00:00`).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const NO_ONE: Person[] = [];
/** The value already held when the new one says the same, so nothing is drawn again for it. */
const unlessSame = <T,>(next: T) => (now: T) => (JSON.stringify(now) === JSON.stringify(next) ? now : next);
/** Where a part's drawing is edited. */
const partLink = (p: PackagePart) => {
  const flowmap = `/options/${p.optionId}`;
  if (p.kind === "cables") return { to: `${flowmap}/cables`, label: "Open cable schedule" };
  return { to: flowmap, label: "Open flowmap" };
};
/** A flowmap saves its last edit just after its tab is left, so look once more by then. */
const LAST_SAVE_MS = 2000;
const count = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

/** A floor plan's link works for about an hour: ask for new ones well before that. */
const LINKS_MS = 45 * 60_000;

/** Links to the floor plans, by key. Each stays the same while it works, so the sheets aren't drawn again for a new one. */
function usePlanLinks() {
  const [links, setLinks] = useState<Record<string, string>>({});
  const since = useRef(new Map<string, number>());
  const add = useCallback((fresh: Record<string, string> | undefined) => {
    const now = Date.now();
    const due = Object.entries(fresh ?? {}).filter(([key]) => now - (since.current.get(key) ?? 0) >= LINKS_MS - 60_000);
    if (!due.length) return;
    for (const [key] of due) since.current.set(key, now);
    setLinks((l) => ({ ...l, ...Object.fromEntries(due) }));
  }, []);
  /** One stored from this tab: shown from memory, which never runs out. */
  const own = useCallback((key: string, blob: Blob) => {
    since.current.set(key, Infinity);
    setLinks((l) => ({ ...l, [key]: URL.createObjectURL(blob) }));
  }, []);
  return { links, add, own };
}

/** Devices moved on a floor plan, by flowmap. */
type Places = { places: Record<string, PlacesPatch> };
type Patch = { doc?: PackageDoc; name?: string } & Partial<Places>;
/** Two saves as one. Positions are put together, since each save only has what moved. */
const mergePatches = (was: Patch, then: Patch): Patch => {
  const places = { ...was.places };
  for (const [id, p] of Object.entries(then.places ?? {})) places[id] = mergePlaces(places[id], p);
  return { ...was, ...then, ...(Object.keys(places).length ? { places } : {}) };
};
/** What the server has, with the moves it hasn't been told about yet. */
const withMoves = (content: PackageContent, places: Record<string, PlacesPatch> | undefined): PackageContent => {
  const moved = Object.entries(places ?? {}).flatMap(([id, p]) => (content.flowmaps[id] ? [[id, { ...content.flowmaps[id], design: applyPlaces(content.flowmaps[id].design, p) }]] : []));
  return moved.length ? { ...content, flowmaps: { ...content.flowmaps, ...Object.fromEntries(moved) } } : content;
};

/** A package from before every room had a floor plan sheet and a ceiling plan and a 3D view, with those for each room it shows, and its sheets together by room. Kept with the next change. */
const withPlans = (doc: PackageDoc, tree: ProjectTree, { ceilings, views }: Pick<PackageContent, "ceilings" | "views">) => {
  const floors = withFloors(doc, tree);
  const above = ceilings && !doc.ceilings ? withCeilingParts(floors, newId) : floors;
  return withRoomOrder(views && !doc.views ? withViewParts(above, newId) : above, roomFlowmaps(tree));
};
const roomFlowmaps = (tree: ProjectTree | null | undefined) => (tree?.rooms ?? []).map((r) => r.options.map((o) => o.id));
const withFloors = (doc: PackageDoc, tree: ProjectTree) => {
  if (doc.floors) return doc;
  const lacking = tree.rooms.flatMap((r) => {
    const own = doc.parts.filter((p) => r.options.some((o) => o.id === p.optionId));
    return own.length && !own.some((p) => p.kind === "floor") ? [own[0]!.optionId] : [];
  });
  return withFloorParts(doc, lacking, newId);
};

/** The computer's own file window. Null when nothing is picked. */
const pickFile = (accept: string) =>
  new Promise<File | null>((resolve) => {
    const input = Object.assign(document.createElement("input"), { type: "file", accept });
    input.onchange = () => resolve(input.files?.[0] ?? null);
    input.oncancel = () => resolve(null);
    input.click();
  });

/**
 * A drawing package: its sheets on the left (drag a part to move it), as they
 * print in the middle, and the package's settings, versions and comments on the
 * right. It is always the current package, drawn from the flowmaps as they are
 * now; an older version, from what it kept.
 */
export function DrawingsPage({ packageId }: { packageId: string }) {
  const [pkg, setPkg] = useState<DrawingPackage | null>(null);
  const [content, setContent] = useState<PackageContent | null>(null);
  const [doc, setDoc] = useState<PackageDoc | null>(null);
  const [name, setName] = useState("");
  const [tree, setTree] = useState<ProjectTree | null>(null);
  const [error, setError] = useState("");
  const [sel, setSel] = useState<Selection>(null);
  const [sharing, setSharing] = useState(false);
  /** When the sheets last changed, for the title block. */
  const [changedAt, setChangedAt] = useState("");
  const panelW = usePanelWidths();
  const mayEdit = pkg?.access?.role !== "view";
  const { links, add: addLinks, own: ownLink } = usePlanLinks();

  // ── Undo and redo ───────────────────────────────────────────────────────
  /** The package with every change so far, also those not drawn yet. */
  const docNow = useRef<PackageDoc | null>(null);
  const history = useRef<History>(NO_HISTORY);
  const [{ past, future }, setHistory] = useState<History>(NO_HISTORY);
  /** Changes made in one go are one step. */
  const sameGo = useRef(false);
  const record = useCallback(({ before, after, back = {}, forth = {} }: Pick<Step, "before" | "after"> & Partial<Step>) => {
    history.current = recorded(history.current, { before, after, back, forth, tag: runTag(before, after), at: Date.now() }, sameGo.current);
    sameGo.current = true;
    queueMicrotask(() => (sameGo.current = false));
    setHistory(history.current);
  }, []);

  // ── Load and save ───────────────────────────────────────────────────────
  useEffect(() => {
    let live = true;
    api.drawingPackage(packageId).then(
      async (p) => {
        const t = await api.project(p.projectId);
        if (!live) return;
        setPkg(p);
        setChangedAt(p.changedAt);
        addLinks(p.plans);
        setContent(p.content);
        docNow.current = p.access?.role === "view" ? p.doc : withPlans(p.doc, t, p.content);
        setDoc(docNow.current);
        setHistory((history.current = NO_HISTORY));
        setName(p.name);
        setTree(t);
      },
      () => live && setError("This drawing package couldn't be opened. It may have been deleted, or you may not have access."),
    ).catch(() => live && setError("This drawing package couldn't be opened. Check the connection and try again."));
    return () => void (live = false);
  }, [packageId, addLinks]);
  const moves = useRef<() => Record<string, PlacesPatch> | undefined>(() => undefined);
  const { saveState, queue, flush, waiting } = useDocSave<PackageDoc, Places>(
    useCallback(
      async (patch) => {
        const saved = await api.saveDrawingPackage(packageId, patch);
        addLinks(saved.plans);
        setContent(withMoves(saved.content, moves.current()));
        setChangedAt(saved.changedAt);
      },
      [packageId, addLinks],
    ),
    mergePatches,
  );
  moves.current = () => waiting().places;
  // Draw the flowmaps as they look now, leaving the edits here alone.
  const reload = useCallback(
    () =>
      api.drawingPackage(packageId).then(async (p) => {
        addLinks(p.plans);
        setContent(unlessSame<PackageContent | null>(withMoves(p.content, moves.current())));
        // Its links differ each time; they are kept on their own.
        const { plans: _, ...same } = p;
        setChangedAt(p.changedAt);
        setPkg(unlessSame<DrawingPackage | null>(same));
        // Its flowmaps' names, and when each was last edited.
        setTree(unlessSame<ProjectTree | null>(await api.project(p.projectId)));
      }),
    [packageId, addLinks],
  );
  const hasPlans = Object.keys(links).length > 0;
  useEffect(() => {
    if (!hasPlans) return;
    const timer = setInterval(() => void reload().catch(() => undefined), LINKS_MS);
    return () => clearInterval(timer);
  }, [hasPlans, reload]);
  useEffect(() => {
    let again: ReturnType<typeof setTimeout> | undefined;
    const onShow = () => {
      clearTimeout(again);
      if (document.hidden) return;
      const quiet = () => void reload().catch(() => undefined);
      quiet();
      again = setTimeout(quiet, LAST_SAVE_MS);
    };
    document.addEventListener("visibilitychange", onShow);
    return () => {
      clearTimeout(again);
      document.removeEventListener("visibilitychange", onShow);
    };
  }, [reload]);
  const [refreshing, setRefreshing] = useState(false);
  const refresh = async () => {
    setRefreshing(true);
    try {
      await reload();
      toast("The sheets match the flowmaps as they are now.");
    } catch {
      toast("Couldn't refresh the sheets. Check the connection and try again.");
    } finally {
      setRefreshing(false);
    }
  };
  const put = useCallback(
    (next: PackageDoc) => {
      docNow.current = next;
      setDoc(next);
      queue({ doc: next });
    },
    [queue],
  );
  const update = useCallback(
    (f: (d: PackageDoc) => PackageDoc) => {
      const d = docNow.current;
      const next = d && f(d);
      if (!d || !next || next === d) return;
      put(next);
      record({ before: d, after: next });
    },
    [put, record],
  );
  const rename = (n: string) => {
    setName(n);
    queue({ name: n });
  };

  // ── Versions ────────────────────────────────────────────────────────────
  // What the newest version kept, to say what has changed since, and the one being looked at, if any.
  const [kept, setKept] = useState<Record<string, PackageVersion>>({});
  const [viewing, setViewing] = useState<string | null>(null);
  const latest = pkg?.latestVersion ?? null;
  const asked = useRef(new Set<string>());
  const fetchIssue = useCallback(
    (id: string) => {
      if (asked.current.has(id)) return;
      asked.current.add(id);
      api.packageVersion(packageId, id).then(
        ({ plans, ...i }) => {
          addLinks(plans);
          setKept((m) => ({ ...m, [id]: i }));
          // So that opening it later asks for links that still work.
          if (plans && Object.keys(plans).length) setTimeout(() => asked.current.delete(id), LINKS_MS);
        },
        () => {
          asked.current.delete(id);
          setViewing((v) => (v === id ? (toast("Couldn't open that version. Try again."), null) : v));
        },
      );
    },
    [packageId, addLinks],
  );
  useEffect(() => {
    if (latest) fetchIssue(latest.id);
  }, [latest, fetchIssue]);
  const open = (id: string | null) => {
    if (id) fetchIssue(id);
    setSel(null);
    setViewing(id);
  };

  // ── Draw ────────────────────────────────────────────────────────────────
  // Typing stays quick while the sheets are drawn a moment later. What was dropped on one is drawn at once, so it never shows where it came from.
  const [dropped, setDropped] = useState<PackageDoc | null>(null);
  const later = useDeferredValue(doc);
  const shownDoc = dropped === doc ? doc : later;
  const changedOn = changedAt && new Date(changedAt).toDateString();
  const movedOn = !latest || changedAt > latest.createdAt;
  const draft = useMemo(() => {
    if (!shownDoc || !content || !pkg) return null;
    const input: PackageRenderInput = { content: { ...content, doc: shownDoc }, name, issues: pkg.versions, draft: movedOn, logoUrl: pkg.logoUrl, locale: navigator.language, date: changedOn ? new Date(changedOn).toISOString() : undefined, waiting: mayEdit, team: true, plans: links };
    return renderPackage(input);
  }, [shownDoc, content, pkg, name, mayEdit, links, changedOn, movedOn]);
  const drawIssue = useCallback(
    (id: string) => {
      const issue = kept[id];
      if (!pkg || !issue) return null;
      const issues = pkg.versions.slice(0, pkg.versions.findIndex((i) => i.id === id) + 1);
      return renderPackage({ content: issue.content, name, issues, draft: false, logoUrl: pkg.logoUrl, locale: navigator.language, plans: links });
    },
    [kept, pkg, name, links],
  );
  const latestDrawn = useMemo(() => (latest ? drawIssue(latest.id) : null), [latest, drawIssue]);
  const issueDrawn = useMemo(() => (viewing ? (viewing === latest?.id ? latestDrawn : drawIssue(viewing)) : null), [viewing, latest, latestDrawn, drawIssue]);
  const since = useMemo(() => (latestDrawn && draft ? changedSheets(latestDrawn, draft) : null), [latestDrawn, draft]);
  const issue = pkg?.versions.find((i) => i.id === viewing) ?? null;
  const render = issue ? issueDrawn : draft;
  const canEdit = mayEdit && !issue;

  // ── Devices on the floor plans ──────────────────────────────────────────
  const drawnContent = useMemo(() => (content && doc ? { ...content, doc } : null), [content, doc]);
  const onMove = useCallback(
    (optionId: string, next: RoomDesign) => {
      const before = content?.flowmaps[optionId]?.design;
      const patch = before && placesPatch(before, next);
      if (!patch || isEmptyPatch(patch)) return;
      setContent((c) => (c ? withMoves(c, { [optionId]: patch }) : c));
      queue({ places: { [optionId]: patch } });
      const d = docNow.current;
      if (d) record({ before: d, after: d, back: { [optionId]: placesPatch(next, before) }, forth: { [optionId]: patch } });
    },
    [content, queue, record],
  );
  const onPlace = useCallback(
    (part: PackagePart, next: Placing) => {
      if (!content?.flowmaps[part.optionId]) return;
      onMove(part.optionId, next.design);
      update((d) => withPlanOfPart(d, part, next.plan));
      setDropped(docNow.current);
    },
    [content, onMove, update],
  );
  const pickSheet = useCallback((id: string) => setSel({ kind: "block", id }), []);
  const placing = usePlanPlacing({ content: drawnContent, canEdit, onPlace, onPickSheet: pickSheet });
  const hanging = useWallPlacing({ content: drawnContent, canEdit, onMove, onPlace, onPickSheet: pickSheet });
  const carried = placing.carried ?? hanging.carried;
  const lockPlan = (id: string, locked: boolean) => {
    if (!locked) cropper.hold(id);
    update((d) => ({
      ...d,
      parts: d.parts.map((p) => {
        if (p.id !== id || !p.plan) return p;
        const { unlocked: _was, ...plan } = p.plan;
        return { ...p, plan: locked ? plan : { ...plan, unlocked: true } };
      }),
    }));
  };
  const cleanPlan = (id: string, clean: boolean) => {
    const s = placing.sheetOf(id);
    update((d) => ({ ...d, parts: d.parts.map((p) => (p.id === id && p.plan ? { ...p, plan: { ...p.plan, clean: clean || undefined, sheet: p.plan.sheet ?? (s ? planInPlace(s.plan, s) : undefined) } } : p)) }));
  };
  const changePlan = (id: string, change: Partial<FloorPlan>) => update((d) => ({ ...d, parts: d.parts.map((p) => (p.id === id && p.plan ? { ...p, plan: { ...p.plan, ...change } } : p)) }));
  /** Only the drawing goes, with what was placed on it (Aditya, 2026-12-25). Its sheet waits for another. */
  const removePlan = (part: PackagePart) => {
    update((d) => ({ ...d, parts: d.parts.map(({ plan, ...p }) => (p.id === part.id || !plan ? p : { ...p, plan })) }));
    setDropped(docNow.current);
  };
  // ── Clean up: what is drawn inside the room goes, but its walls (Aditya, 2026-12-25) ──
  /** Whether anything is drawn inside a plan's room, by its key, once looked at. */
  const [messy, setMessy] = useState<Record<string, boolean>>({});
  /** What would go is shown first, picked, and goes once people say so (Aditya, 2026-12-26). */
  const cleanUp = async (part: PackagePart) => {
    const s = stored(part);
    if (!s) return;
    const found = await insideOf(s).catch((e) => (toast(e instanceof Error ? e.message : "The floor plan couldn't be opened. Try again."), null));
    if (!found) return;
    if (found.inside.length) return editPlan(part, undefined, "select", { cleaning: true });
    setMessy((m) => ({ ...m, [s.plan.key]: false }));
    toast("Nothing is drawn inside the room.");
  };
  /** The kept part of a plan in the middle of its sheet, as big as a room lands (Aditya, 2026-12-25): a picture once it is cropped. */
  const landed = (part: PackagePart, plan: FloorPlan) => (content && doc ? landPlan(plan, planSheet(plan, part.optionId, content, part.kind === "ceiling" || part.kind === "page" ? part.kind : "floor"), doc.unit) : plan);
  /** A plan cropped on its sheet keeps its scale and place there: one that was only fitted so far is pinned where it is first. */
  const cropped = (part: PackagePart, plan: FloorPlan) => {
    const was = doc && planOfPart(doc, part);
    if (plan.sheet || !was || !content) return plan;
    return { ...plan, sheet: planInPlace(was, planSheet(was, part.optionId, content, part.kind === "ceiling" || part.kind === "page" ? part.kind : "floor")) };
  };
  // Trace is a one-way step on a picture, as in Figma or Illustrator (Aditya, 2026-12-25): the room is drawn over it with the tools in the toolbar above it, and Done hides the picture under the room.
  const [tracing, setTracing] = useState<string | null>(null);
  const [tip, setTip] = useState<TipId | null>(null);
  /** Whether the picture was hidden when its trace was opened to change it: Esc puts it back so. */
  const wasClean = useRef(false);
  const toolNow = useRef<SheetTool>("select");
  const tracingNow = useRef<string | null>(null);
  tracingNow.current = tracing;
  /** The plans that took another one's place since the package was opened, by their part. */
  const replacedBy = useRef(new Map<string, Replaced>());
  /** A plan's devices, where they belong on it as it is now. `another`: its file just took the place of the one before. */
  const carry = (part: PackagePart, before: FloorPlan, after: FloorPlan, f: PackageContent["flowmaps"][string], another = false): Placing => {
    const old = replacedBy.current.get(part.id);
    const next = carryReplaced(old, before, after, f.design, designLookup(f.design), content?.deviceTypes);
    // One that took a place itself, with its devices as they were put on it, goes by the plan before that.
    const waiting = old && old.from.key !== before.key && JSON.stringify(old.placed) === JSON.stringify(before.placed);
    if (waiting) replacedBy.current.set(part.id, { ...old, placed: next.plan.placed });
    else if (another && before.placed?.length) replacedBy.current.set(part.id, { from: before, placed: next.plan.placed });
    return next;
  };
  /** Cropped on its sheet. */
  const placeCropped = (part: PackagePart, next: Placing, land?: boolean) => {
    const plan = land ? landed(part, next.plan) : cropped(part, next.plan);
    const [before, f] = [doc && planOfPart(doc, part), content?.flowmaps[part.optionId]];
    onPlace(part, before && f && replacedBy.current.has(part.id) ? carry(part, before, plan, f) : { ...next, plan });
  };
  const cropper = usePlanCrop({ placing, selected: !issue && sel?.kind === "block" ? sel.id : undefined, canEdit, tracing, hovering: () => toolNow.current === "select" && !tracingNow.current, onPlace: placeCropped, landedFrame: (part, plan) => (content ? planSheet(landed(part, plan), part.optionId, content, part.kind === "ceiling" || part.kind === "page" ? part.kind : "floor").frame : undefined), onPickSheet: pickSheet, onLock: lockPlan, onRemove: removePlan, onShape: (part) => editPlan(part, "crop"), onOpen: (part) => (part.plan?.page && !part.plan.picture && !drawsRoom(part.plan) ? (workOn(part), true) : false), messy });
  const mover = usePlanMove({ placing, selected: !issue && sel?.kind === "block" ? sel.id : undefined, canEdit: canEdit && !cropper.cropping && !tracing, onPlace });
  // ── The toolbar ─────────────────────────────────────────────────────────
  /** Rigg looked for rooms and there are none; `from` is the size of the bar that said it was looking. */
  const [noRooms, setNoRooms] = useState<{ from: Size | null } | null>(null);
  const [planning, setPlanning] = useState<{ optionId: string; roomName: string; source: PlanSource; partId?: string; start?: PlanStep; /** Worked on with the tools on its sheet, starting with this one, rather than step by step. */ tool?: PlanTool; /** It is opened to pick another room. */ rooms?: boolean; /** It is opened to choose what Clean up takes away. */ cleaning?: boolean; /** Its file was just put on the sheet. */ fresh?: boolean; /** What they were told about it. */ note?: string } | null>(null);
  /** The top of the canvas, for the toolbar that says which room is being edited. */
  const [canvasTop, setCanvasTop] = useState<HTMLElement | null>(null);
  /** What is drawn in a room is being edited (Aditya, 2026-12-26): only its page shows, on a light gray, until Done. */
  const [inRoom, setInRoom] = useState<string | null>(null);
  const roomPage = planning && planning.partId === inRoom ? inRoom : null;
  useEffect(() => {
    if (!planning) setInRoom(null);
  }, [planning]);
  // After the preview has drawn its pages again, which takes this off them.
  useEffect(() => {
    const pages = [...(preview.current?.frame()?.contentDocument?.querySelectorAll<HTMLElement>(".page") ?? [])];
    if (!roomPage || !pages.length) return;
    for (const p of pages) {
      const its = p.dataset.block === roomPage;
      // Hidden, they keep their space, so nothing scrolls.
      p.style.visibility = its ? "" : "hidden";
      p.style.background = its ? palette.neutral[100] : "";
    }
    return () => pages.forEach((p) => ((p.style.visibility = ""), (p.style.background = "")));
  }, [roomPage, render]);
  const onDims = (id: string, change: (dims: SheetDim[]) => SheetDim[]) => {
    update((d) => {
      const part = d.parts.find((p) => p.id === id);
      const plan = part && planOfPart(d, part);
      if (part && plan) return withPlanOfPart(d, part, { ...plan, dims: change(plan.dims ?? []) });
      return { ...d, parts: d.parts.map((p) => (p.id === id ? { ...p, dims: change(p.dims ?? []) } : p)) };
    });
    setDropped(docNow.current);
  };
  /** The button that puts a dimension on every wall that has none (Aditya, 2026-12-26), all in one step to undo. */
  const dimensioning = (id: string) => {
    const s = placing.sheetOf(id);
    if (!s || s.plan.unscaled) return {};
    // Down to the title block, until devices need a legend there.
    const missing = roomDims(s.plan, s.frame, s.fit, s.unit, s.layer).slice(0, Math.max(0, MOST_DIMS - (s.plan.dims?.length ?? 0)));
    return { undimensioned: missing.length, onDimension: () => onDims(id, (dims) => [...dims, ...missing]) };
  };
  const measurable = !!doc?.parts.some((p) => p.plan || p.kind === "elevations");
  const fillable = !!doc?.parts.some((p) => p.plan);
  /** Comments take the right pane, and a click on a sheet leaves one. */
  const [commenting, setCommenting] = useState(false);
  const toolbarOn = canEdit && !planning && !cropper.cropping;
  const toolsOn = toolbarOn && !commenting;
  const tools = useSheetTools({ content: drawnContent, on: toolsOn, placing, hanging, onDims, onPickSheet: pickSheet, drawing: !!tracing && !doc?.parts.find((p) => p.id === tracing)?.plan?.moreRooms?.length, fillable });
  toolNow.current = tools.tool;
  const onToolsDrawn = tools.onDraw;
  // Rooms, doors, windows and gaps are drawn right on the sheet with its tools (Aditya, 2026-12-25).
  const changePlanOf = (id: string, plan: FloorPlan) => {
    update((d) => {
      const part = d.parts.find((p) => p.id === id);
      const was = part && planOfPart(d, part);
      // A color goes along with its room and walls (Aditya, 2026-12-26).
      return part ? withPlanOfPart(d, part, was && was.key === plan.key && was.fills === plan.fills ? { ...plan, fills: carryFills(was, plan) } : plan) : d;
    });
    setDropped(docNow.current);
  };
  const fills = useSheetFills({ placing, on: toolsOn, tool: tools.tool, linkOf: (key) => links[key], onChange: changePlanOf, onPickSheet: pickSheet, onAway: () => tools.choose("select") });
  const onFillsDrawn = fills.onDraw;
  const openings = useSheetOpenings({ placing, tracing, canEdit: canEdit && !cropper.cropping, tool: tools.tool === "door" || tools.tool === "window" || tools.tool === "gap" ? tools.tool : null, onPickSheet: pickSheet, onChange: changePlanOf, onEditTrace: (id) => { const part = doc?.parts.find((p) => p.id === id); if (part) startTrace(part); } });
  const onOpeningsDrawn = openings.onDraw;
  const rooms = useSheetRooms({ placing, tracing, canEdit: toolsOn, tool: tools.tool, linkOf: (key) => links[key], onPickSheet: pickSheet, onChange: changePlanOf, onDone: () => tools.choose("select"), onLeave: () => endTrace(true), peek: openings.peek ?? tools.peek, cut: openings.cut });
  const onRoomsDrawn = rooms.onDraw;
  /** Into trace mode on a picture: the picture shows under whatever room it has, held still, and the toolbar above it has the trace tools. */
  const startTrace = (part: PackagePart) => {
    if (!part.plan || !canEdit) return;
    pickSheet(part.id);
    cropper.hold(part.id);
    wasClean.current = isClean(part.plan);
    if (wasClean.current) changePlan(part.id, { clean: undefined });
    setTracing(part.id);
    tools.choose(drawsRoom(part.plan) ? "select" : "room");
    setTip("trace_done");
  };
  /** Out of it: Done hides the picture under the room; Esc leaves things as they were. */
  const endTrace = (done: boolean) => {
    const id = tracing;
    if (id && done) rooms.keep();
    setTracing(null);
    setTip(null);
    tools.choose("select");
    if (!id) return;
    const plan = docNow.current?.parts.find((p) => p.id === id)?.plan;
    if (!plan) return;
    if (done ? drawsRoom(plan) : wasClean.current) changePlan(id, { clean: true });
  };
  useEffect(() => {
    // Going to another sheet is done with this one, as a click beside the picture is (Aditya, 2026-12-26).
    if (tracing && (!canEdit || planning || sel?.kind !== "block" || sel.id !== tracing)) endTrace(canEdit && !planning);
  });
  // What Auto trace did is told over the drawing it was pressed on.
  const heldBlock = sel?.kind === "block" ? sel.id : null;
  useEffect(() => () => setTip((t) => (t === "trace_auto" ? null : t)), [heldBlock]);
  const traceToolOn: TraceTool | null = tools.tool === "room" ? "wall" : tools.tool === "door" || tools.tool === "window" || tools.tool === "gap" || tools.tool === "auto" ? tools.tool : null;
  // No count of what was marked under the buttons (Aditya, 2026-12-25): only what the tool in hand asks for next.
  const bar = cropper.bar && tracing === cropper.bar.part ? { ...cropper.bar, buttons: traceButtons(traceToolOn, !!doc?.parts.find((p) => p.id === tracing)?.plan?.moreRooms?.length), hint: openings.hint } : cropper.bar && openings.hint ? { ...cropper.bar, hint: openings.hint } : cropper.bar;
  const planTool = (part: PackagePart, tool: BarTool) => {
    if (tool === "trace" || tool === "editTrace") return startTrace(part);
    if (tool === "done") return endTrace(true);
    if (tool === "autoTrace") {
      setTip("trace_auto");
      return void rooms.autoTrace(part.id).then((drawn) => !drawn && setTip((t) => (t === "trace_auto" ? null : t)));
    }
    if (TRACE_TOOLS.includes(tool as TraceTool)) {
      const t: SheetTool = tool === "wall" ? "room" : (tool as SheetTool);
      return tools.choose(tools.tool === t ? "select" : t);
    }
    if (tool === "cropDone") return cropper.finish(true);
    if (tool === "clean") return void cleanUp(part);
    if (tool === "rooms") return editPlan(part, undefined, "select", { rooms: true });
    if (tool === "crop" && cropper.start(part.id)) return;
    return part.plan?.page ? workOn(part, tool === "crop" ? "crop" : "scale") : editPlan(part, "scale");
  };
  // ── Comments ────────────────────────────────────────────────────────────
  const backend = useMemo(() => api.packageComments(packageId), [packageId]);
  const store = usePackageComments(backend, currentCommenter(), undefined, (s) => setChangedAt(s.changedAt));
  const [people, setPeople] = useState<Person[]>(NO_ONE);
  const talked = commenting || !!store.threads?.length;
  // Again as the pane opens: a client may have signed in since.
  useEffect(() => {
    if (talked) api.packagePeople(packageId).then(setPeople, () => undefined);
  }, [talked, commenting, packageId]);
  const commentSheets = render?.pages ?? [];
  const pins = useSheetComments({ store, sheets: commentSheets, pxW: (render?.widthMm ?? 0) * PX_PER_MM, shown: !!render && !issue && !planning && !cropper.cropping && !tracing, commenting });
  const onPinsDrawn = pins.onDraw;
  const comment = (on: boolean) => {
    if (on === commenting) return;
    setCommenting(on);
    if (!on) return;
    if (tracing) endTrace(true);
    if (issue) open(null);
    // Nothing on a sheet stays picked, so that no key changes it meanwhile.
    tools.choose("select");
    tools.unpick();
    placing.setDevice(null);
    hanging.setDevice(null);
    cropper.hold(null);
    setSel(null);
  };
  const [unfolded, setUnfolded] = useState<string | null>(null);
  const linkedComment = useLocation().query.get("comment");
  useLinkedComment(linkedComment, !!render, store, (id) => (comment(true), pins.showThread(id)), (id) => (comment(true), setUnfolded(id)));
  /** Its key works for everyone; the other tools' keys put it down. */
  const commentKey = (e: KeyboardEvent) => {
    if (planning || cropper.cropping || pins.popup || e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey || (e.target as Element | null)?.closest?.("input, textarea, select, [role='dialog'], [role='menu']")) return false;
    const key = e.key.toLowerCase();
    if (key === "c") comment(!commenting);
    else if (!commenting) return false;
    else if (key === "escape" || key === "v") comment(false);
    else if (canEdit && ((key === "d" && measurable) || (key === "t" && content?.notes) || (key === "f" && fillable))) (comment(false), tools.choose(key === "d" ? "dim" : key === "t" ? "note" : "fill"));
    else return false;
    e.preventDefault();
    return true;
  };
  const onNotes = (part: string | null, change: (notes: SheetNote[]) => SheetNote[]) => {
    update((d) => withNotes(d, part, change));
    setDropped(docNow.current);
  };
  const notes = useSheetNotes({
    doc,
    on: toolsOn && !!content?.notes,
    tool: tools.tool,
    onPlaced: () => tools.choose("select"),
    onNotes,
    onPick: () => {
      tools.unpick();
      placing.setDevice(null);
      hanging.setDevice(null);
      cropper.hold(null);
    },
  });
  const onNotesDrawn = notes.onDraw;
  const [onPlansDrawn, onWallsDrawn, onCropDrawn, onMoveDrawn] = [placing.onDraw, hanging.onDraw, cropper.onDraw, mover.onDraw];
  const onDropDrawn = usePlanDrop({
    onFile: (id, file) => planFor(id, file),
    onUpload: (id) => void uploadFor(id),
  });
  // Once the sheets have been clicked, the keys go to their frame. It asks this last, after what is on them.
  const sheetKeys = useRef<(e: KeyboardEvent) => void>(() => undefined);
  const keysOf = useRef<Document | null>(null);
  const onKeysDrawn = useCallback((el: HTMLIFrameElement) => {
    if (!el.contentDocument || keysOf.current === el.contentDocument) return;
    keysOf.current = el.contentDocument;
    keysOf.current.addEventListener("keydown", (e) => sheetKeys.current(e));
  }, []);
  const preview = useRef<PreviewHandle>(null);
  const [{ showGrid }] = useSketchView();
  const dots = canEdit && !issue && showGrid;
  const dotted = useRef(dots);
  dotted.current = dots;
  useEffect(() => void preview.current?.frame()?.contentDocument?.documentElement.classList.toggle("dots", dots), [dots]);
  const onDraw = useCallback((el: HTMLIFrameElement) => (el.contentDocument?.documentElement.classList.toggle("dots", dotted.current), onPinsDrawn(el), onNotesDrawn(el), onFillsDrawn(el), onRoomsDrawn(el), onOpeningsDrawn(el), onToolsDrawn(el), onPlansDrawn(el), onWallsDrawn(el), onCropDrawn(el), onMoveDrawn(el), onDropDrawn(el), onKeysDrawn(el)), [onKeysDrawn, onPinsDrawn, onNotesDrawn, onFillsDrawn, onToolsDrawn, onRoomsDrawn, onPlansDrawn, onWallsDrawn, onOpeningsDrawn, onCropDrawn, onMoveDrawn, onDropDrawn]);

  // ── Parts ───────────────────────────────────────────────────────────────
  const selected = !issue && sel?.kind === "block" ? doc?.parts.find((p) => p.id === sel.id) : undefined;
  const insert = (added: PackagePart[]) => {
    if (!added.length) return;
    update((d) => ({ ...d, parts: insertInRooms(d.parts, added, roomFlowmaps(tree), selected?.id) }));
    showNext.current = added[0]!.id;
    setSel({ kind: "block", id: added[0]!.id });
  };
  // It doesn't ask first: undo brings it back as it was.
  const remove = (id: string) => {
    update((d) => ({ ...d, parts: d.parts.filter((p) => p.id !== id) }));
    setSel(null);
  };
  const move = (id: string, beforeId: string | null) =>
    update((d) => {
      const part = d.parts.find((p) => p.id === id);
      if (!part || id === beforeId) return d;
      const parts = d.parts.filter((p) => p.id !== id);
      const at = beforeId ? parts.findIndex((p) => p.id === beforeId) : parts.length;
      parts.splice(at < 0 ? parts.length : at, 0, part);
      return { ...d, parts };
    });
  // One place up or down in its room, past any parts that have no sheet.
  const nudge = (id: string, by: -1 | 1) => {
    const shown = [...new Set((draft?.pages ?? []).flatMap((p) => p.blockId ?? []))];
    const i = shown.indexOf(id);
    const roomOfPart = (part: string | undefined) => draft?.pages.find((p) => p.blockId === part)?.heading?.id;
    if (i < 0 || !shown[i + by] || roomOfPart(shown[i + by]) !== roomOfPart(id)) return;
    move(id, by < 0 ? shown[i - 1]! : (shown[i + 2] ?? null));
  };
  /** Go a step back or forward, and show what that changed. */
  const travel = (way: typeof undone) => {
    const to = way(history.current);
    const was = docNow.current;
    if (!to || !was) return;
    const back = way === undone;
    const [next, places] = [back ? to.step.before : to.step.after, back ? to.step.back : to.step.forth];
    history.current = to.history;
    setHistory(to.history);
    if (next !== was) put(next);
    setDropped(next);
    if (Object.keys(places).length) {
      setContent((c) => (c ? withMoves(c, places) : c));
      queue({ places });
    }
    placing.setDevice(null);
    hanging.setDevice(null);
    const id = shownBy(was, next);
    if (id && !was.parts.some((p) => p.id === id)) showNext.current = id;
    if (id) setSel({ kind: "block", id });
    else if (sel?.kind === "block" && !next.parts.some((p) => p.id === sel.id)) setSel(null);
  };
  const canTravel = canEdit && !planning && !cropper.cropping;
  const [undo, redo] = [canTravel && past.length ? () => travel(undone) : undefined, canTravel && future.length ? () => travel(redone) : undefined];
  // ── Help ────────────────────────────────────────────────────────────────
  const [guide, setGuide] = useState(false);
  const [keysShown, setKeysShown] = useState(false);
  const hideKeys = useCallback(() => setKeysShown(false), []);
  /** A file being added is asked about in the pane (which page, which steps), so the guide stands aside meanwhile. */
  const guiding = guide && mayEdit && !commenting && !(planning && !planning.tool);
  const helpKey = (e: KeyboardEvent) => {
    if (e.key !== "?" || e.metaKey || e.ctrlKey || e.defaultPrevented || !mayEdit || (e.target as Element | null)?.closest?.("input, textarea, select, [role='dialog']")) return false;
    e.preventDefault();
    setKeysShown(true);
    return true;
  };
  /** The keys for the sheets themselves, once nothing on one wants them. */
  const sheetKey = (e: KeyboardEvent) => {
    if (helpKey(e) || commentKey(e)) return;
    const mod = e.metaKey || e.ctrlKey;
    const key = e.key.toLowerCase();
    const travels = mod && !e.altKey && (key === "z" || (key === "y" && !e.shiftKey));
    // A checkbox has no undo of its own, so right after a tick the keys still work.
    if (planning || e.defaultPrevented || (e.target as Element | null)?.closest?.(`${travels ? "input:not([type=checkbox])" : "input"}, textarea, select, [role='dialog']`) || !canEdit) return;
    if (travels) {
      e.preventDefault();
      (key === "y" || e.shiftKey ? redo : undo)?.();
    } else if (!selected || cropper.cropping || commenting) return;
    else if (tracing) {
      // Esc leaves trace mode once the tool is down; Enter is Done. Delete is for a corner or an opening, never the sheet.
      if (key === "escape") endTrace(false);
      else if (key === "enter") endTrace(true);
      else return;
      e.preventDefault();
    } else if (key === "delete" || key === "backspace") {
      e.preventDefault();
      remove(selected.id);
    } else if (mod && (e.key === "ArrowUp" || e.key === "ArrowDown")) {
      e.preventDefault();
      nudge(selected.id, e.key === "ArrowUp" ? -1 : 1);
    }
  };
  sheetKeys.current = sheetKey;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // A floor plan being added or changed has keys of its own.
      if (planning) return void helpKey(e);
      if (notes.onKey(e) || rooms.onKey(e) || openings.onKey(e) || tools.onKey(e) || mover.onKey(e) || cropper.onKey(e) || placing.onKey(e) || hanging.onKey(e)) return;
      sheetKey(e);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  // ── Menus and downloads ─────────────────────────────────────────────────
  const [addAt, setAddAt] = useState<{ x: number; y: number } | null>(null);
  const [menu, setMenu] = useState<{ at: { x: number; y: number }; id: string } | null>(null);
  const flowmaps = (tree?.rooms ?? []).flatMap((r) => r.options.map((o) => ({ id: o.id, label: `${r.name} · ${o.name}`, editedAt: o.editedAt ?? o.updatedAt })));
  const has = (kind: PackagePartKind, optionId: string) => !!doc?.parts.some((p) => p.kind === kind && p.optionId === optionId);
  const linked = flowmaps.filter((f) => doc?.parts.some((p) => p.optionId === f.id));
  // ── Floor plans ─────────────────────────────────────────────────────────
  // One for each room, kept on the flowmap the package shows for it.
  /** Its steps' own part of the settings. */
  const [panel, setPanel] = useState<HTMLElement | null>(null);
  const planRooms = (tree?.rooms ?? []).flatMap((r) => {
    const part = doc?.parts.find((p) => p.kind === "floor" && r.options.some((o) => o.id === p.optionId));
    const optionId =
      part?.optionId ??
      r.options.find((o) => doc?.parts.some((p) => p.optionId === o.id))?.id ??
      defaultPackageFlowmaps([{ flowmaps: r.options.map((o) => ({ id: o.id, approved: o.status === "approved", updatedAt: o.updatedAt })) }])[0];
    return optionId ? [{ id: r.id, name: r.name, optionId, part }] : [];
  });
  const roomOf = (part: PackagePart) => planRooms.find((r) => r.optionId === part.optionId)?.name ?? content?.flowmaps[part.optionId]?.roomName ?? "";
  const isPlan = (part?: PackagePart) => part?.kind === "floor" || part?.kind === "page" || part?.kind === "ceiling";
  const nounOf = (part?: PackagePart) => (part?.kind === "ceiling" ? "ceiling plan" : part?.kind === "page" ? "drawing" : "floor plan");
  /** What is drawn from a room's floor plan, on sheets of their own: its 3D view and its ceiling plan. */
  const fromFloor = (optionId: string): PackagePart[] => (["view", "ceiling"] as const).filter((kind) => content?.[`${kind}s`] && !has(kind, optionId)).map((kind) => ({ id: partId(), kind, optionId }));
  /** An empty floor plan sheet for a room that has none, and what is drawn from it. */
  const addFloor = (optionId: string) => insert([{ id: partId(), kind: "floor", optionId }, ...fromFloor(optionId)]);
  /** An empty sheet with a title block, to name and put a drawing on. */
  const addPage = (optionId: string) => {
    const id = partId();
    insert([{ id, kind: "page", optionId, name: "New drawing" }]);
    naming.current = id;
  };
  const naming = useRef<string | null>(null);
  /** The plan a part shows, to edit it or to line up the one that replaces it. */
  const stored = (part: PackagePart, plan = doc ? planOfPart(doc, part) : undefined) => (plan && links[plan.key] ? { plan, link: links[plan.key]!, full: plan.full ? links[plan.full] : undefined } : undefined);
  // Once a room is selected, look whether there is anything inside it to clean up, so the button can say.
  const barPart = cropper.bar && doc?.parts.find((p) => p.id === cropper.bar!.part);
  const barPlan = barPart && stored(barPart);
  const barKey = barPlan && cleansUp(barPlan.plan) && (!barPlan.plan.full || barPlan.full) ? barPlan.plan.key : undefined;
  useEffect(() => {
    if (!barKey || !barPlan || barKey in messy) return;
    let live = true;
    insideOf(barPlan).then((found) => live && found && setMessy((m) => (barKey in m ? m : { ...m, [barKey]: found.inside.length > 0 })), () => undefined);
    return () => void (live = false);
    // Looked at once for each stored file.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [barKey]);
  const addPlan = async (r: { optionId: string; name: string }, partId?: string) => {
    const file = await pickFile(PLAN_FILES);
    if (!file) return;
    // Its rooms are picked again, with the other sheets in view.
    setInRoom(null);
    setPlanning({ optionId: r.optionId, roomName: r.name, source: { file }, partId });
  };
  const planFor = (id: string, file: File) => {
    const part = doc?.parts.find((p) => p.id === id);
    if (part && canEdit) setPlanning({ optionId: part.optionId, roomName: roomOf(part), source: { file }, partId: id });
  };
  const uploadFor = async (id: string) => {
    const file = await pickFile(PLAN_FILES);
    if (file) planFor(id, file);
  };
  const editPlan = (part: PackagePart, start?: PlanStep, tool?: PlanTool, how: { rooms?: boolean; cleaning?: boolean } = {}) => {
    const source = stored(part);
    if (!source) return toast("The floor plan is still loading. Try again in a moment.");
    setPlanning({ optionId: part.optionId, roomName: roomOf(part), source, partId: part.id, start, tool, ...how });
    // The sheet shows through until the tool has read the page, so the drawing's handles go now rather than a moment later; closing selects it again.
    setSel(null);
  };
  /** A plan is worked on with tools, right on its sheet. One added in steps, before that or in the place of another, is still changed that way. */
  const workOn = (part: PackagePart, tool: PlanTool = "select") => (part.plan?.page ? editPlan(part, undefined, tool) : editPlan(part));
  /** Put a plan as it is now in the package, with the devices where they belong on it. */
  const putPlan = (made: FloorPlan, blob?: Blob, another = false) => {
    if (!planning) return undefined;
    if (blob) ownLink(made.key, blob);
    const id = planning.partId ?? partId();
    const was = doc?.parts.find((p) => p.id === id);
    const old = was && doc ? planOfPart(doc, was) : undefined;
    // With another scale, or drawn afresh, it stays where it was and as big.
    const at = old && was && content && old.key === made.key && JSON.stringify(made.sheet) === JSON.stringify(old.sheet) && (old.mmPerUnit !== made.mmPerUnit || (isClean(made) && !isClean(old) && !made.sheet)) ? planInPlace(old, planSheet(old, was.optionId, content, was.kind === "ceiling" || was.kind === "page" ? was.kind : "floor"), made.mmPerUnit) : made.sheet;
    const plan = at === made.sheet ? made : { ...made, sheet: at };
    const f = content?.flowmaps[planning.optionId];
    const part: PackagePart = { id, kind: "floor", optionId: planning.optionId, plan };
    // Its first plan brings its elevations along (Aditya, 2026-12-26), unless they are there already.
    const faces = !was?.plan && !has("elevations", part.optionId) ? packageParts([part.optionId], partId, ["elevations"]) : [];
    // A room added now has its 3D view and its ceiling plan from here on too.
    const added = [part, ...faces, ...fromFloor(part.optionId)];
    // Always ahead of its room's elevations, whatever is selected.
    if (was?.kind === "ceiling" || was?.kind === "page") {
      // It is a page of its own. The flowmap's walls stay with the floor plan.
      const own = old && f ? carry(was, old, plan, f, another).plan : plan;
      update((d) => ({ ...d, parts: d.parts.map((p) => (p.id === id ? { ...p, plan: own } : p)) }));
    } else if (was?.plan && f) onPlace(was, carry(was, was.plan, plan, f, another));
    else update((d) => ({ ...d, parts: was ? insertInRooms(d.parts.map((p) => (p.id === id ? { ...p, plan } : p)), faces, roomFlowmaps(tree)) : insertInRooms(d.parts, added, roomFlowmaps(tree)) }));
    return id;
  };
  /** Select a plan's sheet. A new one is brought into view; one worked on in place stays where it is. */
  const showPlan = (id: string) => {
    if (!planning?.partId) showNext.current = id;
    setSel({ kind: "block", id });
    cropper.hold(id);
  };
  const planDone = (made: FloorPlan, blob?: Blob) => {
    const id = putPlan(made, blob);
    setPlanning(null);
    if (id) showPlan(id);
  };
  /** A page just dropped is on its sheet; the tools for it are at hand. A picture is cropped to the room right away instead (Aditya, 2026-12-25). */
  const planLanded = (plan: FloorPlan, { blob, picture, note }: Landed) => {
    const id = putPlan(plan, blob, true);
    if (!id || !planning) return;
    showPlan(id);
    // What says it is loading stays until the picture is on the sheet, so the empty page never shows again in between.
    if (picture) setCropNext(id);
    else setPlanning({ ...planning, partId: id, source: { plan, link: URL.createObjectURL(blob) }, tool: "select", fresh: true, note });
    if (note) toast(note);
  };
  /** A picture that just landed, to open in crop mode once its sheet is drawn. */
  const [cropNext, setCropNext] = useState<string | null>(null);
  useEffect(() => {
    if (!cropNext) return;
    const part = doc?.parts.find((p) => p.id === cropNext);
    if (part && placing.sheetOf(cropNext) && preview.current?.frame()?.contentDocument?.querySelector(`.page[data-block="${cropNext}"] .fig > svg`)) {
      setCropNext(null);
      setPlanning(null);
      cropper.start(cropNext, true);
    }
  });
  /** Draw a ceiling plan on its room's floor plan again, with its devices where they are. */
  const onFloorPlan = (part: PackagePart) => {
    const f = content?.flowmaps[part.optionId];
    const floor = doc?.parts.find((p) => p.kind === "floor" && p.optionId === part.optionId);
    if (!f || !floor?.plan || !part.plan) return;
    const plan = takeCeiling(floor.plan, part.plan, f.design, designLookup(f.design));
    const put = (above: FloorPlan | undefined, below: FloorPlan) => update((d) => ({ ...d, parts: d.parts.map((p) => (p.id === part.id ? { ...p, plan: above } : p.id === floor.id ? { ...p, plan: below } : p)) }));
    put(undefined, plan);
    toast("The ceiling plan is on the floor plan again.", { label: "Undo", run: () => put(part.plan, floor.plan!) });
  };
  const openPart = (id: string) => {
    const part = issue ? undefined : doc?.parts.find((p) => p.id === id);
    if (isPlan(part)) {
      if (!canEdit || !part?.plan?.unlocked) return;
      // A traced room opens its trace to change, with the picture back under it (Aditya, 2026-12-25); a picture is cropped on its sheet instead.
      if (part.plan.page && drawsRoom(part.plan)) return startTrace(part);
      if (part.plan.picture) return;
      return workOn(part);
    }
    if (part && flowmaps.some((f) => f.id === part.optionId)) openFile(partLink(part).to);
  };
  /** Whether a flowmap's room has a floor plan, and devices on its ceiling. */
  const hangsIn = (optionId: string) => {
    const [f, plan] = [content?.flowmaps[optionId], doc?.parts.find((p) => p.kind === "floor" && p.optionId === optionId)?.plan];
    return !!content?.ceilings && !!f && !!plan && planDevices(plan, f.design, designLookup(f.design), content.deviceTypes).ceiling > 0;
  };
  /** The flowmaps whose rooms can be drawn in 3D: traced or found, and with a scale. */
  const viewable = flowmaps.filter((f) => canView(doc?.parts.find((p) => p.kind === "floor" && p.optionId === f.id)?.plan));
  const allOf = (optionId: string) => FLOWMAP_PARTS.filter((k) => !has(k.kind, optionId)).map((k) => ({ id: partId(), kind: k.kind, optionId }));
  const addItems: MenuItem[] = [
    ...(content?.pages ? [{ label: "New drawing page", disabled: !planRooms.length, items: planRooms.map((r) => ({ label: r.name, onSelect: () => addPage(r.optionId) })) }, "separator" as const] : []),
    { label: packagePart("floor").label, disabled: !planRooms.length, items: planRooms.map((r) => ({ label: r.name, disabled: !!r.part, onSelect: () => addFloor(r.optionId) })) },
    ...(content?.views ? [{ label: packagePart("view").label, disabled: !viewable.length, items: viewable.map((f) => ({ label: f.label, disabled: has("view", f.id), onSelect: () => insert([{ id: partId(), kind: "view", optionId: f.id }]) })) }] : []),
    ...FLOWMAP_PARTS.map(
      (k): MenuItem => ({
        label: k.label,
        disabled: !flowmaps.length,
        items: flowmaps.map((f) => ({ label: f.label, disabled: has(k.kind, f.id), onSelect: () => insert([{ id: partId(), kind: k.kind, optionId: f.id }]) })),
      }),
    ),
    {
      label: packagePart("ceiling").label,
      // It is drawn on the room's floor plan, and only for what hangs there.
      disabled: !flowmaps.some((f) => hangsIn(f.id)),
      items: flowmaps.filter((f) => hangsIn(f.id)).map((f) => ({ label: f.label, disabled: has("ceiling", f.id), onSelect: () => insert([{ id: partId(), kind: "ceiling", optionId: f.id }]) })),
    },
    "separator",
    { label: "Every drawing of", disabled: !flowmaps.length, items: flowmaps.map((f) => ({ label: f.label, disabled: !allOf(f.id).length, onSelect: () => insert(allOf(f.id)) })) },
  ];
  const sheetMenu = (id: string): MenuItem[] => {
    const part = doc?.parts.find((p) => p.id === id);
    const open: MenuItem[] = part?.kind === "ceiling" && !part.plan ? (canEdit ? [{ label: "Use another page…", onSelect: () => void uploadFor(id) }] : []) : part && isPlan(part) ? (!canEdit ? [] : !part.plan ? [{ label: `Upload ${nounOf(part)}…`, onSelect: () => void uploadFor(id) }] : [...(part.plan?.unlocked ? [{ label: `Edit ${nounOf(part)}`, onSelect: () => workOn(part) }] : []), { label: `${part.plan?.unlocked ? "Lock" : "Unlock"} ${nounOf(part)}`, onSelect: () => lockPlan(part.id, !!part.plan?.unlocked) }]) : part && flowmaps.some((f) => f.id === part.optionId) ? [{ label: partLink(part).label, onSelect: () => openPart(id) }] : [];
    if (!canEdit) return open;
    return [
      ...open,
      ...(open.length ? (["separator"] as const) : []),
      { label: "Move up", hint: "⌘↑", onSelect: () => nudge(id, -1) },
      { label: "Move down", hint: "⌘↓", onSelect: () => nudge(id, 1) },
      "separator",
      { label: "Add after", items: addItems },
      "separator",
      { label: "Delete page", hint: "⌫", danger: true, onSelect: () => remove(id) },
    ];
  };
  const [busy, setBusy] = useState(false);
  const download = async () => {
    if (!render || !pkg) return;
    setBusy(true);
    try {
      await printHtml(render.html);
      void api.exported("project", pkg.projectId, "pdf", "drawings");
    } catch {
      toast("Couldn't build the PDF. Try again.");
    } finally {
      setBusy(false);
    }
  };
  /** One room's elevations on their own. */
  const exportWalls = async (part: PackagePart, format: "pdf" | "dxf") => {
    const f = content?.flowmaps[part.optionId];
    if (!f || !draft || !doc) return;
    try {
      await exportElevations(format, hanging.partOf(part.id)?.walls ?? [], packageCloseUps(f.design, content, part), (title) => sheetsDocument(draft.head, sheetsOf(part.id).map((p) => p.html), title), {
        optionId: part.optionId,
        room: { name: f.roomName, code: f.roomCode },
        name: f.name,
        unit: doc.unit,
      });
    } catch (e) {
      console.error(e);
      toast("Couldn't make that file. Try again, or pick another format.");
    }
  };
  /** Something that is to have the last changes too. */
  const onceSaved = async (then: () => void) => {
    setBusy(true);
    const saved = await flush();
    setBusy(false);
    if (saved) then();
    else toast("Your last changes aren't saved yet. Check the connection and try again.");
  };
  /** The version being named: a new one, or one there is. */
  const [labeling, setLabeling] = useState<"new" | "old" | null>(null);
  const label = async ({ name: called, description }: { name: string; description: string }) => {
    const p = labeling === "old" && issue ? await api.labelPackageVersion(packageId, issue.id, { name: called, description }) : await api.savePackageVersion(packageId, { name: called, description, date: today() });
    setPkg(p);
    setChangedAt(p.changedAt);
    setLabeling(null);
    toast(labeling === "old" ? "Version updated" : `Saved "${called}"`);
  };
  const removeVersion = async () => {
    if (!issue) return;
    if (!(await confirmDialog({ title: `Delete "${versionName(issue)}"?`, body: "The sheets it kept are deleted. The current drawings stay as they are.", action: "Delete version", danger: true }))) return;
    await api.removePackageVersion(packageId, issue.id).then(
      (p) => (setPkg(p), setViewing(null)),
      (e) => toast(e instanceof Error ? e.message : "Couldn't delete the version."),
    );
  };
  /** Its sheets again, as they were set up then. The flowmaps are drawn as they are now: they have versions of their own. */
  const restoreVersion = () => {
    const was = issue && kept[issue.id]?.content.doc;
    if (!was || !tree || !content) return;
    setViewing(null);
    setSel(null);
    update(() => withPlans(was, tree, content));
    toast("Sheets restored. The flowmaps stay as they are now.", { label: "Undo", run: () => travel(undone) });
  };

  // A sheet just added is brought into view once it is drawn.
  const showNext = useRef<string | null>(null);
  useEffect(() => {
    const i = draft?.pages.findIndex((p) => p.blockId === showNext.current) ?? -1;
    if (!showNext.current || i < 0) return;
    showNext.current = null;
    // After the preview has put the new pages in.
    requestAnimationFrame(() => preview.current?.scrollTo(i));
  }, [draft]);
  const pick = (s: Selection, page?: number) => {
    setSel(s);
    if (page !== undefined) preview.current?.scrollTo(page);
  };

  useTabTitle(pkg ? name : null);
  if (error)
    return (
      <div className="shell">
        <EditorHeader left={<span>Drawing package</span>} />
        <div className="empty">{error}</div>
      </div>
    );
  if (!pkg || !doc || !tree || !content || !render) return <EditorLoading kind="drawings" />;

  const fileMenu = (startRename: () => void): MenuItem[] => [
    ...(mayEdit
      ? ([
          { label: "Rename", onSelect: startRename },
          { label: "Duplicate", onSelect: () => void api.duplicateDrawingPackage(packageId).then((c) => navigate(`/drawings/${c.id}`), () => toast("Couldn't duplicate the drawing package.")) },
          "separator",
        ] satisfies MenuItem[])
      : []),
    { label: "Open project", onSelect: () => navigate(`/projects/${pkg.projectId}?tab=drawings`) },
    ...(mayEdit
      ? ([
          "separator",
          { label: "Delete drawing package", danger: true, onSelect: () => void deleteDrawings({ ...pkg, name }).then((gone) => gone && navigate(`/projects/${pkg.projectId}?tab=drawings`, { replace: true })) },
        ] satisfies MenuItem[])
      : []),
  ];

  const pxW = render.widthMm * PX_PER_MM;
  const pxH = render.heightMm * PX_PER_MM;
  const live = { ...content, doc };
  const warnings = packageWarnings(live).filter((w) => doc.parts.some((p) => p.optionId === w.optionId));
  const sheetsOf = (id: string) => draft?.pages.filter((p) => p.blockId === id) ?? [];
  const partName = (p: PackagePart) => `${partLabel(p)} · ${flowmaps.find((f) => f.id === p.optionId)?.label ?? "missing flowmap"}`;
  const missing = doc.parts.filter((p) => !flowmaps.some((f) => f.id === p.optionId));
  // A room without anything on its ceiling isn't missing its drawing, and one that isn't traced has no 3D view yet.
  const noSheet = [...(draft?.empty ?? []).filter((p) => p.kind !== "ceiling" && p.kind !== "view"), ...missing];
  const planningPart = doc.parts.find((p) => p.id === planning?.partId);
  const planningOld = planningPart && planOfPart(doc, planningPart);

  return (
    <div className="shell folded" style={{ "--left-w": `${panelW.width("pages")}px`, "--right-w": `${panelW.width("doc")}px` } as CSSProperties}>
      <EditorHeader
        panes={{ left: !roomPage, right: panelW.width("doc") }}
        left={<FileName name={name} project={tree.name} readOnly={!mayEdit} onRename={rename} menu={fileMenu} label="Drawing package" kind="drawings" />}
        right={
          <>
            {mayEdit ? (
              <SaveStatus state={saveState} />
            ) : (
              <span className="chip" title="You can open and read this drawing package, but not change it.">
                <Icon name="eye" size="sm" /> View only
              </span>
            )}
            <AccountMenu />
            <button className="btn" disabled={busy} onClick={() => void download()} title="Save the sheets as a PDF (opens the print dialog: choose Save as PDF)">
              <Icon name="pdf" size="sm" /> <span className="btn-label">Download PDF</span>
            </button>
            {mayEdit && pkg.access?.canShare !== false && (
              <button className="btn primary" disabled={busy || !doc.parts.length} onClick={() => void onceSaved(() => setSharing(true))} title="Let a client see these drawings and comment on them">
                Share
              </button>
            )}
          </>
        }
      />

      <div className={`workspace pp-workspace${roomPage ? " no-left in-room" : ""}`}>
        <PanelHandle side="pages" width={panelW.width("pages")} other={panelW.width("doc")} onResize={(w) => panelW.set("pages", w)} />
        <PanelHandle side="doc" width={panelW.width("doc")} other={panelW.width("pages")} onResize={(w) => panelW.set("doc", w)} />
        <aside className="panel left pp-pages" aria-label="Sheets" inert={!!planning}>
          <div className="panel-head">
            <span className="grow">Sheets</span>
            <span className="faint w-regular">{render.pages.filter((p) => !p.waiting).length}</span>
            {canEdit && (
              <button className="icon-btn" title="Add drawings" aria-label="Add drawings" onClick={(e) => setAddAt({ x: e.currentTarget.getBoundingClientRect().left, y: e.currentTarget.getBoundingClientRect().bottom })}>
                <Icon name="plus" size="sm" />
              </button>
            )}
          </div>
          <PageList
            groups={groupPages(render.pages)}
            head={render.head}
            pxW={pxW}
            pxH={pxH}
            thumbW={thumbWidth(panelW.width("pages"))}
            sel={sel}
            canEdit={canEdit}
            onPick={(...to) => {
              // Clicked there, it is the sheet itself that is meant.
              cropper.hold(null);
              placing.setDevice(null);
              pick(...to);
            }}
            onMove={move}
            onMoveHeading={(id, before) => update((d) => ({ ...d, parts: moveRoom(d.parts, roomFlowmaps(tree), id, before) }))}
            onMenu={(id, at) => !issue && setMenu({ id, at })}
            onOpen={issue ? undefined : openPart}
          />
        </aside>

        <main className="stage pp-stage">
          {issue && (
            <div className="pp-banner" role="status">
              <Icon name="info" size="sm" />
              <span className="grow">
                {versionName(issue)}, {day(issue.date)}
              </span>
              <button className="btn" onClick={() => open(null)}>
                Back to the current version
              </button>
            </div>
          )}
          {/* A page being edited shows whole, except for setting the scale: that measures what is in view, so nothing moves (Aditya, 2026-12-26). */}
          <Preview ref={preview} head={render.head} pages={render.pages} pxW={pxW} fills whole={planning?.partId && planning.tool !== "scale" ? { partId: planning.partId, pxH } : undefined} sel={sel} headRoom={!!issue} css={SHEET_CSS} onDraw={onDraw} onOpen={openPart} onPick={(id, kind) => setSel(id ? { kind: "block", id } : kind === "cover" ? { kind: "cover" } : null)} />
          {canEdit && !planning && !commenting && bar && (
            <PlanBar
              at={bar}
              tip={tracing === bar.part || tip === "trace_auto" ? tip : null}
              onTipClose={() => setTip(null)}
              onTool={(tool) => {
                const part = doc.parts.find((p) => p.id === cropper.bar!.part);
                if (part) planTool(part, tool);
              }}
              onScroll={(by) => preview.current?.frame()?.contentWindow?.scrollBy({ top: by, behavior: "instant" })}
            />
          )}
          {!mayEdit && !issue && <ReadToolbar commenting={commenting} onComment={comment} />}
          {toolbarOn && <SheetToolbar commenting={commenting} onComment={comment} tools={tools} fills={fills} fillable={fillable} measurable={measurable} notable={!!content.notes} hint={rooms.hint || openings.hint || tools.hint} undo={undo} redo={redo} />}
          {planning && (
            <OnSheet over={() => preview.current?.frame() ?? null} partId={planning.partId} fresh={"file" in planning.source} paper={doc.paper} head={render.head} html={render.pages.find((p) => p.blockId === planning.partId && planning.partId)?.html}>
              {planning.tool && "plan" in planning.source ? (
                <PlanEditor
                  packageId={packageId}
                  roomName={planning.roomName}
                  unit={doc.unit}
                  source={planning.source}
                  start={planning.tool}
                  rooms={planning.rooms}
                  fresh={planning.fresh}
                  cleaning={planning.cleaning}
                  noun={nounOf(planningPart)}
                  panel={panel}
                  top={canvasTop}
                  onRoom={() => setInRoom(planning.partId ?? null)}
                  sheetOf={(plan) => planSheet(plan, planning.optionId, content, planningPart?.kind === "ceiling" || planningPart?.kind === "page" ? planningPart.kind : "floor")}
                  onSave={(plan, blob) => void putPlan(plan, blob)}
                  onStraighten={() => planningPart && editPlan(planningPart, "crop")}
                  onNone={(from) => setNoRooms({ from })}
                  onReplace={() => void addPlan({ optionId: planning.optionId, name: planning.roomName }, planning.partId)}
                  onClose={() => (setPlanning(null), planning.partId && (setSel({ kind: "block", id: planning.partId }), cropper.hold(planning.partId)))}
                />
              ) : "file" in planning.source && (isPdf(planning.source.file) || isCad(planning.source.file.name) || isPicture(planning.source.file)) ? (
                <PlanLanding packageId={packageId} roomName={planning.roomName} file={planning.source.file} panel={panel} onClose={() => setPlanning(null)} onLanded={planLanded} />
              ) : (
                <FloorPlanSteps packageId={packageId} roomName={planning.roomName} unit={doc.unit} source={planning.source} start={planning.start} replacing={!!planningOld} noun={nounOf(planningPart)} panel={panel} onClose={() => setPlanning(null)} onDone={planDone} />
              )}
            </OnSheet>
          )}
          <div ref={setCanvasTop} className="fp-top" />
          {noRooms && canvasTop?.parentElement && <NoRooms from={noRooms.from} canvas={canvasTop.parentElement} onClose={() => setNoRooms(null)} />}
          <HelpMenu canEdit={canEdit} onGuide={mayEdit ? () => (comment(false), setGuide(true)) : undefined} onShortcuts={mayEdit ? () => setKeysShown(true) : undefined} />
        </main>

        <aside className={`panel right pp-inspector${guiding ? " guiding" : ""}`} aria-label={guiding ? "Guide" : commenting ? "Comments" : "Settings"}>
          {guiding && <DrawingGuide onClose={() => setGuide(false)} />}
          {planning ? (
            <div ref={setPanel} />
          ) : commenting ? (
            <MentionPeople.Provider value={people}>
              <SheetCommentsPanel store={store} sheets={commentSheets} comments={pins} unfolded={unfolded} onUnfold={setUnfolded} onClose={() => comment(false)} />
            </MentionPeople.Provider>
          ) : selected ? (
            <>
              <div className="panel-head">
                <button className="icon-btn" title="Package settings" aria-label="Back to package settings" onClick={() => setSel(null)}>
                  <Icon name="back" size="sm" />
                </button>
                <span className="grow ellipsis">{partLabel(selected)}</span>
              </div>
              <div className="section">
                {selected.kind === "page" && canEdit && (
                  <Field label="Drawing name">
                    <input
                      key={selected.id}
                      ref={(el) => {
                        if (!el || naming.current !== selected.id) return;
                        naming.current = null;
                        el.focus();
                        el.select();
                      }}
                      className="input"
                      value={selected.name ?? ""}
                      placeholder={packagePart("page").label}
                      maxLength={120}
                      title="Shown in the title block and the sheet index"
                      aria-label="Drawing name"
                      onChange={(e) => update((d) => ({ ...d, parts: d.parts.map((p) => (p.id === selected.id ? { ...p, name: e.target.value } : p)) }))}
                    />
                  </Field>
                )}
                <p>{isPlan(selected) ? roomOf(selected) : flowmaps.find((f) => f.id === selected.optionId)?.label}</p>
                <p className="faint">
                  {selected.kind === "page" && !selected.plan ? `${sheetsOf(selected.id)[0]?.number ?? ""} is empty. Drop a file on it, or upload it here. It can be a PDF, a DWG or DXF drawing, or a picture. Left empty, it prints with its title block only.` : selected.kind === "floor" && !selected.plan ? "No floor plan yet. Drop the file on the sheet, or upload it here. It can be a PDF, a DWG or DXF drawing, or a picture." : sheetsOf(selected.id).length ? `${count(sheetsOf(selected.id).length, "sheet")}: ${sheetsOf(selected.id).map((p) => p.number).join(", ")}` : "No sheets yet"}
                </p>
                {selected.plan && (
                  <p className="faint">
                    From {selected.plan.name || "a file"}
                    {selected.plan.page && !isCad(selected.plan.name) ? `, page ${selected.plan.page}` : ""}.{selected.plan.picture ? " Kept as a picture." : ""}
                    {selected.plan.room.length ? "" : " The room isn't outlined yet."}
                  </p>
                )}
                {selected.kind === "ceiling" && !selected.plan && sheetsOf(selected.id).length > 0 && (
                  <>
                    <p className="faint">Drawn on the room's floor plan. A new crop or scale there shows here too.</p>
                    {canEdit && (
                      <button className="btn" title="Such as the architect's lighting or ceiling plan. It takes over the crop, scale and devices" onClick={() => void uploadFor(selected.id)}>
                        <Icon name="upload" size="sm" /> Use another page
                      </button>
                    )}
                  </>
                )}
                {selected.kind === "ceiling" && selected.plan && canEdit && doc.parts.some((p) => p.kind === "floor" && p.optionId === selected.optionId && p.plan) && (
                  <button className="btn" onClick={() => onFloorPlan(selected)}>
                    <Icon name="undo" size="sm" /> Use the floor plan
                  </button>
                )}
                {(selected.kind === "floor" || selected.kind === "page") && !selected.plan && canEdit && (
                  <div className="btn-row">
                    <button className="btn primary" onClick={() => void uploadFor(selected.id)}>
                      Upload {nounOf(selected)}
                    </button>
                  </div>
                )}
                {selected.plan && canEdit && (
                  <PlanTools
                    part={selected.id}
                    noun={nounOf(selected)}
                    plan={selected.plan}
                    unit={doc.unit}
                    cropper={cropper}
                    mover={mover}
                    openings={openings}
                    rooms={rooms}
                    tracing={tracing === selected.id}
                    onLock={(locked) => lockPlan(selected.id, locked)}
                    onEdit={(step) => (selected.plan?.page ? workOn(selected) : editPlan(selected, step))}
                    {...dimensioning(selected.id)}
                    onSpace={(change) => changePlan(selected.id, change)}
                    onClean={(clean) => cleanPlan(selected.id, clean)}
                    onReplace={() => void addPlan({ optionId: selected.optionId, name: roomOf(selected) }, selected.id)}
                  />
                )}
                {!isPlan(selected) && (
                  <div className="btn-row">
                    {selected.kind === "elevations" && sheetsOf(selected.id).length > 0 && <ExportElevations onExport={(format) => void exportWalls(selected, format)} />}
                    {flowmaps.some((f) => f.id === selected.optionId) && (
                      <a className="btn" {...fileLinkProps(partLink(selected).to)}>
                        <Icon name="flow" size="sm" /> {partLink(selected).label}
                      </a>
                    )}
                  </div>
                )}
              </div>
              {canEdit && isPlan(selected) && selected.kind !== "page" && <FloorDevices part={selected.id} unit={doc.unit} placing={placing} />}
              {canEdit && selected.kind === "view" && content && <CornerChoice part={selected} content={{ ...content, doc }} onChange={(corner) => update((d) => ({ ...d, parts: d.parts.map((p) => (p.id === selected.id ? { ...p, corner } : p)) }))} />}
              {canEdit && selected.kind === "elevations" && <WallSheets part={selected.id} unit={doc.unit} hanging={hanging} onChange={onMove} />}
              {canEdit && selected.kind === "elevations" && <CloseUpChoices part={selected} design={content?.flowmaps[selected.optionId]?.design} onChange={(closeUps) => update((d) => ({ ...d, parts: d.parts.map((p) => (p.id === selected.id ? { ...p, closeUps } : p)) }))} />}
              {canEdit && (
                <div className="section">
                  <button className="btn" onClick={() => remove(selected.id)}>
                    <Icon name="trash" size="sm" /> Delete page
                  </button>
                </div>
              )}
            </>
          ) : (
            <>
              <div className="panel-head">Package</div>
              {canEdit && (
                <div className="section">
                  <Field label="Cover title">
                    <input className="input" value={doc.title} placeholder={tree.name} maxLength={200} onChange={(e) => update((d) => ({ ...d, title: e.target.value }))} aria-label="Cover title" />
                  </Field>
                  <Field label="Sheet size">
                    <SheetSizeSelect value={doc.paper} label="Sheet size" onChange={(paper) => update((d) => ({ ...d, paper }))} />
                  </Field>
                  <Field label="Lengths in">
                    <Select value={doc.unit} aria-label="Lengths in" onChange={(e) => update((d) => ({ ...d, unit: e.target.value as LengthUnit }))}>
                      {LENGTH_UNITS.filter((u) => u.id !== "pt").map((u) => (
                        <option key={u.id} value={u.id}>
                          {u.label}
                        </option>
                      ))}
                    </Select>
                  </Field>
                  {content.coverViews && <CoverPicture content={{ ...content, doc }} nameOf={(optionId) => planRooms.find((r) => r.optionId === optionId)?.name ?? content.flowmaps[optionId]?.roomName ?? ""} onChange={(coverView) => update((d) => ({ ...d, coverView }))} />}
                </div>
              )}
              {!issue && planRooms.some((r) => mayEdit || r.part?.plan) && (
                <div className="section">
                  <h3>Floor plans</h3>
                  {canEdit && !planRooms.some((r) => r.part?.plan) && <p className="faint">Add the architect's plan of each room, from a PDF, a DWG or DXF drawing, or a picture.</p>}
                  <div className="dp-rooms">
                    {planRooms.map(({ part, ...r }) =>
                      part?.plan ? (
                        <button key={r.id} type="button" className="dp-issue" title={`Show ${r.name}'s floor plan`} onClick={() => pick({ kind: "block", id: part.id }, draft?.pages.findIndex((p) => p.blockId === part.id))}>
                          <span className="grow ellipsis">{r.name}</span>
                          <span className="faint mono">{sheetsOf(part.id)[0]?.number}</span>
                        </button>
                      ) : canEdit ? (
                        <div key={r.id} className="dp-room">
                          <span className="grow ellipsis" title={r.name}>
                            {r.name}
                          </span>
                          <button className="btn outline" aria-label={`Add floor plan for ${r.name}`} onClick={() => void addPlan(r, part?.id)}>
                            <Icon name="plus" size="sm" /> Add floor plan
                          </button>
                        </div>
                      ) : null,
                    )}
                  </div>
                </div>
              )}
              {!issue && linked.length > 0 && (
                <div className="section">
                  <h3>
                    <span className="grow">Flowmaps</span>
                    <button className="icon-btn" disabled={refreshing} title="Refresh the sheets from the flowmaps" aria-label="Refresh the sheets from the flowmaps" onClick={() => void refresh()}>
                      <Icon name="sync" size="sm" />
                    </button>
                  </h3>
                  <p className="faint">Open one to change its drawings. The sheets update when you come back.</p>
                  <div className="dp-issues">
                    {linked.map((f) => (
                      <a key={f.id} className="dp-issue" title={`Open ${f.label}`} {...fileLinkProps(`/options/${f.id}`)}>
                        <Icon name="flow" size="sm" />
                        <span className="grow dp-flowmap">
                          <span className="ellipsis">{f.label}</span>
                          <span className="faint text-caption" title={new Date(f.editedAt).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}>
                            Edited {ago(f.editedAt)}
                          </span>
                        </span>
                      </a>
                    ))}
                  </div>
                </div>
              )}
              {canEdit && noSheet.length > 0 && (
                <div className="section">
                  <h3>Nothing to draw yet</h3>
                  <p className="faint">These get their sheets once the flowmap has something to show.</p>
                  {noSheet.map((p) => (
                    <div key={p.id} className="row">
                      <span className="grow ellipsis" title={partName(p)}>
                        {partName(p)}
                      </span>
                      {p.kind === "elevations" && !!hanging.partOf(p.id)?.unplaced.length && (
                        <button className="btn outline" aria-label={`Place devices of ${partName(p)}`} onClick={() => setSel({ kind: "block", id: p.id })}>
                          Place devices
                        </button>
                      )}
                      <button className="icon-btn" title="Delete page" aria-label={`Delete ${partName(p)}`} onClick={() => remove(p.id)}>
                        <Icon name="close" size="sm" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
              <div className="section">
                <h3>
                  <span className="grow">Versions</span>
                  {canEdit && doc.parts.length > 0 && (
                    <button className="icon-btn" disabled={busy} title="Save the current version with a name" aria-label="Save the current version with a name" onClick={() => void onceSaved(() => setLabeling("new"))}>
                      <Icon name="plus" size="sm" />
                    </button>
                  )}
                </h3>
                {!pkg.versions.length && <p className="faint">{mayEdit ? "Save a version to look back at it or restore it later. Clients always see the current one." : "No versions saved yet."}</p>}
                {pkg.versions.length > 0 && (
                  <div className="dp-issues">
                    <button type="button" className={`dp-issue${issue ? "" : " on"}`} aria-pressed={!issue} onClick={() => open(null)}>
                      <span className="grow">Current version</span>
                      <span className="faint">{!since ? "" : since.changed.length + since.removed.length ? `${count(since.changed.length + since.removed.length, "sheet")} changed` : `Same as ${latest!.rev}`}</span>
                    </button>
                    {[...pkg.versions].reverse().map((i) => (
                      <button key={i.id} type="button" className={`dp-issue${issue?.id === i.id ? " on" : ""}`} aria-pressed={issue?.id === i.id} title={[versionName(i), i.description, i.by].filter(Boolean).join(" · ")} onClick={() => open(i.id)}>
                        <span className="mono">{i.rev}</span>
                        <span className="grow ellipsis">{versionName(i)}</span>
                        <span className="faint">{day(i.date)}</span>
                      </button>
                    ))}
                  </div>
                )}
                {!issue && since && since.changed.length + since.removed.length > 0 && (
                  <p className="faint">
                    {since.changed.length > 0 && `Changed since ${latest!.rev}: ${since.changed.join(", ")}.`}
                    {since.removed.length > 0 && ` No longer in the package: ${since.removed.join(", ")}.`}
                  </p>
                )}
                {issue && (issue.description || issue.by) && <p className="faint">{[issue.description, issue.by].filter(Boolean).join(" · ")}</p>}
                {issue && mayEdit && (
                  <div className="btn-row">
                    <button className="btn" disabled={!kept[issue.id]} title="Put the sheets back as they were in this version" onClick={restoreVersion}>
                      Restore
                    </button>
                    <button className="btn" onClick={() => setLabeling("old")}>
                      Edit info
                    </button>
                    <button className="icon-btn" title="Delete version" aria-label="Delete version" onClick={() => void removeVersion()}>
                      <Icon name="trash" size="sm" />
                    </button>
                  </div>
                )}
              </div>
            </>
          )}
        </aside>
      </div>

      {keysShown && <ShortcutsModal groups={DRAWING_SHORTCUTS} onClose={hideKeys} />}
      {carried && (
        <span className="dp-carried mono" style={{ left: carried.x, top: carried.y }}>
          <DeviceIcon kind={carried.icon} size="md" />
          {carried.ref}
        </span>
      )}
      {addAt && <ContextMenu at={addAt} label="Add drawings" items={addItems} onClose={() => setAddAt(null)} />}
      {menu && sheetMenu(menu.id).length > 0 && (
        <ContextMenu
          at={menu.at}
          label="Sheet"
          onClose={() => setMenu(null)}
          items={sheetMenu(menu.id)}
        />
      )}
      <MentionPeople.Provider value={people}>{pins.popup}</MentionPeople.Provider>
      {sharing && <SharePackageDialog pkg={pkg} name={name} warnings={warnings} onClose={() => setSharing(false)} />}
      {labeling && <VersionDialog title={labeling === "old" ? "Edit version info" : "Save version"} name={labeling === "old" && issue ? versionName(issue) : ""} description={labeling === "old" && issue ? issue.description : ""} most={300} onSave={label} onClose={() => setLabeling(null)} />}
    </div>
  );
}
