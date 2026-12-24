import {
  addAnnotation,
  latestRevision,
  flipFixture,
  flipShape,
  LENGTH_UNITS,
  type LengthUnit,
  addAreaForShape,
  addFixture,
  addShape,
  areaForShape,
  backgroundBounds,
  calibrateBackground,
  removeBackground,
  setBackground,
  boundsOf,
  defaultAreaName,
  deleteAnnotation,
  deleteFixture,
  deleteObject,
  deleteShape,
  allSketchItems,
  deleteSketchItems,
  duplicateSketchItem,
  rotateFixture,
  updateObject,
  duplicateSketchItems,
  moveSketchItems,
  fixtureOpening,
  type SketchItem,
  fitViewport,
  placeObject,
  sketchHasContent,
  productLookup,
  shapeBounds,
  type Point,
  type RoomDesign,
  type Shape,
  type ShapeKind,
  type Viewport,
  scaleBarIn,
  SCALE_BAR_STEPS_MM,
  moveFixtureSnapped,
  gridStepMm,
  nudgeItem,
  unitSuffix,
  snapToGrid,
  canvasImages,
  dropBox,
  setCanvasImages,
  getObjectType,
  setCeilingHeight,
} from "@signal/core";
import { EditorLoading } from "../ui/EditorLoading";
import { DROP_MAX_PX, DROP_STEP_PX, DropChoice, ImageLayer, uploadCanvasImage, useImageUrls } from "../ui/canvasImages";
import { sketchUnit, UnitProvider, useLengthUnit } from "../survey/unit";
import { Field } from "../editor/PropertiesPanel";
import { LengthField } from "../ui/LengthField";
import { Select } from "../ui/Select";
import { size as sizes, space } from "@signal/tokens";
import { surveyReportHtml } from "@signal/report";
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { api, newId } from "../api";
import { useTabTitle } from "../desktopTabs";
import { linkProps, useLocation } from "../router";
import { useSketchView, type SketchView } from "../survey/viewPrefs";
import { SurveyCanvas, WALL_SNAP_PX, type SurveySelection, type SurveyTool } from "../survey/SurveyCanvas";
import { trackpadTick } from "../ui/desktopHaptic";
import { SurveyPanel } from "../survey/SurveyPanel";
import { PlanSection, ScalePane } from "../survey/PlanControls";
import { PLAN_ACCEPT, isPdf, pdfPageCount, planImage, rememberPlan, uploadPlan, usePlanUrl } from "../survey/floorPlan";
import { useSurvey, type SurveyEditor } from "../survey/useSurvey";
import { shareProject } from "../ui/ShareDialog";
import { FileName, fileActions, useStar } from "../ui/FileMenu";
import type { MenuItem } from "../ui/ContextMenu";
import { toast } from "../ui/Toast";
import { HelpMenu } from "../ui/HelpMenu";
import { EditorHeader } from "../ui/EditorHeader";
import { PanelHandle, usePanelWidths } from "../ui/PanelResize";
import { hint as keyHint } from "../editor/shortcuts";
import { HistoryPanel } from "../editor/HistoryPanel";
import { DRAWING_FORMATS, exportSketch, needsPaidPlan, type DrawingFormat, type DrawingOptions } from "../editor/exports";
import { PAID_HINT, featureLocked } from "../billing/plan";
import { advancedExport } from "../ui/ExportDialog";
import { revisionsDialog } from "../ui/RevisionsDialog";
import { AccountMenu } from "../ui/AccountMenu";
import { NewUpdates } from "../ui/RemoteUpdates";
import { SaveStatus } from "../ui/SaveStatus";
import { Icon, type IconName } from "../ui/Icon";
import { TechIcon, type TechContext, type TechMark } from "../ui/TechIcon";
import { confirmDialog, confirmDeleteArea, formDialog, promptDialog } from "../ui/Dialog";

/** Millimetres in one of each length unit (feet and inches nudge by inches, decimal feet by tenths). */
const UNIT_MM: Record<LengthUnit, number> = { mm: 1, cm: 10, m: 1000, in: 25.4, "ft-in": 25.4, ft: 30.48, pt: 25.4 / 72 };
const NUDGE_BURST_MS = 800;
const DUPLICATE_MM = 400;


/** What a click on the plan adds: the Rigg Survey app's "Add" sheet, as toolbar buttons. */
type Placing =
  | { kind: "object"; objectType: string; label: string }
  | { kind: "fixture"; fixture: "door" | "window"; label: string }
  | { kind: "annotation"; annotation: "text" | "info"; label: string };


/** Room kept free under the drawing when it is fitted: the two-row toolbar and its margin. */
const FIT_BOTTOM = 80 + sizes["dock-btn"];
const DRAW: { kind: ShapeKind; icon: IconName; label: string }[] = [
  { kind: "rectangle", icon: "rect", label: "Rectangle" },
  { kind: "polygon", icon: "pen", label: "Pen (polygon)" },
  { kind: "line", icon: "line", label: "Line" },
  { kind: "circle", icon: "circle", label: "Circle" },
];
const OBJECTS: { context: TechContext; mark: TechMark; objectType: string; label: string }[] = [
  { context: "wall", mark: "object", objectType: "wall_object", label: "wall object" },
  { context: "ceiling", mark: "object", objectType: "ceiling_object", label: "ceiling object" },
  { context: "floor", mark: "object", objectType: "floor_object", label: "floor object" },
  { context: "wall", mark: "duplex", objectType: "power_duplex", label: "duplex outlet" },
  { context: "wall", mark: "quad", objectType: "power_quad", label: "quad outlet" },
  { context: "wall", mark: "clock", objectType: "power_clock", label: "clock outlet" },
];

/** How far (mm) ⌘D puts a copy from its original: a door or window goes on along its wall. */
function duplicateOffset(d: RoomDesign, item: SketchItem): Point {
  const f = item.kind === "fixture" ? d.sketch.fixtures.find((x) => x.id === item.id) : undefined;
  if (!f) return { x: DUPLICATE_MM, y: item.kind === "object" ? 0 : DUPLICATE_MM };
  const [a, b] = fixtureOpening(f);
  const k = 1 + DUPLICATE_MM / (Math.hypot(b.x - a.x, b.y - a.y) || 1);
  return { x: (b.x - a.x) * k, y: (b.y - a.y) * k };
}

