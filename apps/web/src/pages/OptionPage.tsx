import {
  AreaKind,
  latestRevision,
  lockIds,
  isMapLocked,
  mapLockOf,
  setMapLocked,
  OBJECT_TYPES,
  SignalType,
  addAreaObject,
  addMapArea,
  areaKindLabel,
  addPort,
  defaultPortName,
  addRack,
  addRackDevice,
  assignProduct,
  putProduct,
  connect,
  moveConnectionEnd,
  disconnect,
  formatMoney,
  getObjectType,
  generateBom,
  designLoads,
  formatLoad,
  setLineNotes,
  bomByProduct,
  EXTRAS_LOCATION,
  ROOM_LOCATION,
  sheetFromBom,
  copySelection,
  duplicateItems,
  holdPins,
  type CopySpot,
  type LayoutBox,
  pasteClip,
  type Clip,
  productsFor,
  removeObject,
  removeRack,
  removeArea,
  moveObjectToArea,
  mergeRackUnit,
  makeWay,
  moveRackDevice,
  rackFreeBelow,
  splitRackUnit,
  type RackBay,
  updateArea,
  updateRack,
  updateObject,
  type OptionStatus,
  type PortRef,
  type Product,
  type RoomDesign,
  commentThreads,
  moveCommentPin,
  type Issue,
  taxLabel,
  type Bom,
  type Money,
  liveGroups,
  type ArrangeOp,
  pinCable,
  tidyCables,
  tidyCablesOf,
  canvasImages,
  dropBox,
  setCanvasImages,
  percentText,
  unitShort,
  type BomField,
  addTemplateToDesign,
  designLookup,
  BASE_TIER,
  blankAlternative,
  setAlternative,
  teamTiers,
  tierResults,
  tierFill,
  fillTiersOf,
  keepStandard,
  budgetOpen,
  kindChoice,
  drawnLookup,
  needsPick,
  withoutTierIds,
  applyTierFill,
  linePicks,
  pickForLine,
  pickGroups,
  ITEM_TYPES,
  addLinkedBom,
  bomView,
  linkedBoms,
  nextBomName,
  putBomView,
  removeLinkedBom,
  renameLinkedBom,
  type LinkedBom,
  CABLING_LOCATION,
  LABOUR_LOCATION,
  itemHasContent,
  type ImportedSection,
  areaWalls,
  objectSurface,
  setCeilingHeight,
  partiesText,
  suppliedShort,
} from "@signal/core";
import { TierFillSection } from "../editor/TierAlternatives";
import { TemplatesDialog, type TemplatePick } from "../ui/Templates";
import { EditorLoading } from "../ui/EditorLoading";
import { DROP_MAX_PX, DROP_STEP_PX, ImageLayer, uploadCanvasImage, useImageUrls } from "../ui/canvasImages";
import { getMapView, setMapView, useMapView } from "../editor/mapView";
import { CABLE_MODES, nextCableMode } from "../editor/cableView";
import { sketchUnit, UnitProvider } from "../survey/unit";
import { sketchSvg } from "@signal/report";
import { gap, size as sizes } from "@signal/tokens";
import { Fragment, useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { EditorHeader, type EditorPanes } from "../ui/EditorHeader";
import { PanelHandle, usePanelWidths } from "../ui/PanelResize";
import { api, newId } from "../api";
import { Canvas, pinAnchor, bundleCables, bundleId, type CanvasControls, type MapItem, type MyChat, type PinTarget, type Selection, type Tool, type ViewArea, type Point } from "../editor/Canvas";
import { CommentsPanel } from "../editor/CommentsPanel";
import { MentionPeople, NewThread, ThreadView, currentCommenter, makeCommentActions } from "../editor/Comments";
import { useOpenDevices } from "../editor/openDevices";
import { LayersPanel } from "../editor/LayersPanel";
import { PortPicker } from "../editor/PortPicker";
import { LibraryUpdates } from "../editor/LibraryUpdates";
import { rackActions } from "../editor/rackActions";
import { openLibrary } from "../library/libraryNews";
import { ProductPicker } from "../editor/ProductPicker";
import { productTitle } from "../editor/ProductFields";
import { LoadRows, missingText, poeText } from "../editor/Loads";
import { Field, PropertiesPanel } from "../editor/PropertiesPanel";
import { SitePanel } from "../editor/SitePanel";
import { LengthField } from "../ui/LengthField";
import { VersionBar, VersionCanvas, VersionDialog, VersionHistory, useVersionActions } from "../editor/VersionHistory";
import { FileName, fileActions, useStar } from "../ui/FileMenu";
import { ChecksPanel, canvasChecks, issueKey } from "../editor/ChecksPanel";
import { CablesView } from "./CablesView";
import { ElevationsView } from "./ElevationsView";
import { shareProject } from "../ui/ShareDialog";
import { clientApproval } from "../ui/ApprovalDialog";
import type { BomSheetSummary, FlowmapVersion, FlowmapVersionInfo, OptionSite, Person } from "@signal/client";
import { linkedBomPath } from "@signal/client";
import { useEditor, type Editor } from "../editor/useEditor";
import { ShortcutsModal } from "../editor/ShortcutsModal";
import { HelpMenu } from "../ui/HelpMenu";
import { ContextMenu, type MenuItem } from "../ui/ContextMenu";
import { ExportButton } from "../ui/ExportButton";
import { ImportButton } from "../bom/ImportButton";
import { MenuButton } from "../ui/MenuButton";
import { useBomAttention } from "../bom/attention";
import { useBomColumns } from "../bom/columns";
import { hint, modKey } from "../editor/shortcuts";
import { useTabTitle } from "../desktopTabs";
import { linkProps, navigate, openFile, useLocation } from "../router";
import { AccountMenu } from "../ui/AccountMenu";
import { Icon, type IconName } from "../ui/Icon";
import { editProjectPricing, pricingText } from "../ui/PricingDialog";
import { LiveBadge, Presence } from "../editor/Presence";
import { NewUpdates, useRemoteUpdates } from "../ui/RemoteUpdates";
import { SaveStatus } from "../ui/SaveStatus";
import { Select } from "../ui/Select";
import { Logo } from "../ui/Logo";

/** Figma's align shortcuts with Alt (Option): A left, H horizontal centres, D right, W top, V vertical centres, S bottom. */
const ALIGN_KEYS: Record<string, ArrangeOp> = { KeyA: "left", KeyH: "hcenter", KeyD: "right", KeyW: "top", KeyV: "vcenter", KeyS: "bottom" };
import { Popover, type Anchor } from "../ui/Popover";
import { BomFoot } from "../bom/BomFoot";
import { BomGrid, type GridGroup } from "../bom/BomGrid";
import { confirmDialog } from "../ui/Dialog";
import { toast } from "../ui/Toast";
import { DRAWING_FORMATS, exportBom, exportFlowmap, needsPaidPlan, type DrawingFormat, type DrawingOptions } from "../editor/exports";
import { PAID_HINT, featureLocked } from "../billing/plan";
import { advancedExport } from "../ui/ExportDialog";
import { revisionsDialog } from "../ui/RevisionsDialog";
import { useSession } from "../session";
import { TechIcon, techContext, type TechContext, type TechMark } from "../ui/TechIcon";

type Popup =
  | { kind: "product"; objectId: string; at: Anchor; tier?: string }
  | { kind: "port"; from: PortRef; at: Anchor }
  | { kind: "addPort"; objectId: string; direction: "in" | "out"; at: Anchor }
  | { kind: "rackSlot"; rackId: string; topU: number; at: Anchor; bay?: RackBay }
  | { kind: "addObject"; areaId: string; at: Anchor }
  | { kind: "chooseArea"; at: Anchor; context?: TechContext; objectType?: string }
  | { kind: "outlets"; context: TechContext; at: Anchor }
  | { kind: "addArea"; at: Anchor }
  | { kind: "thread"; id: string; at: Anchor }
  | { kind: "newComment"; target: PinTarget; at: Anchor }
  | null;

export const STATUS_LABEL: Record<OptionStatus, string> = { mapping: "Mapping", bom_review: "BOM review", approved: "Approved" };
/** New racks start as this built-in rack type (editable, priced by the team). */
const RACK_TYPE = "type_rack_24u_floor";

/** Cursor chat: gone this long after the last keystroke or mouse move. */
const CHAT_SHOW_MS = 5000;
/** Cursor chat: starts fading this long after the last keystroke or mouse move (the CSS fade covers the rest). */
const CHAT_IDLE_MS = 1000;
const isTyping = (t: EventTarget | null) => t instanceof HTMLElement && (t.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(t.tagName));

/** What ⌘C copied on the map, kept for the tab's lifetime so it pastes into other flowmaps too. */
let clipboard: { clip: Clip; pastes: number } | null = null;
/** A pasted or duplicated copy lands this far (map px) right of and below the original. */
const PASTE_OFFSET = 24;

type Panels = { layers: boolean; props: boolean };
const PANELS_KEY = "rigg.editor.panels";
function readPanels(): Panels {
  try {
    const v = JSON.parse(localStorage.getItem(PANELS_KEY) ?? "null") as Partial<Panels> | null;
    return { layers: v?.layers !== false, props: v?.props !== false };
  } catch {
    return { layers: true, props: true };
  }
}

export type EditorView = "map" | "bom" | "cables" | "elevations";

export function OptionPage({ optionId, view, bomId, site = false }: { optionId: string; view: EditorView; /** In the BOM view, one of the flowmap's BOMs after its first. */ bomId?: string; site?: boolean }) {
  const ed = useEditor(optionId, view === "bom" ? "bom" : "flowmap");
  // A seat type that hides flowmaps (Finance) still opens the flowmap's BOM.
  const hiddenRights = ed.option?.access?.rights;
  useEffect(() => {
    if (view !== "bom" && hiddenRights?.flowmap === "none" && hiddenRights.bom !== "none") navigate(`/options/${optionId}/bom`, { replace: true });
  }, [view, hiddenRights, optionId]);
  // The right panel's tabs: Overview (or what is selected), Checks, and Sketch, the sketch this
  // flowmap was made from (also opened by /options/:id/sketch). Version history and comments take the panel over.
  const [rightTab, setRightTab] = useState<"main" | "checks" | "sketch" | "history" | "comments">(site ? "sketch" : "main");
  const wideRight = rightTab === "sketch" || rightTab === "history";
  const rightSide = wideRight ? "site" : "right";
  useEffect(() => void (site && setRightTab("sketch")), [site]);
  // The flowmap itself arrives live; the sketch it was made from (and its
  // photos, video and voice notes from Rigg Survey) does not. When the sketch
  // is saved elsewhere, the top bar offers "New updates · Sync".
  const sketchSeen = useRef<number | null>(null);
  const sketchRoomId = ed.option?.roomId;
  const sketchWatch = useRemoteUpdates({
    enabled: !!sketchRoomId,
    poll: () => api.roomVersion(sketchRoomId!).then((r) => r.surveyVersion),
    isNew: (v) => {
      if (sketchSeen.current === null) sketchSeen.current = v;
      return v > sketchSeen.current;
    },
  });
  const [siteKey, setSiteKey] = useState(0);
  const syncSketch = async () => {
    try {
      await Promise.all([api.optionSite(optionId).then(setSiteInfo), ed.refreshRoom()]);
      sketchSeen.current = null;
      setSiteKey((k) => k + 1);
      toast("Synced the latest sketch");
    } catch {
      toast("Couldn't sync. Check your connection and try again.");
    } finally {
      sketchWatch.rebase();
    }
  };
  const [siteInfo, setSiteInfo] = useState<OptionSite | null>(null);
  useEffect(() => void api.optionSite(optionId).then(setSiteInfo, () => {}), [optionId]);
  const siteOutdated = !!siteInfo && !!siteInfo.base && siteInfo.changed;
  // Each area's drawing from the sketch this flowmap was made from (shown when its name is hovered).
  const areaSketch = useMemo(() => {
    const survey = siteInfo?.base?.survey ?? siteInfo?.draft ?? null;
    const cache = new Map<string, string | null>();
    return (areaId: string) => {
      if (!survey?.areas.some((a) => a.id === areaId)) return null;
      if (!cache.has(areaId)) cache.set(areaId, sketchSvg(survey, { areaId, width: AREA_PEEK_W, height: AREA_PEEK_H }));
      return cache.get(areaId)!;
    };
  }, [siteInfo]);
  // Checks: rule-based problems, lit up on the map.
  const checksOpen = rightTab === "checks";
  const [checkHover, setCheckHover] = useState<Issue | null>(null);
  const [checkPicked, setCheckPicked] = useState<string | null>(null);
  const showTab = (t: "main" | "checks" | "sketch" | "history" | "comments") => (setRightTab(t), setCheckHover(null), setCheckPicked(null), t !== "history" && setVersion(null));
  const openChecks = () => showTab("checks");
  const closeChecks = () => showTab("main");
  const openHistory = () => {
    if (view !== "map") navigate(`/options/${optionId}`);
    if (!panels.props) setPanels({ ...panels, props: true });
    showTab("history");
  };
  // Version history: the older version shown on the canvas in place of the map (which stays as it was
  // underneath), and the dialog that names the current version or an older one.
  const [version, setVersion] = useState<FlowmapVersion | null>(null);
  const [versionSel, setVersionSel] = useState<Selection>(null);
  const versionControls = useRef<CanvasControls | null>(null);
  const [naming, setNaming] = useState<FlowmapVersionInfo | "current" | null>(null);
  const [versionsKey, setVersionsKey] = useState(0);
  const versionActions = useVersionActions({
    optionId,
    canEdit: !ed.viewOnly,
    approved: ed.option?.status === "approved",
    restore: async (id) => {
      await ed.restoreVersion(id);
      setVersion(null);
      void api.optionSite(optionId).then(setSiteInfo, () => {});
      setSiteKey((k) => k + 1);
    },
    undo: ed.undo,
    name: setNaming,
    changed: () => setVersionsKey((k) => k + 1),
  });
  const nameVersion = async (label: { name: string; description: string }) => {
    if (naming === "current") {
      if (!(await ed.flush())) throw new Error("Your last changes aren't saved yet. Check the connection and try again.");
      await api.saveFlowmapVersion(optionId, label);
      toast(`Saved "${label.name}" to version history`);
    } else if (naming) {
      const info = await api.labelFlowmapVersion(optionId, naming.id, label);
      setVersion((v) => (v?.id === info.id ? { ...v, ...info } : v));
    }
    setNaming(null);
    setVersionsKey((k) => k + 1);
  };
  const versionId = version?.id;
  useEffect(() => setVersionSel(null), [versionId]);
  useEffect(() => void (view !== "map" && setVersion(null)), [view]);
  // Feeds Recent on the dashboard.
  useEffect(() => void api.opened("option", optionId).catch(() => {}), [optionId]);
  const [selection, setSelection] = useState<Selection>(null);
  /** Several things selected at once (then `selection` is null). */
  const [multiSel, setMultiSel] = useState<MapItem[]>([]);
  const [addingTemplate, setAddingTemplate] = useState(false);
  const [popup, setPopup] = useState<Popup>(null);
  const viewerSeat = useSession()?.seat === "viewer";
  /** A device just started from scratch, whose values open by themselves. */
  const [fillIn, setFillIn] = useState<string>();
  /** The right-click menu on the map. */
  const [mapMenu, setMapMenu] = useState<{ at: Anchor; items: MenuItem[]; label: string } | null>(null);
  const closeMapMenu = useCallback(() => setMapMenu(null), []);
  /** Area, rack or object hovered in the layers panel, outlined on the canvas. */
  const [hoverId, setHoverId] = useState<string | null>(null);
  const [tool, setTool] = useState<Tool>("select");
  const [showResolved, setShowResolved] = useState(false);
  // Space held down: the hand tool until it's let go, like Figma.
  const [spacePan, setSpacePan] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [panels, setPanelsState] = useState<Panels>(readPanels);
  const panelW = usePanelWidths();
  const setPanels = useCallback((next: Panels) => {
    setPanelsState(next);
    try {
      localStorage.setItem(PANELS_KEY, JSON.stringify(next));
    } catch {
      // Private mode: the choice just isn't remembered.
    }
  }, []);
  const controls = useRef<CanvasControls | null>(null);
  const { design, apply, lookup, catalog, readOnly, flash } = ed;
  // What the map shows: kinds of device until the client approves a budget, products after.
  const drawn = useMemo(() => (design ? drawnLookup(design, lookup, ed.pricing) : lookup), [design, lookup, ed.pricing]);

  // Pictures dropped or pasted on the map.
  const [imageSel, setImageSel] = useState<string | null>(null);
  const designRef = useRef(design);
  designRef.current = design;
  const mapImages = design?.mapImages ?? [];
  const imageLinks = useImageUrls("options", optionId, mapImages.map((i) => i.key));
  const dropImages = async (files: File[], at: Point, mapPerScreenPx: number) => {
    if (!files.length) return flash("Drop a PNG, JPG or WebP picture.");
    for (const [i, file] of files.entries()) {
      try {
        const up = await uploadCanvasImage("options", optionId, file);
        const d = designRef.current;
        if (!d) return;
        const step = i * DROP_STEP_PX * mapPerScreenPx;
        const image = { id: newId("im"), ...up, ...dropBox({ x: at.x + step, y: at.y + step }, { w: up.widthPx, h: up.heightPx }, mapPerScreenPx, DROP_MAX_PX) };
        apply(setCanvasImages(d, "map", [...canvasImages(d, "map"), image]));
        setSelection(null);
        setImageSel(image.id);
      } catch (e) {
        flash(e instanceof Error ? e.message : "Couldn't add that picture.");
      }
    }
  };

  // A selection can point at something an undo just removed; treat it as none.
  const liveSelection: Selection =
    selection?.kind === "bundle"
      ? bundleOf(selection.id, design)
      : selection &&
          design &&
          (selection.kind === "object" ? design.objects : selection.kind === "rack" ? design.racks : selection.kind === "area" ? design.areas : design.connections).some((x) => x.id === selection.id)
        ? selection
        : null;
  const rackDeviceSelected = liveSelection?.kind === "object" && design?.objects.find((o) => o.id === liveSelection.id)?.placement.kind === "rack";
  const openDevices = useOpenDevices(optionId, rackDeviceSelected ? liveSelection : null);
  const exists = (id: string) => !!design && (design.objects.some((o) => o.id === id) || design.areas.some((a) => a.id === id) || design.racks.some((r) => r.id === id));
  const liveMulti = multiSel.filter((i) => exists(i.id));
  const groupMap = design ? liveGroups(design.groups, exists) : new Map<string, string[]>();
  const itemOf = (id: string): MapItem | null =>
    !design ? null : design.areas.some((a) => a.id === id) ? { kind: "area", id } : design.racks.some((r) => r.id === id) ? { kind: "rack", id } : design.objects.some((o) => o.id === id) ? { kind: "object", id } : null;
  /** The items plus the rest of any group they belong to. */
  const withGroups = (items: MapItem[]): MapItem[] => {
    const ids = new Set<string>();
    for (const i of items) {
      ids.add(i.id);
      for (const members of groupMap.values()) if (members.includes(i.id)) members.forEach((m) => ids.add(m));
    }
    return [...ids].map(itemOf).filter((x): x is MapItem => !!x);
  };
  /** Exactly one group is selected: its id. */
  const selectedGroup = liveMulti.length > 1 ? [...groupMap].find(([, ids]) => ids.length === liveMulti.length && ids.every((id) => liveMulti.some((i) => i.id === id)))?.[0] : undefined;
  // The latest of these for the stable select callbacks below.
  /** The copies made last and how far they are from their originals, so ⌘D can repeat the step. */
  const lastCopy = useRef<{ ids: string[]; by: Point } | null>(null);
  const selState = useRef({ liveMulti, liveSelection, withGroups });
  selState.current = { liveMulti, liveSelection, withGroups };

  // Teammates see what I have selected.
  const { share } = ed;
  // Following a teammate (Figma-style): my map shows what's on their screen until I pan, zoom, click or press Esc.
  const [followId, setFollowId] = useState<string | null>(null);
  const followed = followId ? ed.peers.find((q) => q.id === followId) : undefined;
  if (followId && ed.peers.length && !followed) setFollowId(null);
  const stopFollowing = useCallback(() => setFollowId(null), []);
  useEffect(() => {
    if (!followId) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && stopFollowing();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [followId, stopFollowing]);
  const pointer = useRef<Point | null>(null);
  const viewArea = useRef<ViewArea | null>(null);
  // Stable callbacks: the canvas re-reports its view whenever these change.
  const shareView = useCallback(
    (v: ViewArea) => {
      viewArea.current = v;
      share({ view: v });
    },
    [share],
  );
  // Cursor chat (Figma-style): / opens a bubble where the pointer is. What's typed shows to
  // everyone live. It stays while I type or move the mouse; 1 s after I stop it starts to fade
  // and is gone 5 s after my last keystroke or mouse move. Any keystroke or mouse move before
  // then brings it back to full opacity and starts the loop again. Enter, Esc or clicking away
  // only stops the typing. Peers see `done: true` as "fading".
  type ChatState = { at: Point; text: string; done: boolean; fading: boolean };
  const [chat, setChat] = useState<ChatState | null>(null);
  const chatRef = useRef<ChatState | null>(null);
  const chatTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const putChat = useCallback(
    (next: ChatState | null) => {
      chatRef.current = next;
      setChat(next);
      share({ chat: next && { text: next.text, done: next.fading } });
    },
    [share],
  );
  const closeChat = useCallback(() => {
    if (chatTimer.current) clearTimeout(chatTimer.current);
    chatTimer.current = null;
    if (chatRef.current) putChat(null);
  }, [putChat]);
  /** Restart the idle countdown: start fading after CHAT_IDLE_MS, gone CHAT_SHOW_MS after the last activity. */
  const armChat = useCallback(() => {
    if (chatTimer.current) clearTimeout(chatTimer.current);
    chatTimer.current = setTimeout(() => {
      const c = chatRef.current;
      if (!c) return;
      putChat({ ...c, fading: true });
      chatTimer.current = setTimeout(closeChat, CHAT_SHOW_MS - CHAT_IDLE_MS);
    }, CHAT_IDLE_MS);
  }, [putChat, closeChat]);
  /** A keystroke or mouse move while the bubble is up keeps it at full opacity. */
  const chatActivity = useCallback(() => {
    const c = chatRef.current;
    if (!c) return;
    if (c.fading) putChat({ ...c, fading: false });
    armChat();
  }, [putChat, armChat]);
  const openChat = useCallback(() => {
    const at = pointer.current ?? (viewArea.current ? { x: viewArea.current.x, y: viewArea.current.y } : { x: 0, y: 0 });
    share({ cursor: at });
    putChat({ at, text: "", done: false, fading: false });
    armChat();
  }, [share, putChat, armChat]);
  const typeChat = useCallback(
    (text: string) => {
      const c = chatRef.current;
      if (!c) return;
      putChat({ ...c, text, fading: false });
      armChat();
    },
    [putChat, armChat],
  );
  const endChat = useCallback(() => {
    const c = chatRef.current;
    if (!c || c.done) return;
    if (!c.text.trim()) return closeChat();
    putChat({ ...c, done: true });
  }, [putChat, closeChat]);
  useEffect(() => () => void (chatTimer.current && clearTimeout(chatTimer.current)), []);
  const sharePointer = useCallback(
    (cursor: Point | null) => {
      if (cursor) pointer.current = cursor;
      share({ cursor });
      if (cursor) chatActivity();
    },
    [share, chatActivity],
  );

  const myChat: MyChat | null = chat && { ...chat, onText: typeChat, onDone: endChat };
  const selKey = liveSelection && liveSelection.kind !== "bundle" ? `${liveSelection.kind}:${liveSelection.id}` : "";
  useEffect(() => {
    share({ selection: selKey ? { kind: selKey.slice(0, selKey.indexOf(":")), id: selKey.slice(selKey.indexOf(":") + 1) } : null });
  }, [share, selKey]);

  // Picking something on the map shows its properties again.
  const picked = !!selKey || liveMulti.length > 1 || liveSelection?.kind === "bundle";
  useEffect(() => {
    if (picked) setRightTab((t) => (t === "comments" ? "main" : t));
  }, [picked]);

  /** Several things at once (no group expansion); one is a plain selection. */
  const setMany = useCallback((items: MapItem[]) => {
    if (items.length > 1) {
      setSelection(null);
      setMultiSel(items);
    } else {
      setMultiSel([]);
      setSelection(items[0] ?? null);
    }
  }, []);
  const select = useCallback(
    (s: Selection) => {
      const { liveMulti: cur, withGroups: expand } = selState.current;
      // A click on one of several selected (or on a selected group's member) picks just it.
      const group = s && s.kind !== "connection" && !cur.some((i) => i.id === s.id) ? expand([s as MapItem]) : [];
      if (group.length > 1) return setMany(group);
      setMultiSel([]);
      setSelection(s);
      if (s && s.kind !== "connection") requestAnimationFrame(() => controls.current?.reveal(s.id));
    },
    [setMany],
  );
  const selectMany = useCallback((items: MapItem[]) => setMany(selState.current.withGroups(items)), [setMany]);
  /** Shift-click: add it (and its group) to the selection, or take them out. */
  const toggleSelect = useCallback(
    (item: MapItem) => {
      const { liveMulti: cur, liveSelection: one, withGroups: expand } = selState.current;
      const now = cur.length ? cur : one && one.kind !== "connection" ? [one as MapItem] : [];
      const these = expand([item]);
      const on = these.every((t) => now.some((n) => n.id === t.id));
      setMany(on ? now.filter((n) => !these.some((t) => t.id === n.id)) : [...now, ...these.filter((t) => !now.some((n) => n.id === t.id))]);
    },
    [setMany],
  );

  // A search result links here with ?select=object:ID (or area:, rack:): select it and bring it into view once loaded.
  const linked = useLocation().query.get("select");
  const linkedDone = useRef<string | null>(null);
  useEffect(() => {
    if (!design || !linked || linkedDone.current === linked) return;
    linkedDone.current = linked;
    const at = linked.indexOf(":");
    const kind = linked.slice(0, at);
    const id = linked.slice(at + 1);
    if (kind !== "object" && kind !== "area" && kind !== "rack") return;
    if (!(kind === "object" ? design.objects : kind === "rack" ? design.racks : design.areas).some((x) => x.id === id)) return;
    setSelection({ kind, id });
    // After the canvas has laid out and fitted the map.
    const t = setTimeout(() => controls.current?.zoomToItem(id), 120);
    return () => clearTimeout(t);
  }, [design, linked]);

  // Stable: a new callback each render would re-subscribe the key listeners mid-event and drop Esc.
  const closePopup = useCallback(() => setPopup(null), []);
  // In a tab of its own, like a component library: this flowmap is asked to review what gets published there.
  const openCatalog = useCallback((id?: string) => (setPopup(null), openLibrary(id)), []);
  const closeHelp = useCallback(() => setHelpOpen(false), []);

  const removeSelected = useCallback(() => {
    if (design && liveMulti.length > 1 && !readOnly) {
      let next = design;
      // Locked things (and what's in a locked area or rack) stay.
      const free = liveMulti.filter((i) => !isMapLocked(design, i.id));
      if (!free.length) return flash(`Locked. Unlock to delete ${hint("Mod", "Shift", "L")}`);
      if (free.length < liveMulti.length) flash(`Kept ${liveMulti.length - free.length} locked`);
      // Objects first, then the areas and racks (which take their own contents along).
      for (const i of [...free].sort((a, b) => (a.kind === "object" ? 0 : 1) - (b.kind === "object" ? 0 : 1))) {
        if (i.kind === "object" && next.objects.some((o) => o.id === i.id)) next = removeObject(next, i.id);
        if (i.kind === "area" && next.areas.some((a) => a.id === i.id)) next = removeArea(next, i.id);
        if (i.kind === "rack" && next.racks.some((r) => r.id === i.id)) next = removeRack(next, i.id);
      }
      apply(next);
      setMultiSel([]);
      return;
    }
    if (!design || !liveSelection || readOnly) return;
    if (liveSelection.kind === "bundle") return flash("Pick one cable of the bundle to delete it");
    if (liveSelection.kind !== "connection" && isMapLocked(design, liveSelection.id)) return flash(`Locked. Unlock to delete ${hint("Mod", "Shift", "L")}`);
    if (liveSelection.kind === "object") apply(removeObject(design, liveSelection.id));
    if (liveSelection.kind === "connection") apply(disconnect(design, liveSelection.id));
    if (liveSelection.kind === "rack") apply(removeRack(design, liveSelection.id));
    if (liveSelection.kind === "area") apply(removeArea(design, liveSelection.id));
    setSelection(null);
  }, [design, liveSelection, liveMulti, readOnly, apply]);

  // Keyboard shortcuts for the map (see editor/shortcuts.ts). The window listener is added once and
  // calls the latest handler through a ref: re-subscribing on every render can drop a key mid-event.
  const mapKeys = useRef<((e: KeyboardEvent) => void) | null>(null);
  const ready = !!design && !!ed.option;
  useEffect(() => {
    // While an older version is on screen, keys must not change the map underneath.
    mapKeys.current = ready && !version && !naming ? onMapKey : null;
  });
  useEffect(() => {
    if (view !== "map") return;
    const down = (e: KeyboardEvent) => {
      // While ⌘ is down macOS never reports Space being let go, which would leave the map panning.
      if (e.key === "Meta") setSpacePan(false);
      mapKeys.current?.(e);
    };
    const up = (e: KeyboardEvent) => {
      if (e.code !== "Space") return;
      setSpacePan(false);
      // Stop a focused button from clicking on the key's release.
      if (!isTyping(e.target)) e.preventDefault();
    };
    const blur = () => setSpacePan(false);
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", blur);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", blur);
      setSpacePan(false);
    };
  }, [view]);

  // Who can be @mentioned: everyone who can open this flowmap.
  const [people, setPeople] = useState<Person[]>([]);
  useEffect(() => void api.optionPeople(optionId).then(setPeople, () => setPeople([])), [optionId]);
  // A notification links here with ?comment=THREAD: open that thread once the map is drawn.
  const linkedComment = useLocation().query.get("comment");
  const commentDone = useRef<string | null>(null);
  const openThreadRef = useRef<((id: string) => void) | null>(null);
  const loadedDesign = ed.design;
  useEffect(() => {
    if (!loadedDesign || !linkedComment || commentDone.current === linkedComment) return;
    if (!loadedDesign.comments.some((c) => c.id === linkedComment)) return;
    // Marked done only once it opens: a re-render before then clears this timer and starts another.
    const t = setTimeout(() => {
      commentDone.current = linkedComment;
      openThreadRef.current?.(linkedComment);
    }, 300);
    return () => clearTimeout(t);
  }, [loadedDesign, linkedComment]);

  useTabTitle(ed.option && (view === "bom" ? ((design && bomView(design, bomId).bom?.name) ?? `${ed.option.name} BOM`) : ed.option.name), view);

  if (ed.loadError) {
    return (
      <div className="center">
        <div className="col gap-md" style={{ alignItems: "center" }}>
          <div>{ed.loadError}</div>
          <div className="row">
            <button className="btn" onClick={() => void ed.reload()}>
              Try again
            </button>
            <a className="btn" {...linkProps("/projects")}>
              All projects
            </a>
          </div>
        </div>
      </div>
    );
  }
  if (!design || !ed.option) return <EditorLoading kind="flowmap" />;

  const pick = {
    product: (p: Product) => {
      if (popup?.kind !== "product") return;
      if (popup.tier) {
        const obj = design.objects.find((x) => x.id === popup.objectId);
        const base = obj?.productId ? lookup(obj.productId) : undefined;
        if (obj && base) {
          // Typed in from scratch, or from an item type: its own copy, so editing it leaves devices on the drawing alone.
          const typed = ITEM_TYPES.some((t) => t.id === p.id);
          const product = !p.id ? blankAlternative(base, newId("pd"), obj.ports) : typed ? { ...p, id: newId("pd") } : withoutTierIds(p);
          apply(setAlternative(design, base.id, popup.tier, product));
          if (!p.id) setFillIn(product.id);
        }
        return setPopup(null);
      }
      // A new blank device gets its own id; item types and library items keep theirs, so items using the same one share it.
      // A kind of device takes the team's first choice from the catalog, and so does each of its other tiers.
      const kind = ITEM_TYPES.some((t) => t.id === p.id);
      const placing = design.objects.filter((o) => o.id === popup.objectId);
      const product = !p.id ? { ...p, id: newId("pd") } : ((kind && kindChoice(p, ed.library, ed.pricing, design, placing)) || withoutTierIds(p));
      const { design: given, removedConnectionIds } = assignProduct(design, popup.objectId, product, () => newId("pt"));
      const next = makeWay(given, popup.objectId, lookup);
      apply(kind ? fillTiersOf(next, [product.id], ed.library, designLookup(next, lookup), ed.pricing) : next);
      if (kind && product.id !== p.id) flash(`${p.name}: your first choice is ${productTitle(product)}`);
      if (!p.id) setFillIn(product.id);
      if (removedConnectionIds.length) flash(`${removedConnectionIds.length} connection(s) removed: those ports don't exist on ${productTitle(product)}`);
      setPopup(null);
    },
    port: (to: PortRef) => {
      if (popup?.kind !== "port") return;
      const r = connect(design, popup.from, to, newId("cn"), catalog);
      setPopup(null);
      if ("error" in r) return flash(r.error);
      apply(r.design);
      setSelection({ kind: "connection", id: r.connection.id });
    },
  };

  const addRackNow = () => {
    const id = newId("rk");
    const product = lookup(RACK_TYPE) ?? catalog.find((p) => p.id === RACK_TYPE);
    const withRack = product && !design.products[product.id] ? putProduct(design, product) : design;
    apply(addRack(withRack, { id, name: `Rack ${design.racks.length + 1}`, sizeU: product?.capacityU ?? 24, productId: product?.id }));
    select({ kind: "rack", id });
  };

  const openAddObject = (areaId: string, at: Anchor) => !readOnly && setPopup({ kind: "addObject", areaId, at });

  // Add an object of a known type to an area, then go straight on to its product.
  const addObjectTo = (areaId: string, objectType: string, at: Anchor) => {
    const id = newId("ob");
    apply(addAreaObject(design, areaId, objectType, id).design);
    select({ kind: "object", id });
    setPopup(productsFor(catalog, objectType).matches.length ? { kind: "product", objectId: id, at } : null);
  };

  // Toolbar technical objects: straight into the only area of that kind, otherwise ask which area.
  const placeObject = (context: TechContext, objectType: string, at: Anchor) => {
    if (readOnly) return;
    const fits = design.areas.filter((a) => techContext(a.kind) === context);
    if (fits.length === 1) addObjectTo(fits[0]!.id, objectType, at);
    else setPopup({ kind: "chooseArea", at, context, objectType });
  };

  // Popovers opened from the keyboard: next to the selected thing, else above its toolbar button.
  const anchorFor = (id: string | null, button: string): Anchor => {
    const el = id ? document.querySelector<HTMLElement>(`.canvas [data-id="${CSS.escape(id)}"]`) : null;
    if (el) {
      const r = el.getBoundingClientRect();
      return { x: r.right + 8, y: r.top };
    }
    const btn = document.querySelector<HTMLElement>(`[data-key="${button}"]`);
    const bar = btn?.closest(".toolbar")?.getBoundingClientRect();
    if (btn && bar) return { x: btn.getBoundingClientRect().left, y: bar.top, above: true };
    return { x: window.innerWidth / 2, y: window.innerHeight / 2 };
  };

  // Comment tool (C): opens the comments pane, and a click anywhere on the map drops a pin.
  // C again goes back to select and closes the pane; Esc only goes back to select.
  const startComment = () => {
    if (tool === "comment") {
      setTool("select");
      if (rightTab === "comments") showTab("main");
      return;
    }
    setSelection(null);
    setMultiSel([]);
    setTool("comment");
    if (!panels.props) setPanels({ ...panels, props: true });
    showTab("comments");
  };
  const commentActions = makeCommentActions(ed.updateComments, currentCommenter());
  const openThread = (id: string, at?: Anchor) => {
    const el = document.querySelector<HTMLElement>(`.canvas [data-pin="${CSS.escape(id)}"]`);
    const r = el?.getBoundingClientRect();
    setPopup({ kind: "thread", id, at: at ?? (r ? pinAnchor({ x: r.left, y: r.bottom }) : { x: window.innerWidth / 2, y: window.innerHeight / 3 }) });
  };
  /** From the comments list: bring the pin into view and open it. */
  const showThread = (id: string) => {
    openThread(id, controls.current?.revealPin(id) ?? undefined);
  };
  openThreadRef.current = showThread;

  /** Paste a clip as new things on the map and select the copy. */
  const pasteNow = (clip: Clip, offset: number, areaId?: string) => {
    const r = pasteClip(design, clip, { newId, lookup, offset, areaId });
    if ("error" in r) {
      flash(r.error);
      return false;
    }
    apply(r.design);
    select(r.select);
    return true;
  };

  /** Group the selected things (⌘G): they then select and move together. One group per thing. */
  function groupSelected() {
    if (!design || readOnly || liveMulti.length < 2) return;
    const ids = liveMulti.map((i) => i.id);
    const others = (design.groups ?? []).map((g) => ({ ...g, ids: g.ids.filter((id) => !ids.includes(id)) })).filter((g) => g.ids.length > 1);
    apply({ ...design, groups: [...others, { id: newId("gr"), ids }] });
    flash(`Grouped ${ids.length}`);
  }
  /** Ungroup (⇧⌘G) every group the selection touches. */
  function ungroupSelected() {
    if (!design || readOnly) return;
    const ids = new Set(liveMulti.length ? liveMulti.map((i) => i.id) : liveSelection ? [liveSelection.id] : []);
    const hit = [...groupMap].filter(([, members]) => members.some((m) => ids.has(m))).map(([gid]) => gid);
    if (!hit.length) return flash("Nothing grouped is selected");
    apply({ ...design, groups: (design.groups ?? []).filter((g) => !hit.includes(g.id)) });
    flash("Ungrouped");
  }
  /**
   * Lock or unlock (⇧⌘L, the menus, the layers panel). Locked things don't move, resize or get
   * deleted on the map; what's in a locked area or rack is held with it.
   */
  function lockNow(ids: string[], locked: boolean) {
    if (!design || !canEditNow() || !ids.length) return;
    const next = setMapLocked(design, ids, locked);
    if (next === design) return;
    apply(next);
    const one = ids.length === 1 ? (design.areas.find((a) => a.id === ids[0])?.name ?? design.racks.find((r) => r.id === ids[0])?.name ?? design.objects.find((o) => o.id === ids[0])?.name) : undefined;
    flash(`${locked ? "Locked" : "Unlocked"} ${one ?? `${ids.length} items`}`);
  }
  /** ⇧⌘L on the selection: lock it, or unlock it when it's all locked already. */
  function toggleLockSelected() {
    if (!design) return;
    const ids = liveMulti.length > 1 ? liveMulti.map((i) => i.id) : liveSelection && liveSelection.kind !== "connection" && liveSelection.kind !== "bundle" ? [liveSelection.id] : [];
    if (!ids.length) return flash("Select something to lock it");
    // Something held only by its area or rack: unlock that instead.
    if (ids.length === 1 && mapLockOf(design, ids[0]!) === "parent") return lockNow([parentOf(ids[0]!)!], false);
    lockNow(ids, !ids.every((id) => mapLockOf(design, id) === "self"));
  }
  /** The area or rack an object sits in. */
  const parentOf = (id: string) => {
    const p = design?.objects.find((o) => o.id === id)?.placement;
    return p?.kind === "area" ? p.areaId : p?.kind === "rack" ? p.rackId : undefined;
  };
  /** The Lock / Unlock menu item for one or more things. */
  function lockItem(ids: string[], edit: boolean): MenuItem {
    const k = hint("Mod", "Shift", "L").slice(1, -1);
    if (ids.length === 1 && mapLockOf(design!, ids[0]!) === "parent") {
      const pid = parentOf(ids[0]!)!;
      const pname = design!.areas.find((a) => a.id === pid)?.name ?? design!.racks.find((r) => r.id === pid)?.name ?? "";
      return { label: `Unlock ${pname}`, hint: k, disabled: !edit, onSelect: () => lockNow([pid], false) };
    }
    const all = ids.every((id) => mapLockOf(design!, id) === "self");
    return { label: all ? "Unlock" : "Lock", hint: k, disabled: !edit, onSelect: () => lockNow(ids, !all) };
  }
  const arrangeSelected = (op: ArrangeOp) => !readOnly && liveMulti.length > 1 && controls.current?.arrange(liveMulti, op);

  const canEditNow = () => {
    if (readOnly) flash(ed.viewOnly ? "You can view and comment on this flowmap, not edit it." : "This option is approved. Reopen it to make changes.");
    return !readOnly;
  };
  const copyNow = (sel: Selection) => {
    const clip = sel && copySelection(design, sel);
    if (!clip) return false;
    clipboard = { clip, pastes: 0 };
    flash(`Copied ${clip.area?.name ?? clip.rack?.name ?? clip.objects[0]?.name ?? ""}`);
    return true;
  };
  /** Add copies of things on the map as one undo step, and select them. `by`: how far each is from its original. */
  function duplicateAt(spots: CopySpot[], pins: Record<string, LayoutBox>, by: Point | null, offset?: Point) {
    if (!design || !canEditNow()) return;
    const r = duplicateItems({ ...design, layout: { ...design.layout, ...pins } }, spots, { newId, lookup, offset });
    if ("error" in r) return flash(r.error);
    apply(r.design);
    setMany(r.select);
    lastCopy.current = by && { ids: r.select.map((s) => s.id), by };
    // A copy that wasn't dropped by hand may have landed off screen.
    if (offset && r.select.length === 1) requestAnimationFrame(() => controls.current?.reveal(r.select[0]!.id));
  }
  /** ⌘D and the menus: beside the original, or, straight after a copy, as far again (as Figma does). */
  const duplicateNow = (items: MapItem[]) => {
    if (!items.length) return;
    const last = lastCopy.current;
    const again = last && last.ids.length === items.length && items.every((i) => last.ids.includes(i.id));
    const by = again ? last.by : { x: PASTE_OFFSET, y: PASTE_OFFSET };
    duplicateAt(items.map((item) => ({ item })), controls.current?.spotBelow().pins ?? {}, again ? by : null, by);
  };
  const pasteInto = (sel: Selection) => {
    if (!clipboard || !canEditNow()) return;
    const into = sel?.kind === "area" && clipboard.clip.kind === "object" ? sel.id : undefined;
    if (pasteNow(clipboard.clip, PASTE_OFFSET * (clipboard.pastes + 1), into)) clipboard.pastes++;
  };

  /**
   * "Add object" for the right-click menu: the toolbar's technical objects, then any other type.
   * Into `areaId` when the click was on an area (or something in one); else the only area that
   * suits the object, or a choice of areas.
   */
  function addObjectItem(areaId: string | null, at: Anchor, edit: boolean): MenuItem {
    const area = areaId ? design!.areas.find((a) => a.id === areaId) : undefined;
    const add = (ctx: TechContext, type: string) => () => (area ? addObjectTo(area.id, type, at) : placeObject(ctx, type, at));
    const tech = (["wall", "ceiling", "floor"] as const).flatMap((ctx) => (area && techContext(area.kind) !== ctx ? [] : [ctx]));
    const contexts = tech.length ? tech : (["wall", "ceiling", "floor"] as const);
    return {
      label: area ? `Add object to ${area.name}` : "Add object",
      disabled: !edit || design!.areas.length === 0,
      items: [
        ...contexts.map((ctx): MenuItem => ({ label: techLabel(ctx, "object"), onSelect: add(ctx, GENERIC_OBJECT[ctx]!) })),
        ...contexts.map((ctx): MenuItem => ({ label: techLabel(ctx, "clock"), onSelect: add(ctx, "power_clock") })),
        "separator",
        { label: "Other object…", hint: area ? "P" : undefined, onSelect: () => (area ? openAddObject(area.id, at) : setPopup({ kind: "chooseArea", at })) },
      ],
    };
  }

  /** The right-click menu: what can be done with the thing under the pointer (selected first), or with the map. */
  function openMapMenu(target: Selection, at: Anchor) {
    if (!design) return;
    const k = (...keys: string[]) => hint(...keys).slice(1, -1);
    const edit = !readOnly;
    const inMulti = target && liveMulti.some((i) => i.id === target.id);
    if (target && !inMulti) select(target);
    const items: MenuItem[] = [];
    if (!target) {
      items.push(
        { label: "Paste", hint: k("Mod", "V"), disabled: !clipboard || !edit, onSelect: () => pasteInto(null) },
        { label: "Select all", hint: k("Mod", "A"), onSelect: () => setMany([...design.areas.map((a): MapItem => ({ kind: "area", id: a.id })), ...design.racks.map((r): MapItem => ({ kind: "rack", id: r.id })), ...design.objects.filter((o) => o.placement.kind === "room").map((o): MapItem => ({ kind: "object", id: o.id }))]) },
        "separator",
        { label: "Add area", hint: "A", disabled: !edit, onSelect: () => setPopup({ kind: "addArea", at }) },
        { label: "Add rack", hint: "R", disabled: !edit, onSelect: addRackNow },
        addObjectItem(null, at, edit),
        "separator",
        ...tidyItem(design.areas.map((a) => a.id), edit),
        { label: "Comment", hint: "C", onSelect: () => tool !== "comment" && startComment() },
        { label: "Zoom to fit", hint: k("Shift", "1"), onSelect: () => controls.current?.fit() },
        { label: "Keyboard shortcuts", hint: "?", onSelect: () => setHelpOpen(true) },
      );
      return setMapMenu({ at, items, label: "Map" });
    }
    if (target.kind === "connection") {
      items.push(
        { label: "Delete cable", hint: k("Delete"), danger: true, disabled: !edit, onSelect: () => (apply(disconnect(design, target.id)), setSelection(null)) },
      );
      return setMapMenu({ at, items, label: "Cable" });
    }
    const group = [...groupMap.values()].find((ids) => ids.includes(target.id));
    // Several selected (or a whole group): arrange them together.
    const many = inMulti ? liveMulti : group ? withGroups([target as MapItem]) : null;
    if (many && many.length > 1) {
      const arr = (op: ArrangeOp) => edit && controls.current?.arrange(many, op);
      items.push(
        { label: "Align left", hint: k("Alt", "A"), disabled: !edit, onSelect: () => arr("left") },
        { label: "Align horizontal centers", hint: k("Alt", "H"), disabled: !edit, onSelect: () => arr("hcenter") },
        { label: "Align right", hint: k("Alt", "D"), disabled: !edit, onSelect: () => arr("right") },
        { label: "Align top", hint: k("Alt", "W"), disabled: !edit, onSelect: () => arr("top") },
        { label: "Align vertical centers", hint: k("Alt", "V"), disabled: !edit, onSelect: () => arr("vcenter") },
        { label: "Align bottom", hint: k("Alt", "S"), disabled: !edit, onSelect: () => arr("bottom") },
        { label: "Space evenly across", disabled: !edit || many.length < 3, onSelect: () => arr("hspace") },
        { label: "Space evenly down", disabled: !edit || many.length < 3, onSelect: () => arr("vspace") },
        ...tidyItem(many.filter((i) => i.kind === "area").map((i) => i.id), edit),
        "separator",
        group && (!inMulti || selectedGroup)
          ? { label: "Ungroup", hint: k("Mod", "Shift", "G"), disabled: !edit, onSelect: ungroupSelected }
          : { label: "Group selection", hint: k("Mod", "G"), disabled: !edit, onSelect: groupSelected },
        lockItem(many.map((i) => i.id), edit),
        "separator",
        { label: "Duplicate", hint: k("Mod", "D"), disabled: !edit, onSelect: () => duplicateNow(many) },
        { label: `Delete ${many.length} items`, hint: k("Delete"), danger: true, disabled: !edit || many.every((i) => isMapLocked(design, i.id)), onSelect: removeSelected },
      );
      return setMapMenu({ at, items, label: "Selection" });
    }
    const obj = target.kind === "object" ? design.objects.find((o) => o.id === target.id) : undefined;
    if (obj) items.push({ label: obj.productId ? "Change product…" : "Find a product…", hint: k("Mod", "K"), disabled: !edit, onSelect: () => setPopup({ kind: "product", objectId: obj.id, at }) });
    if (target.kind === "area") items.push(addObjectItem(target.id, at, edit), ...tidyItem([target.id], edit));
    if (target.kind === "rack" && edit && !isMapLocked(design, target.id)) {
      const act = rackActions(target.id, { design, lookup, library: ed.library, newId, apply, flash });
      if (act.devices) items.push({ label: "Arrange devices", onSelect: act.arrange });
      if (act.empty) items.push({ label: "Fill with blank panels", onSelect: act.fill });
      if (act.blanks) items.push({ label: "Remove blank panels", onSelect: act.clear });
    }
    if (obj?.placement.kind === "area") items.push(addObjectItem(obj.placement.areaId, at, edit));
    if (items.length) items.push("separator");
    items.push(
      { label: "Copy", hint: k("Mod", "C"), onSelect: () => void copyNow(target) },
      { label: "Paste", hint: k("Mod", "V"), disabled: !clipboard || !edit, onSelect: () => pasteInto(target) },
      { label: "Duplicate", hint: k("Mod", "D"), disabled: !edit, onSelect: () => duplicateNow([target as MapItem]) },
      "separator",
      { label: "Zoom to", hint: k("Shift", "2"), onSelect: () => controls.current?.zoomToItem(target.id) },
      "separator",
      lockItem([target.id], edit),
      { label: "Delete", hint: k("Delete"), danger: true, disabled: !edit || isMapLocked(design, target.id), onSelect: () => {
        if (target.kind === "object") apply(removeObject(design, target.id));
        if (target.kind === "rack") apply(removeRack(design, target.id));
        if (target.kind === "area") apply(removeArea(design, target.id));
        setSelection(null);
      } },
    );
    setMapMenu({ at, items, label: target.kind === "object" ? "Object" : target.kind === "rack" ? "Rack" : "Area" });
  }

  /** Let every cable route itself again, pinned ones included. */
  const tidyNow = () => {
    if (!design || readOnly) return;
    const next = tidyCables(design);
    if (next === design) return flash("Cables are already routing themselves");
    apply(next);
    flash("Cables tidied");
  };

  /** Lay out what's in these areas in even columns, fit each area around it, and let the cables of what moved route themselves again. One undo step. */
  const tidyAreasNow = (ids: string[]) => {
    if (!design || !canEditNow()) return;
    const r = controls.current?.tidyAreas(ids);
    if (!r) return flash(ids.length === 1 ? "This area is already tidy" : "Areas are already tidy");
    apply(tidyCablesOf({ ...design, layout: { ...design.layout, ...r.layout } }, r.moved));
    flash(`Tidied ${r.areas.length === 1 ? (design.areas.find((a) => a.id === r.areas[0])?.name ?? "area") : `${r.areas.length} areas`}`);
  };
  /** The Tidy menu item for these areas; nothing when there's nothing in them to lay out, or they're locked. */
  function tidyItem(ids: string[], edit: boolean): MenuItem[] {
    const can = ids.filter((id) => !isMapLocked(design!, id) && design!.objects.some((o) => o.placement.kind === "area" && o.placement.areaId === id));
    return edit && can.length ? [{ label: ids.length === 1 ? "Tidy area" : "Tidy areas", onSelect: () => tidyAreasNow(can) }] : [];
  }

  function onMapKey(e: KeyboardEvent) {
    if (!design || e.defaultPrevented || isTyping(e.target)) return;
    if (popup || helpOpen) return;
    const mod = modKey(e);
    const plain = !e.metaKey && !e.ctrlKey && !e.altKey;
    const key = e.key.toLowerCase();
    const sel = liveSelection;
    const stop = () => e.preventDefault();
    const canEdit = () => {
      if (readOnly) flash(ed.viewOnly ? "You can view and comment on this flowmap, not edit it." : "This option is approved. Reopen it to make changes.");
      return !readOnly;
    };

    if (e.key === "?" && !mod) {
      stop();
      setHelpOpen(true);
    } else if (e.key === "/" && plain) {
      stop();
      openChat();
    } else if (e.code === "Space" && !mod) {
      stop();
      if (!e.repeat) setSpacePan(true);
    } else if (mod && e.altKey && e.code === "KeyS") {
      stop();
      if (ed.viewOnly) flash("You can view and comment on this flowmap, not edit it.");
      else setNaming("current");
    } else if (mod && !e.altKey) {
      if (key === "z") {
        stop();
        if (e.shiftKey) ed.redo();
        else ed.undo();
      } else if (key === "y") {
        stop();
        ed.redo();
      } else if (key === "a") {
        // Select all: every area, rack and card outside an area (cards in areas come along with them).
        stop();
        setMany([
          ...design.areas.map((a): MapItem => ({ kind: "area", id: a.id })),
          ...design.racks.map((r): MapItem => ({ kind: "rack", id: r.id })),
          ...design.objects.filter((o) => o.placement.kind === "room").map((o): MapItem => ({ kind: "object", id: o.id })),
        ]);
      } else if (key === "l" && e.shiftKey) {
        stop();
        toggleLockSelected();
      } else if (key === "g") {
        stop();
        if (!canEdit()) return;
        if (e.shiftKey) ungroupSelected();
        else if (liveMulti.length > 1) groupSelected();
        else flash("Select two or more things to group them");
      } else if (key === "d") {
        // Also keeps the browser's bookmark dialog away.
        stop();
        duplicateNow(liveMulti.length > 1 ? liveMulti : sel && sel.kind !== "connection" && sel.kind !== "bundle" ? [sel as MapItem] : []);
      } else if (key === "c") {
        // Selected text copies as usual.
        if (window.getSelection()?.toString()) return;
        if (copyNow(sel)) stop();
      } else if (key === "v") {
        if (!clipboard) return;
        stop();
        pasteInto(sel);
      } else if (key === "k") {
        stop();
        if (sel?.kind === "object") {
          if (canEdit()) setPopup({ kind: "product", objectId: sel.id, at: anchorFor(sel.id, "object") });
        } else flash("Select an object to find a product for it");
      } else if (e.code === "Backslash" || e.key === "\\") {
        stop();
        const anyShown = panels.layers || panels.props;
        setPanels({ layers: !anyShown, props: !anyShown });
      } else if (e.code === "Equal" || key === "=" || key === "+") {
        // Zoom the map, not the page.
        stop();
        controls.current?.zoomBy(1.2);
      } else if (e.code === "Minus" || key === "-") {
        stop();
        controls.current?.zoomBy(1 / 1.2);
      }
    } else if (e.shiftKey && !mod && !e.altKey && e.code === "KeyC") {
      stop();
      setMapView({ cables: nextCableMode(getMapView().cables) });
    } else if (e.shiftKey && !mod && !e.altKey && e.code === "KeyL") {
      stop();
      setMapView({ cableIds: !getMapView().cableIds });
    } else if (e.shiftKey && !mod && !e.altKey && e.code === "KeyB") {
      stop();
      setMapView({ bundle: !getMapView().bundle });
    } else if (e.shiftKey && !mod && !e.altKey && e.code === "KeyT") {
      stop();
      if (canEdit()) tidyNow();
    } else if (e.altKey && !mod && liveMulti.length > 1 && ALIGN_KEYS[e.code]) {
      stop();
      if (canEdit()) arrangeSelected(ALIGN_KEYS[e.code]!);
    } else if (e.altKey && !mod && e.code === "Digit1") {
      stop();
      setPanels({ ...panels, layers: !panels.layers });
    } else if (e.shiftKey && !mod && !e.altKey && (e.code === "Digit1" || e.code === "Digit2" || e.code === "Digit0")) {
      stop();
      if (e.code === "Digit1") controls.current?.fit();
      else if (e.code === "Digit0") controls.current?.zoomTo(1);
      else if (sel && sel.kind !== "connection" && sel.kind !== "bundle") controls.current?.zoomToItem(sel.id);
      else flash("Select something to zoom to it");
    } else if (e.key.startsWith("Arrow") && !mod && !e.altKey) {
      if ((!sel || sel.kind === "connection" || sel.kind === "bundle") && liveMulti.length < 2) return;
      stop();
      if (!canEdit()) return;
      const step = e.shiftKey ? 10 : 1;
      const dx = e.key === "ArrowLeft" ? -step : e.key === "ArrowRight" ? step : 0;
      const dy = e.key === "ArrowUp" ? -step : e.key === "ArrowDown" ? step : 0;
      if (liveMulti.length > 1) controls.current?.nudgeMany(liveMulti, dx, dy);
      else if (sel) controls.current?.nudge(sel, dx, dy);
    } else if (e.key === "Delete" || e.key === "Backspace") {
      removeSelected();
    } else if (e.key === "Escape") {
      setSelection(null);
      setMultiSel([]);
      if (tool === "comment") setTool("select");
    } else if (plain && (key === "+" || key === "=")) {
      controls.current?.zoomBy(1.2);
    } else if (plain && key === "-") {
      controls.current?.zoomBy(1 / 1.2);
    } else if (plain && !e.shiftKey) {
      if (key === "v") setTool("select");
      else if (key === "h") setTool("hand");
      else if (key === "f") controls.current?.fit();
      else if (key === "c") startComment();
      else if (key === "a") {
        if (canEdit()) setPopup({ kind: "addArea", at: anchorFor(null, "area") });
      } else if (key === "r") {
        if (canEdit()) addRackNow();
      } else if (key === "p") {
        if (!canEdit()) return;
        if (sel?.kind === "object") setPopup({ kind: "product", objectId: sel.id, at: anchorFor(sel.id, "object") });
        else if (sel?.kind === "area") openAddObject(sel.id, anchorFor(sel.id, "object"));
        else if (design.areas.length === 0) flash("Add an area first (A)");
        else setPopup({ kind: "chooseArea", at: anchorFor(null, "object") });
      } else return;
      stop();
    }
  }

  /** From the Checks panel: select what an issue is about and bring it into view. */
  function showIssue(i: Issue) {
    if (!design) return;
    const id = i.refs.find((r) => design.objects.some((o) => o.id === r) || design.racks.some((x) => x.id === r)) ?? i.refs[0];
    if (!id) return;
    const cable = design.connections.find((c) => c.id === id);
    if (cable) {
      setSelection({ kind: "connection", id });
      requestAnimationFrame(() => controls.current?.reveal(cable.from.objectId));
    } else if (design.objects.some((o) => o.id === id)) select({ kind: "object", id });
    else if (design.racks.some((r) => r.id === id)) select({ kind: "rack", id });
  }

  // "Add from template…" in the name menu: a template's areas, devices, racks
  // and cables go in below what's on the map, as one group, selected.
  const addTemplate = async (pick: TemplatePick) => {
    if (pick.kind === "blank" || readOnly) return;
    const cur = designRef.current;
    const spot = controls.current?.spotBelow();
    if (!cur || !spot) return;
    let source: RoomDesign;
    try {
      source = await api.templateDesign(pick.id);
    } catch {
      return void toast("Couldn't load that template. Try again.");
    }
    const { pins, ...opts } = spot;
    const { design: next, added } = addTemplateToDesign({ ...cur, layout: { ...cur.layout, ...pins } }, source, newId, opts);
    if (!added.length) return void toast(`${pick.name} has nothing to add.`);
    apply(next);
    setAddingTemplate(false);
    const kindOf = (id: string): MapItem["kind"] => (next.areas.some((a) => a.id === id) ? "area" : next.racks.some((r) => r.id === id) ? "rack" : "object");
    setMany(added.map((id) => ({ kind: kindOf(id), id })));
    setTimeout(() => controls.current?.reveal(added[0]!), 200);
    toast(`Added ${pick.name}. It's grouped, so it moves as one.`);
  };

  const summary = <MapSummary editor={ed} design={design} />;
  // An older version carries its own products.
  const versionLookup = version ? drawnLookup(version.design, designLookup(version.design, lookup), ed.pricing) : lookup;

  return (
    <MentionPeople.Provider value={people}>
    <div
      className={`shell${view === "map" ? " folded" : ""}`}
      style={{ "--left-w": `${panelW.width("left")}px`, "--right-w": `${panelW.width(rightSide)}px` } as CSSProperties}
    >
      <TopBar
        editor={ed}
        view={view}
        bomId={bomId}
        panes={view === "map" ? { left: panels.layers, right: panels.props ? panelW.width(rightSide) : null } : undefined}
        followId={followed?.id ?? null}
        onFollow={(id) => setFollowId((cur) => (cur === id ? null : id))}
        onHistory={openHistory}
        onSaveVersion={() => setNaming("current")}
        onTidyAreas={view === "map" && !readOnly && tidyItem(design.areas.map((a) => a.id), true).length ? () => tidyAreasNow(design.areas.map((a) => a.id)) : undefined}
        onAddTemplate={view === "map" && !readOnly ? () => setAddingTemplate(true) : undefined}
        newUpdates={sketchWatch.updates}
        onSync={syncSketch}
      />
      {view === "map" ? (
        <div className={`workspace${panels.layers ? "" : " no-left"}${panels.props ? "" : " no-right"}`}>
          {panels.layers && <PanelHandle side="left" width={panelW.width("left")} other={panels.props ? panelW.width(rightSide) : 0} onResize={(w) => panelW.set("left", w)} />}
          {panels.props && <PanelHandle side={rightSide} width={panelW.width(rightSide)} other={panels.layers ? panelW.width("left") : 0} onResize={(w) => panelW.set(rightSide, w)} />}
          {panels.layers && (
            <LayersPanel
              design={version?.design ?? design}
              lookup={version ? versionLookup : drawn}
              selection={version ? versionSel : liveSelection}
              onSelect={
                version
                  ? (s) => {
                      setVersionSel(s);
                      if (s && s.kind !== "connection" && s.kind !== "bundle") versionControls.current?.reveal(s.id);
                    }
                  : select
              }
              readOnly={readOnly || !!version}
              onAddRack={addRackNow}
              onAddObject={openAddObject}
              onAddConnection={(ref, at) => !readOnly && !version && setPopup({ kind: "port", from: ref, at })}
              onFreeSlot={(rackId, topU, at) => !readOnly && !version && setPopup({ kind: "rackSlot", rackId, topU, at })}
              onHover={setHoverId}
              onRename={(kind, id, name) => !readOnly && !version && apply(kind === "area" ? updateArea(design, id, { name }) : kind === "rack" ? updateRack(design, id, { name }) : updateObject(design, id, { name }))}
              onMenu={version ? undefined : openMapMenu}
              onLock={version ? undefined : (id, locked) => lockNow([id], locked)}
            />
          )}
          <div className="stage" data-tour="flowmap-canvas" onMouseDownCapture={followed ? stopFollowing : undefined} onWheelCapture={followed ? stopFollowing : undefined}>
            {followed && (
              <div className={`follow-frame peer-${followed.color}`}>
                <span className="follow-chip">
                  Following {followed.user.name}
                  <span className="follow-hint">· Esc or click to stop</span>
                </span>
              </div>
            )}
            <Canvas
              images={(origin, zoom, controls) => (
                <ImageLayer
                  controlsIn={controls}
                  images={mapImages}
                  frame={{ tx: origin.x, ty: origin.y, scale: 1 }}
                  zoom={zoom}
                  urls={imageLinks.urls}
                  interactive={!readOnly && tool === "select" && !spacePan}
                  selectedId={imageSel}
                  onSelect={(id) => (setImageSel(id), id && setSelection(null))}
                  onChange={(images) => apply(setCanvasImages(design, "map", images))}
                  onUrlError={imageLinks.refresh}
                />
              )}
              onDropImages={readOnly ? undefined : (files, at, per) => void dropImages(files, at, per)}
              areaSketch={areaSketch}
              peers={ed.peers}
              onPointer={sharePointer}
              onView={shareView}
              chat={myChat}
              follow={followed?.view ?? null}
              design={design}
              hoverId={hoverId}
              lookup={drawn}
              kinds={drawn !== lookup}
              selection={liveSelection}
              multi={liveMulti}
              selectMany={selectMany}
              openDevices={openDevices}
              toggleSelect={toggleSelect}
              onMenu={openMapMenu}
              readOnly={readOnly}
              picking={popup?.kind === "port" ? popup.from : null}
              checks={canvasChecks(ed.issues, checksOpen, checkHover ?? (checkPicked ? (ed.issues.find((i) => issueKey(i) === checkPicked) ?? null) : null))}
              zoomRef={controls}
              select={select}
              portClick={(ref, at) => !readOnly && setPopup({ kind: "port", from: ref, at })}
              connectPorts={(from, to) => {
                if (readOnly) return;
                const r = connect(design, from, to, newId("cn"), catalog);
                if ("error" in r) return flash(r.error);
                apply(r.design);
                setSelection({ kind: "connection", id: r.connection.id });
              }}
              moveCableEnd={(id, end, to) => {
                if (readOnly) return;
                const r = moveConnectionEnd(design, id, end, to);
                if ("error" in r) return flash(r.error);
                if (r.design !== design) apply(r.design);
                setSelection({ kind: "connection", id });
              }}
              addProduct={(objectId, at) => !readOnly && setPopup({ kind: "product", objectId, at })}
              addPort={(objectId, direction, at) => !readOnly && setPopup({ kind: "addPort", objectId, direction, at })}
              freeSlot={(rackId, topU, at, bay) => !readOnly && setPopup({ kind: "rackSlot", rackId, topU, at, bay })}
              moveRackDevice={(objectId, rackId, topU, bay) => !readOnly && apply(moveRackDevice(design, objectId, rackId, topU, lookup, bay))}
              splitRackUnit={(rackId, u) => !readOnly && apply(splitRackUnit(design, rackId, u, lookup))}
              mergeRackUnit={(rackId, u) => !readOnly && apply(mergeRackUnit(design, rackId, u, lookup))}
              pinCable={(id, pts) => !readOnly && apply(pinCable(design, id, pts))}
              rename={(kind, id, name) => !readOnly && apply(kind === "area" ? updateArea(design, id, { name }) : updateObject(design, id, { name }))}
              tool={spacePan ? "hand" : tool}
              pins={{
                comments: design.comments,
                openId: popup?.kind === "thread" ? popup.id : null,
                draft: popup?.kind === "newComment" ? popup.target : null,
                showResolved,
                open: (id, at) => openThread(id, at),
                place: (target, at) => setPopup({ kind: "newComment", target, at }),
                move: (id, target) => ed.updateComments((cs) => moveCommentPin(cs, id, target.position, target.areaId)),
                settle: ed.settleComments,
              }}
              onTidyAreas={tidyAreasNow}
              onDuplicate={(spots, pins, by) => duplicateAt(spots, pins, by)}
              onLayout={(patch, moveTo, resized) => {
                let next: RoomDesign = { ...design, layout: { ...design.layout, ...patch } };
                // Comments in a resized area stay where they were on the map, like its cards.
                if (resized) next = { ...next, comments: holdPins(design.comments, resized, next.layout) };
                if (moveTo) next = moveObjectToArea(next, moveTo.objectId, moveTo.areaId);
                apply(next);
              }}
            />
            {version ? (
              <>
                <VersionCanvas key={version.id} version={version} lookup={versionLookup} kinds={budgetOpen(version.design, ed.pricing)} selection={versionSel} hoverId={hoverId} zoomRef={versionControls} />
                <VersionBar version={version} actions={versionActions} onClose={() => setVersion(null)} />
              </>
            ) : (
            <>
            {readOnly && (
              <div className="chip floating">
                <Icon name="eye" size="xs" /> {ed.viewOnly ? "View only: you can look and comment" : "View only: this option is approved"}
              </div>
            )}
            <HelpMenu tour="flowmap" canEdit={!readOnly} onShortcuts={() => setHelpOpen(true)} guide={{ slug: "explore-the-flowmap-editor", label: "Flowmap guide" }} />
            <LibraryUpdates flowmap={{ id: optionId, name: ed.option.name }} changed={ed.libraryChanged} onReview={ed.reviewLibrary} />
            <MapToolbar
              design={design}
              readOnly={readOnly}
              tool={spacePan ? "hand" : tool}
              setTool={(t) => (setSpacePan(false), setTool(t))}
              onComment={startComment}
              onTech={(context, objectType, at) => placeObject(context, objectType, at)}
              onOutletMenu={(context, at) => setPopup({ kind: "outlets", context, at })}
              onAddArea={(at) => setPopup({ kind: "addArea", at })}
              onAddRack={addRackNow}
              onTidy={tidyNow}
              onReopen={ed.viewOnly ? undefined : () => void ed.setStatus("bom_review")}
            />
            </>
            )}
          </div>
          {panels.props && rightTab === "history" ? (
            <VersionHistory
              optionId={optionId}
              saveCount={ed.option.version}
              refresh={versionsKey}
              shownId={version?.id ?? null}
              onShow={setVersion}
              actions={versionActions}
              onSaveCurrent={ed.viewOnly ? undefined : () => setNaming("current")}
              onClose={() => showTab("main")}
            />
          ) : panels.props && rightTab === "comments" ? (
            <CommentsPanel
              design={design}
              actions={commentActions}
              showThread={showThread}
              showResolved={showResolved}
              setShowResolved={setShowResolved}
              onClose={() => (tool === "comment" && setTool("select"), showTab("main"))}
            />
          ) : panels.props && (
            <div className="right-stack">
              <div className="panel-tabs" role="tablist" aria-label="Right panel">
                <button type="button" role="tab" aria-selected={rightTab === "main"} className={`panel-tab${rightTab === "main" ? " on" : ""}`} onClick={closeChecks}>
                  {liveMulti.length > 1 ? (selectedGroup ? "Group" : "Selection") : liveSelection ? "Properties" : "Overview"}
                </button>
                <button type="button" role="tab" data-tour="flowmap-checks" aria-selected={checksOpen} className={`panel-tab${checksOpen ? " on" : ""}`} onClick={openChecks}>
                  Checks
                  {ed.issues.length > 0 && <span className={`chip ${ed.issues.some((i) => i.severity === "error") ? "error" : "warn"}`}>{ed.issues.length}</span>}
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={rightTab === "sketch"}
                  className={`panel-tab${rightTab === "sketch" ? " on" : ""}`}
                  onClick={() => showTab("sketch")}
                  title={siteOutdated ? "The sketch has changed since this flowmap was made from it" : "The sketch this flowmap was made from"}
                >
                  Sketch
                  {siteOutdated && <span className="site-dot" aria-label="Sketch changed" />}
                </button>
              </div>
              {rightTab === "sketch" ? (
                <SitePanel key={siteKey} optionId={optionId} design={design} apply={readOnly ? undefined : apply} onSite={setSiteInfo} canEdit={!ed.viewOnly} embedded />
              ) : checksOpen ? (
                <ChecksPanel
                  issues={ed.issues}
                  design={design}
                  picked={checkPicked}
                  onHover={setCheckHover}
                  onPick={(i) => {
                    setCheckPicked(issueKey(i));
                    showIssue(i);
                  }}
                />
              ) : (
            <UnitProvider value={sketchUnit(siteInfo?.base?.survey ?? siteInfo?.draft)}>
            <PropertiesPanel
              design={design}
              catalog={catalog}
              library={ed.library}
              saveToLibrary={(p) => void ed.saveToLibrary(p)}
              openCatalog={viewerSeat ? undefined : openCatalog}
              fillIn={fillIn}
              onFillIn={() => setFillIn(undefined)}
              newId={newId}
              lookup={lookup}
              selection={liveSelection}
              readOnly={readOnly}
              currency={ed.pricing.currency}
              pricing={ed.pricing}
              issues={ed.issues}
              openChecks={openChecks}
              flash={flash}
              apply={apply}
              select={select}
              openProductPicker={(objectId, at, tier) => setPopup({ kind: "product", objectId, at, tier })}
              openPortPicker={(objectId, portId, at) => setPopup({ kind: "port", from: { objectId, portId }, at })}
              summary={summary}
              multi={{ items: liveMulti, grouped: !!selectedGroup, arrange: arrangeSelected, group: groupSelected, ungroup: ungroupSelected, remove: removeSelected }}
            />
            </UnitProvider>
              )}
            </div>
          )}
        </div>
      ) : view === "cables" ? (
        <CablesView
          editor={ed}
          design={design}
          onShow={(id) => {
            setSelection({ kind: "connection", id });
            navigate(`/options/${optionId}`);
          }}
        />
      ) : view === "elevations" ? (
        <UnitProvider value={sketchUnit(siteInfo?.base?.survey ?? siteInfo?.draft ?? design)}>
          <ElevationsView
            editor={ed}
            design={design}
            status={STATUS_LABEL[ed.option.status]}
            onShow={(id) => {
              setSelection({ kind: "object", id });
              navigate(`/options/${optionId}`);
            }}
          />
        </UnitProvider>
      ) : (
        <LinkedBomView key={bomId ?? ""} editor={ed} design={design} bomId={bomId} />
      )}

      {naming && (
        <VersionDialog
          title={naming === "current" ? "Save to version history" : naming.name ? "Edit version info" : "Name this version"}
          name={naming === "current" ? "" : naming.name}
          description={naming === "current" ? "" : naming.description}
          onSave={nameVersion}
          onClose={() => setNaming(null)}
        />
      )}
      {popup?.kind === "product" &&
        (() => {
          const o = design.objects.find((x) => x.id === popup.objectId);
          return o ? (
            <ProductPicker
              object={o}
              design={design}
              library={ed.library}
              pricing={ed.pricing}
              tier={teamTiers(ed.pricing).find((t) => t.id === popup.tier)}
              anchor={popup.at}
              onPick={pick.product}
              onTake={async (id) => {
                const item = await ed.takeFromCatalog(id);
                if (item) pick.product(item);
              }}
              onOpenCatalog={viewerSeat ? undefined : openCatalog}
              onClose={closePopup}
            />
          ) : null;
        })()}
      {popup?.kind === "newComment" && (
        <Popover anchor={popup.at} onClose={closePopup} width="md">
          <NewThread
            me={commentActions.me}
            onCancel={closePopup}
            onPost={(text, mentions) => {
              const id = commentActions.post(popup.target, text, mentions);
              setPopup({ kind: "thread", id, at: popup.at });
            }}
          />
        </Popover>
      )}
      {popup?.kind === "thread" &&
        (() => {
          const t = commentThreads(design.comments).find((x) => x.root.id === popup.id);
          return t ? (
            <Popover anchor={popup.at} onClose={closePopup} width="md">
              <ThreadView thread={t} actions={commentActions} onClose={closePopup} autoFocus />
            </Popover>
          ) : null;
        })()}
      {popup?.kind === "port" && <PortPicker design={design} from={popup.from} lookup={lookup} anchor={popup.at} onPick={pick.port} onClose={closePopup} />}
      {popup?.kind === "addPort" && (
        <AddPortPopover
          anchor={popup.at}
          direction={popup.direction}
          defaultName={(direction) => {
            const o = design.objects.find((x) => x.id === popup.objectId);
            return o ? defaultPortName(o, direction) : "";
          }}
          onClose={closePopup}
          onAdd={(name, signal, direction) => {
            apply(addPort(design, popup.objectId, { id: newId("pt"), name, signal, direction }));
            setPopup(null);
          }}
        />
      )}
      {popup?.kind === "rackSlot" && (
        <RackDevicePicker
          catalog={catalog}
          anchor={popup.at}
          freeU={freeUnitsFrom(design, popup.rackId, popup.topU, lookup, popup.bay)}
          onClose={closePopup}
          onPick={(objectType, product) => {
            const id = newId("ob");
            const r = addRackDevice(design, popup.rackId, popup.topU, objectType, id, product, () => newId("pt"), popup.bay);
            apply(r.design);
            setPopup(null);
            select({ kind: "object", id });
          }}
        />
      )}
      {popup?.kind === "chooseArea" && (
        <Popover anchor={popup.at} onClose={closePopup} width="md">
          <div className="popover-head">
            <div className="eyebrow">Add {popup.objectType ? getObjectType(popup.objectType)?.label.toLowerCase() : "object"} to which area?</div>
          </div>
          <div className="popover-list">
            {[...design.areas]
              .sort((a, b) => Number(!!popup.context && techContext(b.kind) === popup.context) - Number(!!popup.context && techContext(a.kind) === popup.context))
              .map((a) => (
              <button key={a.id} className="popover-item" onClick={() => (popup.objectType ? addObjectTo(a.id, popup.objectType, popup.at) : openAddObject(a.id, popup.at))}>
                <Icon name="area" size="sm" />
                <span className="grow">{a.name}</span>
                <span className="faint text-caption">
                  {design.objects.filter((o) => o.placement.kind === "area" && o.placement.areaId === a.id).length} objects
                </span>
              </button>
            ))}
          </div>
        </Popover>
      )}
      {popup?.kind === "outlets" && (
        <Popover anchor={popup.at} onClose={closePopup} width="sm">
          <div className="popover-head">
            <div className="eyebrow">{CONTEXT_LABEL[popup.context]} outlets</div>
          </div>
          <div className="popover-list">
            {TECH_OBJECTS.filter((t) => t.mark !== "object").map((t) => (
              <button key={t.mark} className="popover-item" onClick={() => placeObject(popup.context, t.type(popup.context), popup.at)}>
                <TechIcon context={popup.context} mark={t.mark} size="lg" />
                <span className="grow">{techLabel(popup.context, t.mark)}</span>
              </button>
            ))}
          </div>
        </Popover>
      )}
      {popup?.kind === "addArea" && (
        <AddAreaPopover
          anchor={popup.at}
          onClose={closePopup}
          onAdd={(kind) => {
            // Drop it on the map with a default name ("Wall 2"); double-click the name to rename it.
            const { design: next, area } = addMapArea(design, kind, newId("ar"));
            apply(next);
            setPopup(null);
            select({ kind: "area", id: area.id });
            flash(`Added ${area.name}. Double-click its name to rename it.`);
          }}
        />
      )}
      {popup?.kind === "addObject" && (
        <AddObjectPicker
          areaKind={design.areas.find((a) => a.id === popup.areaId)?.kind ?? "other"}
          areaName={design.areas.find((a) => a.id === popup.areaId)?.name ?? "Area"}
          anchor={popup.at}
          onClose={closePopup}
          onPick={(objectType) => addObjectTo(popup.areaId, objectType, popup.at)}
        />
      )}
      {helpOpen && <ShortcutsModal onClose={closeHelp} />}
      {addingTemplate && (
        <TemplatesDialog
          title="Add from template"
          note="Its areas, devices, racks and cables go in below what's on this flowmap, grouped."
          onPick={(p) => addTemplate(p)}
          onClose={() => setAddingTemplate(false)}
        />
      )}
      {mapMenu && <ContextMenu at={mapMenu.at} items={mapMenu.items} label={`${mapMenu.label} actions`} onClose={closeMapMenu} />}
      {ed.message && <div className="toast">{ed.message}</div>}
    </div>
    </MentionPeople.Provider>
  );
}

