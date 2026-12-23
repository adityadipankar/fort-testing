import {
  addScannedRoom,
  describeScan,
  fitViewport,
  boundsOf,
  shapeBounds,
  sketchHasContent,
  toWorld,
  toScreen,
  type AreaKind,
  type Bounds,
  type Point,
  type RoomDesign,
  type Shape,
  type ShapeKind,
  type Viewport,
  scaleBarIn,
  SCALE_BAR_STEPS_MM,
  lengthFieldValue,
  type LengthUnit,
  unitSuffix,
} from "@signal/core";
import * as Haptics from "expo-haptics";
import { router, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { AccessibilityInfo, Alert, Animated, Dimensions, Easing, Pressable, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { canScanRoom, scanRoom } from "../../../modules/rigg-room-scan";
import { Icon, type IconName } from "../../components/Icon";
import { ObjectSheet } from "../../components/ObjectSheet";
import { AddSheet, AreaSheet, DrawSheet, MenuSheet, type Placing } from "../../components/Sheets";
import { FIXTURE_SNAP_PX, ROTATE_HANDLE_CLEARANCE, SketchCanvas, objectSelectionRadius, type Selection, type Tool } from "../../components/SketchCanvas";
import { SyncBar, useSyncStatus } from "../../components/SyncBadge";
import { CircleButton, ContextPill, OptionSheet, PromptSheet, type Clear } from "../../components/ui";
import { shareSurveyPdf } from "../../lib/pdf";
import { isPad } from "../../lib/device";
import { useInsets, useLayout } from "../../lib/layout";
import { lerpViewport, resizeViewport, revealViewport } from "../../lib/reveal";
import { newId, useStore, useStoreApi } from "../../lib/StoreContext";
import { addStep, redoStep, replay, startHistory, undoStep, withSynced, type SketchHistory } from "../../lib/sketchHistory";
import { lengthExample, lengthHelp, lengthKeyboard, phoneUnit, readLength, unitOptions } from "../../lib/units";
import {
  addAnnotation,
  addAreaForShape,
  addFixture,
  moveFixtureSnapped,
  addShape,
  areaForShape,
  deleteAnnotation,
  deleteFixture,
  deleteObject,
  deleteShape,
  defaultAreaName,
  duplicateObject,
  objectPosition,
  placeObject,
  rotateFixture,
  rotateShape,
  setObjectRotation,
  setEdgeLength,
  updateAnnotation,
  updateArea,
  updateObject,
} from "../../lib/surveyOps";
import { breakpoint, colors, mono, motion, radius, sans, shadow, size, space, themed, type } from "../../theme";
import { useTheme } from "../../lib/ThemeContext";

const MAKING_PDF = "Making the PDF…";

/** Everything drawn or placed, objects outside any area included. */
function designBounds(d: RoomDesign) {
  const pts: Point[] = d.sketch.shapes.flatMap((s) => {
    const b = shapeBounds(s);
    return [
      { x: b.minX, y: b.minY },
      { x: b.maxX, y: b.maxY },
    ];
  });
  for (const o of d.objects) {
    const p = objectPosition(o);
    if (p) pts.push(p);
  }
  return boundsOf(pts);
}

export default function RoomScreen() {
  useTheme(); // re-render with the new colours when the scheme changes
  const { id } = useLocalSearchParams<{ id: string }>();
  const insets = useInsets();
  const { width, height } = useWindowDimensions();
  const { wide } = useLayout();
  const store = useStoreApi();
  // Recent, as on the dashboard: this sketch moves to the top.
  useEffect(() => { store.opened("survey", id); }, [store, id]);
  const local = useStore((s) => s.rooms[id]);

  const [history, setHistory] = useState<SketchHistory | null>(null);
  const [viewport, setViewport] = useState<Viewport | null>(null);
  const [tool, setTool] = useState<Tool>("select");
  const [drawTool, setDrawTool] = useState<ShapeKind>("rectangle");
  const [placing, setPlacing] = useState<Placing | null>(null);
  const placingState = placing;
  const [selection, setSelection] = useState<Selection>(null);
  const [sheet, setSheet] = useState<null | "add" | "draw" | "menu" | "rename" | "object" | "areaEdit" | "edge" | "annotation" | "angle" | "units">(null);
  const [edge, setEdge] = useState<{ shapeId: string; index: number } | null>(null);
  const [pendingNote, setPendingNote] = useState<{ position: Point; kind: "text" | "info"; id?: string } | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const syncStatus = useSyncStatus();
  /** The "Not synced" bar takes the top of the screen while it shows: the canvas chrome slides down under it. */
  const [barAnim] = useState(() => new Animated.Value(syncStatus.attention ? 1 : 0));
  const barShift = barAnim.interpolate({ inputRange: [0, 1], outputRange: [0, size["control-lg"]] });
  /** The same gap above the top row (Back, name, menu) as below the palette and scale bar (Aditya, 2026-12-21). */
  const rim = Math.max(insets.top, insets.bottom) + space[3];
  /** The palette and scale bar sit just above the home indicator (Aditya, 2026-12-21: 42 pt on iPhone 16). */
  const floor = insets.bottom + space[3];
  /** Draw and Objects pop up just above the tool palette, right-aligned with it (Aditya, 2026-12-21). */
  const popOpen = sheet === "draw" || sheet === "add";
  const popAnchor = { bottom: floor + size["m-cta"] + space[3] * 2 + space[3], right: space[5] + insets.right };

  /** Something is being turned, dragged or reshaped. */
  const [busy, setBusy] = useState(false);

  // Start editing from the stored survey once it is available, and show what sync
  // brings in, except under a finger or an open sheet: a drag ends on the drawing it
  // began on, and a form keeps what is half typed. `apply` then adds just that edit.
  // (State adjusted during render, as React recommends, rather than in an effect.)
  if (local && !history) setHistory(startHistory(local.survey));
  else if (local && history && !busy && sheet === null && local.survey !== history.present) setHistory(withSynced(history, local.survey));

  const design = history?.present;
  // The whole of `b` in sight. An iPad has room to spare: the drawing fills what is inside the buttons round the edge.
  const fit = useCallback(
    (b: Bounds | null, w: number, h: number) =>
      w > breakpoint.tablet ? fitViewport(b, w, h - insets.bottom, 80, insets.top) : fitViewport(b, w, h - 200, 40, insets.top + 120),
    [insets.top, insets.bottom],
  );
  if (design && !viewport) setViewport(fit(designBounds(design), width, height));

  // The window changed size (an iPad turned, or put in Split View): a drawing still as it was fitted
  // is fitted again; one that was moved or zoomed stays where it was looked at.
  const [win, setWin] = useState({ width, height });
  if (win.width !== width || win.height !== height) {
    setWin({ width, height });
    const clear = (w: number, h: number) => ({ left: 0, right: w, top: insets.top + 100, bottom: h - insets.bottom - 80 });
    const b = (design && designBounds(design)) ?? null;
    const fitted = fit(b, win.width, win.height);
    if (viewport)
      setViewport(
        viewport.scale === fitted.scale && viewport.tx === fitted.tx && viewport.ty === fitted.ty
          ? fit(b, width, height)
          : resizeViewport(viewport, b ?? undefined, clear(win.width, win.height), clear(width, height)),
      );
  }

  // Glide the canvas so `bounds` sits in the part of the screen a sheet leaves
  // clear, e.g. the item just added while its details sheet is open.
  const viewportRef = useRef(viewport);
  const glide = useRef<number | null>(null);
  useLayoutEffect(() => {
    viewportRef.current = viewport;
  });
  useEffect(() => () => void (glide.current !== null && cancelAnimationFrame(glide.current)), []);
  const keepInView = useCallback(
    (bounds: Bounds | undefined, clear: Clear, pad = 28) => {
      const from = viewportRef.current;
      if (!bounds || !from) return;
      const to = revealViewport(from, bounds, { left: 0, right: width, top: insets.top + 100, bottom: height, ...("left" in clear ? { right: clear.left } : { bottom: clear.top }) }, pad);
      if (to === from) return;
      if (glide.current !== null) cancelAnimationFrame(glide.current);
      const start = Date.now();
      const tick = () => {
        const t = Math.min(1, (Date.now() - start) / 300);
        const eased = t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2; // ease-in-out
        setViewport(lerpViewport(from, to, eased));
        glide.current = t < 1 ? requestAnimationFrame(tick) : null;
      };
      glide.current = requestAnimationFrame(tick);
    },
    [width, height, insets.top],
  );

  // LiDAR iPhones and iPads can scan the room into the sketch (Apple RoomPlan).
  const [canScan] = useState(canScanRoom);
  const designRef = useRef(design);
  useLayoutEffect(() => {
    designRef.current = design;
  });

  const showToast = useCallback((t: string) => {
    setToast(t);
    setTimeout(() => setToast((cur) => (cur === t ? null : cur)), 2200);
  }, []);

  const apply = useCallback(
    /** `from`: the drawing `next` was made from. If a sync has changed the stored one since, only the edit goes on top. */
    (next: RoomDesign, from = design) => {
      const stored = store.getState().rooms[id]?.survey;
      if (!stored || !from) return;
      const after = replay(from, next, stored);
      setHistory((h) => (h ? addStep(h, stored, after) : h));
      store.updateSurvey(id, after);
    },
    [id, store, design],
  );

  const scanning = useRef(false);
  const startScan = useCallback(() => {
    if (scanning.current) return; // a second tap while it opens
    setTool("select");
    setPlacing(null);
    // iPadOS keeps the camera from an app that shares the screen, and the scan would just stay black.
    const screen = Dimensions.get("screen");
    if (isPad && width * height < screen.width * screen.height) return Alert.alert("Make Rigg Survey full screen", "Scanning a room uses the camera, which needs the whole screen.");
    scanning.current = true;
    scanRoom({ tint: colors.brand })
      .then((raw) => {
        const current = designRef.current;
        if (!raw || !current) return; // cancelled
        const { design: next, summary, added } = addScannedRoom(current, raw, () => newId("scan"));
        apply(next, current);
        setSelection(null);
        // Show the new drawings: the floor, ceiling and walls.
        const fresh = next.sketch.shapes.filter((s) => added.includes(s.id));
        const b = boundsOf(fresh.flatMap((s) => { const sb = shapeBounds(s); return [{ x: sb.minX, y: sb.minY }, { x: sb.maxX, y: sb.maxY }]; }));
        if (b) setViewport(fit(b, width, height));
        showToast(describeScan(summary));
      })
      .catch((e: unknown) => Alert.alert("Couldn't use the scan", e instanceof Error ? e.message : String(e)))
      .finally(() => (scanning.current = false));
  }, [apply, showToast, fit, width, height]);
  // From a menu, the scanner opens only once that menu has closed. On top of a closing menu, iOS closes
  // the scanner instead and leaves the menu there unseen, blocking every touch on the sketch.
  const scanNext = useRef(false);
  const scanFromMenu = () => {
    scanNext.current = true;
    setSheet(null);
  };
  const afterMenu = () => {
    if (!scanNext.current) return;
    scanNext.current = false;
    startScan();
  };
  const step = (fn: (h: SketchHistory) => SketchHistory) => {
    const stored = store.getState().rooms[id]?.survey;
    if (!history || !stored) return;
    const h = fn(withSynced(history, stored));
    setHistory(h);
    store.updateSurvey(id, h.present);
    setSelection(null);
  };

  // Push edits to the server a few seconds after the last change.
  useEffect(() => {
    if (!local?.dirty) return;
    const t = setTimeout(() => void store.sync(), 4000);
    return () => clearTimeout(t);
  }, [local?.survey, local?.dirty, store]);

  // The object's menu steps aside while it is being turned, dragged or reshaped, and fades back after.
  /** The object menu's measured width, to centre it on the selection. */
  const [menuW, setMenuW] = useState(0);
  const [menuH, setMenuH] = useState(0);
  /** The object or area whose angle is being typed in. */
  const [angleFor, setAngleFor] = useState<NonNullable<Selection> | null>(null);
  const [menuOpacity] = useState(() => new Animated.Value(1));
  const onBusy = useCallback(
    (b: boolean) => {
      setBusy(b);
      Animated.timing(menuOpacity, { toValue: b ? 0 : 1, duration: b ? motion.instant : motion.normal, useNativeDriver: true }).start();
    },
    [menuOpacity],
  );

  // Drag to delete (Aditya, 2026-12-21, like Instagram Stories): while something is dragged, the
  // toolbar and scale step aside and a round bin sits at the bottom centre; drop it there to delete.
  const [dragging, setDragging] = useState(false);
  const [overBin, setOverBin] = useState(false);
  const overBinRef = useRef(false);
  const binCentre = { x: width / 2, y: height - (insets.bottom + space[3]) - size["m-cta"] / 2 };
  const isOverBin = (at: Point) => Math.hypot(at.x - binCentre.x, at.y - binCentre.y) <= size["m-cta"];
  const onItemDrag = (_item: NonNullable<Selection>, at: Point | null) => {
    const over = !!at && isOverBin(at);
    if (over && !overBinRef.current) void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    overBinRef.current = over;
    setOverBin(over);
    setDragging(!!at);
  };
  const onItemDrop = (item: NonNullable<Selection>, at: Point): boolean => {
    overBinRef.current = false;
    setOverBin(false);
    setDragging(false);
    if (!design || !isOverBin(at)) return false;
    const next =
      item.kind === "object" ? deleteObject(design, item.id)
      : item.kind === "fixture" ? deleteFixture(design, item.id)
      : item.kind === "annotation" ? deleteAnnotation(design, item.id)
      : deleteShape(design, item.id);
    const inside = item.kind === "shape" ? design.objects.filter((o) => o.placement.kind === "area" && o.placement.areaId === areaForShape(design, item.id)?.id).length : 0;
    apply(next);
    setSelection(null);
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    showToast(inside ? `Deleted the area and ${inside} object${inside === 1 ? "" : "s"} in it. Undo brings them back` : "Deleted. Undo brings it back");
    return true;
  };

  const selectedObject = selection?.kind === "object" ? design?.objects.find((o) => o.id === selection.id) : undefined;
  const selectedShape = selection?.kind === "shape" ? design?.sketch.shapes.find((s) => s.id === selection.id) : undefined;
  const selectedArea = selectedShape && design ? areaForShape(design, selectedShape.id) : undefined;

  const anchor = useMemo(() => {
    if (!design || !viewport || !selection) return null;
    let w: Point | undefined;
    if (selection.kind === "object") {
      const o = design.objects.find((x) => x.id === selection.id);
      w = o && objectPosition(o);
    } else if (selection.kind === "fixture") w = design.sketch.fixtures.find((f) => f.id === selection.id)?.position;
    else if (selection.kind === "annotation") w = design.sketch.annotations.find((a) => a.id === selection.id)?.position;
    else if (selection.kind === "shape" && selectedShape) {
      const b = shapeBounds(selectedShape);
      w = { x: (b.minX + b.maxX) / 2, y: b.minY };
    }
    return w ? toScreen(w, viewport) : null;
  }, [design, viewport, selection, selectedShape]);

  // Shakes the "Tap to place" pill each time an object is picked.
  // An empty sketch points at the toolbar: a ring that flashes twice and a "Draw an area or add an
  // object" tip above it, until something is drawn or placed (Aditya, 2026-12-21).
  const coach = !!design && !sketchHasContent(design) && tool === "select" && sheet === null;
  const coachAnim = useCoach(coach);
  const nudge = useHintNudge(tool === "place" && placing ? placing.label : null);

  if (!local || !design || !viewport) {
    return (
      <View style={[st.root, { alignItems: "center", justifyContent: "center" }]}>
        <Text style={{ color: colors.textMuted }}>{local ? "Loading…" : "This room isn't on this device yet. Sync and try again."}</Text>
      </View>
    );
  }


  const onShapeDrawn = (shape: Shape) => {
    if (shape.kind === "line") {
      apply(addShape(design, shape));
      return;
    }
    // Drop the outline straight in as an area with a default name ("Wall 2").
    // Change its surface or name later from the Area button.
    makeArea(addShape(design, shape), shape.id);
  };

  const makeArea = (d: typeof design, shapeId: string) => {
    const { design: next, area } = addAreaForShape(d, shapeId, "wall", defaultAreaName(d, "wall"), () => newId("ar"));
    apply(next);
    setSelection({ kind: "shape", id: shapeId });
    setTool("select");
    showToast(`Added ${area.name}. Tap Area to rename it.`);
  };

  const onPlace = (w: Point, placing: Placing | null = placingState, snapAnyWall = false) => {
    if (!placing) return;
    if (placing.kind === "object") {
      const r = placeObject(design, placing.objectType, w, () => newId("ob"));
      if ("error" in r) return showToast(r.error);
      apply(r.design);
      setSelection({ kind: "object", id: r.object.id });
    } else if (placing.kind === "fixture") {
      // Straight onto the nearest wall, running along it, with a tick (Aditya, 2026-12-21). From the
      // Objects pop-up any wall will do; a tap on the plan snaps only when it lands near one.
      const fid = newId("fx");
      const widthMm = placing.fixture === "door" ? 900 : 1200;
      const added = addFixture(design, { id: fid, kind: placing.fixture, position: w, rotationDeg: 0, widthMm });
      const snapped = moveFixtureSnapped(added, fid, w, snapAnyWall ? Infinity : FIXTURE_SNAP_PX / viewport.scale);
      if (snapped.wall) void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      apply(snapped.design);
      setSelection({ kind: "fixture", id: fid });
    } else {
      setPendingNote({ position: w, kind: placing.annotation });
      // After the Objects pop-up has finished closing: iOS won't present one sheet while another leaves.
      setTimeout(() => setSheet("annotation"), motion.slow);
    }
    setPlacing(null);
    setTool("select");
  };

  const actions: { icon: IconName; label: string; onPress: () => void; danger?: boolean; active?: boolean; text?: string }[] = [];
  if (selection?.kind === "object") {
    const locked = !!selectedObject?.locked;
    actions.push(
      { icon: "pencil", label: "Details", onPress: () => setSheet("object") },
      {
        icon: locked ? "lock" : "unlock",
        label: locked ? "Unlock" : "Lock in place",
        active: locked,
        onPress: () => {
          apply(updateObject(design, selection.id, { locked: !locked || undefined }));
          showToast(locked ? "Unlocked: drag to move" : "Locked in place");
        },
      },
      // No Rotate 90° here (Aditya, 2026-12-21): the rotate handle and the typed angle cover it.
      { icon: "copy", label: "Duplicate", onPress: () => apply(duplicateObject(design, selection.id, () => newId("ob"))) },
      // No Delete here: drag the object onto the bin at the bottom (Aditya, 2026-12-21).
    );
  } else if (selection?.kind === "shape") {
    // Icons only, like the object menu (Aditya, 2026-12-21); the label is kept for VoiceOver.
    if (selectedArea) actions.push({ icon: "pencil", label: "Area details", onPress: () => setSheet("areaEdit") });
    else if (selectedShape?.kind !== "line") actions.push({ icon: "plus", label: "Make area", onPress: () => makeArea(design, selectedShape!.id) });
    // No Delete here: drag the area onto the bin at the bottom, as with objects (Aditya, 2026-12-21).
  } else if (selection?.kind === "fixture") {
    actions.push(
      { icon: "rotate", label: "Rotate", onPress: () => apply(rotateFixture(design, selection.id)) },
      { icon: "trash", label: "Delete", danger: true, onPress: () => (apply(deleteFixture(design, selection.id)), setSelection(null)) },
    );
  } else if (selection?.kind === "annotation") {
    actions.push(
      {
        icon: "pencil",
        label: "Edit",
        text: "Edit",
        onPress: () => {
          const a = design.sketch.annotations.find((x) => x.id === selection.id)!;
          setPendingNote({ position: a.position, kind: a.kind, id: a.id });
          setSheet("annotation");
        },
      },
      { icon: "trash", label: "Delete", danger: true, onPress: () => (apply(deleteAnnotation(design, selection.id)), setSelection(null)) },
    );
  }

  const hint =
    tool === "place" && placing
      ? `Tap to place the ${placing.label}`
      : tool === "draw"
        ? drawTool === "polygon"
          ? "Tap to add points · tap the first point to close"
          : `Drag to draw a ${drawTool}`
        : null;

  const shapeBox = (shape: Shape | undefined): Bounds | undefined => shape && shapeBounds(shape);
  const pointBox = (w: Point | undefined): Bounds | undefined => w && { minX: w.x, minY: w.y, maxX: w.x, maxY: w.y };
  // An object or marker is a point: this much room keeps its symbol, label and toolbar clear too.
  const POINT_PAD = 72;
  const objectPos = selectedObject && objectPosition(selectedObject);

  // How far a selected object's symbol reaches past its default 12 px size, so its toolbar clears it.
  // The menu sits clear of the selection and of the rotate handle, which can turn to any side.
  const handleRoom = selection?.kind === "object" ? (selectedObject?.locked ? 0 : ROTATE_HANDLE_CLEARANCE) : 0;
  // The handle always hangs below the object on screen, so it never pushes the menu up.
  // The menu sits space[3] (8 pt) above the dashed selection outline, an object's ring or an area's top edge (Aditya, 2026-12-21).
  const symbolReach = selection?.kind === "object" ? objectSelectionRadius(viewport.scale) : 0;
  const reachUp = symbolReach;
  const reachDown = symbolReach + handleRoom;
  const edgeShape = edge ? design.sketch.shapes.find((s) => s.id === edge.shapeId) : undefined;
  const edgeStored = edge ? edgeShape?.edgeLengthsMm[String(edge.index)] : undefined;
  const unit = phoneUnit(design);
  const editingNote = pendingNote?.id ? design.sketch.annotations.find((a) => a.id === pendingNote.id) : undefined;

  return (
    <View style={st.root}>
      <SketchCanvas
        design={design}
        unit={unit}
        viewport={viewport}
        onViewport={setViewport}
        tool={tool}
        drawTool={drawTool}
        selection={selection}
        onSelect={setSelection}
        onChange={apply}
        onShapeDrawn={onShapeDrawn}
        onPlace={onPlace}
        onEdgeTap={(shapeId, index) => (setEdge({ shapeId, index }), setSheet("edge"))}
        newId={() => newId("shp")}
        onBusy={onBusy}
        onItemDrag={onItemDrag}
        onItemDrop={onItemDrop}
        onAngleTap={(sel) => (setAngleFor(sel), setSheet("angle"))}
      />

      {/* Top chrome */}
      <View style={[st.syncBar, { top: insets.top, left: insets.left, right: insets.right }]} pointerEvents="box-none">
        <SyncBar floating anim={barAnim} />
      </View>
      <Animated.View style={[st.top, { top: rim, left: space[5] + insets.left, right: space[5] + insets.right, transform: [{ translateY: barShift }] }]} pointerEvents="box-none">
        <CircleButton
          icon="back"
          label="Back"
          // Opened straight onto the sketch (a link, or a fresh launch) there is nothing to go back
          // to: land on the room's project instead.
          onPress={() => (router.canGoBack() ? router.back() : router.replace(`/project/${local.meta.projectId}`))}
        />
        <View style={{ flex: 1, alignItems: "center", gap: space[3] }} pointerEvents="box-none">
          <ContextPill icon="pencil" label={local.meta.name} onPress={() => setSheet("rename")} />
        </View>
        <CircleButton icon="more" label="Survey menu" onPress={() => setSheet("menu")} />
      </Animated.View>

      {/* Undo / redo / fit */}
      <Animated.View style={[st.undo, { top: rim + size["control-xl"] + space[4], left: space[5] + insets.left, transform: [{ translateY: barShift }] }]}>
        <Pressable disabled={!history?.past.length} onPress={() => step(undoStep)} style={st.undoBtn} accessibilityLabel="Undo">
          <Icon name="undo" size={18} color={history?.past.length ? colors.text : colors.textFaint} />
        </Pressable>
        <View style={st.undoDivider} />
        <Pressable disabled={!history?.future.length} onPress={() => step(redoStep)} style={st.undoBtn} accessibilityLabel="Redo">
          <Icon name="redo" size={18} color={history?.future.length ? colors.text : colors.textFaint} />
        </Pressable>
        <View style={st.undoDivider} />
        <Pressable onPress={() => setViewport(fit(designBounds(design), width, height))} style={st.undoBtn} accessibilityLabel="Fit to screen">
          <Icon name="fit" size={17} />
        </Pressable>
      </Animated.View>

      {/* Object toolbar */}
      {anchor && actions.length > 0 && (
        <Animated.View
          pointerEvents={busy ? "none" : "auto"}
          onLayout={(e) => (setMenuW(e.nativeEvent.layout.width), setMenuH(e.nativeEvent.layout.height))}
          // Centred on the selected item (Aditya, 2026-12-21), kept on screen.
          style={[{ opacity: menuOpacity }, st.actions, { left: Math.max(space[3], Math.min(width - menuW - space[3], anchor.x - menuW / 2)), top: anchor.y - reachUp - menuH - space[3] < insets.top + 180 ? anchor.y + reachDown + space[7] : anchor.y - reachUp - menuH - space[3] }]}>
          {actions.map((a, i) => (
            <View key={a.label} style={{ flexDirection: "row", alignItems: "center" }}>
              {a.danger && i > 0 && <View style={st.actionDivider} />}
              <Pressable onPress={a.onPress} style={st.action} accessibilityLabel={a.label}>
                <Icon name={a.icon} size={20} color={a.danger ? colors.danger : a.active ? colors.brand : colors.text} />
                {a.text && <Text style={st.actionText}>{a.text}</Text>}
              </Pressable>
            </View>
          ))}
        </Animated.View>
      )}

      {(hint || toast) && (
        <Animated.View
          // Just above the toolbar, from the scale bar's left edge to the toolbar's right edge (Aditya, 2026-12-21).
          // On an iPad that would cross the whole screen, so there it hugs its words above the toolbar.
          style={[st.hint, wide ? st.hintWide : { left: space[6] + insets.left }, { bottom: popAnchor.bottom, right: space[5] + insets.right, transform: [{ translateX: nudge }] }]}
          pointerEvents={toast ? "none" : "box-none"}
        >
          <Text style={[st.hintText, wide ? { flexShrink: 1 } : { flex: 1 }]}>{toast ?? hint}</Text>
          {!toast && (tool === "place" || tool === "draw") && (
            <Pressable onPress={() => (setTool("select"), setPlacing(null))} accessibilityLabel="Cancel" style={{ paddingLeft: space[4] }}>
              <Text style={[st.hintText, { color: colors.onDarkAccent }]}>Cancel</Text>
            </Pressable>
          )}
        </Animated.View>
      )}

      {/* Scale bar, bottom left, level with the bottom of the tool palette. */}
      {!dragging && <ScaleBar unit={unit} scale={viewport.scale} bottom={floor} left={space[6] + insets.left} />}
      {dragging && (
        <View style={[st.bin, overBin && st.binOver, { bottom: floor, left: width / 2 - size["m-cta"] / 2 }]} pointerEvents="none" accessibilityLabel="Drop here to delete">
          <Icon name="trash" size={overBin ? 26 : 22} color={overBin ? colors.onBrand : colors.text} />
        </View>
      )}

      {/* Tool palette, bottom right; the scale bar shares its bottom line. While Draw or Objects
          is popped up, its button is the highlighted one. */}
      {coach && (
        <Animated.View style={[st.coachTip, { bottom: popAnchor.bottom, right: popAnchor.right, opacity: coachAnim.tip }]} pointerEvents="none">
          <Text style={st.hintText}>Draw an area or add an object</Text>
        </Animated.View>
      )}
      <View style={[st.palette, { bottom: floor, right: space[5] + insets.right }, dragging && { opacity: 0 }]} pointerEvents={dragging ? "none" : "auto"}>
        {coach && <Animated.View style={[st.coachRing, { opacity: coachAnim.ring }]} pointerEvents="none" />}
        <PaletteButton icon="select" label="Select" active={tool === "select" && !popOpen} onPress={() => (setTool("select"), setPlacing(null))} />
        <PaletteButton icon="pencil" label="Draw" active={sheet === "draw" || (tool === "draw" && !popOpen)} onPress={() => setSheet("draw")} />
        {canScan && <PaletteButton icon="scan" label="Scan room" active={false} onPress={startScan} />}
        <PaletteButton icon="cube" label="Objects" active={sheet === "add" || (tool === "place" && !popOpen)} onPress={() => setSheet("add")} />
      </View>

      <DrawSheet
        visible={sheet === "draw"}
        onClose={() => setSheet(null)}
        onDismiss={afterMenu}
        onPick={(k) => {
          setDrawTool(k);
          setTool("draw");
          setSelection(null);
          setSheet(null);
        }}
        onScan={canScan ? scanFromMenu : undefined}
        anchor={popAnchor}
      />
      <AddSheet
        visible={sheet === "add"}
        onClose={() => setSheet(null)}
        onPick={(p) => {
          // Straight onto the middle of the screen, selected, ready to drag into place (Aditya, 2026-12-21);
          // stepped down and right past anything already sitting there.
          setSheet(null);
          const step = space[10] / viewport.scale;
          let w = toWorld({ x: width / 2, y: height / 2 }, viewport);
          const taken = (q: Point) =>
            design.objects.some((o) => {
              const at = objectPosition(o);
              return !!at && Math.hypot(at.x - q.x, at.y - q.y) < step / 2;
            }) ||
            design.sketch.fixtures.some((f) => Math.hypot(f.position.x - q.x, f.position.y - q.y) < step / 2) ||
            design.sketch.annotations.some((a) => Math.hypot(a.position.x - q.x, a.position.y - q.y) < step / 2);
          for (let i = 0; i < 20 && taken(w); i++) w = { x: w.x + step, y: w.y + step };
          onPlace(w, p, true);
        }}
        anchor={popAnchor}
      />
      <AreaSheet
        visible={sheet === "areaEdit"}
        title="Area"
        defaultName={(k) => defaultAreaName(design, k, selectedArea?.id)}
        onClear={(c) => keepInView(shapeBox(selectedShape), c)}
        initial={selectedArea ? { kind: selectedArea.kind, name: selectedArea.name, notes: selectedArea.notes } : undefined}
        onClose={() => setSheet(null)}
        onSave={(v) => {
          if (selectedArea) apply(updateArea(design, selectedArea.id, v));
          setSheet(null);
        }}
      />
      <ObjectSheet
        visible={sheet === "object"}
        onClear={(c) => keepInView(pointBox(objectPos), c, POINT_PAD)}
        object={selectedObject}
        design={design}
        roomId={id}
        onClose={() => setSheet(null)}
        onSave={(o) => {
          apply(updateObject(design, o.id, o));
          setSheet(null);
        }}
      />
      <PromptSheet
        visible={sheet === "rename"}
        title="Rename room"
        label="Room name"
        initial={local.meta.name}
        placeholder="e.g. Conference Room 4.02"
        onClose={() => setSheet(null)}
        onSubmit={(v) => {
          store.renameRoom(id, v);
          setSheet(null);
        }}
      />
      <PromptSheet
        visible={sheet === "angle"}
        title={angleFor?.kind === "shape" ? "Turn area" : "Rotation"}
        beside
        label={angleFor?.kind === "shape" ? "Turn by, in degrees (clockwise; minus turns back)" : "Angle in degrees, clockwise from up"}
        keyboardType="numbers-and-punctuation"
        initial={angleFor?.kind === "object" ? String(design.objects.find((o) => o.id === angleFor.id)?.rotationDeg ?? 0) : ""}
        placeholder={angleFor?.kind === "shape" ? "e.g. 45 or -22.5" : "e.g. 45"}
        onClose={() => (setSheet(null), setAngleFor(null))}
        onSubmit={(v) => {
          const n = parseFloat(v.replace("°", "").replace(",", ".").replace("−", "-"));
          if (angleFor && Number.isFinite(n))
            apply(angleFor.kind === "shape" ? rotateShape(design, angleFor.id, n) : setObjectRotation(design, angleFor.id, n));
          setSheet(null);
          setAngleFor(null);
        }}
      />
      <PromptSheet
        visible={sheet === "edge"}
        title="Measured length"
        beside
        onClear={(c) => keepInView(shapeBox(edgeShape), c)}
        label={`Length (${unitSuffix(unit)})`}
        keyboardType={lengthKeyboard(unit)}
        initial={edgeStored ? lengthFieldValue(edgeStored, unit) : ""}
        placeholder={lengthExample(3600, unit)}
        onClose={() => setSheet(null)}
        onSubmit={(v) => {
          const mm = readLength(v, unit, edgeStored);
          if (!mm) return Alert.alert("Check the length", lengthHelp(unit));
          if (edge && mm !== edgeStored) apply(setEdgeLength(design, edge.shapeId, edge.index, mm));
          setSheet(null);
        }}
      />
      <PromptSheet
        visible={sheet === "annotation"}
        title={pendingNote?.kind === "info" ? "Info marker" : "Text note"}
        beside
        onClear={(c) => keepInView(pointBox(pendingNote?.position), c, POINT_PAD)}
        label="Note"
        initial={editingNote?.text ?? ""}
        placeholder="e.g. Existing conduit behind wall"
        onClose={() => (setSheet(null), setPendingNote(null))}
        onSubmit={(text) => {
          if (!pendingNote) return;
          if (pendingNote.id) apply(updateAnnotation(design, pendingNote.id, { text }));
          else {
            const aid = newId("an");
            apply(addAnnotation(design, { id: aid, kind: pendingNote.kind, position: pendingNote.position, text }));
            setSelection({ kind: "annotation", id: aid });
          }
          setPendingNote(null);
          setSheet(null);
        }}
      />
      <OptionSheet
        visible={sheet === "units"}
        title="Units"
        value={unit}
        options={unitOptions(unit)}
        onClose={() => setSheet(null)}
        onChange={(next) => {
          if (next !== design.sketch.unit) apply({ ...design, sketch: { ...design.sketch, unit: next } });
          setSheet(null);
        }}
      />
      <MenuSheet
        visible={sheet === "menu"}
        onClose={() => setSheet(null)}
        onDismiss={afterMenu}
        anchor={{ top: rim + size["control-xl"] + space[3] + (syncStatus.attention ? size["control-lg"] : 0), right: space[5] + insets.right }}
        items={[
          {
            label: "Create proposal",
            icon: "phProposal" as const,
            onPress: () => {
              setSheet(null);
              if (!design.objects.length) return showToast("Add equipment to the sketch first");
              router.push(`/proposal/${id}`);
            },
          },
          {
            label: "Share survey PDF",
            icon: "pdf" as const,
            onPress: () => {
              setSheet(null);
              setToast(MAKING_PDF);
              shareSurveyPdf(store, id)
                .then((shared) => void (shared && store.api().exported("survey", id, "pdf", "survey-report")))
                .catch((e) => Alert.alert("Couldn't create the PDF", String(e)))
                .finally(() => setToast((cur) => (cur === MAKING_PDF ? null : cur)));
            },
          },
          { label: "Units", icon: "ruler" as const, onPress: () => setSheet("units") },
          ...(canScan ? [{ label: "Scan room", icon: "scan" as const, onPress: scanFromMenu }] : []),
          // Only when something is waiting or the last sync failed (Aditya, 2026-12-21).
          ...(syncStatus.attention ? [{ label: "Sync now", icon: "sync" as const, onPress: () => (setSheet(null), void store.sync()) }] : []),
        ]}
      />
    </View>
  );
}

/** Icons only (Aditya, 2026-12-21); a long press shows the tool's name above it. */
function PaletteButton({ icon, label, active, onPress }: { icon: IconName; label: string; active: boolean; onPress: () => void }) {
  const [named, setNamed] = useState(false);
  return (
    <Pressable
      onPress={onPress}
      onLongPress={() => (setNamed(true), void Haptics.selectionAsync().catch(() => {}))}
      onPressOut={() => setNamed(false)}
      style={[st.paletteBtn, active && { backgroundColor: colors.brandSoft }]}
      accessibilityLabel={label}
      accessibilityState={{ selected: active }}
    >
      <Icon name={icon} size={24} color={active ? colors.brand : colors.textMuted} filled={active} cutColor={colors.brandSoft} />
      {named ? (
        <View style={st.paletteTip} pointerEvents="none">
          <Text style={st.hintText} numberOfLines={1}>{label}</Text>
        </View>
      ) : null}
    </Pressable>
  );
}

const st = themed(() => StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.canvas },
  top: { position: "absolute", left: space[5], right: space[5], flexDirection: "row", alignItems: "flex-start" },
  syncBar: { position: "absolute", left: 0, right: 0 },
  undo: { position: "absolute", left: space[5], backgroundColor: colors.surface, borderRadius: radius.full, width: size["control-xl"], alignItems: "center", ...shadow },
  undoBtn: { width: size["control-xl"], height: size["m-undo-btn"], alignItems: "center", justifyContent: "center" },
  undoDivider: { width: size["m-slot"], height: StyleSheet.hairlineWidth, backgroundColor: colors.border },
  palette: { position: "absolute", flexDirection: "row", gap: space[2], backgroundColor: colors.surface, borderRadius: radius.xl, padding: space[3], ...shadow },
  /** Its bar sits on the same bottom line as the tool palette. */
  scale: { position: "absolute", left: space[6], justifyContent: "flex-end", gap: space[2] },
  scaleText: { fontSize: type.caption2, fontFamily: mono, color: colors.text },
  scaleBar: { height: space[3], borderLeftWidth: StyleSheet.hairlineWidth * 3, borderRightWidth: StyleSheet.hairlineWidth * 3, borderBottomWidth: StyleSheet.hairlineWidth * 3, borderColor: colors.text },
  paletteBtn: { width: size["m-cta"], height: size["m-cta"], borderRadius: radius.lg, alignItems: "center", justifyContent: "center" },
  bin: { position: "absolute", width: size["m-cta"], height: size["m-cta"], borderRadius: radius.full, backgroundColor: colors.surface, alignItems: "center", justifyContent: "center", ...shadow },
  binOver: { backgroundColor: colors.danger, transform: [{ scale: 1.25 }] },
  coachTip: { position: "absolute", backgroundColor: colors.dark, borderRadius: radius.full, paddingHorizontal: space[4], paddingVertical: space[3] },
  coachRing: { position: "absolute", top: -space[1], bottom: -space[1], left: -space[1], right: -space[1], borderRadius: radius.xl + space[1], borderWidth: space[1] / 2, borderColor: colors.brand },
  /** The long-press name, a dark pill above the button like the "Tap to place" hint. */
  paletteTip: { position: "absolute", bottom: size["m-cta"] + space[5], alignSelf: "center", backgroundColor: colors.dark, borderRadius: radius.full, paddingHorizontal: space[4], paddingVertical: space[3] },
  hint: { position: "absolute", flexDirection: "row", alignItems: "center", backgroundColor: colors.dark, borderRadius: radius.full, paddingHorizontal: space[4], paddingVertical: space[3] },
  hintWide: { maxWidth: size["m-panel-w"] },
  hintText: { color: colors.onBrand, fontSize: type.caption, fontFamily: mono },
  actions: { position: "absolute", flexDirection: "row", alignItems: "center", backgroundColor: colors.surface, borderRadius: radius.lg, padding: space[2], ...shadow },
  action: { flexDirection: "row", alignItems: "center", gap: space[3], minWidth: space[10], height: space[10], paddingHorizontal: space[4], justifyContent: "center" },
  actionText: { fontFamily: sans, fontSize: type.subhead, color: colors.text },
  actionDivider: { width: StyleSheet.hairlineWidth, height: space[7], backgroundColor: colors.border, marginHorizontal: space[1] },
}));