function designBounds(d: RoomDesign) {
  const boxes = d.sketch.shapes.map(shapeBounds);
  if (d.sketch.background) boxes.push(backgroundBounds(d.sketch.background));
  const pts: Point[] = boxes.flatMap((b) => [
    { x: b.minX, y: b.minY },
    { x: b.maxX, y: b.maxY },
  ]);
  return boundsOf(pts);
}

/**
 * The survey editor on the desktop: the plan and tools of the Rigg Survey
 * app, with a toolbar like the flowmap's and details in the right-hand pane.
 */
export function SurveyPage({ roomId }: { roomId: string }) {
  const ed = useSurvey(roomId);
  // Feeds Recent on the dashboard.
  useEffect(() => void api.opened("survey", roomId).catch(() => {}), [roomId]);
  const design = ed.design;
  const [historyOpen, setHistoryOpen] = useState(false);
  const [viewport, setViewport] = useState<Viewport | null>(null);
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  const [tool, setTool] = useState<SurveyTool>("select");
  const [drawTool, setDrawTool] = useState<ShapeKind>("rectangle");
  const [placing, setPlacing] = useState<Placing | null>(null);
  const [selection, setOne] = useState<SurveySelection>(null);
  /** Two or more things selected together; then there's no single `selection`. */
  const [multi, setMulti] = useState<SketchItem[]>([]);
  const setSelection = useCallback((s: SurveySelection) => (setOne(s), setMulti([])), []);
  const [pendingNote, setPendingNote] = useState<{ position: Point; kind: "text" | "info" } | null>(null);
  const [focusEdge, setFocusEdge] = useState<{ shapeId: string; index: number; n: number } | null>(null);
  const [spacePan, setSpacePan] = useState(false);
  const [showCoverage, setShowCoverage] = useState(true);
  const [view, setView] = useSketchView();
  const panelW = usePanelWidths();

  const [scalePoints, setScalePoints] = useState<Point[]>([]);
  const [importing, setImporting] = useState(false);
  const planInput = useRef<HTMLInputElement>(null);
  const plan = usePlanUrl(roomId, design?.sketch.background?.key);
  // The sketch as it is now, for work that finishes after an await (an upload).
  const designNow = useRef(design);
  designNow.current = design;

  // Pictures dropped or pasted on the sketch. With no floor plan yet, a drop first asks whether it is the plan.
  const [imageSel, setImageSel] = useState<string | null>(null);
  const [dropAsk, setDropAsk] = useState<{ files: File[]; at: Point; mmPerPx: number; screen: Point } | null>(null);
  const sketchImages = design?.sketch.images ?? [];
  const imageLinks = useImageUrls("rooms", roomId, sketchImages.map((i) => i.key));
  const placeImages = async (files: File[], at: Point, mmPerPx: number) => {
    for (const [i, file] of files.entries()) {
      try {
        const up = await uploadCanvasImage("rooms", roomId, file);
        const d = designNow.current;
        if (!d) return;
        const step = i * DROP_STEP_PX * mmPerPx;
        const image = { id: newId("im"), ...up, ...dropBox({ x: at.x + step, y: at.y + step }, { w: up.widthPx, h: up.heightPx }, mmPerPx, DROP_MAX_PX) };
        ed.apply(setCanvasImages(d, "sketch", [...canvasImages(d, "sketch"), image]));
        setSelection(null);
        setImageSel(image.id);
      } catch (e) {
        ed.flash(e instanceof Error ? e.message : "Couldn't add that picture.");
      }
    }
  };
  const onDropImages = (files: File[], at: Point, mmPerPx: number, screen: Point) => {
    if (!files.length) return ed.flash("Drop a PNG, JPG or WebP picture.");
    if (!designNow.current?.sketch.background) return setDropAsk({ files, at, mmPerPx, screen });
    void placeImages(files, at, mmPerPx);
  };

  // Fit the plan to the stage once both are known (leaving room for the toolbar).
  const fit = useCallback(() => {
    if (design && size) setViewport(fitViewport(designBounds(design), size.w, size.h - FIT_BOTTOM, 60));
  }, [design, size]);
  if (design && size && !viewport) setViewport(fitViewport(designBounds(design), size.w, size.h - FIT_BOTTOM, 60));

  // A selection can point at something an undo just removed; treat it as none.
  const liveSelection: SurveySelection =
    selection && design && exists(design, selection) ? selection : null;
  const liveMulti = useMemo(() => (design ? multi.filter((i) => exists(design, i)) : []), [design, multi]);

  const select = useCallback((s: SurveySelection) => {
    setSelection(s);
    setPendingNote(null);
  }, [setSelection]);
  const selectMany = useCallback(
    (items: SketchItem[]) => {
      select(items.length === 1 ? items[0]! : null);
      if (items.length > 1) setMulti(items);
    },
    [select],
  );
  /** Delete everything selected, asking first when areas take objects with them. */
  const deleteMany = async () => {
    if (!design) return;
    const items = liveMulti;
    const areas = new Set(items.map((i) => i.kind === "shape" && areaForShape(design, i.id)?.id).filter(Boolean));
    const n = design.objects.filter((o) => o.placement.kind === "area" && areas.has(o.placement.areaId)).length;
    if (n && !(await confirmDialog({ title: `Delete ${items.length} items?`, body: `This also deletes the ${n} object${n === 1 ? "" : "s"} in the selected areas.`, action: "Delete", danger: true }))) return;
    if (!designNow.current) return;
    ed.apply(deleteSketchItems(designNow.current, items));
    select(null);
  };

  // A search result links here with ?select=object:ID or area:ID: select it once the survey loads.
  const linked = useLocation().query.get("select");
  const linkedDone = useRef<string | null>(null);
  useEffect(() => {
    if (!design || !linked || linkedDone.current === linked) return;
    linkedDone.current = linked;
    const at = linked.indexOf(":");
    const kind = linked.slice(0, at);
    const id = linked.slice(at + 1);
    if (kind === "object" && design.objects.some((o) => o.id === id)) select({ kind: "object", id });
    const shapeId = kind === "area" ? design.areas.find((a) => a.id === id)?.shapeId : undefined;
    if (shapeId && design.sketch.shapes.some((x) => x.id === shapeId)) select({ kind: "shape", id: shapeId });
  }, [design, linked, select]);

  const chooseTool = (t: SurveyTool) => {
    setTool(t);
    if (t !== "place") setPlacing(null);
    setScalePoints([]);
  };

  const startScale = () => {
    chooseTool("scale");
    select(null);
  };

  /** Import a PDF page or an image as the plan under the sketch, then go straight to setting its scale. */
  const importPlan = async (file: File) => {
    if (!design) return;
    let page = 1;
    setImporting(true);
    try {
      if (isPdf(file)) {
        const pages = await pdfPageCount(file);
        if (pages > 1) {
          const answer = await promptDialog({ title: "Which page is the floor plan?", body: `This PDF has ${pages} pages.`, label: "Page number", value: "1", action: "Import page" });
          if (answer === null) return;
          page = Math.min(pages, Math.max(1, parseInt(answer, 10) || 1));
        }
      }
      const image = await planImage(file, page);
      const key = await uploadPlan(roomId, image);
      rememberPlan(key, image.blob);
      const current = designNow.current ?? design;
      let next = setBackground(current, { key, name: image.name, page: image.page, widthPx: image.widthPx, heightPx: image.heightPx });
      const fresh = !current.sketch.background;
      // A blank sketch gets a floor area over the whole plan, so devices can go straight onto it.
      if (fresh && next.sketch.shapes.length === 0 && next.areas.length === 0) {
        const b = backgroundBounds(next.sketch.background!);
        const shapeId = newId("shp");
        next = addShape(next, { id: shapeId, kind: "rectangle", points: [{ x: b.minX, y: b.minY }, { x: b.maxX, y: b.maxY }], closed: false, edgeLengthsMm: {} });
        next = addAreaForShape(next, shapeId, "floor", defaultAreaName(next, "floor"), () => newId("ar")).design;
      }
      ed.apply(next);
      if (size) setViewport(fitViewport(designBounds(next), size.w, size.h - FIT_BOTTOM, 60));
      if (fresh || !next.sketch.background?.scaled) startScale();
      else ed.flash("Plan replaced. It keeps the old plan's place and scale.");
    } catch (e) {
      ed.flash(e instanceof Error ? e.message : "Couldn't import that file.");
    } finally {
      setImporting(false);
    }
  };

  const makeArea = useCallback(
    (d: RoomDesign, shapeId: string) => {
      const { design: next, area } = addAreaForShape(d, shapeId, "wall", defaultAreaName(d, "wall"), () => newId("ar"));
      ed.apply(next);
      setSelection({ kind: "shape", id: shapeId });
      setTool("select");
      ed.flash(`Added ${area.name}. Rename it and pick its surface on the right.`);
    },
    [ed],
  );

  const onShapeDrawn = (shape: Shape) => {
    if (!design) return;
    if (shape.kind === "line") {
      ed.apply(addShape(design, shape));
      setSelection({ kind: "shape", id: shape.id });
      setTool("select");
      return;
    }
    makeArea(addShape(design, shape), shape.id);
  };

  const onPlace = (w: Point) => {
    if (tool === "scale") return setScalePoints((pts) => (pts.length >= 2 ? [w] : [...pts, w]));
    if (!design || !placing) return;
    if (placing.kind === "object") {
      const r = placeObject(design, placing.objectType, w, () => newId("ob"));
      if ("error" in r) return ed.flash(r.error.replace("Tap", "Click"));
      ed.apply(r.design);
      select({ kind: "object", id: r.object.id });
    } else if (placing.kind === "fixture") {
      const fid = newId("fx");
      const widthMm = placing.fixture === "door" ? 900 : 1200;
      // Dropped near a wall it lands on it, centred on the click and running along it (the same rule as Rigg Survey).
      const added = addFixture(design, { id: fid, kind: placing.fixture, position: w, rotationDeg: 0, widthMm });
      const r = moveFixtureSnapped(added, fid, w, WALL_SNAP_PX / (viewport?.scale ?? 0.1));
      ed.apply(r.design);
      if (r.wall) onWallSnap(r.wall);
      select({ kind: "fixture", id: fid });
    } else {
      setSelection(null);
      setPendingNote({ position: w, kind: placing.annotation });
    }
    setPlacing(null);
    setTool("select");
  };

  /** A door or window snapped onto a wall: the wall lights up briefly, and the Mac app taps the trackpad. */
  const [wallFlash, setWallFlash] = useState<{ wall: string; n: number } | null>(null);
  const onWallSnap = (wall: string) => {
    setWallFlash((f) => ({ wall, n: (f?.n ?? 0) + 1 }));
    trackpadTick("alignment");
  };

  const onPlaceRef = useRef(onPlace);
  onPlaceRef.current = onPlace;
  const viewRef = useRef({ viewport, view });
  viewRef.current = { viewport, view };
  /** Set while a toolbar item is being dragged onto the canvas, so the click that ends it doesn't pick it again. */
  const dragged = useRef(false);
  /** Drag an object, door, window or note from the toolbar and drop it on the canvas. */
  const dragPick = (e: React.PointerEvent, pl: Placing) => {
    if (e.button !== 0) return;
    const start = { x: e.clientX, y: e.clientY };
    let dragging = false;
    const move = (ev: PointerEvent) => {
      if (!dragging && Math.hypot(ev.clientX - start.x, ev.clientY - start.y) > 4) {
        dragging = dragged.current = true;
        pick(pl);
      }
    };
    const up = (ev: PointerEvent) => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      if (!dragging) return;
      setTimeout(() => (dragged.current = false), 0);
      const el = document.querySelector<HTMLElement>(".sketch-canvas");
      const r = el?.getBoundingClientRect();
      const { viewport: v, view: vw } = viewRef.current;
      const over = document.elementFromPoint(ev.clientX, ev.clientY);
      if (!r || !v || !el?.contains(over)) return chooseTool("select");
      const w = { x: (ev.clientX - r.left - v.tx) / v.scale, y: (ev.clientY - r.top - v.ty) / v.scale };
      onPlaceRef.current(vw.snapGrid && !(ev.metaKey || ev.ctrlKey) ? snapToGrid(w, gridStepMm(v.scale)) : w);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };

  const pick = (p: Placing) => {
    setPlacing(p);
    setTool("place");
    setSelection(null);
    setPendingNote(null);
  };

  // Keyboard: the flowmap's shortcuts where the survey has the same thing.
  const lastNudge = useRef(0);
  /** The copy made last and how far it is from its original, so ⌘D can repeat the step. */
  const lastCopy = useRef<{ id: string; by: Point } | null>(null);
  const duplicateSelection = () => {
    if (!design) return;
    if (liveMulti.length > 1) {
      const last = lastCopy.current?.id === copyKey(liveMulti) ? lastCopy.current : null;
      const by = last?.by ?? duplicateOffset(design, liveMulti[0]!);
      const made = duplicateSketchItems(design, liveMulti, newId, by.x, by.y);
      if (!made) return;
      ed.apply(made.design);
      selectMany(made.items);
      lastCopy.current = { id: copyKey(made.items), by };
      return;
    }
    if (!liveSelection || liveSelection.kind === "background") return;
    // Beside the original, or, straight after a copy, as far again (as Figma does).
    const last = lastCopy.current?.id === liveSelection.id ? lastCopy.current : null;
    const by = last?.by ?? duplicateOffset(design, liveSelection as SketchItem);
    const made = duplicateSketchItem(design, liveSelection as SketchItem, newId, by.x, by.y);
    if (!made) return;
    ed.apply(made.design);
    select(made.item);
    lastCopy.current = last && { id: made.item.id, by };
  };
  const onKey = useRef<(e: KeyboardEvent) => void>(() => {});
  onKey.current = (e: KeyboardEvent) => {
    const t = e.target as HTMLElement;
    if (t.closest("input, textarea, select, [contenteditable]")) return;
    const mod = e.metaKey || e.ctrlKey;
    if (!design) return;
    if (mod && e.key.toLowerCase() === "z") {
      e.preventDefault();
      if (e.shiftKey) ed.redo();
      else ed.undo();
      return;
    }
    if (mod && e.key.toLowerCase() === "y") return (e.preventDefault(), ed.redo());
    if (mod && e.key.toLowerCase() === "d") {
      // Also keeps the browser's bookmark dialog away.
      e.preventDefault();
      duplicateSelection();
      return;
    }
    if (mod && e.key.toLowerCase() === "a") return (e.preventDefault(), selectMany(allSketchItems(design)));
    if (mod) return;
    if (e.key === "Escape") {
      if (tool !== "select") chooseTool("select");
      else select(null);
      return;
    }
    const arrow = ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] } as Record<string, [number, number]>)[e.key];
    if (arrow && (liveMulti.length > 1 || (liveSelection && liveSelection.kind !== "background"))) {
      e.preventDefault();
      const vw = viewRef.current.view;
      const step = (e.shiftKey ? vw.nudgeBig : vw.nudgeSmall) * UNIT_MM[sketchUnit(design)];
      const next = liveMulti.length > 1 ? moveSketchItems(design, liveMulti, arrow[0] * step, arrow[1] * step) : nudgeItem(design, liveSelection as Parameters<typeof nudgeItem>[1], arrow[0] * step, arrow[1] * step);
      if (next === design) return;
      const now = Date.now();
      ed.apply(next, now - lastNudge.current < NUDGE_BURST_MS);
      lastNudge.current = now;
      return;
    }
    if (e.key === "Delete" || e.key === "Backspace") {
      if (liveMulti.length > 1) return (e.preventDefault(), void deleteMany());
      const s = liveSelection;
      if (!s) return;
      e.preventDefault();
      if (s.kind === "background") {
        void confirmDialog({ title: "Remove the floor plan?", body: "What you drew on it stays.", action: "Remove plan", danger: true }).then(
          (ok) => ok && designNow.current && ed.apply(removeBackground(designNow.current)),
        );
        select(null);
        return;
      } else if (s.kind === "object") ed.apply(deleteObject(design, s.id));
      else if (s.kind === "fixture") ed.apply(deleteFixture(design, s.id));
      else if (s.kind === "annotation") ed.apply(deleteAnnotation(design, s.id));
      else {
        const area = areaForShape(design, s.id);
        const n = area ? design.objects.filter((o) => o.placement.kind === "area" && o.placement.areaId === area.id).length : 0;
        if (n) {
          void confirmDeleteArea(area!.name, n).then((ok) => {
            if (!ok || !designNow.current) return;
            ed.apply(deleteShape(designNow.current, s.id));
            select(null);
          });
          return;
        }
        ed.apply(deleteShape(design, s.id));
      }
      select(null);
      return;
    }
    if (e.key === " " && !e.repeat) return (e.preventDefault(), setSpacePan(true));
    const k = e.key.toLowerCase();
    // Shift+H / Shift+V flip the selected outline, door or window (as in Figma).
    if (e.shiftKey && k === "r") return void setView({ rulers: !view.rulers });
    if (e.shiftKey && (k === "h" || k === "v")) {
      const s = liveSelection;
      const axis = k === "h" ? "x" : "y";
      if (s?.kind === "shape") return void ed.apply(flipShape(design, s.id, axis));
      if (s?.kind === "fixture") return void ed.apply(flipFixture(design, s.id, axis));
      return;
    }
    if (k === "v") chooseTool("select");
    else if (k === "c") setShowCoverage((x) => !x);
    else if (k === "h") chooseTool("hand");
    else if (e.shiftKey && e.key === "!") fit();
  };
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      // While ⌘ is down macOS never reports Space being let go, which would leave the sketch panning.
      if (e.key === "Meta") setSpacePan(false);
      onKey.current(e);
    };
    const blur = () => setSpacePan(false);
    const up = (e: KeyboardEvent) => e.key === " " && setSpacePan(false);
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", blur);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", blur);
    };
  }, []);

  useTabTitle(ed.room && (ed.room.sketchName || `${ed.room.name} sketch`));

  if (ed.loadError)
    return (
      <div className="empty page">
        {ed.loadError} <a {...linkProps("/projects")}>All projects</a>
      </div>
    );
  if (!design || !ed.room) return <EditorLoading kind="survey" />;

  const room = ed.room;
  const empty = !sketchHasContent(design) && tool !== "draw";
  const hint =
    tool === "scale"
      ? scalePoints.length < 2
        ? `Click ${scalePoints.length ? "the second" : "the first"} of two points a known distance apart`
        : "Type the real distance on the right"
      : tool === "place" && placing
      ? `Click to place the ${placing.label}`
      : tool === "draw"
        ? drawTool === "polygon"
          ? "Click to add points · click the first point (or press Enter) to close"
          : `Drag to draw a ${drawTool}`
        : null;

  /** Puts the cursor in the right pane's first text field: the selected item's name, or a note's text. */
  const editDetails = () => {
    setHistoryOpen(false);
    requestAnimationFrame(() => {
      const field = document.querySelector<HTMLInputElement | HTMLTextAreaElement>(".panel.right :is(input, textarea)");
      field?.focus();
      field?.select();
    });
  };

  /** The buttons above the selected item: Rigg Survey's, without Delete (the Delete key does that here). */
  const selectionMenu = () => {
    const s = liveSelection;
    if (s?.kind === "object") {
      const o = design.objects.find((x) => x.id === s.id)!;
      return (
        <>
          <MenuButton icon="pencil" label="Details" onClick={editDetails} />
          <MenuButton
            icon={o.locked ? "lock" : "unlock"}
            label={o.locked ? "Unlock" : "Lock in place"}
            on={!!o.locked}
            onClick={() => {
              ed.apply(updateObject(design, o.id, { locked: !o.locked || undefined }));
              ed.flash(o.locked ? "Unlocked: drag to move" : "Locked in place");
            }}
          />
          <MenuButton icon="copy" label={`Duplicate ${keyHint("Mod", "D")}`} onClick={duplicateSelection} />
        </>
      );
    }
    if (s?.kind === "shape") {
      if (areaForShape(design, s.id)) return <MenuButton icon="pencil" label="Area details" onClick={editDetails} />;
      if (design.sketch.shapes.find((x) => x.id === s.id)?.kind === "line") return null;
      return <MenuButton icon="plus" label="Make area" onClick={() => makeArea(design, s.id)} />;
    }
    if (s?.kind === "fixture") return <MenuButton icon="rotate" label="Rotate 90°" onClick={() => ed.apply(rotateFixture(design, s.id))} />;
    if (s?.kind === "annotation") return <MenuButton icon="pencil" label="Edit note" onClick={editDetails} />;
    return null;
  };

  const openPdf = async () => {
    const products = await api.products().catch(() => []);
    const html = surveyReportHtml({
      project: { name: ed.tree?.name ?? "", client: ed.tree?.client, site: ed.tree?.site },
      room: {
        name: room.name,
        code: room.code,
        description: room.description,
        surveyedBy: room.surveyedBy,
        assignedTo: room.assignedTo,
        date: new Date().toISOString(),
      },
      survey: design,
      lookup: productLookup(products),
      units: "css",
    });
    const w = window.open("", "_blank");
    w?.document.write(html);
    w?.document.close();
    void api.exported("survey", room.id, "pdf", "survey-report");
  };

  return (
    <div className="shell folded" style={{ "--right-w": `${panelW.width("right")}px`, ...(view.rulers ? { "--stage-inset": "var(--space-6)" } : {}) } as CSSProperties}>
      <SurveyTopBar rightW={panelW.width("right")} editor={ed} onPdf={() => void openPdf()} onHistory={() => setHistoryOpen(true)} view={view} setView={setView} />
      <UnitProvider value={sketchUnit(design)}>
      <div className="workspace no-left">
        <div className="stage">
          <SurveyCanvas
            images={(frame, controls) => (
              <ImageLayer
                controlsIn={controls}
                images={sketchImages}
                frame={frame}
                zoom={1}
                urls={imageLinks.urls}
                interactive={!ed.viewOnly && tool === "select" && !spacePan}
                selectedId={imageSel}
                onSelect={(id) => (setImageSel(id), id && select(null))}
                onChange={(images) => ed.apply(setCanvasImages(design, "sketch", images))}
                onUrlError={imageLinks.refresh}
              />
            )}
            onDropImages={ed.viewOnly ? undefined : onDropImages}
            design={design}
            viewport={viewport ?? fitViewport(null, 0, 0)}
            onViewport={setViewport}
            tool={spacePan ? "hand" : tool}
            drawTool={drawTool}
            selection={liveSelection}
            onSelect={select}
            multi={liveMulti}
            onSelectMany={selectMany}
            onChange={ed.apply}
            onShapeDrawn={onShapeDrawn}
            onPlace={onPlace}
            wallFlash={wallFlash}
            onWallSnap={onWallSnap}
            onEdgeClick={(shapeId, index) => setFocusEdge((f) => ({ shapeId, index, n: (f?.n ?? 0) + 1 }))}
            pendingNote={pendingNote?.position ?? null}
            newId={(prefix) => newId(prefix ?? "shp")}
            onDuplicate={(d, copies, by) => {
              ed.apply(d);
              selectMany(copies);
              lastCopy.current = { id: copyKey(copies), by };
            }}
            onSize={setSize}
            planUrl={plan.url}
            onPlanError={plan.refresh}
            showCoverage={showCoverage}
            scalePoints={scalePoints}
            snapGrid={view.snapGrid}
            snapObjects={view.snapObjects}
            rulers={view.rulers}
            viewOnly={ed.viewOnly}
            menu={selectionMenu()}
          />
          {dropAsk && (
            <DropChoice
              at={dropAsk.screen}
              onPlan={() => {
                const [first, ...rest] = dropAsk.files;
                setDropAsk(null);
                void importPlan(first!).then(() => {
                  if (rest.length) void placeImages(rest, dropAsk.at, dropAsk.mmPerPx);
                });
              }}
              onImage={() => (setDropAsk(null), void placeImages(dropAsk.files, dropAsk.at, dropAsk.mmPerPx))}
              onCancel={() => setDropAsk(null)}
            />
          )}
          <input
            ref={planInput}
            type="file"
            accept={PLAN_ACCEPT}
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (f) void importPlan(f);
            }}
          />
          {empty && !design.sketch.background && (
            <div className="sketch-empty">
              <div className="sketch-empty-icon">
                <Icon name="sketch" size="lg" />
              </div>
              <div className="text-h4">Start your sketch</div>
              <div className="muted">Draw an area for a wall, floor or ceiling, or drop objects and markers straight onto the room. Or start from a floor plan.</div>
              {!ed.viewOnly && (
                <button className="btn sketch-empty-btn" disabled={importing} onClick={() => planInput.current?.click()}>
                  <Icon name="plan" /> {importing ? "Importing…" : "Import floor plan"}
                </button>
              )}
            </div>
          )}
          {hint && (
            <div className="chip floating sketch-hint">
              {hint}
              <button className="link-btn" onClick={() => chooseTool("select")}>
                Cancel
              </button>
            </div>
          )}
          {viewport && <ScaleBar scale={viewport.scale} />}
          <HelpMenu tour="sketch" canEdit={!ed.viewOnly} guide={{ slug: "draw-a-sketch-in-the-browser", label: "Sketch guide" }} />
          <SurveyToolbar
            tool={spacePan ? "hand" : tool}
            drawTool={drawTool}
            placing={placing}
            noAreas={design.areas.length === 0}
            editor={ed}
            onTool={(t) => (setSpacePan(false), chooseTool(t))}
            onDraw={(k) => {
              setDrawTool(k);
              setTool("draw");
              setPlacing(null);
              select(null);
            }}
            onPick={(pl) => (dragged.current ? undefined : pick(pl))}
            onDragPick={dragPick}
            onFit={fit}
            hasPlan={!!design.sketch.background}
            importing={importing}
            showCoverage={showCoverage}
            onImport={() => planInput.current?.click()}
            onScale={startScale}
            onCoverage={() => setShowCoverage((x) => !x)}
          />
        </div>
        <SurveyPanel
          roomId={roomId}
          design={design}
          selection={liveSelection}
          apply={ed.apply}
          select={select}
          flash={ed.flash}
          makeArea={(id) => makeArea(design, id)}
          focusEdge={focusEdge}
          pendingNote={pendingNote}
          onNoteCancel={() => setPendingNote(null)}
          onNoteSave={(text) => {
            if (!pendingNote) return;
            const aid = newId("an");
            ed.apply(addAnnotation(design, { id: aid, kind: pendingNote.kind, position: pendingNote.position, text }));
            setPendingNote(null);
            setSelection({ kind: "annotation", id: aid });
          }}
          overview={
            liveMulti.length > 1 ? (
              <div className="section">
                <h3>{liveMulti.length} items selected</h3>
                <div className="col gap-sm">
                  <p className="hint">Drag to move them together. Shift-click adds or removes one.</p>
                  <button className="btn" disabled={ed.viewOnly} onClick={() => void deleteMany()}>
                    <Icon name="trash" /> Delete
                  </button>
                </div>
              </div>
            ) : <>
              <PlanSection design={design} apply={ed.apply} busy={importing} viewOnly={ed.viewOnly} onImport={() => planInput.current?.click()} onScale={startScale} />
              <Overview editor={ed} design={design} apply={ed.apply} />
            </>
          }
          override={
            historyOpen ? (
              <HistoryPanel kind="survey" id={room.id} onClose={() => setHistoryOpen(false)} embedded />
            ) : tool === "scale" && design.sketch.background ? (
              <ScalePane
                key={scalePoints.length === 2 ? `${scalePoints[0]!.x},${scalePoints[1]!.x}` : "pick"}
                design={design}
                points={scalePoints}
                onCancel={() => chooseTool("select")}
                onApply={(mm, withSketch) => {
                  const [a, b] = scalePoints as [Point, Point];
                  const next = calibrateBackground(design, a, b, mm, withSketch);
                  ed.apply(next);
                  chooseTool("select");
                  if (size) setViewport(fitViewport(designBounds(next), size.w, size.h - FIT_BOTTOM, 60));
                  ed.flash("Scale set. Lengths on the plan are now real.");
                }}
              />
            ) : undefined
          }
        />
        <PanelHandle side="right" width={panelW.width("right")} other={0} onResize={(w) => panelW.set("right", w)} />
      </div>
      </UnitProvider>
      {ed.message && <div className="toast">{ed.message}</div>}
    </div>
  );
}

