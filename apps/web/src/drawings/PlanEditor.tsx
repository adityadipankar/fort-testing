import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { areaOf, doorsInWalls, formatLength, inOutline, isOpen, isJagged, keepWalls, LENGTH_UNITS, lengthFieldValue, openingsOnWalls, parseLength, roomsTogether, sameOutline, typedUnit, windingOf, type FloorPlan, type LengthUnit, type TipId, type PlanOpening, type Point } from "@signal/core";
import { drawsRoom, eachRoom, isClean, outerCorners, planInPlace, planLanded, planToPaper, wallThick, type planSheet } from "@signal/report";
import { IS_MAC } from "../editor/shortcuts";
import { Icon } from "../ui/Icon";
import { Select } from "../ui/Select";
import { ToolButton, Toolbar, ToolGroup, ToolSep } from "../ui/Toolbar";
import { cropToRooms, type Crop } from "./crop";
import { inUnit, lastLengthUnit, rememberLengthUnit } from "./lengthUnit";
import { LengthField, type PlanWalls } from "./OpeningTools";
import { catchOnAny, catchOnPage, catchOnTrace } from "./cornerCatch";
import type { Catch } from "./lineCatch";
import { findAllRooms, findRoom, findRooms, linesBehind, linesPage, lookAtRoom, measureLone, measureWalls, openStoredPlan, readRoom, uploadPackagePlan, type PlanPage, type RoomSeen } from "./planFile";
import { PlanLayers } from "./PlanLayers";
import { RoomSpace } from "./RoomSpace";
import { isCad } from "./FloorPlanSteps";
import { roomsOf } from "./planClean";
import { butWalls, closedShapes, extrasOf, goneFrom, quarterCircles, readPlanShapes, shapesInside, thinFor, writePlanShapes, type PlanShapes } from "./planShapes";
import { INSIDE_MM } from "./OnSheet";
import { distance, Stage, Waiting, type StageStep } from "./PlanStage";
import type { Size } from "./NoRooms";
import { TraceBar, type Marking } from "./TraceBar";
import { TraceTip } from "./TraceTip";
import { useOpenings } from "./useOpenings";
import { usePlanLines } from "./usePlanLines";
import { useSteps } from "./useSteps";

export type PlanTool = "select" | "crop" | "trace" | "scale";
const TOOLS: { id: PlanTool; icon: "select" | "crop" | "pen" | "ruler"; label: string; title: string; key: string }[] = [
  { id: "select", icon: "select", label: "Select", title: "Select (V)", key: "v" },
  { id: "crop", icon: "crop", label: "Crop", title: "Crop (C)", key: "c" },
  { id: "scale", icon: "ruler", label: "Scale", title: "Scale (S)", key: "s" },
];
/** How long the outline holds still before its walls are measured. */
const STILL_MS = 150;
/** Not asked for, Rigg gives up on finding the walls after this long: clicking the corners is quicker by then. */
const START_MS = 5000;
/** A room that takes at least this much of what was kept of the page is what it was cropped to. */
const MOST_OF = 0.3;
/** How many of these rooms are in an outline, as rooms smaller than it. */
const roomsIn = (outline: Point[], rooms: Point[][]) => rooms.filter((r) => inOutline(outline, middle(r)) && areaOf(r) < 0.8 * areaOf(outline)).length;
const middle = (r: Point[]): Point => ({ x: r.reduce((sum, p) => sum + p.x, 0) / r.length, y: r.reduce((sum, p) => sum + p.y, 0) / r.length });
const MARK_KEYS: Record<string, Marking> = { w: "window", d: "door", g: "gap" };
const ALT = IS_MAC ? "⌥" : "Alt";
/** Lines deleted in one go are stored once, not one by one. */
const STORE_MS = 1000;
const NO_OPENINGS: PlanOpening[] = [];

/** A plan as it is in the package, and where it is stored. */
export interface StoredPlan {
  plan: FloorPlan;
  link: string;
  /** The whole page, when parts of it were deleted. */
  full?: string;
}

/**
 * A floor plan worked on right on its sheet, with a tool for each thing that
 * can be done to it, in any order (Aditya, 2026-12-24). Nothing waits for a
 * "Save": each change is in the package once it is made.
 */
