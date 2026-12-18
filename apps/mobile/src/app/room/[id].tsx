import {
  fitViewport,
  boundsOf,
  shapeBounds,
  toScreen,
  type AreaKind,
  type Bounds,
  type Point,
  type RoomDesign,
  type Shape,
  type ShapeKind,
  type Viewport,
} from "@signal/core";
import { router, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Alert, Pressable, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Icon, type IconName } from "../../components/Icon";
import { ObjectSheet } from "../../components/ObjectSheet";
import { AddSheet, AreaSheet, DrawSheet, MenuSheet, type Placing } from "../../components/Sheets";
import { SketchCanvas, objectRadiusPx, type Selection, type Tool } from "../../components/SketchCanvas";
import { useSyncStatus } from "../../components/SyncBadge";
import { CircleButton, ContextPill, PromptSheet } from "../../components/ui";
import { shareSurveyPdf } from "../../lib/pdf";
import { lerpViewport, revealViewport } from "../../lib/reveal";
import { newId, useStore, useStoreApi } from "../../lib/StoreContext";
import {
  addAnnotation,
  addAreaForShape,
  addFixture,
  addShape,
  areaForShape,
  commit,
  deleteAnnotation,
  deleteFixture,
  deleteObject,
  deleteShape,
  defaultAreaName,
  duplicateObject,
  historyOf,
  placeObject,
  redo,
  rotateFixture,
  setEdgeLength,
  undo,
  updateAnnotation,
  updateArea,
  updateObject,
  type History,
} from "../../lib/surveyOps";
import { colors, mono, radius, shadow } from "../../theme";

function designBounds(d: RoomDesign) {
  const pts: Point[] = d.sketch.shapes.flatMap((s) => {
    const b = shapeBounds(s);
    return [
      { x: b.minX, y: b.minY },
      { x: b.maxX, y: b.maxY },
    ];
  });
  return boundsOf(pts);
}

