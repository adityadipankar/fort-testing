import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { doorsInWalls, formatLength, keepWalls, LENGTH_UNITS, lengthFieldValue, parseLength, typedUnit, type FloorPlan, type LengthUnit, type PlanOpening, type Point } from "@signal/core";
import { planInPlace, planToPaper, wallThick, type planSheet } from "@signal/report";
import { IS_MAC } from "../editor/shortcuts";
import { Icon } from "../ui/Icon";
import { Select } from "../ui/Select";
import { cropToRooms, type Crop } from "./crop";
import { inUnit, lastLengthUnit, rememberLengthUnit } from "./lengthUnit";
import { LengthField, OpeningTools, type PlanWalls } from "./OpeningTools";
import { findRoom, findRooms, linesPage, measureWalls, openStoredPlan, uploadPackagePlan, type PlanPage } from "./planFile";
import { PlanLayers } from "./PlanLayers";
import { RoomSpace } from "./RoomSpace";
import { closedShapes, goneFrom, quarterCircles, readPlanShapes } from "./planShapes";
import { INSIDE_MM } from "./OnSheet";
import { distance, Stage, Waiting, type StageStep } from "./PlanStage";
import { useOpenings, type OpeningKind } from "./useOpenings";
import { usePlanLines } from "./usePlanLines";