function MenuButton({ icon, label, on, onClick }: { icon: IconName; label: string; on?: boolean; onClick: () => void }) {
  return (
    <button className={`icon-btn${on ? " on" : ""}`} title={label} onClick={onClick}>
      <Icon name={icon} size="md" />
    </button>
  );
}

/** Names a set of copies, to tell whether they are still what's selected. A single one is its id. */
const copyKey = (items: SketchItem[]) => items.map((i) => i.id).join(" ");

function exists(d: RoomDesign, s: NonNullable<SurveySelection>): boolean {
  if (s.kind === "background") return !!d.sketch.background;
  if (s.kind === "object") return d.objects.some((o) => o.id === s.id);
  if (s.kind === "shape") return d.sketch.shapes.some((x) => x.id === s.id);
  if (s.kind === "fixture") return d.sketch.fixtures.some((x) => x.id === s.id);
  return d.sketch.annotations.some((x) => x.id === s.id);
}

function SurveyTopBar({
  editor: ed,
  onPdf,
  onHistory,
  view,
  setView,
  rightW,
}: {
  editor: SurveyEditor;
  onPdf: () => void;
  onHistory: () => void;
  view: SketchView;
  setView: (patch: Partial<SketchView>) => void;
  /** The right pane's width: it carries the header's controls. */
  rightW: number;
}) {
  const room = ed.room!;
  /** The project's team is on Free: the CAD, Visio, HTML, XML and Advanced… exports carry a "Pro" mark and offer the plans. */
  const exportLocked = room.advancedExport === false;
  const sketch = (format: DrawingFormat, opts?: DrawingOptions) => () =>
    exportSketch(format, ed.design!, {
      roomId: room.id,
      project: ed.tree?.name,
      room: { name: room.name, code: room.code },
      name: room.sketchName || "Sketch",
      revision: room.sketchRev ? `v${room.sketchRev}` : "Draft",
      sheet: "SV-01",
    }, opts);
  const star = useStar("survey", room.id);
  const run = (f: () => void | Promise<void>) => () =>
    void Promise.resolve()
      .then(f)
      .catch((e: unknown) => (console.error(e), toast("Couldn't make that file. Try again, or pick another format.")));
  /** Figma's Nudge amount: the arrow keys' small and big steps, in the sketch's unit. */
  const editNudge = async () => {
    const u = unitSuffix(sketchUnit(ed.design));
    const got = await formDialog({
      title: "Nudge amount",
      body: "Arrow keys move the selection by the small amount; Shift with an arrow key by the big amount.",
      fields: [
        { label: `Small nudge (${u})`, value: String(view.nudgeSmall) },
        { label: `Big nudge (${u})`, value: String(view.nudgeBig) },
      ],
    });
    const [a, b] = (got ?? []).map(Number);
    if (got && a! > 0 && b! > 0) setView({ nudgeSmall: a!, nudgeBig: b! });
    else if (got) toast("Enter two amounts above zero.");
  };
  const menu = (startRename: () => void): MenuItem[] => [
    ...(ed.viewOnly ? [] : [{ label: "Rename", onSelect: startRename }]),
    { label: "Show Version History", onSelect: onHistory },
    "separator",
    {
      label: "View",
      items: [
        { label: "Rulers", hint: "⇧R", checked: view.rulers, onSelect: () => setView({ rulers: !view.rulers }) },
        "separator",
        { label: "Snap to grid", checked: view.snapGrid, onSelect: () => setView({ snapGrid: !view.snapGrid }) },
        { label: "Snap to objects", checked: view.snapObjects, onSelect: () => setView({ snapObjects: !view.snapObjects }) },
        "separator",
        { label: "Nudge amount…", onSelect: () => void editNudge() },
      ],
    },
    "separator",
    {
      label: "Export",
      disabled: !ed.design,
      items: [
        { label: "Survey report (PDF)", onSelect: run(onPdf) },
        "separator",
        ...DRAWING_FORMATS.map((f) => ({ label: `Sketch as ${f.label}`, hint: exportLocked && needsPaidPlan(f.format) ? PAID_HINT : undefined, onSelect: run(sketch(f.format)) })),
        { label: "Advanced…", hint: exportLocked ? PAID_HINT : undefined, onSelect: () => exportLocked ? featureLocked("advancedExport") : advancedExport({ what: "Sketch", run: (format, opts) => sketch(format, opts)() }) },
      ],
    },
    {
      label: "Revisions…",
      detail: latestRevision(ed.design?.revisions)?.rev,
      disabled: !ed.design,
      onSelect: () =>
        ed.design &&
        revisionsDialog({ what: "Sketch", revisions: ed.design.revisions ?? [], readOnly: ed.viewOnly, onSave: (revisions) => ed.design && ed.apply({ ...ed.design, revisions }) }),
    },
    "separator",
    ...fileActions({ kind: "survey", id: room.id, name: room.sketchName || room.name, roomId: room.id, projectId: room.projectId, canEdit: !ed.viewOnly, star }),
  ];
  return (
    <EditorHeader
      panes={{ left: false, right: rightW }}
      left={<FileName name={room.sketchName || "Sketch"} project={ed.tree?.name} readOnly={ed.viewOnly} onRename={(n) => void ed.rename(n)} menu={menu} label="Sketch" kind="survey" />}
      notice={<NewUpdates show={ed.remoteUpdates} onSync={ed.syncRemote} what="this sketch" />}
      right={
        <>
          {ed.viewOnly ? (
            <span className="chip" title="You can open and read this sketch, but not change it.">
              <Icon name="eye" size="sm" /> View only
            </span>
          ) : (
            <SaveStatus state={ed.saveState} />
          )}
          <AccountMenu />
          <button className="btn" onClick={() => shareProject({ projectId: room.projectId, item: "This sketch", path: `/rooms/${room.id}/survey` })} title="Who has access to this project">
            <Icon name="share" size="sm" /> Share
          </button>
        </>
      }
    />
  );
}