/** A selected bundle, less any cable deleted since: one left is a plain cable, none is nothing. */
function bundleOf(id: string, design: RoomDesign | null): Selection {
  const left = bundleCables(id).filter((c) => design?.connections.some((x) => x.id === c));
  if (left.length > 1) return { kind: "bundle", id: bundleId(left) };
  return left.length ? { kind: "connection", id: left[0]! } : null;
}

/** How many free units run downwards from `topU` (a device must fit below its top), full width or in `bay` of split units. */
export function freeUnitsFrom(design: RoomDesign, rackId: string, topU: number, lookup: (id: string) => Product | undefined, bay?: RackBay): number {
  if (!design.racks.some((r) => r.id === rackId)) return 0;
  return rackFreeBelow(design, rackId, topU, lookup, bay);
}


function TopBar({
  editor: ed,
  view,
  bomId,
  followId,
  onFollow,
  onHistory,
  onSaveVersion,
  onTidyAreas,
  onAddTemplate,
  newUpdates = false,
  onSync,
  panes,
}: {
  editor: Editor;
  view: EditorView;
  /** The BOM shown, in the BOM view: one of the flowmap's after its first. */
  bomId?: string;
  /** The map's side panes, which carry the header; unset on the BOM and cable views, which have none. */
  panes?: EditorPanes;
  followId: string | null;
  onFollow: (peerId: string) => void;
  onHistory: () => void;
  /** Save the flowmap as it is now to its version history, with a name. */
  onSaveVersion: () => void;
  /** Tidy every area on the map (map view, editors only). */
  onTidyAreas?: () => void;
  /** Open the template picker to add a template into this flowmap (map view, editors only). */
  onAddTemplate?: () => void;
  /** The sketch changed elsewhere: show "New updates · Sync". */
  newUpdates?: boolean;
  onSync?: () => Promise<void>;
}) {
  const option = ed.option!;
  const roomSummary = ed.tree?.rooms.find((r) => r.id === option.roomId);
  const status = option.status;
  const ctx = {
    optionId: option.id,
    project: ed.tree?.name,
    room: ed.room ? { name: ed.room.name, code: ed.room.code } : undefined,
    name: option.name,
    revision: STATUS_LABEL[status],
    sheet: `SF-${String((roomSummary?.options.findIndex((o) => o.id === option.id) ?? 0) + 1).padStart(2, "0")}`,
  };
  /** The project's team is on Free: the CAD, Visio, HTML, XML and Advanced… exports carry a "Pro" mark and offer the plans. */
  const exportLocked = option.advancedExport === false;
  const drawing = (format: DrawingFormat, opts?: DrawingOptions) => () => exportFlowmap(format, ed.design!, ed.lookup, { ...ctx, pricing: ed.pricing }, opts);
  const bom = (format: "csv" | "xlsx") => () => exportBom(format, bomView(ed.design!, boms[0]?.id), ed.lookup, { ...ctx, grouping: bomGrouping(), pricing: ed.pricing });
  const star = useStar("option", option.id);
  const me = useSession()?.user.name ?? "";
  const run = (f: () => void | Promise<void>) => () =>
    void Promise.resolve()
      .then(f)
      .catch((e: unknown) => (console.error(e), toast("Couldn't make that file. Try again, or pick another format.")));
  const projectId = ed.tree?.id ?? "";
  const mapView = useMapView();
  // BOM files that came from this flowmap and were unlinked, listed in the name menu beside its linked BOMs.
  const boms = ed.design ? linkedBoms(ed.design) : [];
  const [madeFrom, setMadeFrom] = useState<BomSheetSummary[]>([]);
  const loadMadeFrom = useCallback(() => {
    if (!projectId) return;
    api.bomSheets(projectId).then((all) => setMadeFrom(all.filter((s) => s.sourceOptionId === option.id)), () => undefined);
  }, [projectId, option.id]);
  useEffect(loadMadeFrom, [loadMadeFrom]);
  // A flowmap starts with no BOM (Aditya, 2026-12-21). It can have several (2026-12-22): all stay
  // linked and follow the map, each with its own name, added rows and notes.
  const linked = boms.find((b) => b.id === bomId) ?? null;
  const createBom = () => {
    if (!ed.design) return;
    const made = withNewBom(ed, ed.design);
    ed.apply(made.design);
    navigate(linkedBomPath(option.id, made.id));
  };
  const bomItems = (open?: LinkedBom | null): MenuItem[] => [
    ...boms.filter((b) => !open || b.id !== open.id).map((b): MenuItem => ({ label: `Open BOM: ${b.name}`, hint: "Linked", onSelect: () => navigate(linkedBomPath(option.id, b.id)) })),
    ...madeFrom.map((x): MenuItem => ({ label: `Open BOM: ${x.name}`, hint: "Unlinked", onSelect: () => navigate(`/boms/${x.id}`) })),
    ...(ed.viewOnly ? [] : [{ label: boms.length ? "Create another BOM from this flowmap" : "Create BOM from this flowmap", disabled: ed.readOnly || !ed.design, onSelect: createBom } as MenuItem]),
  ];
  const menu = (startRename: () => void): MenuItem[] => [
    ...(ed.viewOnly ? [] : [{ label: "Rename", onSelect: startRename }]),
    {
      label: "View",
      items: [
        { label: "Cable schedule", checked: view === "cables", onSelect: () => navigate(view === "cables" ? `/options/${option.id}` : `/options/${option.id}/cables`) },
        { label: "Wall elevations", checked: view === "elevations", onSelect: () => navigate(view === "elevations" ? `/options/${option.id}` : `/options/${option.id}/elevations`) },
        "separator",
        // A radio group: the menu goes two levels deep, so the three modes sit here in a row of their own.
        ...CABLE_MODES.map((m) => ({ label: `Cables: ${m.label}`, hint: m.id === "show" ? "⇧C" : undefined, checked: mapView.cables === m.id, onSelect: () => setMapView({ cables: m.id }) })),
        { label: "Cable IDs", hint: "⇧L", checked: mapView.cables !== "hide" && mapView.cableIds, disabled: mapView.cables === "hide", onSelect: () => setMapView({ cableIds: !mapView.cableIds }) },
        { label: "Bundle cables", hint: "⇧B", checked: mapView.cables === "show" && mapView.bundle, disabled: mapView.cables !== "show", onSelect: () => setMapView({ bundle: !mapView.bundle }) },
      ],
    },
    ...(ed.viewOnly ? [] : [{ label: "Save to Version History…", hint: view === "map" ? hint("Mod", "Alt", "S").slice(1, -1) : undefined, onSelect: onSaveVersion } as MenuItem]),
    { label: "Show Version History", onSelect: onHistory },
    ...(onAddTemplate || onTidyAreas ? ["separator" as const] : []),
    ...(onTidyAreas ? [{ label: "Tidy Areas", onSelect: onTidyAreas } as MenuItem] : []),
    ...(onAddTemplate ? [{ label: "Add from Template…", onSelect: onAddTemplate } as MenuItem] : []),
    "separator",
    ...bomItems(),
    "separator",
    {
      label: "Export",
      disabled: !ed.design,
      items: [
        ...DRAWING_FORMATS.map((f) => ({ label: `Flowmap as ${f.label}`, hint: exportLocked && needsPaidPlan(f.format) ? PAID_HINT : undefined, onSelect: run(drawing(f.format)) })),
        { label: "Advanced…", hint: exportLocked ? PAID_HINT : undefined, onSelect: () => exportLocked ? featureLocked("advancedExport") : advancedExport({ what: "Flowmap", run: (format, opts) => drawing(format, opts)() }) },
        "separator",
        { label: "BOM as CSV", onSelect: run(bom("csv")) },
        { label: "BOM as Excel", onSelect: run(bom("xlsx")) },
      ],
    },
    {
      label: "Revisions…",
      detail: latestRevision(ed.design?.revisions)?.rev,
      disabled: !ed.design,
      onSelect: () =>
        ed.design &&
        revisionsDialog({
          what: "Flowmap",
          revisions: ed.design.revisions ?? [],
          readOnly: ed.viewOnly,
          idsLocked: !!ed.design.idLock,
          onSave: (revisions, lock) => ed.updateRecords({ revisions, ...(lock && ed.design ? { idLock: lockIds(ed.design, me ? `${me}, issuing a revision` : "Issuing a revision").idLock } : {}) }),
        }),
    },
    { label: "Send for Client Approval…", onSelect: () => clientApproval({ optionId: option.id, name: option.name, version: option.version, canEdit: !ed.viewOnly }) },
    "separator",
    ...fileActions({ kind: "option", id: option.id, name: option.name, roomId: option.roomId, projectId, canEdit: !ed.viewOnly && !!projectId, star, onMoved: () => void ed.reload() }),
  ];
  // A flowmap's BOM is a file of its own (linked to the map): its own name, menu and way back to the flowmap.
  const removeLinked = async () => {
    if (!ed.design || !linked) return;
    const ok = await confirmDialog({
      title: `Delete ${linked.name}?`,
      body: `The flowmap${boms.length > 1 ? " and its other BOMs stay" : " stays"} as ${boms.length > 1 ? "they are" : "it is"}. This BOM's added rows and notes go with it.`,
      action: "Delete BOM",
      danger: true,
    });
    if (!ok) return;
    ed.apply(removeLinkedBom(ed.design, linked.id));
    navigate(`/options/${option.id}`);
  };
  // Always the tier on the drawing: the others are the same map with other products.
  const unlinking = useRef(false);
  const unlink = async () => {
    if (!ed.design || !projectId || unlinking.current) return;
    const ok = await confirmDialog({
      title: `Unlink from ${option.name}?`,
      body: ed.readOnly
        ? "You get an independent copy of this BOM as its own file in the project, to edit freely like a spreadsheet. This flowmap is approved, so it keeps this BOM linked too."
        : "This BOM becomes its own file in the project, to edit freely like a spreadsheet, and stops following the flowmap. You can link it back later and choose what to bring across.",
      action: "Unlink",
    });
    if (!ok) return;
    unlinking.current = true;
    try {
      const sheet = await api.createBomSheet(projectId, { name: linked?.name ?? `${option.name} BOM`, doc: sheetFromBom(generateBom(bomView(ed.design, bomId), ed.lookup, ed.pricing), newId), sourceOptionId: option.id });
      if (!ed.readOnly) ed.apply(removeLinkedBom(ed.design, bomId));
      navigate(`/boms/${sheet.id}`);
    } catch {
      toast("Couldn't unlink the BOM. Check the connection and try again.");
      unlinking.current = false;
    }
  };
  const bomMenu = (): MenuItem[] => [
    { label: "Open flowmap", under: option.name, icon: "flow", onSelect: () => openFile(`/options/${option.id}`) },
    ...(linked && !ed.viewOnly ? [{ label: "Unlink from the flowmap…", icon: "split", onSelect: () => void unlink() } as MenuItem] : []),
    "separator",
    ...(linked ? withDivider(bomItems(linked)) : []),
    ...(projectId && !ed.viewOnly ? [{ label: "Currency and tax…", under: pricingText(ed.pricing), icon: "coins", onSelect: () => editProjectPricing(projectId, true, ed.setPricing) } as MenuItem, "separator" as const] : []),
    ...(ed.viewOnly || !linked ? [] : [...statusSteps(ed).map((x): MenuItem => ({ label: x.label, onSelect: x.run })), "separator" as const]),
    { label: "Open project", onSelect: () => navigate(`/projects/${projectId}`), disabled: !projectId },
    ...(linked ? ["separator" as const, { label: "Delete BOM", danger: true, disabled: ed.readOnly, onSelect: () => void removeLinked() } as MenuItem] : []),
  ];
  return (
    <EditorHeader
      panes={panes}
      left={
        view === "bom" ? (
          <FileName
            name={linked?.name ?? `${option.name} BOM`}
            readOnly={ed.readOnly || !linked}
            onRename={(n) => ed.design && linked && ed.apply(renameLinkedBom(ed.design, linked.id, n.trim() || linked.name))}
            menu={bomMenu}
            label="BOM"
            kind="bom"
            project={ed.tree?.name}
          />
        ) : (
          <FileName name={option.name} project={ed.tree?.name} readOnly={ed.viewOnly} onRename={(n) => void ed.rename(n)} menu={menu} label="Flowmap" kind="flowmap" />
        )
      }
      notice={onSync && <NewUpdates show={newUpdates} onSync={onSync} what="this flowmap's sketch" />}
      right={
        <>
          {(view === "cables" || view === "elevations") && (
            <a className="btn" {...linkProps(`/options/${option.id}`)} title="Back to the flowmap">
              <Icon name="flow" size="sm" /> Back to flowmap
            </a>
          )}
          <Presence peers={ed.peers} following={followId} onFollow={view === "map" ? onFollow : undefined} />
          <LiveBadge status={ed.liveStatus} />
          <SaveStatus state={ed.saveState} />
          <AccountMenu />
          <button type="button" className="btn" onClick={() => shareProject({ projectId: ed.tree?.id ?? "", item: "This flowmap", path: `/options/${option.id}` })} disabled={!ed.tree} title="Who has access to this project">
            <Icon name="share" size="sm" /> Share
          </button>
        </>
      }
    />
  );
}