export default function RoomScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const store = useStoreApi();
  const local = useStore((s) => s.rooms[id]);

  const [history, setHistory] = useState<History | null>(null);
  const [viewport, setViewport] = useState<Viewport | null>(null);
  const [tool, setTool] = useState<Tool>("select");
  const [drawTool, setDrawTool] = useState<ShapeKind>("rectangle");
  const [placing, setPlacing] = useState<Placing | null>(null);
  const [selection, setSelection] = useState<Selection>(null);
  const [sheet, setSheet] = useState<null | "add" | "draw" | "menu" | "object" | "area" | "areaEdit" | "edge" | "annotation">(null);
  const [pendingShape, setPendingShape] = useState<Shape | null>(null);
  const [edge, setEdge] = useState<{ shapeId: string; index: number } | null>(null);
  const [pendingNote, setPendingNote] = useState<{ position: Point; kind: "text" | "info"; id?: string } | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const syncStatus = useSyncStatus();

  // Start editing from the stored survey once it is available, and pick up a
  // newer survey pulled by sync while nothing has been edited here yet.
  // (State adjusted during render, as React recommends, rather than in an effect.)
  if (local && (!history || (local.survey !== history.present && history.past.length === 0))) {
    setHistory(historyOf(local.survey));
  }

  const design = history?.present;
  if (design && !viewport) setViewport(fitViewport(designBounds(design), width, height - 200, 40, insets.top + 120));

  // Glide the canvas so `bounds` sits between the top bar and a sheet whose
  // top edge is at `sheetTop`, e.g. the item just added while its details sheet is open.
  const viewportRef = useRef(viewport);
  const glide = useRef<number | null>(null);
  useLayoutEffect(() => {
    viewportRef.current = viewport;
  });
  useEffect(() => () => void (glide.current !== null && cancelAnimationFrame(glide.current)), []);
  const keepInView = useCallback(
    (bounds: Bounds | undefined, sheetTop: number, pad = 28) => {
      const from = viewportRef.current;
      if (!bounds || !from) return;
      const to = revealViewport(from, bounds, { left: 0, right: width, top: insets.top + 100, bottom: sheetTop }, pad);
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
    [width, insets.top],
  );

  const showToast = useCallback((t: string) => {
    setToast(t);
    setTimeout(() => setToast((cur) => (cur === t ? null : cur)), 2200);
  }, []);

  const apply = useCallback(
    (next: RoomDesign) => {
      setHistory((h) => (h ? commit(h, next) : h));
      store.updateSurvey(id, next);
    },
    [id, store],
  );
  const step = (fn: (h: History) => History) => {
    if (!history) return;
    const h = fn(history);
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

  const selectedObject = selection?.kind === "object" ? design?.objects.find((o) => o.id === selection.id) : undefined;
  const selectedShape = selection?.kind === "shape" ? design?.sketch.shapes.find((s) => s.id === selection.id) : undefined;
  const selectedArea = selectedShape && design ? areaForShape(design, selectedShape.id) : undefined;

  const anchor = useMemo(() => {
    if (!design || !viewport || !selection) return null;
    let w: Point | undefined;
    if (selection.kind === "object") {
      const o = design.objects.find((x) => x.id === selection.id);
      w = o?.placement.kind === "area" ? o.placement.position : undefined;
    } else if (selection.kind === "fixture") w = design.sketch.fixtures.find((f) => f.id === selection.id)?.position;
    else if (selection.kind === "annotation") w = design.sketch.annotations.find((a) => a.id === selection.id)?.position;
    else if (selection.kind === "shape" && selectedShape) {
      const b = shapeBounds(selectedShape);
      w = { x: (b.minX + b.maxX) / 2, y: b.minY };
    }
    return w ? toScreen(w, viewport) : null;
  }, [design, viewport, selection, selectedShape]);

  if (!local || !design || !viewport) {
    return (
      <View style={[st.root, { alignItems: "center", justifyContent: "center" }]}>
        <Text style={{ color: colors.textMuted }}>{local ? "Loading…" : "This room isn't on this device yet. Sync and try again."}</Text>
      </View>
    );
  }

  const submitted = (local.pendingStatus ?? local.meta.surveyStatus) === "submitted";

  const onShapeDrawn = (shape: Shape) => {
    if (shape.kind === "line") {
      apply(addShape(design, shape));
      return;
    }
    setPendingShape(shape);
    setSheet("area");
  };

  const onPlace = (w: Point) => {
    if (!placing) return;
    if (placing.kind === "object") {
      const r = placeObject(design, placing.objectType, w, () => newId("ob"));
      if ("error" in r) return showToast(r.error);
      apply(r.design);
      setSelection({ kind: "object", id: r.object.id });
    } else if (placing.kind === "fixture") {
      const fid = newId("fx");
      apply(addFixture(design, { id: fid, kind: placing.fixture, position: w, rotationDeg: 0, widthMm: placing.fixture === "door" ? 900 : 1200 }));
      setSelection({ kind: "fixture", id: fid });
    } else {
      setPendingNote({ position: w, kind: placing.annotation });
      setSheet("annotation");
    }
    setPlacing(null);
    setTool("select");
  };

  const actions: { icon: IconName; label: string; onPress: () => void; danger?: boolean; active?: boolean; text?: string }[] = [];
  if (selection?.kind === "object") {
    const locked = !!selectedObject?.locked;
    actions.push(
      { icon: "pencil", label: "Details", text: "Details", onPress: () => setSheet("object") },
      {
        icon: locked ? "lock" : "unlock",
        label: locked ? "Unlock" : "Lock in place",
        active: locked,
        onPress: () => {
          apply(updateObject(design, selection.id, { locked: !locked || undefined }));
          showToast(locked ? "Unlocked: drag to move" : "Locked in place");
        },
      },
      { icon: "copy", label: "Duplicate", onPress: () => apply(duplicateObject(design, selection.id, () => newId("ob"))) },
      { icon: "trash", label: "Delete", danger: true, onPress: () => (apply(deleteObject(design, selection.id)), setSelection(null)) },
    );
  } else if (selection?.kind === "shape") {
    if (selectedArea) actions.push({ icon: "gear", label: "Area details", text: "Area", onPress: () => setSheet("areaEdit") });
    else if (selectedShape?.kind !== "line") actions.push({ icon: "plus", label: "Make area", text: "Make area", onPress: () => (setPendingShape(selectedShape!), setSheet("area")) });
    actions.push({
      icon: "trash",
      label: "Delete",
      danger: true,
      onPress: () => {
        const n = design.objects.filter((o) => o.placement.kind === "area" && o.placement.areaId === selectedArea?.id).length;
        const doDelete = () => (apply(deleteShape(design, selection.id)), setSelection(null));
        if (n === 0) return doDelete();
        Alert.alert("Delete area?", `This also deletes the ${n} object${n === 1 ? "" : "s"} in it.`, [
          { text: "Cancel", style: "cancel" },
          { text: "Delete", style: "destructive", onPress: doDelete },
        ]);
      },
    });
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

  // A just-drawn outline stays on the canvas while its area sheet is open.
  const canvasDesign = pendingShape && !design.sketch.shapes.some((s) => s.id === pendingShape.id) ? addShape(design, pendingShape) : design;
  const shapeBox = (shape: Shape | undefined): Bounds | undefined => shape && shapeBounds(shape);
  const pointBox = (w: Point | undefined): Bounds | undefined => w && { minX: w.x, minY: w.y, maxX: w.x, maxY: w.y };
  // An object or marker is a point: this much room keeps its symbol, label and toolbar clear too.
  const POINT_PAD = 72;
  const objectPos = selectedObject?.placement.kind === "area" ? selectedObject.placement.position : undefined;

  const empty = design.sketch.shapes.length === 0 && tool === "select";
  // How far a selected object's symbol reaches past its default 12 px size, so its toolbar clears it.
  const reach = selection?.kind === "object" ? Math.max(0, objectRadiusPx(viewport.scale) * 1.6 - 19) : 0;
  const edgeShape = edge ? design.sketch.shapes.find((s) => s.id === edge.shapeId) : undefined;
  const editingNote = pendingNote?.id ? design.sketch.annotations.find((a) => a.id === pendingNote.id) : undefined;

  return (
    <View style={st.root}>
      <SketchCanvas
        design={canvasDesign}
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
      />

      {empty && (
        <View style={st.empty} pointerEvents="none">
          <View style={st.emptyIcon}>
            <Icon name="pencil" size={26} color={colors.textFaint} />
          </View>
          <Text style={st.emptyTitle}>Start your sketch</Text>
          <Text style={st.emptyText}>Draw an area for a wall, floor or ceiling, then drop objects and markers onto it.</Text>
        </View>
      )}

      {/* Top chrome */}
      <View style={[st.top, { top: insets.top + 6 }]} pointerEvents="box-none">
        <CircleButton icon="back" label="Back" onPress={() => router.back()} />
        <View style={{ flex: 1, alignItems: "center", gap: 6 }} pointerEvents="box-none">
          <ContextPill icon="pencil" label={local.meta.name} />
        </View>
        <CircleButton icon="more" label="Survey menu" onPress={() => setSheet("menu")} />
      </View>

      {/* Undo / redo / fit */}
      <View style={[st.undo, { top: insets.top + 64 }]}>
        <Pressable disabled={!history?.past.length} onPress={() => step(undo)} style={st.undoBtn} accessibilityLabel="Undo">
          <Icon name="undo" size={18} color={history?.past.length ? colors.text : colors.textFaint} />
        </Pressable>
        <View style={st.undoDivider} />
        <Pressable disabled={!history?.future.length} onPress={() => step(redo)} style={st.undoBtn} accessibilityLabel="Redo">
          <Icon name="redo" size={18} color={history?.future.length ? colors.text : colors.textFaint} />
        </Pressable>
        <View style={st.undoDivider} />
        <Pressable onPress={() => setViewport(fitViewport(designBounds(design), width, height - 200, 40, insets.top + 120))} style={st.undoBtn} accessibilityLabel="Fit to screen">
          <Icon name="fit" size={17} />
        </Pressable>
      </View>

      {/* Object toolbar */}
      {anchor && actions.length > 0 && (
        <View style={[st.actions, { left: Math.max(8, Math.min(width - 290, anchor.x - 135)), top: anchor.y - reach < insets.top + 180 ? anchor.y + reach + 30 : anchor.y - reach - 72 }]}>
          {actions.map((a, i) => (
            <View key={a.label} style={{ flexDirection: "row", alignItems: "center" }}>
              {a.danger && i > 0 && <View style={st.actionDivider} />}
              <Pressable onPress={a.onPress} style={st.action} accessibilityLabel={a.label}>
                <Icon name={a.icon} size={20} color={a.danger ? colors.danger : a.active ? colors.brand : colors.text} />
                {a.text && <Text style={st.actionText}>{a.text}</Text>}
              </Pressable>
            </View>
          ))}
        </View>
      )}

      {(hint || toast) && (
        <View style={[st.hint, { bottom: Math.max(insets.bottom, 12) + 72 }]} pointerEvents={toast ? "none" : "box-none"}>
          <Text style={st.hintText}>{toast ?? hint}</Text>
          {!toast && (tool === "place" || tool === "draw") && (
            <Pressable onPress={() => (setTool("select"), setPlacing(null))} accessibilityLabel="Cancel" style={{ paddingLeft: 10 }}>
              <Text style={[st.hintText, { color: "#9fe3c4" }]}>Cancel</Text>
            </Pressable>
          )}
        </View>
      )}

      {/* Tool palette */}
      <View style={[st.palette, { bottom: Math.max(insets.bottom, 12) }]}>
        <PaletteButton icon="select" label="Select" active={tool === "select"} onPress={() => (setTool("select"), setPlacing(null))} />
        <PaletteButton icon="pencil" label="Draw" active={tool === "draw"} onPress={() => setSheet("draw")} />
        <PaletteButton icon="cube" label="Objects" active={tool === "place"} onPress={() => setSheet("add")} />
      </View>

      <DrawSheet
        visible={sheet === "draw"}
        onClose={() => setSheet(null)}
        onPick={(k) => {
          setDrawTool(k);
          setTool("draw");
          setSelection(null);
          setSheet(null);
        }}
      />
      <AddSheet
        visible={sheet === "add"}
        onClose={() => setSheet(null)}
        onPick={(p) => {
          setPlacing(p);
          setTool("place");
          setSelection(null);
          setSheet(null);
        }}
      />
      <AreaSheet
        visible={sheet === "area"}
        defaultName={(k) => defaultAreaName(design, k)}
        onTop={(y) => keepInView(shapeBox(pendingShape ?? undefined), y)}
        onClose={() => {
          // Keep the outline even if it isn't named as an area.
          if (pendingShape && !design.sketch.shapes.some((s) => s.id === pendingShape.id)) apply(addShape(design, pendingShape));
          setPendingShape(null);
          setSheet(null);
          setTool("select");
        }}
        onSave={({ kind, name, notes }: { kind: AreaKind; name: string; notes: string }) => {
          if (!pendingShape) return;
          const withShape = design.sketch.shapes.some((s) => s.id === pendingShape.id) ? design : addShape(design, pendingShape);
          const { design: next, area } = addAreaForShape(withShape, pendingShape.id, kind, name, () => newId("ar"));
          apply(updateArea(next, area.id, { notes }));
          setSelection({ kind: "shape", id: pendingShape.id });
          setPendingShape(null);
          setSheet(null);
          setTool("select");
        }}
      />
      <AreaSheet
        visible={sheet === "areaEdit"}
        title="Area"
        defaultName={(k) => defaultAreaName(design, k, selectedArea?.id)}
        onTop={(y) => keepInView(shapeBox(selectedShape), y)}
        initial={selectedArea ? { kind: selectedArea.kind, name: selectedArea.name, notes: selectedArea.notes } : undefined}
        onClose={() => setSheet(null)}
        onSave={(v) => {
          if (selectedArea) apply(updateArea(design, selectedArea.id, v));
          setSheet(null);
        }}
      />
      <ObjectSheet
        visible={sheet === "object"}
        onTop={(y) => keepInView(pointBox(objectPos), y, POINT_PAD)}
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
        visible={sheet === "edge"}
        title="Measured length"
        onTop={(y) => keepInView(shapeBox(edgeShape), y)}
        label="Length in metres"
        keyboardType="decimal-pad"
        initial={edgeShape && edge ? ((edgeShape.edgeLengthsMm[String(edge.index)] ?? 0) / 1000 || "").toString() : ""}
        placeholder="e.g. 3.60"
        onClose={() => setSheet(null)}
        onSubmit={(v) => {
          const m = parseFloat(v.replace(",", "."));
          if (edge && Number.isFinite(m) && m > 0) apply(setEdgeLength(design, edge.shapeId, edge.index, Math.round(m * 1000)));
          setSheet(null);
        }}
      />
      <PromptSheet
        visible={sheet === "annotation"}
        title={pendingNote?.kind === "info" ? "Info marker" : "Text note"}
        onTop={(y) => keepInView(pointBox(pendingNote?.position), y, POINT_PAD)}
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
      <MenuSheet
        visible={sheet === "menu"}
        onClose={() => setSheet(null)}
        status={[syncStatus, ...(submitted ? [{ label: "Submitted for review", tone: colors.brand }] : [])]}
        items={[
          ...(submitted
            ? []
            : [
                {
                  label: "Submit survey for review",
                  icon: "send" as const,
                  kind: "primary" as const,
                  onPress: () => {
                    setSheet(null);
                    Alert.alert("Submit survey?", "Engineering will review it and start the signal flow map. You can still make changes afterwards.", [
                      { text: "Cancel", style: "cancel" },
                      {
                        text: "Submit",
                        onPress: () => {
                          store.submitSurvey(id);
                          void store.sync();
                          showToast("Survey submitted");
                        },
                      },
                    ]);
                  },
                },
              ]),
          {
            label: "Share survey PDF",
            icon: "pdf" as const,
            onPress: () => {
              setSheet(null);
              shareSurveyPdf(store.getState(), id).catch((e) => Alert.alert("Couldn't create the PDF", String(e)));
            },
          },
          { label: "Sync now", icon: "sync" as const, onPress: () => (setSheet(null), void store.sync()) },
        ]}
      />
    </View>
  );
}

function PaletteButton({ icon, label, active, onPress }: { icon: IconName; label: string; active: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={[st.paletteBtn, active && { backgroundColor: colors.brandSoft }]} accessibilityLabel={label} accessibilityState={{ selected: active }}>
      <Icon name={icon} size={20} color={active ? colors.brand : colors.textMuted} />
      <Text style={[st.paletteText, active && { color: colors.brand, fontWeight: "600" }]}>{label}</Text>
    </Pressable>
  );
}

const st = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.canvas },
  top: { position: "absolute", left: 16, right: 16, flexDirection: "row", alignItems: "flex-start" },
  undo: { position: "absolute", left: 16, backgroundColor: colors.surface, borderRadius: 22, width: 44, alignItems: "center", ...shadow },
  undoBtn: { width: 44, height: 42, alignItems: "center", justifyContent: "center" },
  undoDivider: { width: 22, height: StyleSheet.hairlineWidth, backgroundColor: colors.border },
  empty: { position: "absolute", top: "38%", left: 40, right: 40, alignItems: "center" },
  emptyIcon: { width: 64, height: 64, borderRadius: 12, borderWidth: 1, borderStyle: "dashed", borderColor: colors.textFaint, alignItems: "center", justifyContent: "center", marginBottom: 16 },
  emptyTitle: { fontSize: 18, fontWeight: "600", color: colors.textMuted },
  emptyText: { fontSize: 14, color: colors.textMuted, textAlign: "center", marginTop: 8, lineHeight: 20 },
  palette: { position: "absolute", alignSelf: "center", flexDirection: "row", gap: 4, backgroundColor: colors.surface, borderRadius: radius.l, padding: 6, ...shadow },
  paletteBtn: { width: 70, height: 52, borderRadius: radius.m, alignItems: "center", justifyContent: "center", gap: 3 },
  paletteText: { fontSize: 11, color: colors.textMuted },
  hint: { position: "absolute", alignSelf: "center", flexDirection: "row", alignItems: "center", backgroundColor: colors.dark, borderRadius: radius.pill, paddingHorizontal: 12, paddingVertical: 6 },
  hintText: { color: "#fff", fontSize: 12, fontFamily: mono },
  actions: { position: "absolute", flexDirection: "row", alignItems: "center", backgroundColor: colors.surface, borderRadius: radius.m, padding: 4, ...shadow },
  action: { flexDirection: "row", alignItems: "center", gap: 6, minWidth: 48, height: 48, paddingHorizontal: 12, justifyContent: "center" },
  actionText: { fontSize: 15, color: colors.text },
  actionDivider: { width: StyleSheet.hairlineWidth, height: 26, backgroundColor: colors.border, marginHorizontal: 2 },
});