function Overview({ editor: ed, design, apply }: { editor: SurveyEditor; design: RoomDesign; apply: (d: RoomDesign) => void }) {
  const room = ed.room!;
  const unit = sketchUnit(design);
  return (
    <div className="section">
      <h3>Survey</h3>
      <Field label="Units">
        <Select
          value={unit}
          disabled={ed.viewOnly}
          onChange={(e) => apply({ ...design, sketch: { ...design.sketch, unit: e.target.value as LengthUnit } })}
          title="How lengths read and how a plain number typed into a length is taken. Lengths are kept exactly whichever you pick."
        >
          {LENGTH_UNITS.map((u) => (
            <option key={u.id} value={u.id}>
              {u.label}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="Ceiling">
        <LengthField value={design.sketch.ceilingHeightMm} placeholder="Not set" title="Finished floor to ceiling" disabled={ed.viewOnly} onCommit={(mm) => apply(setCeilingHeight(design, mm))} />
      </Field>
      <div className="kv" title="A version is kept each time a flowmap is started from this sketch.">
        <span>Latest version</span>
        <span>{room.sketchRev ? `v${room.sketchRev}` : "None yet"}</span>
      </div>
      <div className="kv">
        <span>Surveyed by</span>
        <span>{room.surveyedBy || "—"}</span>
      </div>
      <div className="kv">
        <span>Areas</span>
        <span>{design.areas.length}</span>
      </div>
      <div className="kv">
        <span>Objects</span>
        <span>{design.objects.length}</span>
      </div>
      <div className="kv">
        <span>Doors and windows</span>
        <span>{design.sketch.fixtures.length}</span>
      </div>
      <div className="kv">
        <span>Notes</span>
        <span>{design.sketch.annotations.length}</span>
      </div>
      <p className="hint">
        Draw an outline to add an area, then pick an object from the toolbar and click inside the area. Select anything on the plan to edit its details here.
      </p>
    </div>
  );
}

/** Two rows, filled column by column: Select over Pan, Rectangle over Pen, and so on (Aditya, 2026-12-22). */
function SurveyToolbar({
  tool,
  drawTool,
  placing,
  noAreas,
  editor: ed,
  onTool,
  onDraw,
  onPick,
  onDragPick,
  onFit,
  hasPlan,
  importing,
  showCoverage,
  onImport,
  onScale,
  onCoverage,
}: {
  tool: SurveyTool;
  drawTool: ShapeKind;
  placing: Placing | null;
  noAreas: boolean;
  editor: SurveyEditor;
  onTool: (t: SurveyTool) => void;
  onDraw: (k: ShapeKind) => void;
  onPick: (p: Placing) => void;
  onDragPick: (e: React.PointerEvent, p: Placing) => void;
  onFit: () => void;
  hasPlan: boolean;
  importing: boolean;
  showCoverage: boolean;
  onImport: () => void;
  onScale: () => void;
  onCoverage: () => void;
}) {
  // Click to pick (then click the canvas), or drag straight onto the canvas.
  const pickProps = (pl: Placing) => ({ onClick: () => onPick(pl), onPointerDown: (e: React.PointerEvent) => onDragPick(e, pl) });
  const placingType = placing?.kind === "object" ? placing.objectType : placing?.kind === "fixture" ? placing.fixture : placing?.kind === "annotation" ? placing.annotation : null;
  return (
    <div className="toolbar two-row maptools">
      <div className="tool-grid">
        <button className={`icon-btn ${tool === "select" ? "on" : ""}`} title="Select (V)" onClick={() => onTool("select")}>
          <Icon name="select" size="lg" />
        </button>
        <button className={`icon-btn ${tool === "hand" ? "on" : ""}`} title="Pan (H)" onClick={() => onTool("hand")}>
          <Icon name="hand" size="lg" />
        </button>
      </div>
      <span className="sep" />
      <div className="tool-grid" data-tour="sketch-draw">
        {DRAW.map((d) => (
          <button key={d.kind} className={`icon-btn ${tool === "draw" && drawTool === d.kind ? "on" : ""}`} title={d.label} onClick={() => onDraw(d.kind)}>
            <Icon name={d.icon} size="lg" />
          </button>
        ))}
      </div>
      <span className="sep" />
      <div className="tool-grid" data-tour="sketch-objects">
        {OBJECTS.map((o) => (
          <button
            key={o.objectType}
            className={`icon-btn ${placingType === o.objectType ? "on" : ""}`}
            title={getObjectType(o.objectType)!.label}
            disabled={noAreas}
            {...pickProps({ kind: "object", objectType: o.objectType, label: o.label })}
          >
            <TechIcon context={o.context} mark={o.mark} size="lg" />
          </button>
        ))}
      </div>
      <span className="sep" />
      <div className="tool-grid">
        <button className={`icon-btn ${placingType === "door" ? "on" : ""}`} title="Door" {...pickProps({ kind: "fixture", fixture: "door", label: "door" })}>
          <Icon name="door" size="lg" />
        </button>
        <button className={`icon-btn ${placingType === "window" ? "on" : ""}`} title="Window" {...pickProps({ kind: "fixture", fixture: "window", label: "window" })}>
          <Icon name="window" size="lg" />
        </button>
      </div>
      <span className="sep" />
      <div className="tool-grid">
        <button className={`icon-btn ${placingType === "text" ? "on" : ""}`} title="Text" {...pickProps({ kind: "annotation", annotation: "text", label: "text note" })}>
          <Icon name="text" size="lg" />
        </button>
        <button className={`icon-btn ${placingType === "info" ? "on" : ""}`} title="Info" {...pickProps({ kind: "annotation", annotation: "info", label: "info marker" })}>
          <Icon name="info" size="lg" />
        </button>
        <button className="icon-btn" data-tour="sketch-plan" title="Plan" disabled={importing || ed.viewOnly} onClick={onImport}>
          <Icon name="plan" size="lg" />
        </button>
        <button className={`icon-btn ${tool === "scale" ? "on" : ""}`} title="Scale" disabled={!hasPlan || ed.viewOnly} onClick={onScale}>
          <Icon name="ruler" size="lg" />
        </button>
      </div>
      <span className="sep" />
      <div className="tool-grid">
        <button className={`icon-btn ${showCoverage ? "on" : ""}`} title="Coverage (C)" onClick={onCoverage}>
          <Icon name="coverage" size="lg" />
        </button>
        <button className="icon-btn" title="Fit (⇧1)" onClick={onFit}>
          <Icon name="fit" size="lg" />
        </button>
      </div>
    </div>
  );
}

/** The longest the scale bar may be on screen, in px (as in the Rigg Survey app). */
const SCALE_MAX_PX = space[9] * 2;

/** A map-style scale bar, bottom left: the longest round length that fits, and what it measures. */
function ScaleBar({ scale }: { scale: number }) {
  const { length, label } = scaleBarIn(scale, SCALE_MAX_PX, useLengthUnit(), SCALE_BAR_STEPS_MM);
  return (
    <div className="sketch-scale" aria-label={`Scale: bar is ${label}`}>
      <span className="sketch-scale-label">{label}</span>
      <span className="sketch-scale-bar" style={{ width: Math.max(space[3], length) }} />
    </div>
  );
}