export type PlanTool = "select" | "crop" | "trace" | "scale";
/** What Trace marks: the room first, as the rest goes in its walls. */
type Marking = "room" | OpeningKind;
const TOOLS: { id: PlanTool; icon: "select" | "crop" | "pen" | "ruler"; label: string; title: string; key: string }[] = [
  { id: "select", icon: "select", label: "Select", title: "Select (V): pick a room, or lines to delete", key: "v" },
  { id: "crop", icon: "crop", label: "Crop", title: "Crop (C): keep a part of the page", key: "c" },
  { id: "trace", icon: "pen", label: "Trace", title: "Trace (T): draw the room afresh, over the original", key: "t" },
  { id: "scale", icon: "ruler", label: "Scale", title: "Scale (S): give the length of something on the plan", key: "s" },
];
const MARKS: { id: Marking; icon: "polygon" | "window" | "door"; label: string; title: string }[] = [
  { id: "room", icon: "polygon", label: "Room", title: "Room (R): click inside the room" },
  { id: "window", icon: "window", label: "Window", title: "Window (W): click both its edges on a wall" },
  { id: "door", icon: "door", label: "Door", title: "Door (D): click both its edges on a wall" },
];
const MARK_KEYS: Record<string, Marking> = { r: "room", w: "window", d: "door" };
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
  noun = "floor plan",
  panel,
  sheetOf,
  onSave,
  onStraighten,
  onReplace,
  onClose,
}: {
  packageId: string;
  roomName: string;
  unit: LengthUnit;
  source: StoredPlan;
  start?: PlanTool;
  /** Opened from its sheet to pick another room: done with that, it goes back there. */
  rooms?: boolean;
  noun?: "floor plan" | "ceiling plan" | "drawing";
  /** Where what can be done goes: the settings beside the sheet. */
  panel: HTMLElement | null;
  /** How a plan is laid out on its sheet. */
  sheetOf: (plan: FloorPlan) => ReturnType<typeof planSheet>;
  /** `blob`: what was stored under a new key, to show before there is a link to it. */
  onSave: (plan: FloorPlan, blob?: Blob) => void;
  onStraighten: () => void;
  onReplace: () => void;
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
  const lines = usePlanLines(tool === "select", (svg, gone) => {
    const l = lines.lines;
    if (!l || !page) return;
    latest.current = svg;
    void linesPage(svg, l.width, page.height).then((p) => live.current && latest.current === svg && setPage(p));
    clearTimeout(waiting.current?.timer);
    waiting.current = { svg, whole: !gone.size, timer: window.setTimeout(() => void storeNow.current().catch(() => undefined), STORE_MS) };
  });
  const { start: startLines } = lines;
  useEffect(() => {
    live.current = true;
    openStoredPlan(source.plan, source.link).then(
      async (p) => {
        if (!live.current) return;
        setPage(p);
        const kept = p.svg ? readPlanShapes(p.svg) : null;
        if (!kept) return;
        const all = source.full ? await fetch(source.full).then(async (r) => (r.ok ? readPlanShapes(await r.text()) : null)).catch(() => null) : null;
        const gone = all && goneFrom(all, kept);
        if (!live.current) return;
        if (all && gone) startLines(all, gone);
        else startLines(kept), (whole.current = source.plan.key);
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
  useEffect(() => {
    if (!choosing || offered || !page || !shapes) return;
    let on = true;
    // Let the page be drawn first.
    const timer = setTimeout(() => void findRooms(page, now.current.mmPerUnit, closedShapes(shapes)).then((all) => on && setOffered(all), () => on && setOffered([])), 50);
    return () => ((on = false), clearTimeout(timer));
  }, [choosing, offered, page, shapes]);
  const offers = choosing && tool === "select" && offered?.length ? { rooms: offered, picked, pick: (i: number) => setPicked((was) => (was.includes(i) ? was.filter((k) => k !== i) : [...was, i])) } : undefined;
  const useRooms = async () => {
    const chosen = picked.map((i) => offered![i]!);
    if (!chosen.length || !page || busy) return;
    setBusy(true);
    const walls = await Promise.all(chosen.map((r) => measureWalls(page, mm, r).catch(() => undefined)));
    if (!live.current) return;
    const [first, ...more] = chosen.map((room, i) => ({ room, walls: walls[i] }));
    const next = { around: undefined, aroundFade: undefined, room: first!.room, walls: first!.walls, moreRooms: more.length ? more : undefined };
    // Everything else on the page is hidden, up to the back of the walls. The slider for what is around the room brings it back.
    save({ ...next, crop: cropToRooms({ ...now.current, ...next }), cropShape: undefined, openings: undefined, clean: undefined, fade: 100, sheet: undefined });
    // Trace starts from the outline that was picked.
    newOutline();
    putRoom(more.length ? [] : next.room);
    setWalls(more.length ? [] : (next.walls ?? []));
    setBusy(false);
    setPicked([]);
    if (rooms) await leave();
    else setChoosing(false);
  };

  // ── Crop ────────────────────────────────────────────────────────────────
  const [crop, setCrop] = useState<Crop | null>(null);
  const keepCrop = () => {
    if (crop) save({ crop, cropShape: undefined, sheet: undefined });
    setCrop(null);
  };

  // ── Trace ───────────────────────────────────────────────────────────────
  const [marking, setMarking] = useState<Marking>("room");
  const [room, putRoom] = useState<Point[]>(source.plan.moreRooms?.length ? [] : source.plan.room);
  const [walls, setWalls] = useState<(number | null | undefined)[]>(source.plan.walls ?? []);
  const [byHand, setByHand] = useState(false);
  const [looking, setLooking] = useState(false);
  const [notFound, setNotFound] = useState(false);
  const [corner, setCorner] = useState<number | null>(null);
  const [onWalls, setOnWalls] = useState(false);
  const [wall, setWall] = useState<number | null>(null);
  const setRoom = (to: Point[]) => (putRoom(to), setWalls(keepWalls(room, to, walls)));
  const closed = room.length >= 3 && !byHand;
  const openings = useOpenings({ active: tool === "trace" && marking !== "room", page, crop: plan.crop, mmPerUnit: mm, room, stored: source.plan.openings ?? NO_OPENINGS });
  /** Rigg marks the doors of a new outline itself, to be kept or removed. Once: what is removed stays so. */
  const doorsLooked = useRef(!!source.plan.clean || !!source.plan.openings?.length);
  const [doors, setDoors] = useState(0);
  useEffect(() => {
    if (tool !== "trace" || !closed || looking || !shapes || doorsLooked.current) return;
    doorsLooked.current = true;
    const found = doorsInWalls(quarterCircles(shapes, lines.gone), room, mm);
    if (found.length) openings.put(found);
    setDoors(found.length);
  }, [tool, closed, looking, shapes, room, mm]);
  const newOutline = () => ((doorsLooked.current = false), setDoors(0), openings.reset());
  const pickRoom = async (at: Point) => {
    if (!page || looking) return;
    setLooking(true);
    setNotFound(false);
    const found = await findRoom(page, plan.crop, mm, at).catch(() => null);
    if (!live.current) return;
    setLooking(false);
    if (found) (newOutline(), putRoom(found), setWalls([]));
    else (setNotFound(true), setByHand(true));
  };
  const mark = (to: Marking) => {
    if (to !== "room" && !closed) return;
    openings.letGo();
    setCorner(null);
    setOnWalls(false);
    setWall(null);
    setMarking(to);
    if (to !== "room") openings.setKind(to);
  };
  const looked = closed && room.every((_, i) => walls[i] !== undefined);
  const lookAtWalls = async (): Promise<(number | null)[]> => {
    const found = looked || !page ? [] : await measureWalls(page, mm, room).catch(() => []);
    return room.map((_, i) => (walls[i] !== undefined ? walls[i] : found[i]) ?? null);
  };
  useEffect(() => {
    if (tool !== "trace" || marking === "room" || !closed || looked) return;
    let on = true;
    void lookAtWalls().then((all) => on && setWalls(all));
    return () => void (on = false);
  }, [tool, marking, closed, looked, room, page, mm]);
  const planWalls: PlanWalls = { all: room.map((_, i) => walls[i] ?? null), on: onWalls, picked: onWalls ? wall : null, pick: setWall };
  /** The clean room takes the original's place, which stays underneath to switch back to. */
  const finishTrace = async () => {
    if (!closed || busy) return;
    setBusy(true);
    const thick = await lookAtWalls();
    save({ room, walls: thick, moreRooms: undefined, openings: openings.kept, clean: true, sheet: planInPlace(plan, sheetOf(plan)) });
    await leave();
  };
  const removeCorner = () => {
    if (corner === null || (closed && room.length <= 3)) return;
    setRoom(room.filter((_, k) => k !== corner));
    setCorner(null);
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

  // ── Going from one to the next ──────────────────────────────────────────
  /** The tool it was opened for, until another is picked: done with that one, it goes back to the sheet. */
  const cameFor = useRef<PlanTool | null>(start);
  const choose = (to: PlanTool, keep = true) => {
    if (to === tool) return;
    cameFor.current = null;
    if (tool === "crop" && keep) keepCrop();
    openings.letGo();
    setCorner(null);
    setPicked([]);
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
      if (corner !== null) return setCorner(null), true;
      if (marking === "room" && byHand) return room.length ? setRoom(room.slice(0, -1)) : setByHand(false), true;
      return false;
    }
    return picked.length > 0 && (setPicked(picked.slice(0, -1)), true);
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as Element).closest?.("input, select, [role='dialog']")) return;
      const key = e.key.toLowerCase();
      if (key === "escape") {
        // It takes back the last thing only; then the tool; then the sheet is as it was. A crop is called off at once, back to where it was begun.
        if (letGo()) return e.preventDefault();
        if (tool === "crop") {
          e.preventDefault();
          if (cameFor.current === "crop") return void leave(false);
          setCrop(null);
          return choose("select", false);
        }
        if (tool !== "select") choose("select");
        else if (choosing && plan.room.length && !rooms) setChoosing(false);
        else void leave();
      } else if (key === "delete" || key === "backspace") {
        if (tool === "trace" && marking === "room") corner !== null ? removeCorner() : byHand && setRoom(room.slice(0, -1));
        else if (tool === "trace") openings.remove();
      } else if (key === "enter" && !(e.target as Element).closest?.("button")) {
        if (picked.length) void useRooms();
        else if (tool === "crop") choose("select");
        else if (tool === "trace" && closed) void finishTrace();
      } else if (e.metaKey || e.ctrlKey || e.altKey) return;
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
    const onDown = (e: Event) => e.target === desk && void away.current();
    desk?.addEventListener("pointerdown", onDown);
    return () => desk?.removeEventListener("pointerdown", onDown);
  }, [opened]);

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
  const step: StageStep = tool === "select" ? "lines" : tool === "trace" ? (marking === "room" ? "room" : "openings") : tool;
  const above =
    picked.length && offers
      ? { over: picked.flatMap((i) => offers.rooms[i]!), children: <Go busy={busy} onClick={() => void useRooms()}>Done</Go> }
      : tool === "trace" && closed && !looking
        ? { over: room, children: <Go busy={busy} onClick={() => void finishTrace()}>Done</Go> }
        : tool === "crop" && crop
          ? { over: [{ x: crop.x, y: crop.y }, { x: crop.x + crop.width, y: crop.y + crop.height }], children: <Go onClick={() => choose("select")}>Done</Go> }
          : undefined;
  /** Beside the sheet there are gaps and walls to pick too. */
  const marked = marking === "room" ? marking : onWalls ? null : openings.kind;
  const toolbar = (
    <>
      <div className="tool-grid">
        {TOOLS.map((t) => (
          <button key={t.id} type="button" className={`icon-btn${tool === t.id ? " on" : ""}`} aria-pressed={tool === t.id} title={t.title} aria-label={t.label} onClick={() => choose(t.id)}>
            <Icon name={t.icon} size="lg" />
          </button>
        ))}
      </div>
      <span className="sep" />
      {tool === "trace" && (
        <>
          <div className="tool-grid" role="group" aria-label="What to trace">
            {MARKS.map((m) => (
              <button key={m.id} type="button" className={`icon-btn${marked === m.id ? " on" : ""}`} aria-pressed={marked === m.id} disabled={m.id !== "room" && !closed} title={m.id !== "room" && !closed ? `${m.label}: outline the room first` : m.title} aria-label={m.label} onClick={() => mark(m.id)}>
                <Icon name={m.icon} size="lg" />
              </button>
            ))}
          </div>
          <span className="sep" />
        </>
      )}
      {tool === "select" && lines.lines && (
        <>
          <button type="button" className="icon-btn" title="Undo (⌘Z)" aria-label="Undo" disabled={!lines.undo} onClick={lines.undo}>
            <Icon name="undo" size="lg" />
          </button>
          <span className="sep" />
        </>
      )}
    </>
  );

  // ── Beside the sheet ────────────────────────────────────────────────────
  const hint =
    tool === "crop"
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
          ? looking
            ? "Finding the walls…"
            : marking !== "room"
              ? null
              : byHand
                ? `${notFound ? "Rigg couldn't find walls all the way round. " : ""}Click each corner of the room, then the first one again.`
                : closed
                  ? `${doors && openings.placed.length ? `Rigg marked ${doors === 1 ? "a door" : `${doors} doors`}. Click ${doors === 1 ? "it" : "one"} to change or remove it. ` : ""}Drag a corner to move it, or click a wall to add one. Click Window or Door in the toolbar to mark ${doors ? "more" : "those"}, or Done when it looks right.`
                  : "Click inside the room, and Rigg outlines its walls."
          : !lines.lines
            ? plan.picture
              ? "This page is a scan. Crop it to the room, then use Trace to draw the room afresh."
              : null
            : lines.picked.size
              ? `${lines.picked.size.toLocaleString()} picked.`
              : choosing && offered === null
                ? "Looking for rooms on this page…"
                : offers
                  ? picked.length
                    ? `${picked.length === 1 ? "1 room" : `${picked.length} rooms`} added. Click the plus in another to add it too, or Done.`
                    : "Click the plus in the room this sheet is for, or in several to show them together."
                  : choosing
                    ? "Rigg found no rooms by itself on this page. Crop it to the room, then use Trace."
                    : `Click a line or drag a box over some, then press Delete. ${ALT}-click picks everything drawn the same way.`;
  const settings = (
    <div className="fp-settings" role="group" aria-labelledby="fp-title">
      <div className="panel-head">
        <span id="fp-title" className="grow ellipsis">
          {noun[0]!.toUpperCase() + noun.slice(1)}
        </span>
        <button type="button" className="icon-btn" onClick={() => void leave()} disabled={busy} title="Close (Esc)" aria-label="Close">
          <Icon name="close" size="sm" />
        </button>
      </div>
      <div className="section fp-now">
        <p>{roomName}</p>
        <div className="fp-ask" aria-live="polite">
          {hint && <p>{hint}</p>}
          {tool === "select" && lines.picked.size > 0 && (
            <>
              <button type="button" className="btn" title="Delete (⌫)" onClick={lines.removePicked}>
                <Icon name="trash" size="sm" /> Delete
              </button>
              <button type="button" className="btn" title="Pick everything drawn the same way: all words, or all lines of this kind" onClick={lines.similar}>
                Select similar
              </button>
            </>
          )}
          {tool === "select" && !lines.picked.size && lines.gone.size > 0 && (
            <button type="button" className="btn" title="Bring back everything that was deleted" onClick={lines.showAll}>
              Show everything
            </button>
          )}
          {tool === "select" && !choosing && lines.lines && (
            <button type="button" className="btn" title="Show the rooms on this page to pick from" onClick={() => setChoosing(true)}>
              Pick another room
            </button>
          )}
          {tool === "crop" && all && (
            <button type="button" className="btn" onClick={() => setCrop(all)}>
              Whole page
            </button>
          )}
          {tool === "trace" && marking === "room" && !looking && (
            <>
              {corner !== null && (
                <button type="button" className="btn" disabled={closed && room.length <= 3} title="Remove this corner (⌫)" onClick={removeCorner}>
                  <Icon name="trash" size="sm" /> Remove corner
                </button>
              )}
              <button type="button" className="btn" onClick={() => (setNotFound(false), setByHand(!byHand), byHand || (newOutline(), putRoom([]), setWalls([])))}>
                {byHand ? "Find the walls" : "Click the corners instead"}
              </button>
            </>
          )}
          {tool === "trace" && marking !== "room" && <OpeningTools openings={openings} walls={planWalls} onWalls={(on) => (openings.letGo(), setOnWalls(on), setWall(null))} onAll={() => wall !== null && setWalls(room.map(() => wallThick({ walls: planWalls.all, mmPerUnit: mm }, wall)))} unit={unit} unscaled={plan.unscaled} />}
        </div>
        {tool === "select" && !choosing && plan.room.length >= 3 && <RoomSpace plan={plan} unit={unit} onChange={save} />}
        {plan.unscaled ? (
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
        <div className="btn-row">
          {tool === "select" && !offers && (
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
      </div>
      {tool === "select" && <PlanLayers lines={lines} />}
    </div>
  );

  return (
    <>
      {page && all ? (
        <div className="fp-work">
          <Stage
            gone={[]}
            lines={lines}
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
            byHand={byHand}
            looking={looking}
            corner={corner}
            onCorner={setCorner}
            onCrop={setCrop}
            onEnds={measure}
            onRoom={setRoom}
            onClosed={() => (setByHand(false), setNotFound(false))}
            onInside={(p) => void pickRoom(p)}
            unscaled={plan.unscaled}
            marks={closed ? { mmPerUnit: mm, pick: (o) => (mark(o.kind), openings.pick(o)) } : undefined}
            kept={shown}
            placed={placed}
            offers={offers}
            above={above}
            toolbar={toolbar}
          >
            {planWalls.picked !== null ? (
              <LengthField key={planWalls.picked} focus mm={wallThick({ walls: planWalls.all, mmPerUnit: mm }, planWalls.picked) * mm} unit={unit} label="How thick this wall is" title="You can type the unit too: 150 mm, 6 in" onSet={(t) => setWalls(planWalls.all.map((w, i) => (i === planWalls.picked ? t / mm : w)))} />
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
        <div className="fp-wait">{!error && <Waiting>Reading the page</Waiting>}</div>
      )}
      {panel && createPortal(settings, panel)}
    </>
  );
}

const Go = ({ busy, onClick, children }: { busy?: boolean; onClick: () => void; children: ReactNode }) => (
  <button type="button" className="btn primary" disabled={busy} title="Enter" onClick={onClick}>
    {children}
  </button>
);