const withDivider = (items: MenuItem[]): MenuItem[] => (items.length ? [...items, "separator"] : []);

/** The steps a flowmap's BOM can take from its status now, the next one forward last. */
function statusSteps(ed: Editor): { label: string; run: () => void }[] {
  const go = (to: OptionStatus) => () => void ed.setStatus(to);
  const s = ed.option!.status;
  if (s === "mapping") return [{ label: "Submit BOM", run: go("bom_review") }];
  if (s === "bom_review")
    return [
      { label: "Back to mapping", run: go("mapping") },
      { label: "Approve", run: go("approved") },
    ];
  return [{ label: "Reopen", run: go("bom_review") }];
}

function MapSummary({ editor: ed, design }: { editor: Editor; design: RoomDesign }) {
  const bom = useMemo(() => generateBom(design, ed.lookup, ed.pricing), [design, ed.lookup, ed.pricing]);
  const ports = design.objects.reduce((n, o) => n + o.ports.length, 0);
  const loads = useMemo(() => designLoads(design, ed.lookup), [design, ed.lookup]);
  /** Devices on a wall nobody can name. */
  const lost = useMemo(() => {
    const walls = areaWalls(design, ed.lookup);
    return design.objects.filter((o) => {
      const s = objectSurface(design, o, ed.lookup, walls);
      return s?.kind === "wall" && !s.side;
    }).length;
  }, [design, ed.lookup]);
  return (
    <>
    <div className="section">
      <h3>Overview</h3>
      {design.budgetLock && (
        <div className="kv" title={`Approved by ${design.budgetLock.client}, ${new Date(design.budgetLock.at).toLocaleDateString()}`}>
          <span>Budget approved</span>
          <span>{design.budgetLock.name ?? "A mix of tiers"}</span>
        </div>
      )}
      <div className="kv">
        <span>Objects</span>
        <span>{design.objects.length}</span>
      </div>
      <div className="kv">
        <span>Ports</span>
        <span>{ports}</span>
      </div>
      <div className="kv">
        <span>Connections</span>
        <span>{design.connections.length}</span>
      </div>
      <div className="kv">
        <span>Racks</span>
        <span>{design.racks.length}</span>
      </div>
      <div className="kv">
        <span>{bom.taxes.length ? "BOM total incl. tax" : "BOM total"}</span>
        <span className="mono">{bom.grandTotal ? formatMoney(bom.grandTotal) : "Mixed currencies"}</span>
      </div>
      <p className="hint">
        Drag from a port dot to another port to connect them. Select a card, cable or rack to edit it. Press <kbd>?</kbd> for keyboard shortcuts.
      </p>
    </div>
      <div className="section">
        <h3>Room</h3>
        <Field label="Ceiling">
          <LengthField value={design.sketch.ceilingHeightMm} placeholder="Not set" title="Finished floor to ceiling" disabled={ed.readOnly} onCommit={(mm) => ed.apply(setCeilingHeight(design, mm))} />
        </Field>
        {!ed.readOnly && lost > 0 && <p className="hint">{lost === 1 ? "1 device is" : `${lost} devices are`} on a wall, but not said which. Pick the wall on the device, or the side on its area.</p>}
        <a className="btn" {...linkProps(`/options/${ed.option!.id}/elevations`)} title="Each wall drawn from the front, with its devices">
          Wall elevations
        </a>
      </div>
      <TierFillSection design={design} library={ed.library} lookup={ed.lookup} pricing={ed.pricing} readOnly={ed.readOnly} apply={ed.apply} />
      <LoadRows totals={loads.room} title="Room totals" />
    </>
  );
}