/** The longest the bar may be on screen, in points. */
const SCALE_MAX_PT = space[9] * 2;

/** A map-style scale bar: the longest round length that fits, and what it measures. */
function ScaleBar({ scale, unit, bottom, left }: { scale: number; unit: LengthUnit; bottom: number; left: number }) {
  const { length, label } = scaleBarIn(scale, SCALE_MAX_PT, unit, SCALE_BAR_STEPS_MM);
  return (
    <View style={[st.scale, { bottom, left }]} pointerEvents="none" accessibilityLabel={`Scale: bar is ${label}`}>
      <Text style={st.scaleText}>{label}</Text>
      <View style={[st.scaleBar, { width: Math.max(space[3], length) }]} />
    </View>
  );
}

/**
 * Shakes the "Tap to place …" pill side to side, with a light tap on the phone, each time an
 * object is picked, so it is clear the next step is a tap on the sketch. Still when the phone
 * asks for reduced motion.
 */
/**
 * The empty-sketch coach (Aditya, 2026-12-21): the ring flashes twice and stops, and the tip
 * fades in, stays a few seconds, then fades out, once per visit. Under reduced motion nothing flashes; the tip
 * still shows for the same time.
 */
function useCoach(on: boolean): { ring: Animated.Value; tip: Animated.Value } {
  const [ring] = useState(() => new Animated.Value(0));
  const [tip] = useState(() => new Animated.Value(0));
  // Once per visit: closing a sheet or pop-up doesn't play it again.
  const played = useRef(false);
  useEffect(() => {
    if (!on || played.current) return;
    played.current = true;
    let anim: Animated.CompositeAnimation | undefined;
    let cancelled = false;
    void AccessibilityInfo.isReduceMotionEnabled()
      .catch(() => false)
      .then((reduce) => {
        if (cancelled) return;
        const to = (v: Animated.Value, x: number, duration: number) =>
          Animated.timing(v, { toValue: x, duration, easing: Easing.inOut(Easing.quad), useNativeDriver: true });
        const flash = Animated.sequence([to(ring, 1, motion.slow), to(ring, 0, motion.slow)]);
        const tipShow = Animated.sequence([to(tip, 1, motion.normal), Animated.delay(motion.linger), to(tip, 0, motion.slow)]);
        anim = reduce
          ? Animated.sequence([Animated.delay(motion.slow), tipShow])
          : Animated.sequence([Animated.delay(motion.slow), Animated.parallel([Animated.sequence([flash, flash]), tipShow])]);
        anim.start();
      });
    return () => {
      cancelled = true;
      if (!anim) played.current = false; // torn down before it began (a dev double mount): let it play
      anim?.stop();
      ring.setValue(0);
      tip.setValue(0);
    };
  }, [on, ring, tip]);
  return { ring, tip };
}

function useHintNudge(key: string | null): Animated.Value {
  const [x] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (!key) return;
    let anim: Animated.CompositeAnimation | undefined;
    let cancelled = false;
    void AccessibilityInfo.isReduceMotionEnabled()
      .catch(() => false)
      .then((reduce) => {
        if (cancelled) return;
        void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
        if (reduce) return;
        const step = (to: number) => Animated.timing(x, { toValue: to, duration: motion.fast, easing: Easing.inOut(Easing.quad), useNativeDriver: true });
        x.setValue(0);
        anim = Animated.sequence([
          Animated.delay(motion.normal),
          step(space[3]),
          step(-space[3]),
          step(space[2]),
          step(-space[2]),
          step(space[1]),
          step(0),
        ]);
        anim.start();
      });
    return () => {
      cancelled = true;
      anim?.stop();
      x.setValue(0);
    };
  }, [key, x]);
  return x;
}