export function PlanEditor({
  packageId,
  roomName,
  unit,
  source,
  start = "select",
  rooms = false,
  fresh = false,
  cleaning = false,
  noun = "floor plan",
  panel,
  top,
  onRoom,
  sheetOf,
  onSave,
  onStraighten,
  onReplace,
  onNone,
  onClose,
}: {
  packageId: string;
  roomName: string;
  unit: LengthUnit;
  source: StoredPlan;
  start?: PlanTool;
  /** Opened from its sheet to pick another room: done with that, it goes back there. */
  rooms?: boolean;
  /** Its file was just put on the sheet. */
  fresh?: boolean;
  /** Opened by Clean up (Aditya, 2026-12-26): what it would take away is picked, to change by hand, and goes with Proceed. */
  cleaning?: boolean;
  noun?: "floor plan" | "ceiling plan" | "drawing";
  /** Where what can be done goes: the settings beside the sheet. */
  panel: HTMLElement | null;
  /** Where the toolbar that says what is being edited goes: at the top of the canvas. */
  top: HTMLElement | null;
  /** What is drawn in the room is worked on from here on: everything else can go (Aditya, 2026-12-26). */
  onRoom: () => void;
  /** How a plan is laid out on its sheet. */
  sheetOf: (plan: FloorPlan) => ReturnType<typeof planSheet>;
  /** `blob`: what was stored under a new key, to show before there is a link to it. */
  onSave: (plan: FloorPlan, blob?: Blob) => void;
  onStraighten: () => void;
  onReplace: () => void;
  /** No rooms were found to pick from. */
  onNone: (bar: Size | null) => void;
  onClose: () => void;
}) {
  const [plan, setPlan] = useState(source.plan);
  const [page, setPage] = useState<PlanPage | null>(null);
  const [tool, setTool] = useState<PlanTool>(start);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const live = useRef(true);
  const now = useRef(plan);
  const saved = useRef(onSave);
  saved.current = onSave;
  const save = useCallback((change: Partial<FloorPlan>, blob?: Blob) => {
    now.current = { ...now.current, ...change };
    setPlan(now.current);
    saved.current(now.current, blob);
  }, []);
  const mm = plan.mmPerUnit;
  /** Editing what is drawn in the room, rather than picking one from the file or only setting its scale. It stays so with the other tools. */
  const [inRoom, setInRoom] = useState(false);
  if (!inRoom && tool === "select" && !fresh && !rooms) setInRoom(true);
  const entered = useRef(onRoom);
  entered.current = onRoom;
  useLayoutEffect(() => {
    if (inRoom) entered.current();
  }, [inRoom]);

  // ── The page and its lines ──────────────────────────────────────────────
  const latest = useRef("");
  /** The page as it was last left, on its way to storage. */
  const waiting = useRef<{ svg: string; whole: boolean; timer: number } | null>(null);
  const storing = useRef<Promise<void>>(Promise.resolve());
  /** Where the page is stored with everything on it. */
  const whole = useRef(source.plan.full ?? source.plan.key);
  const store = () => {
    const w = waiting.current;
    if (!w) return storing.current;
    clearTimeout(w.timer);
    waiting.current = null;
    // One after the other, so the last one is what is kept.
    storing.current = storing.current.then(async () => {
      const blob = new Blob([w.svg], { type: "image/svg+xml" });
      try {
        const key = w.whole ? whole.current : await uploadPackagePlan(packageId, blob);
        save({ key, full: w.whole ? undefined : whole.current }, blob);
        if (live.current) setError("");
      } catch (e) {
        // Another go with the next change, or on the way out.
        waiting.current ??= w;
        if (live.current) setError(`${e instanceof Error ? e.message : "The upload failed."} What you deleted isn't saved yet.`);
        throw e;
      }
    });
    const done = storing.current;
    storing.current = done.catch(() => undefined);
    return done;
  };
  const storeNow = useRef(store);
  storeNow.current = store;
  const cad = isCad(plan.name) && !plan.picture;
  const lines = usePlanLines(tool === "select" && !cleaning, (all, gone) => {
    const l = lines.lines;
    if (!l || !page) return;
    const svg = cad ? thinFor(all, now.current.crop, l) : all;
    latest.current = svg;
    // Another layer may be the one with the walls.
    if (cad && choosing && !offered?.length) setOffered(null);
    void linesPage(svg, l.width, page.height).then((p) => live.current && latest.current === svg && setPage(p));
    clearTimeout(waiting.current?.timer);
    waiting.current = { svg, whole: !gone.size && !cad, timer: window.setTimeout(() => void storeNow.current().catch(() => undefined), STORE_MS) };
  });
  /** A CAD drawing's lines get thinner the less of it is shown, or a room's would be as thick as a building's. */
  const thinned = (crop: Crop) => (cad && lines.lines ? thinFor(writePlanShapes(lines.lines, lines.gone), crop, lines.lines) : undefined);
  const thin = () => {
    const l = lines.lines;
    const svg = thinned(now.current.crop);
    if (!l || !svg) return;
    clearTimeout(waiting.current?.timer);
    latest.current = svg;
    waiting.current = { svg, whole: false, timer: 0 };
    void linesPage(svg, l.width, page?.height ?? l.height).then((p) => live.current && latest.current === svg && setPage(p));
  };
  const { start: startLines } = lines;
  /** Its lines were read, or it has none: before that, there is no telling its doors. */
  const [read, setRead] = useState(false);
  useEffect(() => {
    live.current = true;
    openStoredPlan(source.plan, source.link).then(
      async (p) => {
        if (!live.current) return;
        setPage(p);
        const kept = p.svg ? readPlanShapes(p.svg) : null;
        if (!kept) return setRead(true);
        const all = source.full ? await fetch(source.full).then(async (r) => (r.ok ? readPlanShapes(await r.text()) : null)).catch(() => null) : null;
        const gone = all && goneFrom(all, kept);
        if (!live.current) return;
        const first = (l: PlanShapes, without: ReadonlySet<number>) => (cleaning ? new Set(shapesInside(l, without, roomsOf(source.plan))) : undefined);
        if (all && gone) startLines(all, gone, first(all, gone));
        else startLines(kept, undefined, first(kept, new Set())), (whole.current = source.plan.key);
        setRead(true);
      },
      (e) => live.current && setError(e instanceof Error ? e.message : `The ${noun} couldn't be opened.`),
    );
    return () => void (live.current = false);
    // It opens once: what is changed from here on is this component's own.
  }, []);

  // ── Rooms to pick from ──────────────────────────────────────────────────
  const [offered, setOffered] = useState<Point[][] | null>(null);
  const [picked, setPicked] = useState<number[]>([]);
  /** Choosing among them, on the whole page: from the start, and again when asked for. */
  const [choosing, setChoosing] = useState(rooms || !source.plan.room.length);
  const shapes = lines.lines;
  const sole = useRef(fresh);
  const adding = useRef<Promise<void> | null>(null);
  const addNow = useRef<(rooms: Point[][]) => Promise<void>>(async () => {});
  /** The rooms among what is closed on the page. A CAD drawing's walls are often loose lines, so there its thick walls are gone by as well (Aditya, 2026-12-26): those on its layers of walls, when it has them. */
  const roomsOn = async (on: PlanPage, all: PlanShapes) => {
    // Furniture, text and dimensions are no rooms.
    const gone = cad ? new Set([...lines.gone, ...extrasOf(all)]) : lines.gone;
    const found = await findRooms(on, now.current.mmPerUnit, closedShapes(cad ? { ...all, shapes: all.shapes.filter((_, i) => !gone.has(i)) } : all));
    if (!cad) return found;
    const whole = { x: 0, y: 0, width: on.width, height: on.height };
    const wallsBut = async (off: ReadonlySet<number>) => {
      const p = await linesPage(writePlanShapes(all, new Set(off)), on.width, on.height);
      return (await findAllRooms(p, whole, now.current.mmPerUnit).finally(() => URL.revokeObjectURL(p.url))).filter((r) => !isJagged(r));
    };
    const but = butWalls(all, gone);
    const walled = but ? await wallsBut(but) : [];
    return roomsTogether(found, walled.length || found.length > 1 ? walled : await wallsBut(gone));
  };
  // A picture is cropped to its room first, then traced: its rooms are not offered on landing (Aditya, 2026-12-25).
  useEffect(() => {
    if (!choosing || offered || !page || !shapes) return;
    let on = true;
    // Let the page be drawn first.
    const timer = setTimeout(
      () =>
        void roomsOn(page, shapes).then(
          (all) => {
            if (!on || adding.current) return;
            // The only room of a file that just landed needs no picking (Aditya, 2026-12-26). It is looked for once: what is found later, with other layers on, is for them to pick.
            const only = sole.current && all.length === 1;
            sole.current = false;
            if (only) return void (adding.current = addNow.current(all).catch((e) => (live.current && (setOffered(all), setBusy(false), setError(e instanceof Error ? e.message : "The room couldn't be added. Pick it here.")), undefined)).finally(() => (adding.current = null)));
            setOffered(all);
            // Opened to pick other rooms, it starts with the ones on the sheet marked as added (Aditya, 2026-12-25).
            const had = rooms ? [now.current.room, ...(now.current.moreRooms ?? []).map((r) => r.room)] : [];
            setPicked(had.flatMap((r) => (r.length >= 3 ? all.findIndex((o) => sameOutline(o, r)) : -1)).filter((i) => i >= 0));
          },
          () => on && setOffered([]),
        ),
      50,
    );
    return () => ((on = false), clearTimeout(timer));
  }, [choosing, offered, page, shapes]);
  // A scan has no lines to look among.
  useEffect(() => {
    if (choosing && offered === null && read && page && !shapes) setOffered([]);
  }, [choosing, offered, read, page, shapes]);
  /** Rigg is looking for rooms to offer, which can take a few seconds. */
  const seeking = choosing && offered === null && tool === "select" && (fresh || !!rooms || plan.room.length > 0);
  // With none to pick there is nothing to wait for: a file that just landed stays whole on the sheet, picked (Aditya, 2026-12-26).
  const asked = useRef(false);
  /** The bar that says so, whose place and size the word that there are none starts from. */
  const seekingBar = useRef<HTMLDivElement>(null);
  const barSize = useRef<Size | null>(null);
  useLayoutEffect(() => {
    const bar = seekingBar.current;
    if (seeking && bar) barSize.current = { width: bar.offsetWidth, height: bar.offsetHeight };
  });
  const noRooms = choosing && offered?.length === 0 && tool === "select" && !busy;
  // Before the next frame, so the bar is never gone in between.
  useLayoutEffect(() => {
    if (!noRooms) return;
    if (!fresh && !rooms) {
      setChoosing(false);
      if (asked.current) onNone(null);
      asked.current = false;
      return;
    }
    onNone(barSize.current);
    void cancelRooms();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [noRooms]);
  /** The rooms Rigg drew on a picture with Auto draw, to pick from (Aditya, 2026-12-25). */
  const [drawn, setDrawn] = useState<Point[][] | null>(null);
  const offering = tool === "select" ? (choosing && offered?.length ? offered : null) : tool === "trace" ? drawn : null;
  const offers = offering?.length ? { rooms: offering, picked, pick: (i: number) => setPicked((was) => (was.includes(i) ? was.filter((k) => k !== i) : [...was, i])) } : undefined;
  const useRooms = () => addRooms(picked.map((i) => offers!.rooms[i]!)).catch((e) => live.current && (setBusy(false), setError(e instanceof Error ? e.message : "The room couldn't be added. Try again.")));
  const addRooms = async (chosen: Point[][]) => {
    if (!chosen.length || !page || busy) return;
    setBusy(true);
    // It shows as the architect drew it, with nothing over it until Auto trace (Aditya, 2026-12-26). How thick its walls are says only how much of the drawing is the room's.
    const read = await Promise.all(chosen.map((r) => measureWalls(page, plan.unscaled && plan.picture ? null : mm, r).catch(() => undefined)));
    if (!live.current) return;
    const [first, ...more] = chosen.map((room, i) => ({ room, walls: read[i] }));
    const picks = { around: undefined, aroundFade: undefined, room: first!.room, walls: first!.walls, openings: undefined, moreRooms: more.length ? more : undefined, traced: false };
    // Everything else on the page is hidden, up to the back of the walls. The slider for what is around the room brings it back.
    const next: FloorPlan = { ...now.current, ...picks, crop: cropToRooms({ ...now.current, ...picks }), cropShape: undefined, clean: undefined, fade: 100, sheet: undefined };
    // Its thinner lines come along in the same step, so one undo takes back all of it.
    const thinner = thinned(next.crop);
    const stored = thinner === undefined ? undefined : new Blob([thinner], { type: "image/svg+xml" });
    if (stored) (clearTimeout(waiting.current?.timer), (waiting.current = null), await storing.current);
    const kept = stored && { key: await uploadPackagePlan(packageId, stored), full: whole.current };
    if (!live.current) return;
    save({ ...planLanded(next, sheetOf(next), unit), ...kept }, stored);
    // Trace starts from the outline that was picked.
    newOutline();
    setOpen(false);
    putRoom(more.length ? [] : next.room);
    setWalls(more.length ? [] : (next.walls ?? []));
    setBusy(false);
    setPicked([]);
    setDrawn(null);
    // It is there, cropped and ready to be moved: nothing more to be done here (Aditya, 2026-12-25).
    await leave();
  };
  addNow.current = addRooms;

  // ── Crop ────────────────────────────────────────────────────────────────
  const [crop, setCrop] = useState<Crop | null>(null);
  const keepCrop = () => {
    if (crop) (save({ crop, cropShape: undefined, sheet: undefined }), thin(), void storeNow.current().catch(() => undefined));
    setCrop(null);
  };

  // ── Trace ───────────────────────────────────────────────────────────────
  const [marking, setMarking] = useState<Marking>("room");
  const [room, putRoom] = useState<Point[]>(source.plan.moreRooms?.length ? [] : source.plan.room);
  const [walls, setWalls] = useState<(number | null | undefined)[]>(source.plan.walls ?? []);
  /** The outline needn't close: then there is no wall from its last corner back to its first. */
  const [open, setOpen] = useState(() => !source.plan.moreRooms?.length && isOpen(source.plan));
  /** It goes on from its last corner, a click at a time. */
  const [drawing, setDrawing] = useState(false);
  /** A single wall has no inside, so which side its thickness is on goes by which way it runs: here, from its second corner to its first. */
  const [turned, setTurned] = useState(false);
  const alone = open && room.length === 2;
  const shape = useMemo(() => (alone && turned ? [room[1]!, room[0]!] : room), [room, alone, turned]);
  /** There is something to put doors in, and to draw. */
  const walled = room.length >= (open ? 2 : 3);
  const openSide = open ? room.length - 1 : -1;
  /** Until a wall that moved is measured again, it is drawn like the others were. */
  const usual = useRef<number | null>(null);
  const measured = walls.filter((_, i) => i !== openSide).filter((t): t is number => typeof t === "number").sort((a, b) => a - b);
  if (measured.length) usual.current = measured[Math.floor(measured.length / 2)]!;
  /** How thick each wall is, in millimeters: measured, or like the others until it is. */
  const wallsNow = room.map((_, i) => (i === openSide ? 0 : walls[i] === undefined ? usual.current : walls[i]!));
  /** Rigg finds the corners, or waits for a click in the room to find. */
  const [auto, setAuto] = useState(false);
  /** Which of the two was picked, shown as the one that is on until Clear (Aditya, 2026-12-25). */
  const [way, setWay] = useState<"auto" | "hand" | null>(source.plan.room.length ? "hand" : null);
  /** What Rigg makes of the room, looked at once for as long as what is kept of the page stays the same. */
  const lookOnce = useMemo(() => {
    let seen: Promise<RoomSeen> | undefined;
    return page && (() => (seen ??= lookAtRoom(page, plan.crop, plan.unscaled ? null : mm).catch((): RoomSeen => ({ look: "unclear", room: null }))));
  }, [page, plan.crop, plan.unscaled, mm]);
  const [looking, setLooking] = useState(false);
  /** Why the corners are up to them. */
  const [why, setWhy] = useState<"busy" | "unclear" | null>(null);
  /** The corners that are picked: one by a click, more with Shift (Aditya, 2026-12-25). */
  const [corners, setCorners] = useState<number[]>([]);
  const [wall, setWall] = useState<number | null>(null);
  /** How thick someone made a wall, which stays when its corners are moved. */
  const own = useRef<(number | undefined)[]>([]);
  const setRoom = (to: Point[]) => {
    const known = <T,>(all: (T | undefined)[]) => (open ? all.slice(0, room.length - 1) : all);
    if (to.length !== room.length) own.current = keepWalls(room, to, known(own.current));
    // Its walls are on the other side now, where they were not measured.
    const side = alone ? (turned ? 1 : -1) : windingOf(room);
    const over = open && room.length >= 2 && to.length >= 3 && windingOf(to) !== side;
    if (open && !alone && to.length === 2) setTurned(room.length > 2 && side > 0);
    putRoom(to);
    setWalls((over ? to.map(() => undefined) : keepWalls(room, to, known(walls))).map((t, i) => own.current[i] ?? t));
  };
  const setThick = (i: number, to: number) => {
    own.current = Object.assign([...own.current], { [i]: to });
    setWalls(room.map((_, k) => (k === i ? to : walls[k])));
  };
  const closed = !open && room.length >= 3;
  const openings = useOpenings({ active: tool === "trace" && marking !== "room", page, crop: plan.crop, mmPerUnit: mm, room: shape, open, thick: wallsNow, stored: source.plan.openings ?? NO_OPENINGS });
  /** All of the trace, for undo: what was done to it, and what goes along with that. */
  const steps = useSteps(
    true,
    { room, walls, open, drawing, turned, own: own.current, doors: openings.all },
    (t) => JSON.stringify([t.room, t.room.length > 0 && t.open, t.doors, t.own.flatMap((v, i) => (typeof v === "number" ? [[i, v]] : []))]),
    (t) => {
      search.current++;
      setLooking(false);
      setAuto(false);
      setWhy(null);
      setCorners([]);
      setWall(null);
      own.current = t.own;
      putRoom(t.room);
      setWalls(t.walls);
      // Back at the start, the next click is the first corner.
      setOpen(t.open || !t.room.length);
      setDrawing(t.drawing || !t.room.length);
      setTurned(t.turned);
      openings.put(t.doors);
      if (t.drawing || !t.room.length) setMarking("room");
    },
  );
  /** Rigg marks the doors of a new outline itself, to be kept or removed. Once: what is removed stays so. */
  const doorsLooked = useRef(!!source.plan.clean || !!source.plan.openings?.length);
  const [doors, setDoors] = useState(0);
  useEffect(() => {
    if (tool !== "trace" || !closed || looking || !shapes || doorsLooked.current) return;
    doorsLooked.current = true;
    const found = doorsInWalls(quarterCircles(shapes, lines.gone), room, mm);
    // They come and go with the wall that closed the room.
    if (found.length) (steps.join(), openings.put(found));
    setDoors(found.length);
  }, [tool, closed, looking, shapes, room, mm]);
  const newOutline = () => ((doorsLooked.current = false), setDoors(0), openings.reset(), (own.current = []), setTurned(false));
  const [tip, setTip] = useState<TipId | null>(null);
  /** Only the latest search counts: starting over, or marking the corners after all, calls off the one before. */
  const search = useRef(0);
  const offeredNow = useRef(offered);
  // A page without lines, or one that isn't looked through, has none to wait for.
  offeredNow.current = choosing && shapes ? offered : [];
  /** The rooms among the page's closed shapes, once they are found: surer than what its picture shows. */
  const drawnRooms = async () => {
    for (let waited = 0; !offeredNow.current && waited < START_MS && live.current; waited += STILL_MS) await new Promise((next) => setTimeout(next, STILL_MS));
    return offeredNow.current ?? [];
  };
  const shapesNow = useRef({ shapes, gone: lines.gone });
  shapesNow.current = { shapes, gone: lines.gone };
  /**
   * Rigg traces the room by itself: its outline, its walls, and the doors,
   * windows and gaps in them (Aditya, 2026-12-25). `asked`: also one with a lot
   * drawn in it, where the corners are otherwise left to them.
   */
  const findBy = async (looks: () => Promise<RoomSeen>, asked: boolean) => {
    const mine = ++search.current;
    const off = () => !live.current || mine !== search.current;
    setLooking(true);
    setWhy(null);
    const seen = await looks().catch((): RoomSeen => ({ look: "unclear", room: null }));
    if (off()) return;
    if (seen.look === "several" && !seen.room) return setLooking(false);
    const found = seen.look === "clear" || asked ? seen.room : null;
    const all =
      found && page
        ? await readRoom(page, plan.unscaled && plan.picture ? null : mm, found, (at) => {
            const { shapes, gone } = shapesNow.current;
            return shapes ? doorsInWalls(quarterCircles(shapes, gone), found, at) : [];
          }).catch(() => ({ walls: [], openings: [] }))
        : null;
    if (off()) return;
    setLooking(false);
    setAuto(false);
    if (!found || !all) return (setWhy(seen.look === "busy" ? "busy" : "unclear"), setOpen(true), setDrawing(true), setTip("trace_mark"));
    newOutline();
    doorsLooked.current = true;
    setDoors(all.openings.filter((o) => o.kind === "door").length);
    setOpen(false);
    putRoom(found);
    setWalls(all.walls);
    openings.put(all.openings);
    setTip("trace_found");
  };
  const pickRoom = (at: Point) =>
    page &&
    auto &&
    !drawn &&
    !looking &&
    !room.length &&
    void findBy(async () => {
      const rooms = await drawnRooms();
      const drawn = rooms.filter((r) => inOutline(r, at)).sort((a, b) => areaOf(a) - areaOf(b))[0];
      if (drawn && !isJagged(drawn)) return { look: "clear", room: drawn };
      const found = await findRoom(page, plan.crop, plan.unscaled ? null : mm, at);
      // Around several rooms, that is the building or the page's own frame.
      return found && !isJagged(found) && roomsIn(found, rooms) < 2 ? { look: "clear", room: found } : { look: "unclear", room: null };
    }, true);
  /** Start the outline over: Rigg traces the room (Auto draw), its corners are clicked (Hand draw), or the choice between the two is put again. */
  const startOver = (way: "auto" | "hand" | "none", asked = true) => {
    search.current++;
    mark("room");
    setLooking(false);
    setWhy(null);
    setOpen(way === "hand");
    setDrawing(way === "hand");
    setAuto(way === "auto");
    setWay(way === "none" ? null : way);
    setTip(way === "hand" ? "trace_mark" : null);
    newOutline();
    putRoom([]);
    setWalls([]);
    setDrawn(null);
    setPicked([]);
    if (way !== "auto" || !lookOnce) return;
    if (asked) return void drawAll();
    void findBy(async () => {
      const late = new Promise<RoomSeen>((done) => !asked && setTimeout(() => done({ look: "unclear", room: null }), START_MS));
      const rooms = await drawnRooms();
      const part = (r: Point[]) => areaOf(r) / (plan.crop.width * plan.crop.height);
      const kept = rooms.filter((r) => inOutline(cornersOf(plan.crop), middle(r)) && part(r) >= MOST_OF && part(r) <= 1);
      if (kept.length === 1 && !isJagged(kept[0]!)) return { look: "clear", room: kept[0]! };
      const seen = await Promise.race([lookOnce(), late]);
      return seen.room && roomsIn(seen.room, rooms) > 1 ? { look: "several", room: null } : seen;
    }, asked);
  };
  /**
   * Auto draw: Rigg finds the walls once, then every room between them, each
   * with a "Use this room" button like the rooms of a PDF (Aditya, 2026-12-25).
   * One room is traced at once; several land together on the sheet.
   */
  const drawAll = async () => {
    if (!page) return;
    const mine = ++search.current;
    const off = () => !live.current || mine !== search.current;
    setLooking(true);
    setWhy(null);
    const rooms = await drawnRooms();
    const found = (rooms.length ? rooms : await findAllRooms(page, plan.crop, plan.unscaled ? null : mm).catch(() => [])).filter((r) => !isJagged(r));
    if (off()) return;
    if (found.length === 1) return void findBy(async () => ({ look: "clear", room: found[0]! }), true);
    setLooking(false);
    if (!found.length) return (setAuto(false), setWhy("unclear"), setOpen(true), setDrawing(true), setTip("trace_mark"));
    setDrawn(found);
  };
  /** Done over the rooms Rigg drew: one is traced here, several land together on the sheet. */
  const useDrawn = () => {
    if (picked.length !== 1) return void useRooms();
    const one = drawn![picked[0]!]!;
    setDrawn(null);
    setPicked([]);
    void findBy(async () => ({ look: "clear", room: one }), true);
  };
  /** Trace begins with a choice of two plain buttons, Auto draw and Hand draw, neither picked (Aditya, 2026-12-25). */
  const starting = tool === "trace" && !room.length && !drawing && !auto && !looking && !drawn;
  const mark = (to: Marking) => {
    if (to !== "room" && !walled) return;
    openings.letGo();
    setDrawing(false);
    setCorners([]);
    setWall(null);
    setMarking(to);
    if (to !== "room") openings.setKind(to);
  };
  /** The outline is there to be drawn on from its last corner, or it already is. */
  const goOn = () => {
    const on = open && !drawing;
    mark("room");
    setDrawing(on || !walled);
  };
  const looked = walled && room.every((_, i) => i === openSide || walls[i] !== undefined);
  /** How thick each wall is, and whether a single one turns out to be on its other side. */
  const lookAtWalls = async (): Promise<{ thick: (number | null)[]; across: boolean }> => {
    const scale = plan.unscaled && plan.picture ? null : mm;
    const lone = looked || !page || !alone ? null : await measureLone(page, scale, shape).catch(() => null);
    const found = looked || !page ? [] : lone ? [lone.thick] : await measureWalls(page, scale, shape).catch(() => []);
    return { thick: room.map((_, i) => (walls[i] !== undefined ? walls[i] : found[i]) ?? null), across: !!lone?.across };
  };
  useEffect(() => {
    if (tool !== "trace" || !walled || looked) return;
    let on = true;
    // Once a corner that is dragged holds still.
    const timer = setTimeout(() => void lookAtWalls().then(({ thick, across }) => on && (setWalls(thick), across && setTurned(!turned))), STILL_MS);
    return () => ((on = false), clearTimeout(timer));
  }, [tool, marking, walled, looked, shape, page, mm]);
  /** What the back of each wall catches on when it is pulled. */
  const [behind, setBehind] = useState<number[][]>([]);
  useEffect(() => {
    if (tool !== "trace" || !walled || !page) return;
    let on = true;
    const timer = setTimeout(() => void linesBehind(page, shape).then((all) => on && setBehind(all), () => undefined), STILL_MS);
    return () => ((on = false), clearTimeout(timer));
  }, [tool, walled, page, shape]);
  const planWalls: PlanWalls = { all: wallsNow, on: false, picked: walled ? wall : null, pick: setWall };
  /** The clean room takes the original's place, which stays underneath to switch back to. */
  const finishTrace = async () => {
    if (!walled || busy) return;
    setBusy(true);
    const { thick, across } = await lookAtWalls();
    save({ room: across ? [...shape].reverse() : shape, walls: thick.map((t, i) => (i === openSide ? 0 : t)), moreRooms: undefined, openings: openings.kept, clean: true, sheet: planInPlace(plan, sheetOf(plan)) });
    await leave();
  };
  const canRemoveCorner = corners.length > 0 && room.length - corners.length >= 2;
  /**
   * The picked corners go. On a closed room the outline opens at the first of
   * them, and the two walls that met at it end open (Aditya, 2026-12-25). On
   * an open outline a corner at an end shortens it, and one in the middle
   * joins its neighbors: the outline is one line with one gap.
   */
  const removeCorner = () => {
    if (!canRemoveCorner) return;
    const gone = new Set(corners);
    setCorners([]);
    if (open) return setRoom(room.filter((_, k) => !gone.has(k)));
    const i = Math.min(...corners);
    setRoom([...room.slice(i + 1), ...room.slice(0, i)].filter((p) => !gone.has(room.indexOf(p))));
    setOpen(true);
    setDrawing(false);
  };
  /** The arrow keys move the picked corners together; a key held down is one step. */
  const nudge = (d: Point, repeat: boolean) => {
    if (repeat) steps.join();
    setRoom(room.map((p, k) => (corners.includes(k) ? { x: p.x + d.x, y: p.y + d.y } : p)));
  };
  /** Go on drawing from an open end: from its first corner, the outline is turned around so that end is last. */
  const goOnFrom = (end: "first" | "last") => {
    mark("room");
    if (end === "first") setRoom([...room].reverse());
    setDrawing(true);
  };
  /** The last corner joins corner `i`: the loop closes there, and the corners before it are dropped. */
  const joinAt = (i: number) => {
    setRoom(room.slice(i));
    setOpen(false);
    setDrawing(false);
    setTip(null);
  };

  // ── Scale ───────────────────────────────────────────────────────────────
  const [pickedUnit, setPickedUnit] = useState<LengthUnit>(() => lastLengthUnit() ?? unit);
  const known = plan.unscaled ? null : mm;
  const [ends, setEnds] = useState<Point[]>(source.plan.measure ?? []);
  const [length, setLength] = useState(() => (source.plan.measure && known ? lengthFieldValue(distance(source.plan.measure) * known, pickedUnit) : ""));
  /** The length was typed, so it says what the scale is. Otherwise it is what the scale says the length is. */
  const [told, setTold] = useState(false);
  const lengthUnit = typedUnit(length) ?? pickedUnit;
  const lengthMm = parseLength(length, lengthUnit) ?? 0;
  const measure = (p: Point[]) => {
    setEnds(p);
    // Pulled by an end, a typed length stays: it belongs to this line.
    if (p.length === 2 && ends.length === 2 && told) return;
    setTold(false);
    setLength(p.length === 2 && known ? lengthFieldValue(distance(p) * known, lengthUnit) : "");
  };
  const canScale = ends.length === 2 && distance(ends) > 0 && lengthMm > 0;
  const setScale = () => {
    if (!canScale) return;
    const to = lengthMm / distance(ends);
    if (told || !known) save({ mmPerUnit: to, measure: ends, unscaled: undefined, sheet: planInPlace(plan, sheetOf(plan), to) });
    setTold(false);
    if (cameFor.current === "scale") void leave();
    else choose("select");
  };
  const pickUnit = (u: LengthUnit) => {
    setPickedUnit(u);
    rememberLengthUnit(u);
    if (known && !told && ends.length === 2) setLength(lengthFieldValue(distance(ends) * known, u));
    else setLength(inUnit(length, lengthUnit, u));
  };

  const measures = useSteps(tool === "scale", { ends, length, told }, (t) => JSON.stringify(t.ends), (t) => (setEnds(t.ends), setLength(t.length), setTold(t.told)));
  const crops = useSteps(tool === "crop", crop, (c) => JSON.stringify(c ?? plan.crop), setCrop);
  /** What undo and redo do now. */
  const taken: { undo?: () => void; redo?: () => void } = { select: lines, trace: steps, scale: measures, crop: crops }[tool];

  // ── Going from one to the next ──────────────────────────────────────────
  /** The tool it was opened for, until another is picked: done with that one, it goes back to the sheet. */
  const cameFor = useRef<PlanTool | null>(start);
  const choose = (to: PlanTool, keep = true) => {
    // Enter is for the tool from here on, not for the button that was clicked.
    if (document.activeElement?.closest(".toolbar")) (document.activeElement as HTMLElement).blur();
    if (to === tool) return;
    cameFor.current = null;
    if (tool === "crop" && keep) keepCrop();
    openings.letGo();
    setCorners([]);
    setPicked([]);
    search.current++;
    setLooking(false);
    setAuto(false);
    setDrawing(false);
    setTool(to);
  };
  const leave = async (keep = true) => {
    if (tool === "crop" && keep) keepCrop();
    setBusy(true);
    try {
      await store();
      if (live.current) onClose();
    } catch {
      if (live.current) setBusy(false);
    }
  };
  /** The objects a press picks or lets go of, one after the other, while cleaning up. */
  const toPick: typeof lines = cleaning ? { ...lines, pickAt: (p, near, { alike, piece }) => !piece && lines.pickAt(p, near, { more: true, alike }), pickIn: lines.addIn, letGo: () => undefined } : lines;
  /** An empty page is no floor plan. */
  const canClean = !!lines.lines && lines.picked.size > 0 && lines.gone.size + lines.picked.size < lines.lines.shapes.length;
  /** What is picked goes, in one step of the package's own undo. */
  const cleanUp = async () => {
    const l = lines.lines;
    if (!l || !canClean || busy) return;
    setBusy(true);
    try {
      const svg = writePlanShapes(l, new Set([...lines.gone, ...lines.picked]));
      const blob = new Blob([cad ? thinFor(svg, plan.crop, l) : svg], { type: "image/svg+xml" });
      const key = await uploadPackagePlan(packageId, blob);
      if (!live.current) return;
      save({ key, full: whole.current }, blob);
      onClose();
    } catch (e) {
      if (live.current) (setBusy(false), setError(e instanceof Error ? e.message : "The clean-up failed. Try again."));
    }
  };
  /** Out of picking rooms with none added: a file that just landed stays whole, and a room that was there is as it was, with its layers. */
  const cancelRooms = async () => {
    if (!rooms) return void leave();
    setBusy(true);
    clearTimeout(waiting.current?.timer);
    waiting.current = null;
    await storing.current;
    if (!live.current) return;
    if (now.current !== source.plan) saved.current((now.current = source.plan));
    onClose();
  };
  const letGo = (): boolean => {
    if (tool === "crop") return false;
    if (tool === "scale") {
      if (!ends.length || (ends.length === 2 && !told && plan.measure === ends)) return false;
      setTold(false);
      setLength("");
      setEnds(ends.slice(0, -1));
      return true;
    }
    if (tool === "trace") {
      if (wall !== null) return setWall(null), true;
      if (marking !== "room" && openings.letGo()) return true;
      if (corners.length) return setCorners([]), true;
      if (marking !== "room") return mark("room"), true;
      // Esc calls the whole trace off, back to Auto draw or Hand draw; Undo brings it back (Aditya, 2026-12-25).
      if (drawn || drawing || looking || room.length) return startOver("none"), true;
      return false;
    }
    return picked.length > 0 && (setPicked(picked.slice(0, -1)), true);
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // A check box or a slider that was just used takes no typing, so Esc is still for the room (Aditya, 2026-12-26).
      if ((e.target as Element).closest?.("input:not([type=checkbox], [type=range]), select, [role='dialog']")) return;
      const key = e.key.toLowerCase();
      if (cleaning) {
        if (key === "escape") onClose();
        else if (key === "enter" && !(e.target as Element).closest?.("button")) void cleanUp();
        else return;
        return e.preventDefault();
      }
      // The lines on the page have an undo of their own, with its keys (usePlanLines.ts).
      if ((e.metaKey || e.ctrlKey) && !e.altKey && (key === "z" || (key === "y" && !e.shiftKey))) {
        e.preventDefault();
        return (key === "y" || e.shiftKey ? taken.redo : taken.undo)?.();
      }
      if (key === "escape") {
        // It takes back the last thing only; then the tool; then the sheet is as it was. A crop is called off at once, back to where it was begun.
        if (letGo()) return e.preventDefault();
        if (tool === "crop") {
          e.preventDefault();
          if (cameFor.current === "crop") return void leave(false);
          setCrop(null);
          return choose("select", false);
        }
        if (tool === "trace" && !room.length && cameFor.current === "trace") void leave();
        // Opened from the sheet to set the scale, Esc calls that off and goes back to the sheet as it was (Aditya, 2026-12-25), never to the page's lines under the trace.
        else if (tool === "scale" && cameFor.current === "scale") void leave();
        else if (tool !== "select") choose("select");
        else if (choosing && plan.room.length && !rooms) setChoosing(false);
        else void leave();
      } else if (key === "delete" || key === "backspace") {
        if (tool === "trace" && marking === "room") {
          if (corners.length) removeCorner();
          else if (drawing) setRoom(room.slice(0, -1));
          // Not while the key is held down, which is still for the corner before.
          else if (walled && !e.repeat) startOver("none");
        }
        else if (tool === "trace") openings.remove();
      } else if (key === "enter" && !(e.target as Element).closest?.("button")) {
        if (picked.length && drawn) useDrawn();
        else if (picked.length) void useRooms();
        else if (tool === "crop") choose("select");
        else if (tool === "trace" && walled) void finishTrace();
      } else if (e.metaKey || e.ctrlKey || e.altKey) return;
      else if (tool === "trace" && key === "r" && (room.length || drawing)) goOn();
      else if (tool === "trace" && MARK_KEYS[key]) mark(MARK_KEYS[key]);
      else {
        const t = TOOLS.find((x) => x.key === key);
        if (!t) return;
        choose(t.id);
      }
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  // A press beside the sheet is done with it too.
  const away = useRef(leave);
  away.current = leave;
  const opened = !!page;
  useEffect(() => {
    const desk = opened ? document.querySelector(".fp-desk") : null;
    // Clean up waits for its answer.
    const onDown = (e: Event) => e.target === desk && !cleaning && void away.current();
    desk?.addEventListener("pointerdown", onDown);
    return () => desk?.removeEventListener("pointerdown", onDown);
  }, [opened, cleaning]);

  // ── On the sheet ────────────────────────────────────────────────────────
  const all = page && { x: 0, y: 0, width: page.width, height: page.height };
  /** Rooms are picked from the page as it is, not from what an earlier one left of it. */
  const again = choosing && tool === "select" && plan.room.length > 0;
  const shown = useMemo(() => ({ ...plan, ...(again || tool === "trace" ? { room: [], moreRooms: undefined } : {}), ...(again ? { cropShape: undefined } : {}) }), [plan, again, tool]);
  /** Where the page is on the sheet, so that it stays there when it is opened. The page to pick a room from fills it. */
  const placed = useMemo(() => {
    if (again) return undefined;
    const { frame, space } = sheetOf(plan);
    // The drawing area starts at the frame, and what is worked on just inside it.
    const at = planToPaper(plan, frame, { x: 0, y: 0 });
    return { x: at.x - INSIDE_MM, y: at.y - INSIDE_MM, perUnit: frame.perUnit, width: space.width - 2 * INSIDE_MM, angle: frame.angle };
  }, [again, plan, sheetOf]);
  /** Once there is a trace, that is what is measured, not the page it was made from (Aditya, 2026-12-25). */
  const traced = tool === "scale" && isClean(plan) ? plan : undefined;
  const outer = useMemo(() => [{ room: plan.room, walls: plan.walls }, ...(plan.moreRooms ?? [])].filter((r) => r.room.length >= 3).map((r) => outerCorners({ room: r.room, walls: r.walls, mmPerUnit: mm })), [plan, mm]);
  /** What the measured line's ends catch on, the same as a corner in Trace (Aditya, 2026-12-26): the trace, and where the page shows, the drawing's own corners and lines once they are read. */
  const [readOn, setReadOn] = useState<{ page: PlanPage; crop: Crop; on: Catch } | null>(null);
  const reads = tool === "scale" && !traced;
  useEffect(() => {
    if (!reads || !page) return;
    let on = true;
    void catchOnPage(page, plan).then((c) => on && setReadOn({ page, crop: plan.crop, on: c }), () => undefined);
    return () => void (on = false);
    // The scale only helps to find the walls of a picture: setting it is no reason to look again.
  }, [reads, page, plan.crop]);
  const catches = useMemo(() => {
    if (tool !== "scale") return undefined;
    // Every room of the trace, also while the page shows under it (Aditya, 2026-12-26).
    const drawn = drawsRoom(plan) ? eachRoom(plan).map((r) => catchOnTrace(r, r.room.length >= 3 ? outerCorners({ room: r.room, walls: r.walls, mmPerUnit: mm }) : [], openingsOnWalls(r).flatMap((o) => [o.from, o.to]))) : [];
    const read = !traced && readOn && readOn.page === page && readOn.crop === plan.crop ? [readOn.on] : [];
    return drawn.length || read.length ? catchOnAny([...drawn, ...read]) : null;
  }, [tool, traced, plan, readOn, page, mm]);
  /** The rooms, with their walls, or what the sheet shows when none is outlined. */
  const lifted = !inRoom || again ? undefined : outer.length ? outer : [cornersOf(tool === "crop" && crop ? crop : plan.crop)];
  const step: StageStep = tool === "select" ? "lines" : tool === "trace" ? (marking === "room" ? "room" : "openings") : tool;
  const above =
    tool === "trace"
      ? {
          // Above what the sheet shows until the room is closed, so it stays put while the outline is drawn.
          over: closed ? outerCorners({ room, walls: planWalls.all, mmPerUnit: mm }) : cornersOf(plan.crop),
          bar: true,
          children: (
            <>
              {tip && <TraceTip key={tip} id={tip} onClose={() => setTip(null)} />}
              <TraceBar
                now={{ marking, doors: openings.placed.length ? doors : 0, corner: corners.length > 0, openings, unscaled: plan.unscaled, open, drawing, corners: room.length, looking, picks: auto && !drawn, why, rooms: drawn ? { found: drawn.length, picked: picked.length } : undefined, starting, way }}
                openings={openings}
                unit={unit}
                busy={busy}
                ready={drawn ? picked.length > 0 : walled}
                onClear={() => startOver("none")}
                onHand={() => (auto || !room.length ? startOver("hand") : (setWay("hand"), goOn()))}
                onAuto={() => startOver("auto")}
                onMark={mark}
                onRemoveCorner={removeCorner}
                canRemoveCorner={canRemoveCorner}
                onBack={letGo}
                onDone={() => (drawn ? useDrawn() : void finishTrace())}
              />
            </>
          ),
        }
      : tool === "crop" && page
        ? { over: cornersOf(crop ?? plan.crop), children: <Go onClick={() => choose("select")}>Done</Go> }
        : undefined;
  const toolbar = (
    <>
      <ToolGroup>
        {TOOLS.map((t) => (
          <ToolButton key={t.id} icon={t.icon} on={tool === t.id} title={t.title} aria-label={t.label} onClick={() => choose(t.id)} />
        ))}
      </ToolGroup>
      <ToolSep />
      {(tool !== "select" || lines.lines) && (
        <>
          <ToolGroup>
            <ToolButton icon="undo" title={`Undo (${IS_MAC ? "⌘Z" : "Ctrl+Z"})`} aria-label="Undo" disabled={!taken.undo} onClick={taken.undo} />
            <ToolButton icon="redo" title={`Redo (${IS_MAC ? "⇧⌘Z" : "Ctrl+Shift+Z"})`} aria-label="Redo" disabled={!taken.redo} onClick={taken.redo} />
          </ToolGroup>
          <ToolSep />
        </>
      )}
    </>
  );

  // ── Beside the sheet ────────────────────────────────────────────────────
  const hint =
    cleaning
      ? lines.lines && "Click an object to select or deselect it, or drag a box over several."
      : tool === "crop"
        ? "Drag the frame's sides to what the sheet should show."
        : tool === "scale"
          ? ends.length === 1
            ? "Now click its other end."
            : ends.length === 2
              ? told || !known
                ? "Type how long it is, then press Enter. Everything on the plan follows."
                : "That's how long it is at this scale. If it's wrong, type the right length."
              : `${known ? "To check the scale, click" : "Click"} both ends of something whose length you know, such as a wall or a door.`
          : tool === "trace"
            ? null
            : !lines.lines && !choosing
              ? plan.picture
                ? "This page is a scan. Crop it to the room, then use Trace to draw the room afresh."
                : null
              : lines.picked.size
                ? `${lines.picked.size.toLocaleString()} picked.`
                : seeking
                  ? null
                  : offers
                    ? picked.length
                      ? `${picked.length === 1 ? "1 room" : `${picked.length} rooms`} added. Click the plus in another to add it too, or Done.`
                      : "Click the plus in the room this sheet is for, or in several to show them together."
                    : `Click a line or drag a box over some, then press Delete. ${ALT}-click picks everything drawn the same way.`;
  const settings = (
    <div className="fp-settings" role="group" aria-labelledby="fp-title">
      <div className="panel-head">
        <span id="fp-title" className="grow ellipsis">
          {noun[0]!.toUpperCase() + noun.slice(1)}
        </span>
        <button type="button" className="icon-btn" onClick={() => (cleaning ? onClose() : void leave())} disabled={busy} title="Close (Esc)" aria-label="Close">
          <Icon name="close" size="sm" />
        </button>
      </div>
      <div className="section fp-now">
        <p>{roomName}</p>
        {tool !== "trace" && (
          <div className="fp-ask" aria-live="polite">
            {hint && <p>{hint}</p>}
            {tool === "select" && !cleaning && lines.picked.size > 0 && (
              <>
                <button type="button" className="btn" title="Delete (⌫)" onClick={lines.removePicked}>
                  <Icon name="trash" size="sm" /> Delete
                </button>
                <button type="button" className="btn" title="Pick everything drawn the same way: all words, or all lines of this kind" onClick={lines.similar}>
                  Select similar
                </button>
              </>
            )}
            {tool === "select" && !cleaning && !lines.picked.size && lines.gone.size > 0 && (
              <button type="button" className="btn" title="Bring back everything that was deleted" onClick={lines.showAll}>
                Restore to original
              </button>
            )}
            {tool === "select" && !cleaning && !choosing && lines.lines && (
              <button type="button" className="btn" title="Show the rooms on this page to pick from" onClick={() => ((asked.current = true), setChoosing(true))}>
                Pick another room
              </button>
            )}
            {tool === "crop" && all && (
              <button type="button" className="btn" onClick={() => setCrop(all)}>
                Whole page
              </button>
            )}
          </div>
        )}
        {tool === "select" && !cleaning && !choosing && plan.room.length >= 3 && <RoomSpace plan={plan} unit={unit} onChange={save} />}
        {cleaning ? null : plan.unscaled ? (
          tool !== "scale" && (
            <div className="fp-tilt">
              <p className="faint">Not to scale yet. Lengths show once you've set it.</p>
              <button type="button" className="btn" onClick={() => choose("scale")}>
                <Icon name="ruler" size="sm" /> Set the scale
              </button>
            </div>
          )
        ) : (
          <div className="fp-tilt">
            <p className="faint">
              {formatLength(plan.crop.width * mm, unit)} wide, {formatLength(plan.crop.height * mm, unit)} high.
              {tool !== "scale" && plan.measure && ` The scale comes from the ${formatLength(distance(plan.measure) * mm, unit)} you measured.`}
            </p>
            {tool !== "scale" && (
              <button type="button" className="btn" title={plan.measure ? "Type another length for the same line, or draw a new one (S)" : "Measure something whose length you know (S)"} onClick={() => choose("scale")}>
                <Icon name="ruler" size="sm" /> {plan.measure ? "Change the length" : "Check the scale"}
              </button>
            )}
          </div>
        )}
        {error && (
          <div className="auth-error" role="alert">
            <Icon name="alert" />
            <span>{error}</span>
          </div>
        )}
        {!cleaning && (
          <div className="btn-row">
            {tool === "select" && !offers && !seeking && !inRoom && (
              <button type="button" className="btn primary" disabled={busy} title="Back to the sheets, where the plan can be moved and resized (Esc)" onClick={() => void leave()}>
                Done
              </button>
            )}
            <button type="button" className="btn" disabled={busy} title="Turn the drawing until its walls are straight" onClick={() => void store().then(onStraighten, () => undefined)}>
              Straighten
            </button>
            <button type="button" className="btn" disabled={busy} onClick={onReplace}>
              <Icon name="upload" size="sm" /> Replace file
            </button>
          </div>
        )}
      </div>
      {tool === "select" && !cleaning && <PlanLayers lines={lines} />}
    </div>
  );

  return (
    <>
      {page && all ? (
        <div className="fp-work">
          <Stage
            faded={seeking}
            gone={[]}
            lines={toPick}
            openings={openings}
            walls={planWalls}
            page={page}
            crop={tool === "crop" ? (crop ?? plan.crop) : again ? all : plan.crop}
            step={step}
            unit={unit}
            mmPerUnit={known || step === "openings" ? mm : null}
            ends={tool === "scale" ? ends : []}
            shaping={false}
            cut={tool === "crop" || again ? undefined : plan.cropShape}
            room={tool === "trace" ? room : []}
            byHand={drawing}
            open={tool === "trace" ? open : undefined}
            shape={shape}
            looking={looking}
            corners={corners}
            onCorner={setCorners}
            onNudge={nudge}
            onCrop={setCrop}
            onEnds={measure}
            onRoom={setRoom}
            onClosed={() => (setOpen(false), setDrawing(false), setTip(null))}
            onGoOn={goOnFrom}
            onJoin={joinAt}
            onInside={pickRoom}
            unscaled={plan.unscaled}
            marks={tool === "trace" && walled ? { mmPerUnit: mm, pick: (o) => (mark(o.kind), openings.pick(o)), behind, onThick: (i, to, across) => (setThick(i, to), setTurned(turned !== across)), told: !plan.unscaled } : undefined}
            traced={traced}
            catches={catches}
            kept={shown}
            lifted={lifted}
            placed={placed}
            offers={offers}
            above={above}
            toolbar={cleaning ? null : toolbar}
          >
            {planWalls.picked !== null ? (
              <LengthField key={planWalls.picked} focus mm={wallThick({ walls: planWalls.all, mmPerUnit: mm }, planWalls.picked) * mm} unit={unit} label="How thick this wall is" title="You can type the unit too: 150 mm, 6 in" onSet={(t) => setThick(planWalls.picked!, t / mm)} />
            ) : (
              <>
                <input
                  className="input mono fp-length"
                  autoFocus
                  onFocus={(e) => e.target.select()}
                  value={length}
                  placeholder={lengthFieldValue(3200, lengthUnit)}
                  aria-label="Length of the line"
                  title="You can type the unit too: 3.2 m, 320 cm, 10'-6&quot;"
                  onChange={(e) => (setLength(e.target.value), setTold(true))}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") setScale();
                    else if (e.key === "Escape") (e.preventDefault(), e.stopPropagation(), letGo());
                  }}
                />
                <Select value={lengthUnit} aria-label="Unit of the length" onChange={(e) => pickUnit(e.target.value as LengthUnit)}>
                  {LENGTH_UNITS.filter((u) => u.id !== "pt").map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.label}
                    </option>
                  ))}
                </Select>
                <button type="button" className="btn primary" disabled={!canScale} onClick={setScale}>
                  Done
                </button>
              </>
            )}
          </Stage>
        </div>
      ) : (
        <div className="fp-wait over">{!error && <Waiting>Reading the page</Waiting>}</div>
      )}
      {panel && createPortal(settings, panel)}
      {top &&
        tool === "select" &&
        (offers || seeking || inRoom) &&
        createPortal(
          seeking ? (
            <Toolbar ref={seekingBar} label="Looking for rooms" className="fp-editing fp-centered">
              <span className="fp-editing-name fp-seeking" role="status">
                <span className="auth-spinner" aria-hidden="true" /> Looking for rooms…
              </span>
              <button type="button" className="btn dock-cta" disabled={busy} title="Cancel" onClick={() => void cancelRooms()}>
                Cancel
              </button>
            </Toolbar>
          ) : offers ? (
            <Toolbar label="Add rooms" className="fp-editing">
              <span className="fp-editing-name ellipsis">Select rooms to add</span>
              <div className="btn-row">
                <button type="button" className="btn dock-cta" disabled={busy} title="Cancel" onClick={() => void cancelRooms()}>
                  Cancel
                </button>
                <button type="button" className="btn primary dock-cta" disabled={busy || !picked.length} title="Done (Enter)" onClick={() => void useRooms()}>
                  Done
                </button>
              </div>
            </Toolbar>
          ) : cleaning ? (
            <Toolbar label="Clean up" className="fp-editing">
              <span className="fp-editing-name ellipsis">Clean up selected objects?</span>
              <div className="btn-row">
                <button type="button" className="btn dock-cta" disabled={busy} title="Cancel (Esc)" onClick={onClose}>
                  Cancel
                </button>
                <button type="button" className="btn primary dock-cta" disabled={busy || !canClean} title="Proceed (Enter)" onClick={() => void cleanUp()}>
                  Proceed
                </button>
              </div>
            </Toolbar>
          ) : (
            <Toolbar label="Editing room" className="fp-editing">
              <span className="fp-editing-name ellipsis">{`Editing ${roomName.trim() || "room"}`}</span>
              <button type="button" className="btn primary dock-cta" disabled={busy} title="Done (Esc)" onClick={() => void leave()}>
                Done
              </button>
            </Toolbar>
          ),
          top,
        )}
    </>
  );
}

const Go = ({ busy, onClick, children }: { busy?: boolean; onClick: () => void; children: ReactNode }) => (
  <button type="button" className="btn primary" disabled={busy} title="Enter" onClick={onClick}>
    {children}
  </button>
);

const cornersOf = (c: Crop): Point[] => [c, { x: c.x + c.width, y: c.y }, { x: c.x + c.width, y: c.y + c.height }, { x: c.x, y: c.y + c.height }];