function AddPortPopover({
  anchor,
  direction: initial,
  defaultName,
  onAdd,
  onClose,
}: {
  anchor: Anchor;
  direction: "in" | "out";
  /** The name a port gets if none is typed, e.g. "MX-01-IN-1". */
  defaultName: (direction: "in" | "out" | "bidirectional") => string;
  onAdd: (name: string, signal: SignalType, direction: "in" | "out" | "bidirectional") => void;
  onClose: () => void;
}) {
  // Starts filled in with the default ("MX-01-IN-1"), which follows the direction until someone types their own.
  const [name, setName] = useState(() => defaultName(initial));
  const [signal, setSignal] = useState<SignalType>("hdmi");
  const [direction, setDirection] = useState<"in" | "out" | "bidirectional">(initial);
  const fallback = defaultName(direction);
  const pickDirection = (d: typeof direction) => {
    if (!name.trim() || name === defaultName(direction)) setName(defaultName(d));
    setDirection(d);
  };
  const submit = () => onAdd(name.trim() || fallback, signal, direction);
  return (
    <Popover anchor={anchor} onClose={onClose} width="md">
      <div className="popover-head">
        <div className="eyebrow">Add port</div>
      </div>
      <div className="pad-section">
        <div className="field">
          <label>Name</label>
          <input className="input mono" placeholder={fallback} value={name} onFocus={(e) => e.target.select()} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === "Enter" && submit()} />
        </div>
        <div className="field">
          <label>Signal</label>
          <Select value={signal} onChange={(e) => setSignal(e.target.value as SignalType)}>
            {SignalType.options.map((s) => (
              <option key={s} value={s}>
                {s.replace(/_/g, " ").toUpperCase()}
              </option>
            ))}
          </Select>
        </div>
        <div className="field">
          <label>Direction</label>
          <Select value={direction} onChange={(e) => pickDirection(e.target.value as typeof direction)}>
            <option value="in">Input</option>
            <option value="out">Output</option>
            <option value="bidirectional">Both ways</option>
          </Select>
        </div>
        <button className="btn primary" autoFocus onClick={submit}>
          Add port
        </button>
      </div>
    </Popover>
  );
}

const RACK_TYPES = OBJECT_TYPES.filter((t) => t.group === "rack");

const GROUP_LABEL: Record<string, string> = { wall: "Wall devices", ceiling: "Ceiling devices", floor: "Floor devices", table: "Table devices" };
const GROUP_ORDER = ["wall", "ceiling", "floor", "table"];
const GENERIC_OBJECT: Record<string, string> = { wall: "wall_object", ceiling: "ceiling_object", floor: "floor_object" };
const TECH_OBJECTS: { mark: TechMark; label: string; type: (ctx: string) => string }[] = [
  { mark: "object", label: "Object", type: (ctx) => GENERIC_OBJECT[ctx]! },
  { mark: "clock", label: "Clock outlet", type: () => "power_clock" },
  { mark: "duplex", label: "Duplex outlet", type: () => "power_duplex" },
  { mark: "quad", label: "Quad outlet", type: () => "power_quad" },
];
const CONTEXT_LABEL = { wall: "Wall", ceiling: "Ceiling", floor: "Floor" } as const;
/** A technical object's full name, the same in tooltips, menus and lists: "Wall object", "Ceiling clock outlet". */
const techLabel = (ctx: TechContext, mark: TechMark) => `${CONTEXT_LABEL[ctx]} ${TECH_OBJECTS.find((t) => t.mark === mark)!.label.toLowerCase()}`;

/** The map toolbar from the design: tools, technical objects, then area / rack. */
function MapToolbar({
  design,
  readOnly,
  tool,
  setTool,
  onComment,
  onTech,
  onOutletMenu,
  onAddArea,
  onAddRack,
  onTidy,
  onReopen,
}: {
  design: RoomDesign;
  readOnly: boolean;
  tool: Tool;
  setTool: (t: Tool) => void;
  onComment: () => void;
  onTech: (context: TechContext, objectType: string, at: Anchor) => void;
  onOutletMenu: (context: TechContext, at: Anchor) => void;
  onAddArea: (at: Anchor) => void;
  onAddRack: () => void;
  onTidy: () => void;
  /** Absent for viewers, who can't reopen it. */
  onReopen?: () => void;
}) {
  const above = (e: React.MouseEvent): Anchor => {
    // Open just above the toolbar, lined up with the button's left edge.
    const btn = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const bar = (e.currentTarget as HTMLElement).closest(".toolbar")?.getBoundingClientRect() ?? btn;
    return { x: btn.left, y: bar.top, above: true };
  };
  const noAreas = design.areas.length === 0;
  const objectBtn = (ctx: TechContext) => (
    <button data-key={ctx === "wall" ? "object" : undefined} className="icon-btn" title={`${techLabel(ctx, "object")}${ctx === "wall" ? " (P)" : ""}`} disabled={readOnly || noAreas} onClick={(e) => onTech(ctx, GENERIC_OBJECT[ctx]!, above(e))}>
      <TechIcon context={ctx} mark="object" size="lg" />
    </button>
  );
  const outletBtn = (ctx: TechContext, mark: TechMark) => (
    <span className="tool-caret">
      <button className="icon-btn" title={techLabel(ctx, mark)} disabled={readOnly || noAreas} onClick={(e) => onTech(ctx, `power_${mark}`, above(e))}>
        <TechIcon context={ctx} mark={mark} size="lg" />
      </button>
      <button className="caret-btn" title={`More ${ctx} outlets`} disabled={readOnly || noAreas} onClick={(e) => onOutletMenu(ctx, above(e))}>
        <Icon name="caretUp" size="xs" weight="bold" />
      </button>
    </span>
  );
  return (
    // Two rows while editing; the few viewing tools that stay on an approved map sit in one.
    <div className={`toolbar maptools ${readOnly ? "" : "two-row"}`}>
      <div className="tool-grid">
        <button className={`icon-btn ${tool === "select" ? "on" : ""}`} title="Select (V)" onClick={() => setTool("select")}>
          <Icon name="select" size="lg" />
        </button>
        <button className={`icon-btn ${tool === "hand" ? "on" : ""}`} title="Pan (H)" onClick={() => setTool("hand")}>
          <Icon name="hand" size="lg" />
        </button>
        <button className={`icon-btn ${tool === "comment" ? "on" : ""}`} title="Comment (C)" onClick={onComment}>
          <Icon name="comment" size="lg" />
        </button>
        {!readOnly && (
          <button className="icon-btn" data-key="tidy" title={`Tidy cables ${hint("Shift", "T")}`} disabled={!design.connections.length} onClick={onTidy}>
            <Icon name="tidy" size="lg" />
          </button>
        )}
      </div>
      {readOnly ? (
        // Approved: only the viewing tools stay, plus the way back to editing.
        onReopen && (
          <>
            <span className="sep" />
            <button className="btn primary dock-cta" title="Reopen this option for editing (back to BOM review)" onClick={onReopen}>
              Reopen
            </button>
          </>
        )
      ) : (
        <>
          <span className="sep" />
          <div className="tool-grid" data-tour="flowmap-add">
            {/* One column per surface: its object, and its outlet below. */}
            {(["wall", "ceiling", "floor"] as const).map((ctx) => (
              <Fragment key={ctx}>
                {objectBtn(ctx)}
                {outletBtn(ctx, "clock")}
              </Fragment>
            ))}
          </div>
          <span className="sep" />
          <div className="tool-grid">
            <button className="icon-btn" data-key="area" title="Area (A)" onClick={(e) => onAddArea(above(e))}>
              <Icon name="areaPlus" size="lg" />
            </button>
            <button className="icon-btn" title="Rack (R)" onClick={onAddRack}>
              <Icon name="rack" size="lg" />
            </button>
          </div>
        </>
      )}
    </div>
  );
}

/** Add an area: pick its kind and it goes straight onto the map with a default name. */
function AddAreaPopover({ anchor, onAdd, onClose }: { anchor: Anchor; onAdd: (kind: AreaKind) => void; onClose: () => void }) {
  return (
    <Popover anchor={anchor} onClose={onClose} width="sm">
      <div className="popover-head">
        <div className="eyebrow">Add area</div>
      </div>
      <div className="popover-list">
        {AreaKind.options.map((k) => (
          <button key={k} className="popover-item" onClick={() => onAdd(k)}>
            <Icon name="area" size="sm" />
            <span className="grow">{areaKindLabel(k)}</span>
          </button>
        ))}
      </div>
    </Popover>
  );
}

/**
 * Add an object to an area. First the technical objects from the survey app
 * (an object or a power outlet, drawn for the area's wall/ceiling/floor
 * context), then specific device types, the area's own kind first.
 */
function AddObjectPicker({
  areaKind,
  areaName,
  anchor,
  onPick,
  onClose,
}: {
  areaKind: string;
  areaName: string;
  anchor: Anchor;
  onPick: (objectType: string) => void;
  onClose: () => void;
}) {
  const [q, setQ] = useState("");
  const ctx = techContext(areaKind);
  const hit = (label: string) => !q || label.toLowerCase().includes(q.toLowerCase());
  const tech = TECH_OBJECTS.map((t) => ({ ...t, full: techLabel(ctx, t.mark) })).filter((t) => hit(t.full) || hit(t.label));
  const order = [areaKind, ...GROUP_ORDER.filter((g) => g !== areaKind)].filter((g) => GROUP_ORDER.includes(g));
  const groups = order
    .map((g) => ({ g, types: OBJECT_TYPES.filter((t) => t.group === g && hit(t.label)) }))
    .filter((x) => x.types.length);
  const first = tech[0] ? tech[0].type(ctx) : groups[0]?.types[0]?.key;
  return (
    <Popover anchor={anchor} onClose={onClose} width="md">
      <div className="popover-head">
        <div className="eyebrow">Add object</div>
        <div className="title">{areaName}</div>
        <input autoFocus className="input mt-sm" placeholder="Search objects…" value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === "Enter" && first && onPick(first)} />
      </div>
      <div className="popover-list">
        {tech.length > 0 && (
          <div>
            <div className="popover-group">
              <span>Technical objects · {CONTEXT_LABEL[ctx]}</span>
              <span>{tech.length}</span>
            </div>
            {tech.map((t) => (
              <button key={t.mark} className="popover-item" onClick={() => onPick(t.type(ctx))}>
                <TechIcon context={ctx} mark={t.mark} size="lg" />
                <span className="grow">{t.full}</span>
              </button>
            ))}
          </div>
        )}
        {groups.map(({ g, types }) => (
          <div key={g}>
            <div className="popover-group">
              <span>{GROUP_LABEL[g]}</span>
              <span>{types.length}</span>
            </div>
            {types.map((t) => (
              <button key={t.key} className="popover-item" onClick={() => onPick(t.key)}>
                <span className="badge-ic lg">{t.refPrefix}</span>
                <span className="grow">{t.label}</span>
              </button>
            ))}
          </div>
        ))}
        {tech.length + groups.length === 0 && <div className="empty">Nothing matches “{q}”.</div>}
      </div>
      <div className="popover-foot">
        <span>Then choose its device</span>
        <span>
          <kbd>esc</kbd> to close
        </span>
      </div>
    </Popover>
  );
}

/** Pick what goes into a free rack slot: a device that fits (this flowmap's, the team library's or an item type), or a bare device type. */
function RackDevicePicker({
  catalog,
  anchor,
  freeU,
  onPick,
  onClose,
}: {
  catalog: Product[];
  anchor: Anchor;
  freeU: number;
  onPick: (objectType: string, product?: Product) => void;
  onClose: () => void;
}) {
  const [q, setQ] = useState("");
  const groups = RACK_TYPES.map((t) => ({
    type: t,
    products: productsFor(catalog, t.key).matches.filter(
      (p) => (p.rackUnits ?? 0) > 0 && (!q || `${p.brand} ${p.model} ${p.name} ${t.label}`.toLowerCase().includes(q.toLowerCase())),
    ),
  }));
  const seen = new Set<string>();
  return (
    <Popover anchor={anchor} onClose={onClose}>
      <div className="popover-head">
        <div className="eyebrow">Add to rack · {freeU}U free here</div>
        <input autoFocus className="input mt-sm" placeholder="Search rack equipment…" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      <div className="popover-list">
        {groups.map(({ type, products }) => {
          const list = products.filter((p) => !seen.has(p.id) && seen.add(p.id));
          if (q && list.length === 0) return null;
          return (
            <div key={type.key}>
              <div className="popover-group">
                <span>{type.label}</span>
                <span>{list.length}</span>
              </div>
              {list.map((p) => {
                const fits = (p.rackUnits ?? 1) <= freeU;
                return (
                  <button key={p.id} className="popover-item" disabled={!fits} onClick={() => onPick(type.key, p)} title={fits ? undefined : `Needs ${p.rackUnits}U`}>
                    <Logo brand={p.brand} name={p.name} size="md" />
                    <span className="grow">
                      <div className="mono w-semibold">
                        {productTitle(p)}
                      </div>
                      <div className="sub ellipsis">
                        {p.name}
                      </div>
                    </span>
                    <span className="chip">{p.rackUnits}U</span>
                  </button>
                );
              })}
              {!q && (
                <button className="popover-item" onClick={() => onPick(type.key)}>
                  <span className="plus">
                    <Icon name="plus" size="xs" />
                  </span>
                  <span className="muted">{type.label} without details (1U)</span>
                </button>
              )}
            </div>
          );
        })}
      </div>
    </Popover>
  );
}

/** The BOM grouping last picked on the BOM tab (exports follow it). */
const bomGrouping = (): "area" | "product" => (localStorage.getItem(BOM_GROUP_KEY) === "product" ? "product" : "area");

/**
 * A flowmap with another linked BOM. With its first, every budget tier is
 * filled from the team's library at once (Aditya, 2026-12-23), keeping what
 * was chosen by hand.
 */
function withNewBom(ed: Editor, design: RoomDesign): { design: RoomDesign; id?: string } {
  const start = linkedBoms(design).length ? design : applyTierFill(design, tierFill(design, ed.library, ed.lookup, ed.pricing));
  return addLinkedBom(start, nextBomName(design, ed.option!.name), newId("bom"));
}

/** One of the flowmap's BOMs. It works on the design as that BOM sees it, and every edit goes back to the right one. */
function LinkedBomView({ editor: ed, design, bomId }: { editor: Editor; design: RoomDesign; bomId?: string }) {
  const view = useMemo(() => bomView(design, bomId), [design, bomId]);
  const first = linkedBoms(design)[0];
  // The BOM was deleted (or a link to it is old): show the flowmap's first one.
  const gone = !view.bom && !!first;
  useEffect(() => {
    if (gone) navigate(linkedBomPath(ed.option!.id, first!.id), { replace: true });
  }, [gone]); // eslint-disable-line react-hooks/exhaustive-deps
  if (gone) return null;
  if (!view.bom) return <NoBom editor={ed} />;
  return <BomView editor={{ ...ed, apply: (change, key) => ed.apply(putBomView(design, bomId, change), key) }} design={view} />;
}

/** A flowmap with no BOM yet: BOMs are only made when someone asks for one. */
function NoBom({ editor: ed }: { editor: Editor }) {
  const option = ed.option!;
  const create = () => ed.design && ed.apply(withNewBom(ed, ed.design).design);
  return (
    <div className="bom on-desk">
      <div className="home-empty">
        <h2>{option.name} has no BOM yet</h2>
        <p className="muted">A BOM made from this flowmap counts its devices and cables, and follows the map as it changes. You can add shipping, labor and services to it.</p>
        {!ed.readOnly && (
          <button className="btn primary" onClick={create}>
            <Icon name="bom" size="sm" /> Create BOM from this flowmap
          </button>
        )}
      </div>
    </div>
  );
}

function BomView({ editor: ed, design }: { editor: Editor; design: RoomDesign }) {
  // One BOM per budget tier, when devices have alternatives. The drawing's own tier is the one that's edited.
  const tiers = useMemo(() => tierResults(design, ed.lookup, ed.pricing), [design, ed.lookup, ed.pricing]);
  const [tierId, setTierId] = useState(BASE_TIER);
  const shown = tiers.find((t) => t.tier.id === tierId) ?? tiers.find((t) => t.tier.id === BASE_TIER)!;
  const onDrawing = shown.tier.id === BASE_TIER;
  const { bom } = shown;
  const undecided = useMemo(() => needsPick(design, shown.tier.id, ed.pricing), [design, shown.tier, ed.pricing]);
  const tierNotes = [...new Set([...shown.problems.map((x) => x.message), ...shown.issues.map((x) => x.message)])];
  // By area: where each thing goes (the sketch's areas, then racks and cabling). By product: one line per product, for ordering.
  const [grouping, setGroupingState] = useState<"area" | "product">(bomGrouping);
  const setGrouping = (g: "area" | "product") => (setGroupingState(g), localStorage.setItem(BOM_GROUP_KEY, g));
  const option = ed.option!;
  const extras = shown.design.bomExtras ?? [];
  const attention = useBomAttention(extras);
  const { fields, menu: columnMenu } = useBomColumns();
  // A linked BOM: lines counted from the map can't be edited here; extra lines (shipping, labour, services) are typed in.
  const groups = useMemo((): GridGroup[] => {
    const counted = bom.lines.filter((l) => !l.itemId);
    const sum = (ls: typeof bom.lines) => {
      const cur = ls[0]?.total.currency;
      return cur && ls.every((l) => l.total.currency === cur) ? formatMoney({ amount: ls.reduce((n, l) => n + l.total.amount, 0), currency: cur }) : "";
    };
    const out: GridGroup[] = [];
    if (grouping === "product") for (const g of bomByProduct(counted)) out.push({ id: `c:${g.label}`, label: g.label, icon: g.label === CABLING_LOCATION ? "plugs" : g.label === LABOUR_LOCATION ? "clock" : undefined, kind: "lines", lines: g.lines, subtotal: sum(g.lines) });
    else {
      const m = new Map<string, typeof bom.lines>();
      for (const l of counted) m.set(l.location, [...(m.get(l.location) ?? []), l]);
      // Places get the icon the Layers panel gives them; cabling and labor have their own.
      const icons = new Map<string, IconName>([[ROOM_LOCATION, "area"], ...shown.design.racks.map((k) => [`${k.ref} ${k.name}`, "rack"] as const), ...shown.design.areas.map((a) => [a.name, "area"] as const), [CABLING_LOCATION, "plugs"], [LABOUR_LOCATION, "clock"]]);
      for (const [loc, ls] of m) out.push({ id: `c:${loc}`, label: loc, icon: icons.get(loc), kind: "lines", lines: ls, subtotal: sum(ls) });
    }
    const typed = bom.lines.filter((l) => l.itemId);
    out.push({ id: EXTRAS_GROUP, label: EXTRAS_LOCATION, kind: "items", items: extras, lineOf: new Map(typed.map((l) => [l.itemId!, l])), subtotal: sum(typed) });
    return out;
  }, [bom, grouping, extras, shown.design]);
  const download = async (format: "csv" | "xlsx") =>
    (await attention.confirmExport()) &&
    exportBom(format, shown.design, ed.lookup, { ...(tiers.length > 1 ? { tier: shown.tier.name } : {}), optionId: option.id, room: ed.room ? { name: ed.room.name, code: ed.room.code } : undefined, name: option.name, grouping, pricing: ed.pricing });
  const importRows = (sections: ImportedSection[]) => {
    const rows = sections.flatMap((s) => s.items);
    ed.apply({ ...design, bomExtras: [...(design.bomExtras ?? []).filter(itemHasContent), ...rows] });
    toast(`${rows.length} row${rows.length === 1 ? "" : "s"} added under Other items`, { label: "Undo", run: () => void ed.undo() });
  };
  const flags = design.bomFlags ?? [];
  const setFlags = (next: typeof flags) => ed.apply({ ...design, bomFlags: next });
  const baseName = teamTiers(ed.pricing).find((t) => t.id === BASE_TIER)!.name;
  // What each counted line can be in the tier shown: the library's items of that kind, in the team's order.
  const kinds = useMemo(() => pickGroups(ed.library, ed.pricing), [ed.library, ed.pricing]);
  const lineMenus = useMemo(() => {
    const out = new Map<string, MenuItem[]>();
    if (ed.readOnly) return out;
    for (const line of groups.flatMap((g) => (g.kind === "lines" ? g.lines : []))) {
      const picks = linePicks(design, shown.tier.id, line.sourceIds, kinds, ed.lookup, ed.pricing);
      if (!picks.length) continue;
      const choose = (product: Product | undefined) => {
        const r = pickForLine(design, shown.tier.id, line.sourceIds, product);
        ed.apply(r.design);
        const n = r.devices.length;
        toast(`${n} device${n === 1 ? "" : "s"} changed ${onDrawing ? "on the flowmap" : `in ${shown.tier.name}`}`, { label: "Undo", run: () => void ed.undo() });
      };
      out.set(
        line.key,
        picks.map(({ product, current, missingPorts }): MenuItem => {
          const lacks = missingPorts.length > 0 && !current;
          return {
            label: product ? productTitle(product) : `Same as ${baseName}`,
            under: lacks ? `No port for ${missingPorts.join(", ")}` : product?.name,
            hint: product && (product.unitPrice.amount ? formatMoney(product.unitPrice) : "No price"),
            checked: current,
            // On the drawing's own tier it would leave a cable with nowhere to go.
            disabled: lacks && onDrawing,
            onSelect: () => !current && choose(product),
          };
        }),
      );
    }
    return out;
  }, [design, groups, kinds, shown.tier, onDrawing, baseName, ed.lookup, ed.readOnly]); // eslint-disable-line react-hooks/exhaustive-deps
  const lockedHint = !onDrawing
    ? `Edit in ${baseName}`
    : ed.readOnly
    ? ed.viewOnly
      ? "View only"
      : "Approved. Reopen the flowmap to edit"
    : "Edit this on the flowmap";
  return (
    <div className="bom on-desk">
      <div className="bom-top">
        {/* One row: the tier, then the tools. The name, project and flowmap are in the top bar and its menu. */}
        <div className="row bom-bar">
          {tiers.length > 1 && (
            <div className="seg" role="group" aria-label="Budget tier">
              {tiers.map((t) => (
                <button
                  key={t.tier.id}
                  className={t === shown ? "on" : ""}
                  aria-pressed={t === shown}
                  onClick={() => setTierId(t.tier.id)}
                  title={t.tier.id === BASE_TIER ? "The products chosen on the flowmap" : `The same flowmap with its ${t.tier.name} alternatives`}
                >
                  {t.tier.name} <span className="mono">{t.bom.grandTotal ? formatMoney(t.bom.grandTotal) : t.bom.currencies.join(" + ")}</span>
                </button>
              ))}
            </div>
          )}
          {attention.button}
          <span className="grow" />
          <MenuButton
            icon="list"
            label={grouping === "area" ? "By area" : "By product"}
            title={grouping === "area" ? "Lines grouped by the sketch's areas, then racks and cabling" : "Each product on one line, wherever it's used"}
            items={[
              { label: "By area", checked: grouping === "area", onSelect: () => setGrouping("area") },
              { label: "By product", checked: grouping === "product", onSelect: () => setGrouping("product") },
            ]}
          />
          {!ed.readOnly && onDrawing && <ImportButton currency={ed.pricing.currency} onImport={importRows} title="Add rows from a CSV file or an Excel workbook to Other items" />}
          <ExportButton onExport={(f) => void download(f)} data-tour="bom-export" title="Download the BOM as a CSV file or an Excel workbook" />
        </div>
      </div>
      {undecided.length > 0 && (
        <div className="gaps">
          <strong>
            {undecided.length} product{undecided.length === 1 ? " needs" : "s need"} a pick in {shown.tier.name}
          </strong>
          <ul>
            {undecided.map((n) => (
              <li key={n.productId}>
                {n.objects.map((o) => o.ref).join(", ")}: {ed.lookup(n.productId)?.name || n.objects[0]!.name}
              </li>
            ))}
          </ul>
          <p className="mt-xs">They are counted as in {baseName} for now, and {shown.tier.name} can't go on a proposal until each has a pick.</p>
          {!ed.readOnly && (
            <button className="btn" onClick={() => ed.apply(keepStandard(design, shown.tier.id, ...undecided.map((n) => n.productId)))}>
              Use {baseName} for all
            </button>
          )}
        </div>
      )}
      {tierNotes.length > 0 && (
        <div className="gaps">
          <strong>Check these before offering {shown.tier.name}</strong>
          <ul>
            {tierNotes.map((m) => (
              <li key={m}>{m}</li>
            ))}
          </ul>
        </div>
      )}
      {flags.length > 0 && onDrawing && (
        <div className="gaps bom-flags" role="region" aria-label="Flowmap edits to make">
          <div className="row">
            <strong className="grow">
              {flags.length} flowmap edit{flags.length === 1 ? "" : "s"} to make, from a BOM linked back
            </strong>
            {!ed.readOnly && (
              <button className="btn" onClick={() => setFlags([])} title="Clear these reminders once the flowmap is right">
                Dismiss all
              </button>
            )}
          </div>
          <ul className="bom-flag-list">
            {flags.map((f) => (
              <li key={f.id} className="row">
                <Icon name="alert" size="xs" />
                <span className="grow">
                  <strong>{f.label}</strong>: {FLAG_TEXT[f.kind]}. {f.bom && <>BOM had {f.bom}.</>} {f.map && <>Map has {f.map}.</>} {f.todo && <em>{f.todo}.</em>}
                </span>
                {!ed.readOnly && (
                  <button className="link-btn" onClick={() => setFlags(flags.filter((x) => x.id !== f.id))} title="The flowmap has been updated, or this doesn't need doing">
                    Done
                  </button>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
      {bom.missingRates.length > 0 && (
        <div className="gaps">
          <strong>
            No exchange rate for {bom.missingRates.join(", ")} into {ed.pricing.currency}
          </strong>
          <p className="mt-xs">
            Those lines stay in their own currency, so there's no single total. Owners and admins add rates under{" "}
            <a {...linkProps("/team")}>Team, Pricing</a>.
          </p>
        </div>
      )}
      {bom.gaps.length > 0 && (
        <div className="gaps">
          <strong>
            {bom.gaps.length} item{bom.gaps.length === 1 ? "" : "s"} can't be priced yet
          </strong>
          <ul>
            {bom.gaps.map((g) => (
              <li key={g.kind + g.id}>
                {g.label}: {GAP_TEXT[g.kind]}
              </li>
            ))}
          </ul>
        </div>
      )}
      <h1 className="text-h4 bom-title">Bill of materials</h1>
      <BomGrid
        key={shown.tier.id}
        groups={groups}
        headTour="bom-linked"
        readOnly={ed.readOnly || !onDrawing}
        currency={ed.pricing.currency}
        lockedHint={lockedHint}
        lineChoices={(line) => lineMenus.get(line.key)}
        readOnlyHint={ed.readOnly || !onDrawing ? lockedHint : undefined}
        fallbackGroupId={EXTRAS_GROUP}
        newItemId={() => newId("bi")}
        onEdit={(edit) => edit[EXTRAS_GROUP] && ed.apply({ ...design, bomExtras: edit[EXTRAS_GROUP] })}
        onLineNotes={(changes) => ed.apply(setLineNotes(design, changes))}
        onMessage={ed.flash}
        onUndo={ed.undo}
        onRedo={ed.redo}
        products={[...ed.library, ...Object.values(design.products)]}
        fields={fields}
        columnMenu={columnMenu}
        goTo={attention.goTo}
        minMargin={ed.pricing.minMarginPercent}
        foot={<BomSums bom={bom} fields={fields} minMargin={ed.pricing.minMarginPercent} />}
      />
      <LoadsTable design={shown.design} lookup={ed.lookup} />
      <BomFoot bom={bom} />
      <HelpMenu fixed tour="bom" canEdit={!ed.readOnly} guide={{ slug: "create-a-bom-from-a-flowmap", label: "BOM guide" }} />
    </div>
  );
}

const EXTRAS_GROUP = "extras";

const FLAG_TEXT: Record<"added" | "removed" | "changed", string> = {
  added: "the BOM had it, the flowmap doesn't",
  removed: "the BOM left it out, the flowmap still has it",
  changed: "the BOM changed it",
};

/** Rack space, power, heat, weight and PoE per rack, with the whole room underneath. */
function LoadsTable({ design, lookup }: { design: RoomDesign; lookup: Editor["lookup"] }) {
  const { racks, room } = useMemo(() => designLoads(design, lookup), [design, lookup]);
  if (!room.devices && !racks.length) return null;
  const missing = missingText(room);
  // Zero means no figure has been entered yet, not a measured 0.
  const load = (value: number, unit: "W" | "BTU/h" | "kg") => (value ? formatLoad(value, unit) : "–");
  const row = (t: typeof room) => (
    <>
      <td className="num mono">{t.totalU ? `${t.usedU}U of ${t.totalU}U` : "–"}</td>
      <td className="num mono">{load(t.powerW, "W")}</td>
      <td className="num mono">{load(t.heatBtuH, "BTU/h")}</td>
      <td className="num mono">{load(t.weightKg, "kg")}</td>
      <td className={`num mono ${t.poeDrawW > t.poeBudgetW ? "over" : ""}`}>{poeText(t) ?? "–"}</td>
    </>
  );
  return (
    <section className="bom-loads">
      <h2 className="text-h4">Rack space and power</h2>
      <table>
        <thead>
          <tr>
            <th className="product">Rack</th>
            <th className="num">Space</th>
            <th className="num">Power</th>
            <th className="num">Heat</th>
            <th className="num">Weight</th>
            <th className="num">PoE draw</th>
          </tr>
        </thead>
        <tbody>
          {racks.map((r) => (
            <tr key={r.rackId}>
              <td>
                <span className="mono muted">{r.ref}</span> {r.name}
              </td>
              {row(r)}
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr className="sum total" title="Every rack, plus the equipment outside the racks">
            <td>Room total</td>
            {row(room)}
          </tr>
        </tfoot>
      </table>
      {missing && <p className="hint mt-sm">{missing}</p>}
    </section>
  );
}

const BOM_GROUP_KEY = "rigg.bom.group";

const GAP_TEXT: Record<string, string> = {
  object_without_product: "no device chosen",
  connection_without_cable: "no cable chosen",
  cable_without_length: "cable length missing",
  unknown_product: "product details missing",
  product_without_price: "no price entered",
  labour_without_rate: "install hours with no labor rate; owners and admins add one under Team, Pricing",
};

/**
 * Subtotal, each tax and the total under a BOM table, when there are taxes;
 * with `fields` that include cost, margin or install hours, also those for
 * the whole job. `cols` is the table's column
 * count for tables without `fields` (the total sits second from the right).
 */
export function BomSums({ bom, cols = 8, fields, minMargin }: { bom: Bom; cols?: number; fields?: readonly BomField[]; minMargin?: number }) {
  // Each sum shows only while its column does.
  const shows = (f: BomField) => !!fields?.includes(f);
  if (!bom.subtotal || !bom.grandTotal || (!bom.taxes.length && !shows("unitCost") && !shows("margin") && !shows("labourHours"))) return null;
  // Columns before the total (with the grid's row-number column), and after it.
  const width = fields ? fields.length + 1 : cols;
  const before = fields ? fields.indexOf("total") + 1 : cols - 2;
  const converted = bom.lines.some((l) => l.sourceUnitPrice);
  const at = (f: BomField) => (fields ? fields.indexOf(f) - fields.indexOf("total") - 1 : -1);
  const row = (label: string, m: Money | string, cls = "", after: Partial<Record<BomField, ReactNode>> = {}, title?: string) => {
    const tail: ReactNode[] = Array.from({ length: width - before - 1 }, () => null);
    for (const [f, v] of Object.entries(after) as [BomField, ReactNode][]) if (at(f) >= 0) tail[at(f)] = v;
    return (
      <tr className={cls} title={title}>
        {fields && <td />}
        <td className="sum-label" colSpan={fields ? before - 1 : before}>
          {label}
        </td>
        <td className="num mono">{typeof m === "string" ? m : formatMoney(m)}</td>
        {tail.map((v, i) => (
          <td key={i} className={v !== null ? "num mono" : undefined}>
            {v}
          </td>
        ))}
      </tr>
    );
  };
  const low = bom.marginPercent !== null && minMargin !== undefined && bom.marginPercent < minMargin;
  const hours = bom.labourHours ? `${Number(bom.labourHours.toFixed(2))} h` : null;
  return (
    <tfoot>
      {bom.taxes.length > 0 && row("Subtotal", bom.subtotal, "sum sub")}
      {bom.taxes.map((t) => (
        <Fragment key={t.id}>{row(taxLabel(t), t.amount, "sum")}</Fragment>
      ))}
      {row("Total", bom.grandTotal, "sum total", shows("labourHours") && hours ? { labourHours: hours } : {}, shows("labourHours") && hours ? "Install hours on the whole BOM" : undefined)}
      {shows("unitCost") && bom.cost && bom.margin && row(bom.uncosted ? `Cost (${bom.uncosted} line${bom.uncosted === 1 ? "" : "s"} without a cost)` : "Cost", bom.cost, "cost")}
      {shows("margin") &&
        bom.cost &&
        bom.margin &&
        row(
          "Margin, before tax",
          bom.margin,
          `margin${low ? " low-margin" : ""}`,
          { margin: bom.marginPercent === null ? null : percentText(bom.marginPercent) },
          low ? `Below the team's ${percentText(minMargin!)} minimum margin` : undefined,
        )}
      {converted && (
        <tr className="note">
          {fields && <td />}
          <td colSpan={fields ? width - 1 : width} className="muted text-caption">
            * Entered in another currency and converted at the team's rate.
          </td>
        </tr>
      )}
    </tfoot>
  );
}

export function GroupRows({ location, lines }: { location: string; lines: ReturnType<typeof generateBom>["lines"] }) {
  const sub = lines.reduce((s, l) => s + l.total.amount, 0);
  const currency = lines[0]?.total.currency ?? "USD";
  const sameCurrency = lines.every((l) => l.total.currency === currency);
  return (
    <>
      <tr className="loc">
        <td colSpan={6}>{location.toUpperCase()}</td>
        <td className="num mono">{sameCurrency ? formatMoney({ amount: sub, currency }) : ""}</td>
        <td />
      </tr>
      {lines.map((l) => (
        <tr key={l.key}>
          <td>
            <div className="row">
              <Logo brand={l.brand} name={l.name} size="sm" />
              <span>{l.name}</span>
            </div>
          </td>
          <td>{l.brand}</td>
          <td className="mono">{l.model}</td>
          <td className="num mono">{l.priceUnit === "meter" ? l.quantity.toFixed(1) : l.quantity}</td>
          <td className="muted">{unitShort(l.priceUnit)}</td>
          <td className="num mono" title={l.sourceUnitPrice ? `Entered as ${formatMoney(l.sourceUnitPrice)}, converted at the team's rate` : undefined}>
            {l.suppliedBy ? suppliedShort(l.suppliedBy) : l.unitPrice.amount ? formatMoney(l.unitPrice) : "—"}
            {l.sourceUnitPrice && <span className="converted" aria-label={`converted from ${l.sourceUnitPrice.currency}`}>*</span>}
          </td>
          <td className="num mono">{l.suppliedBy ? "—" : formatMoney(l.total)}</td>
          <td className="notes">{[l.refs.join(", "), partiesText(l)].filter(Boolean).join(" · ")}</td>
        </tr>
      ))}
    </>
  );
}

/** The drawing size of an area's sketch preview (its card is --size-popover-md wide). */
// Drawn smaller than the card and scaled up, so the objects' symbols read clearly.
const AREA_PEEK_W = Math.round(sizes["popover-md"] * 0.7);
const AREA_PEEK_H = Math.round(AREA_PEEK_W * 0.6);
