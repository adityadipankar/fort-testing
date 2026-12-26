import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { carryDims, formatLength, keepWalls, LENGTH_UNITS, lengthFieldValue, movedFills, parseLength, tiltOf, typedUnit, type FloorPlan, type LengthUnit, type PlanOpening, type Point } from "@signal/core";
import { Icon } from "../ui/Icon";
import { Select } from "../ui/Select";
import { createPortal } from "react-dom";
import { cropAround, type Crop } from "./crop";
import { findRoom, linesPage, measureWalls, openPlanFile, openStoredPlan, MAX_SVG_BYTES, turnedPicture, uploadPackagePlan, type PageFile, type PlanFile, type PlanPage } from "./planFile";
import { inUnit, lastLengthUnit, rememberLengthUnit } from "./lengthUnit";
import { PlanLayers } from "./PlanLayers";
import { LengthField, OpeningTools, type PlanWalls } from "./OpeningTools";
import { PlanLooks } from "./PlanLooks";
import { wallThick } from "@signal/report";
import { IS_MAC } from "../editor/shortcuts";
import { extrasOf, goneFrom, offLike, keptPart, readPlanShapes, thinFor, writePlanShapes, type PlanShapes } from "./planShapes";
import { pointTurner, toLevel, turnPlanShapes } from "./planTurn";
import { carriedOver, findOldPlan, movedByPoints, movedWalls, type Moved } from "./planReplace";
import { usePlanLines } from "./usePlanLines";
import { useOpenings } from "./useOpenings";
import { distance, Pages, Stage, Waiting } from "./PlanStage";

export type PlanStep = "lines" | "crop" | "scale" | "room" | "openings" | "look";
type Step = "page" | PlanStep;
const STEPS: { id: PlanStep; label: string }[] = [
  { id: "lines", label: "Clean up" },
  { id: "crop", label: "Crop" },
  { id: "scale", label: "Scale" },
  { id: "room", label: "Room" },
  { id: "openings", label: "Walls, doors, windows" },
  { id: "look", label: "Look" },
];

const ALT = IS_MAC ? "⌥" : "Alt";

/** A drawing with the architect's own layers and lines, never traced. */
export const isCad = (name: string) => /\.(dwg|dxf)$/i.test(name);

/** Fine enough to see how a drawing is turned. */
const TILT_PX = 700;

const NO_OPENINGS: PlanOpening[] = [];

/** The plan a new file replaces, and where it is stored. */
export interface OldPlan {
  plan: FloorPlan;
  link: string;
  full?: string;
}

/** What the window starts from: a file just picked, or the plan already in the package. */
export type PlanSource = { file: File; /** The plan it takes the place of. */ old?: OldPlan } | { plan: FloorPlan; link: string; /** The whole page, when parts of it were deleted. */ full?: string };

/**
 * Adding a room's floor plan (Aditya, 2026-12-24), one step at a time: which
 * page, what part of it, how long something on it is, and which room. All of it
 * happens on the room's own sheet, with what to do next in the settings beside
 * it. Nothing reaches the package before "Add to package".
 */
export function FloorPlanSteps({
  packageId,
  roomName,
  unit,
  source,
  start = "crop",
  replacing,
  noun = "floor plan",
  panel,
  onClose,
  onDone,
}: {
  packageId: string;
  roomName: string;
  unit: LengthUnit;
  source: PlanSource;
  /** Where to begin with a plan already in the package. */
  start?: PlanStep;
  /** The room has a floor plan and this file takes its place. */
  replacing?: boolean;
  /** What the sheet is called: a ceiling plan can have a page of its own too. */
  noun?: "floor plan" | "ceiling plan" | "drawing";
  /** Where what to do next goes: the settings beside the sheet. */
  panel: HTMLElement | null;
  onClose: () => void;
  /** `blob`: what was stored, to show before there is a link to it. */
  onDone: (plan: FloorPlan, blob?: Blob) => void;
}) {
  const stored = "plan" in source ? source.plan : null;
  const [file, setFile] = useState<PlanFile | null>(null);
  const [page, setPage] = useState<PlanPage | null>(null);
  const [pageNo, setPageNo] = useState<number | null>(stored?.page ?? null);
  const [step, setStep] = useState<Step>(stored ? start : "page");
  const [error, setError] = useState("");
  const [crop, setCrop] = useState<Crop | null>(stored?.crop ?? null);
  /** The corners of a crop of another shape, whether that is what they are after, and whether they are still clicking them. */
  const [shape, setShape] = useState<Point[]>(stored?.cropShape ?? []);
  const [shaping, setShaping] = useState(!!stored?.cropShape);
  const [shapeOpen, setShapeOpen] = useState(!stored?.cropShape);
  /** Someone chose the crop, so it stays as it is. */
  const [cropped, setCropped] = useState(false);
  // Both ends of something whose length is known, and that length.
  const [pickedUnit, setPickedUnit] = useState<LengthUnit>(() => lastLengthUnit() ?? unit);
  const [ends, setEnds] = useState<Point[]>(stored?.measure ?? []);
  const storedMm = stored?.measure ? distance(stored.measure) * stored.mmPerUnit : 0;
  const [length, setLength] = useState(() => (storedMm ? lengthFieldValue(storedMm, pickedUnit) : ""));
  /** Until the ends or the length are touched, the scale stays exactly as it was, whatever the length was rounded to. */
  const [measured, setMeasured] = useState(false);
  const [base, setBase] = useState<number | null>(null);
  const [room, putRoom] = useState<Point[]>(stored?.room ?? []);
  /** How thick each wall is, in the page's units: null when the drawing doesn't tell, undefined until it is looked at. */
  const [walls, setWalls] = useState<(number | null | undefined)[]>(stored?.walls ?? []);
  const setRoom = (now: Point[]) => {
    putRoom(now);
    setWalls(keepWalls(room, now, walls));
    // A wall they put somewhere else is where they want it.
    if (gone.length) setGone(keepWalls(room, now, gone));
  };
  /** Whether a click picks a wall to correct, and the one picked. */
  const [onWalls, setOnWalls] = useState(false);
  const [wall, setWall] = useState<number | null>(null);
  /** The corner picked to be removed. */
  const [corner, setCorner] = useState<number | null>(null);
  /** Clicking the corners by hand, rather than once inside the room. */
  const [byHand, setByHand] = useState(false);
  const [looking, setLooking] = useState(false);
  const [notFound, setNotFound] = useState(false);
  const [busy, setBusy] = useState(false);
  /** How long a unit of the page is by the file's own word, and anything else it says. */
  const [says, setSays] = useState<Pick<PlanPage, "mmPerUnit" | "note">>({});
  const making = useRef<ReturnType<PlanPage["file"]> | null>(null);

  // ── The page's own lines ────────────────────────────────────────────────
  /** The page as it was before anything was deleted, and whether what is kept differs from what is stored. */
  const whole = useRef<ReturnType<PlanPage["file"]> | null>(null);
  const [edited, setEdited] = useState(false);
  /** What was deleted from a stored plan is at hand too, not only what was kept. */
  const [hasWhole, setHasWhole] = useState(false);
  /** The page is a scan, or is to be treated as one: Rigg traces the room. An architect's own lines are kept as they are. */
  const [scan, setScan] = useState(false);
  const [canSwitch, setCanSwitch] = useState(false);
  const latest = useRef("");
  /** The page as it is shown now, for what runs between two renders. */
  const shownPage = useRef<PlanPage | null>(null);
  const showLines = useCallback(async (svg: string, width: number, height: number) => {
    latest.current = svg;
    const p = await linesPage(svg, width, height);
    // Only the newest: a big page takes a moment to draw.
    if (!live.current || latest.current !== svg) return;
    making.current = p.file();
    shownPage.current = p;
    setPage(p);
  }, []);
  const lines = usePlanLines(step === "lines", (svg) => {
    setEdited(true);
    if (lines.lines) void showLines(svg, lines.lines.width, page?.height ?? lines.lines.height);
  });
  const { start: startLines } = lines;
  /** The crop follows what is left of the page until someone sets it. */
  const fitted = useRef<Crop | null>(null);
  const fitCrop = () => {
    const part = lines.lines && crop && fitted.current && JSON.stringify(crop) === JSON.stringify(fitted.current) && (lines.gone.size ? keptPart(lines.lines, lines.gone) : { x: 0, y: 0, width: page!.width, height: page!.height });
    if (part) setCrop((fitted.current = part));
  };
  /** A CAD drawing's lines get thinner the less of it is shown, or a room's would be as thick as a building's. */
  const thinned = useRef("");
  const thin = () => {
    const [l, key] = [lines.lines, JSON.stringify(crop)];
    if (!l || !crop || thinned.current === key) return;
    const svg = writePlanShapes(l, lines.gone);
    const next = thinFor(svg, crop, l);
    thinned.current = key;
    if (next !== svg) void showLines(next, l.width, page?.height ?? l.height);
  };
  // ── Straighten ──────────────────────────────────────────────────────────
  /** The page before it was first turned, and by how much it is by now: turned from there each time, it stays sharp. */
  const before = useRef<{ lines: PlanShapes | null; blob: Blob | null; width: number; height: number; deg: number } | null>(null);
  /** The ends of a wall that should be level or upright, while they are being clicked. */
  const [level, setLevel] = useState<Point[] | null>(null);
  /** How far the drawing seems to be off. */
  const [tilt, setTilt] = useState<number | null>(null);
  const placed = useRef(stored?.placed);
  const dims = useRef(stored?.dims);
  const fills = useRef(stored?.fills);
  const cropNow = useRef(crop);
  cropNow.current = crop;
  const straighten = async (by: number) => {
    setLevel(null);
    setTilt(null);
    if (!page || !crop || busy || Math.abs(by) < 0.01) return;
    setBusy(true);
    setError("");
    try {
      const was = (before.current ??= { lines: lines.lines, blob: lines.lines ? null : await (await fetch(page.url)).blob(), width: page.width, height: page.height, deg: 0 });
      const deg = was.deg + by;
      const turned = was.lines && turnPlanShapes(was.lines, deg);
      const next = turned ? await linesPage(writePlanShapes(turned, lines.gone), turned.width, turned.height) : await turnedPicture(was.blob!, was, deg);
      if (!live.current) return;
      was.deg = deg;
      latest.current = "";
      thinned.current = "";
      making.current = next.file();
      if (turned) {
        lines.swap(turned);
        whole.current = Promise.resolve({ blob: new Blob([writePlanShapes(turned, new Set())], { type: "image/svg+xml" }), picture: false });
      }
      setPage(next);
      setEdited(true);
      const to = pointTurner(by, page, next);
      if (crop.width >= page.width && crop.height >= page.height) setCrop((fitted.current = { x: 0, y: 0, width: next.width, height: next.height }));
      else if (cut) cropTo(shape.map(to), false, next);
      else {
        // What is straight now takes less room than it did, so the same frame, a little wider, still has all of it.
        const mid = to({ x: crop.x + crop.width / 2, y: crop.y + crop.height / 2 });
        const [w, h] = [crop.width, crop.height].map((v) => v / Math.cos((by * Math.PI) / 180) / 2) as [number, number];
        const [x, y] = [Math.max(0, mid.x - w), Math.max(0, mid.y - h)];
        setCrop({ x, y, width: Math.min(next.width, mid.x + w) - x, height: Math.min(next.height, mid.y + h) - y });
      }
      if (!cut) setShape(shape.map(to));
      putRoom(room.map(to));
      setEnds(ends.map(to));
      openings.turn(to);
      placed.current = placed.current?.map((p) => ({ ...p, ...to(p), angle: ((((p.angle + by) % 360) + 540) % 360) - 180 }));
      dims.current = carryDims(dims.current, to, by);
      fills.current = movedFills(fills.current, to);
    } catch {
      if (live.current) setError("Couldn't straighten this drawing. Try again.");
    } finally {
      if (live.current) setBusy(false);
    }
  };
  useEffect(() => {
    if (step !== "crop" || !page || before.current) return;
    let on = true;
    // A sheet's own frame is straight whichever way the building stands, so with a crop only that counts.
    const part = cropNow.current ?? { x: 0, y: 0, width: page.width, height: page.height };
    const k = TILT_PX / Math.max(part.width, part.height);
    void page.picture(part, part.width * k, part.height * k).then((p) => on && setTilt(p && tiltOf(p)), () => undefined);
    return () => void (on = false);
  }, [step, page]);

  // ── Open ────────────────────────────────────────────────────────────────
  const live = useRef(true);
  /** The plan this file replaces, opened, with its lines and what they were before some were hidden. */
  const oldPlan = useRef<Promise<{ plan: FloorPlan; page: PlanPage; kept: PlanShapes | null; whole: PlanShapes | null } | null>>(Promise.resolve(null));
  /** Whether the old plan was found in this file. "looking" while Rigg looks, "lost" when it needs a hand, "fresh" when they would rather start again. */
  const [carried, setCarried] = useState<"looking" | "lost" | "yes" | "fresh" | null>(null);
  /** The room's walls that the new drawing doesn't show where they were. */
  const [gone, setGone] = useState<(boolean | undefined)[]>([]);
  /** Two points on the old drawing, then the same two on the new one. */
  const [match, setMatch] = useState<{ page: PlanPage; plan: FloorPlan; old: Point[]; now: Point[] } | null>(null);
  /** Put everything of the old plan where it is on the new drawing. */
  const carry = async (moved: Moved) => {
    const was = await oldPlan.current;
    const on = shownPage.current;
    if (!was || !on || !live.current) return;
    const mm = saysMm.current ?? was.plan.mmPerUnit / moved.scale;
    const c = carriedOver(was.plan, moved, on, mm);
    setCrop(c.crop);
    setCropped(true);
    setShape(c.cropShape ?? []);
    setShaping(!!c.cropShape);
    setShapeOpen(!c.cropShape);
    putRoom(c.room);
    setByHand(false);
    openings.put(c.openings ?? []);
    placed.current = c.placed;
    dims.current = c.dims;
    fills.current = c.fills;
    sheet.current = c.sheet;
    angle.current = c.angle;
    setClean(!!was.plan.clean && !isCad(file?.name ?? ""));
    setEnds(c.measure ?? []);
    setMeasured(false);
    setBase(saysMm.current ? null : mm);
    setLength(c.measure ? lengthFieldValue(distance(c.measure) * mm, pickedUnit) : "");
    const lost = c.room.length >= 3 ? await movedWalls(was.plan, was.page, on, c.room, mm).catch(() => []) : [];
    if (!live.current) return;
    setGone(lost);
    setWalls((c.walls ?? []).map((t, i) => (lost[i] ? undefined : t)));
    setCarried("yes");
    setStep(c.room.length ? "room" : "crop");
  };
  const startFresh = () => {
    if (!page) return;
    setCarried("fresh");
    setMatch(null);
    setGone([]);
    setCrop((fitted.current = { x: 0, y: 0, width: page.width, height: page.height }));
    setCropped(false);
    setShape([]);
    setShaping(false);
    setShapeOpen(true);
    putRoom([]);
    setWalls([]);
    openings.put([]);
    placed.current = undefined;
    dims.current = undefined;
    fills.current = undefined;
    sheet.current = undefined;
    angle.current = undefined;
    setEnds([]);
    setBase(null);
    setMeasured(false);
    setLength("");
    setStep(lines.lines ? "lines" : "crop");
  };
  const matchPoints = (p: Point[]) => {
    if (!match) return;
    if (match.old.length < 2) return setMatch({ ...match, old: p });
    if (p.length < 2) return setMatch({ ...match, now: p });
    const moved = movedByPoints(match.old, p, saysMm.current ? match.plan.mmPerUnit / saysMm.current : undefined);
    setMatch(null);
    if (moved) void carry(moved);
  };
  const startMatching = () => void oldPlan.current.then((was) => was && live.current && setMatch({ page: was.page, plan: was.plan, old: [], now: [] }));
  // Lined up, it comes past the crop step, which is where lines get as thin as the crop asks for.
  useEffect(() => {
    if (carried === "yes") thin();
  }, [carried]);
  const saysMm = useRef<number | undefined>(undefined);
  const sheet = useRef<FloorPlan["sheet"]>(undefined);
  const angle = useRef<number | undefined>(undefined);
  /** Start on a page from its own lines, or from the picture of it. */
  const readPage = useCallback(async (p: PlanPage, kept: PageFile | null, asLines: boolean) => {
    const blob = !kept || !asLines ? null : kept.picture ? kept.lines : kept.blob;
    const svg = await blob?.text();
    const all = svg ? readPlanShapes(svg) : null;
    if (!live.current) return;
    whole.current = kept && Promise.resolve(blob ? { blob, picture: false } : kept);
    making.current = whole.current;
    before.current = null;
    thinned.current = "";
    const was = await oldPlan.current;
    if (!live.current) return;
    const off = all && (was?.whole && was.kept ? offLike(all, was.whole, was.kept) : extrasOf(all));
    startLines(all, off ?? undefined);
    setEdited(!!off?.size);
    if (all) await showLines(off!.size ? writePlanShapes(all, off!) : svg!, p.width, p.height);
    else (latest.current = ""), (shownPage.current = p), setPage(p);
    if (live.current) setStep(all ? "lines" : "crop");
  }, [startLines, showLines]);
  const opened = useRef<{ page: PlanPage; kept: PageFile | null } | null>(null);
  const treatAsScan = (on: boolean) => {
    const was = opened.current;
    setScan(on);
    // It is read from the file again, as it lies there.
    if (was?.kept?.picture && page && before.current) (setCrop((fitted.current = { x: 0, y: 0, width: was.page.width, height: was.page.height })), setCropped(false), setShape([]), setShapeOpen(true), putRoom([]), setWalls([]), setEnds([]), setLength(""), setMeasured(false));
    // Only a page that came as a picture changes; lines are traced as they are.
    if (was?.kept?.picture) void readPage(was.page, was.kept, !on);
  };
  const carryNow = useRef(carry);
  carryNow.current = carry;
  const openPage = useCallback(async (f: PlanFile, no: number) => {
    setPageNo(no);
    setPage(null);
    setStep("crop");
    startLines(null);
    setEdited(false);
    try {
      const p = await f.open(no);
      if (!live.current) return;
      saysMm.current = p.mmPerUnit;
      setSays({ mmPerUnit: p.mmPerUnit, note: p.note });
      const reading = (making.current = p.file());
      const kept = await reading.catch(() => null);
      if (!live.current || making.current !== reading) return;
      opened.current = { page: p, kept };
      const isScan = kept?.picture ?? true;
      setScan(isScan);
      setCanSwitch(f.isPdf && !!kept && (!kept.picture || !!kept.lines));
      await readPage(p, kept, !isScan);
      if (!live.current) return;
      fitted.current = { x: 0, y: 0, width: p.width, height: p.height };
      setCrop({ x: 0, y: 0, width: p.width, height: p.height });
      setCropped(false);
      setEnds([]);
      setLength("");
      setMeasured(false);
      setBase(null);
      setShape([]);
      putRoom([]);
      setWalls([]);
      setGone([]);
      const [was, on] = [await oldPlan.current, shownPage.current];
      if (!live.current || !was || !on) return;
      setCarried("looking");
      const moved = await findOldPlan(was.plan, was.page, on, p.mmPerUnit).catch(() => null);
      if (!live.current || shownPage.current !== on) return;
      if (moved) await carryNow.current(moved);
      else setCarried("lost");
    } catch (e) {
      if (live.current) setError(e instanceof Error ? e.message : "Couldn't read that page.");
    }
  }, [startLines, readPage]);
  useEffect(() => {
    live.current = true;
    let open: PlanFile | undefined;
    const fail = (e: unknown) => live.current && setError(e instanceof Error ? e.message : "That file couldn't be opened.");
    if ("plan" in source)
      openStoredPlan(source.plan, source.link).then(async (p) => {
        if (!live.current) return;
        setPage(p);
        const kept = p.svg ? readPlanShapes(p.svg) : null;
        if (!kept) return;
        startLines(kept);
        if (!source.full) return;
        // With what was deleted at hand, its layers can be switched on again.
        const all = await fetch(source.full).then(async (r) => (r.ok ? readPlanShapes(await r.text()) : null)).catch(() => null);
        const gone = all && goneFrom(all, kept);
        if (!live.current || !gone || before.current) return;
        startLines(all, gone);
        setHasWhole(true);
      }, fail);
    else {
      const { old } = source;
      if (old)
        oldPlan.current = openStoredPlan(old.plan, old.link).then(
          async (page) => ({
            plan: old.plan,
            page,
            kept: page.svg ? readPlanShapes(page.svg) : null,
            whole: old.full ? await fetch(old.full).then(async (r) => (r.ok ? readPlanShapes(await r.text()) : null)).catch(() => null) : null,
          }),
          () => null,
        );
      openPlanFile(source.file).then((f) => {
        open = f;
        if (!live.current) return f.close();
        setFile(f);
        // One page, or a picture, needs no choosing.
        if (f.pages.length === 1) void openPage(f, 1);
      }, fail);
    }
    return () => {
      live.current = false;
      open?.close();
    };
  }, [source, openPage, startLines]);

  // ── Scale and room ──────────────────────────────────────────────────────
  const span = ends.length === 2 ? distance(ends) : 0;
  // A unit typed with the number wins over the menu, and the menu follows it.
  const typed = typedUnit(length);
  const lengthUnit = typed ?? pickedUnit;
  const lengthMm = parseLength(length, lengthUnit) ?? 0;
  const pickUnit = (u: LengthUnit) => {
    setPickedUnit(u);
    rememberLengthUnit(u);
    if (span && known && !measured) return setLength(lengthFieldValue(span * known, u));
    setLength(inUnit(length, lengthUnit, u));
  };
  /** The scale before the line at hand: what the file says, or what an earlier line set. */
  const known = base ?? stored?.mmPerUnit ?? says.mmPerUnit ?? null;
  const mmPerUnit = measured && span > 0 && lengthMm > 0 ? lengthMm / span : known;
  /** A line to measure. With a scale, it says how long it is, to be checked; a length typed over that is the new scale. */
  const measure = (p: Point[]) => {
    if (p.length === 1) lineBefore.current = ends;
    const dragged = ends.length === 2 && p.length === 2;
    setEnds(p);
    // A length they typed belongs to this line, wherever its ends are pulled.
    if (dragged && measured) return;
    if (ends.length === 2 && !dragged && mmPerUnit) setBase(mmPerUnit);
    const now = ends.length === 2 && !dragged ? mmPerUnit : known;
    setMeasured(!now && p.length === 2);
    setLength(now && p.length === 2 ? lengthFieldValue(distance(p) * now, lengthUnit) : "");
  };
  /** The line that was there when its first end was clicked anew, to go back to. Null when no end was. */
  const lineBefore = useRef<Point[] | null>(null);
  /** Take back the end clicked last. Whether there was one. */
  const undoEnd = () => {
    if (!lineBefore.current || !ends.length) return false;
    const was = ends.length === 2 ? ends.slice(0, 1) : lineBefore.current;
    if (ends.length === 1) lineBefore.current = null;
    setEnds(was);
    setMeasured(false);
    setLength(was.length === 2 && known ? lengthFieldValue(distance(was) * known, lengthUnit) : "");
    return true;
  };
  const keepScale = () => known && (setMeasured(false), setLength(lengthFieldValue(span * known, lengthUnit)));
  const pickRoom = async (at: Point) => {
    if (!page || !crop || !mmPerUnit || looking) return;
    setLooking(true);
    setNotFound(false);
    const found = await findRoom(page, crop, mmPerUnit, at).catch(() => null);
    if (!live.current) return;
    setLooking(false);
    if (found) (putRoom(found), setWalls([]), setGone([]));
    else (setNotFound(true), setByHand(true));
  };
  const cut = shaping && !shapeOpen && shape.length >= 3 ? shape : undefined;
  /** The frame goes around the shape. */
  const cropTo = (points: Point[], open: boolean, on = page) => {
    setShape(points);
    if (open || !on || points.length < 3) return;
    const [xs, ys] = [points.map((p) => p.x), points.map((p) => p.y)];
    const [x, y] = [Math.max(0, Math.min(...xs)), Math.max(0, Math.min(...ys))];
    const [width, height] = [Math.min(on.width, Math.max(...xs)) - x, Math.min(on.height, Math.max(...ys)) - y];
    // Three corners in a line keep nothing.
    if (width > 0 && height > 0) (setCrop({ x, y, width, height }), setCropped(true));
  };
  const anyShape = (on: boolean) => {
    setShaping(on);
    setCorner(null);
    if (on && shape.length >= 3 && !shapeOpen) cropTo(shape, false);
    else if (on) (setShape([]), setShapeOpen(true));
  };
  const drawByHand = () => {
    setRoom([]);
    setNotFound(false);
    setByHand(true);
  };
  const closed = room.length >= 3 && !byHand;
  /** The room drawn afresh, rather than the architect's drawing. */
  const [clean, setClean] = useState(!!stored?.clean);
  const openings = useOpenings({ active: step === "openings", page, crop, mmPerUnit, room, stored: stored?.openings ?? NO_OPENINGS });
  const removeCorner = (i: number) => {
    if (step === "crop") {
      if (cut && shape.length <= 3) return;
      cropTo(shape.filter((_, k) => k !== i), shapeOpen);
      return setCorner(null);
    }
    // An outline with two corners is no outline.
    if (closed && room.length <= 3) return;
    setRoom(room.filter((_, k) => k !== i));
    setCorner(null);
  };

  // ── The walls ───────────────────────────────────────────────────────────
  const looked = room.every((_, i) => walls[i] !== undefined);
  const lookAtWalls = async (): Promise<(number | null)[]> => {
    const found = looked || !page || !mmPerUnit ? [] : await measureWalls(page, mmPerUnit, room).catch(() => []);
    return room.map((_, i) => (walls[i] !== undefined ? walls[i] : found[i]) ?? null);
  };
  useEffect(() => {
    if ((step !== "openings" && step !== "look") || !closed || looked) return;
    let on = true;
    void lookAtWalls().then((all) => on && setWalls(all));
    return () => void (on = false);
  }, [step, closed, looked, room, page, mmPerUnit]);
  const planWalls: PlanWalls = { all: room.map((_, i) => walls[i] ?? null), on: onWalls, picked: onWalls ? wall : null, pick: setWall };

  // ── Done ────────────────────────────────────────────────────────────────
  const done = async () => {
    if (!page || !crop || !mmPerUnit || busy) return;
    setBusy(true);
    setError("");
    const shown = !stored && !cropped && closed ? cropAround(room, mmPerUnit, page) : crop;
    const thick = closed && traced ? await lookAtWalls() : undefined;
    const rest = { ...(placed.current ? { placed: placed.current } : {}), ...(dims.current ? { dims: dims.current } : {}), ...(fills.current ? { fills: fills.current } : {}), ...(carried === "yes" ? { sheet: sheet.current, angle: angle.current, fade: old?.fade, unlocked: old?.unlocked } : {}), width: page.width, height: page.height, crop: shown, cropShape: cut, mmPerUnit, ...(measured && ends.length === 2 ? { unscaled: undefined } : {}), room: room.length >= 3 ? room : [], walls: thick, openings: closed ? openings.kept : undefined, clean: (closed && clean) || undefined, ...(ends.length === 2 ? { measure: ends } : {}) };
    try {
      if (stored && !edited) return onDone({ ...stored, ...rest });
      const { blob, picture } = await (making.current ?? page.file());
      if (!picture && blob.size > MAX_SVG_BYTES) throw new Error("This drawing is too large to draw on a sheet. Go back to Clean up and switch off layers, or delete what the sheet doesn't need.");
      const cut = edited && lines.gone.size > 0;
      if (stored && before.current?.deg) {
        // Both the page and what was kept of it are new files.
        const [key, full] = await Promise.all([uploadPackagePlan(packageId, blob), cut ? whole.current!.then((w) => (w.blob.size > MAX_SVG_BYTES ? undefined : uploadPackagePlan(packageId, w.blob))) : undefined]);
        if (live.current) onDone({ ...stored, ...rest, key, full }, blob);
        return;
      }
      if (stored) {
        const from = stored.full ?? stored.key;
        // Everything brought back is the page as it was first stored.
        if (!cut && hasWhole) return onDone({ ...stored, ...rest, key: from, full: undefined }, blob);
        if (!cut) return onDone({ ...stored, ...rest });
        const key = await uploadPackagePlan(packageId, blob);
        if (live.current) onDone({ ...stored, ...rest, key, full: from }, blob);
        return;
      }
      const [key, full] = await Promise.all([uploadPackagePlan(packageId, blob), cut ? whole.current!.then((w) => (w.blob.size > MAX_SVG_BYTES ? undefined : uploadPackagePlan(packageId, w.blob))) : undefined]);
      if (!live.current) return;
      onDone({ key, ...(full ? { full } : {}), name: file!.name.slice(0, 300), ...(file!.isPdf ? { page: pageNo! } : {}), ...(picture ? { picture } : {}), ...rest }, blob);
    } catch (e) {
      // Read the page again next time, in case that was what failed.
      making.current = null;
      setBusy(false);
      setError(e instanceof Error ? e.message : `Couldn't add the ${noun}. Try again.`);
    }
  };

  const old = "file" in source ? source.old?.plan : undefined;
  const traced = stored ? !!(stored.picture || stored.clean || stored.openings?.length) || !isCad(stored.name) : scan;
  const extras = useMemo(() => !stored && !!lines.lines && extrasOf(lines.lines).size > 0, [stored, lines.lines]);
  const layered = !!lines.lines?.shapes.some((s) => s.layer !== undefined);
  const steps = STEPS.filter((s) => (s.id !== "lines" || lines.lines) && (traced || (s.id !== "openings" && s.id !== "look"))).map((s) => (s.id === "lines" && layered ? { ...s, label: "Layers" } : s));
  const at = steps.findIndex((s) => s.id === step);
  const back = at === 0 ? (file && file.pages.length > 1 ? () => setStep("page") : null) : at > 0 ? () => go(steps[at - 1]!.id) : null;
  const next = at === steps.length - 1 || (step === "room" && !closed) ? null : () => go(steps[at + 1]!.id);
  // Two ends picked again but no length yet: there is nothing to save until it is typed.
  const mayNext = !!page && (step === "lines" ? lines.gone.size < (lines.lines?.shapes.length ?? 0) : step === "crop" || (!!mmPerUnit && !(measured && ends.length > 0 && !(lengthMm > 0))));
  const go = (to: Step) => {
    setCorner(null);
    setLevel(null);
    setMatch(null);
    if (step === "lines") fitCrop();
    if (step === "crop") thin();
    openings.letGo();
    setWall(null);
    // Whoever marks the openings wants the plan they are drawn on.
    if (to === "look" && !stored && openings.placed.length) setClean(true);
    setStep(to);
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.key === "Delete" || e.key === "Backspace") && (step === "room" || step === "openings" || (step === "crop" && shaping)) && !(e.target as Element).closest?.("input, select")) {
        e.preventDefault();
        if (step === "openings") onWalls || openings.remove();
        else if (corner !== null) removeCorner(corner);
        else if (step === "crop") shapeOpen && setShape(shape.slice(0, -1));
        else if (byHand && room.length) setRoom(room.slice(0, -1));
        return;
      }
      if (e.key !== "Escape") return;
      e.preventDefault();
      // It takes back the last thing only (Aditya, 2026-12-24). Leaving altogether, and losing the steps, takes a press on Cancel.
      if (step === "openings" && wall !== null) return setWall(null);
      if (step === "openings" && openings.letGo()) return;
      if (level) return setLevel(level.length ? [] : null);
      if (match) return setMatch(match.now.length ? { ...match, now: match.now.slice(0, -1) } : match.old.length ? { ...match, old: match.old.slice(0, -1) } : null);
      if (step === "scale") undoEnd();
      else if (corner !== null) setCorner(null);
      else if (step === "room" && byHand && room.length) setRoom(room.slice(0, -1));
      else if (step === "crop" && shaping && shapeOpen && shape.length) setShape(shape.slice(0, -1));
      else if (step === "page" && !busy) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const action = stored ? "Save" : replacing ? `Replace ${noun}` : "Add to package";
  const settings = (
    <div className="fp-settings" role="group" aria-labelledby="fp-title">
      <div className="panel-head">
        {back && !stored && (
          <button type="button" className="icon-btn" title="Back" aria-label="Back" disabled={busy} onClick={back}>
            <Icon name="back" size="sm" />
          </button>
        )}
        <span id="fp-title" className="grow ellipsis">
          {stored ? "Edit" : replacing ? "Replace" : "Add"} {noun}
        </span>
        <button type="button" className="icon-btn" onClick={onClose} disabled={busy} title={step === "page" ? "Close (Esc)" : "Close"} aria-label="Close">
          <Icon name="close" size="sm" />
        </button>
      </div>
      <div className="section">
        <p>{roomName}</p>
        {step !== "page" && (
          <ol className="fp-steps">
            {steps.map((s, i) => (
              <li key={s.id} className={s.id === step ? "on" : ""} aria-current={s.id === step ? "step" : undefined}>
                {stored ? (
                  <button type="button" className="fp-step" disabled={busy || !mayNext || ((s.id === "look" || s.id === "openings") && !closed)} title={(s.id === "look" || s.id === "openings") && !closed ? "Outline the room first" : undefined} onClick={() => go(s.id)}>
                    {s.label}
                  </button>
                ) : (
                  <>
                    <span className="fp-step-no">{i < at ? <Icon name="check" size="xs" /> : i + 1}</span> {s.label}
                  </>
                )}
              </li>
            ))}
          </ol>
        )}
      </div>
      <div className="section fp-now">
        {canSwitch && at === 0 && page && (
          <>
            <p>{scan ? "Treated as a scan: Rigg traces the room once you've outlined it." : "This page has clean lines, so they stay as the architect drew them."}</p>
            <div className="seg" role="group" aria-label="This page is">
              <button type="button" className={scan ? "" : "on"} aria-pressed={!scan} onClick={() => scan && treatAsScan(false)}>
                Clean lines
              </button>
              <button type="button" className={scan ? "on" : ""} aria-pressed={scan} onClick={() => !scan && treatAsScan(true)}>
                Scan
              </button>
            </div>
          </>
        )}
        {file?.isPdf && !canSwitch && at === 0 && page && <p>This page is a scan, so Rigg traces the room once you've outlined it.</p>}
        {carried && step !== "page" && (
          <div className="fp-tilt" aria-live="polite">
            <p>
              {match
                ? match.old.length < 2
                  ? `This is the old plan. Click ${match.old.length ? "the second" : "the first of two"} ${match.old.length ? "point" : "points"} that ${match.old.length ? "is" : "are"} still in the new one, such as two far corners of the room.`
                  : `Now the new one: click the same ${match.now.length ? "second" : "first"} point.`
                : carried === "looking"
                  ? "Lining it up with the old plan…"
                  : carried === "lost"
                    ? "Rigg couldn't find the old plan in this file. Show it two points that are on both, and the crop, outline and devices come along."
                    : carried === "yes"
                      ? `Lined up with the old plan. Its crop, scale, outline and devices are kept.${gone.some(Boolean) ? ` ${gone.filter(Boolean).length === 1 ? "One wall isn't" : `${gone.filter(Boolean).length} walls aren't`} where the old plan had ${gone.filter(Boolean).length === 1 ? "it" : "them"}, marked on the drawing. Drag ${gone.filter(Boolean).length === 1 ? "its" : "their"} corners to where ${gone.filter(Boolean).length === 1 ? "it is" : "they are"} now.` : ""}`
                      : "Starting again, without the old crop and outline."}
            </p>
            {match ? (
              <button type="button" className="btn" onClick={() => setMatch(null)}>
                Stop
              </button>
            ) : (
              carried !== "looking" && (
                <div className="btn-row">
                  <button type="button" className="btn" disabled={busy} onClick={startMatching}>
                    Line up by two points
                  </button>
                  {carried === "yes" && (
                    <button type="button" className="btn" disabled={busy} title="Leave the old crop, outline and doors behind" onClick={startFresh}>
                      Start again
                    </button>
                  )}
                </div>
              )
            )}
          </div>
        )}
        <div className="fp-ask" aria-live="polite" style={match ? { display: "none" } : undefined}>
          {step === "page" && file && <p>Pick the page with this room on it.</p>}
          {step === "lines" && lines.lines && page && (
            <>
              <p>
                {lines.picked.size
                  ? `${lines.picked.size.toLocaleString()} picked.`
                  : `${extras ? "Furniture, text and dimensions start switched off. Switch on the layers this sheet needs. " : layered ? "Switch layers on or off. " : ""}To delete something, click it or drag a box over it, then press Delete. ${ALT}-click picks everything drawn the same way.`}
                {says.note && !lines.picked.size && <span className="muted"> {says.note}</span>}
              </p>
              {lines.picked.size > 0 && (
                <>
                  <button type="button" className="btn" title="Delete (⌫)" onClick={lines.removePicked}>
                    <Icon name="trash" size="sm" /> Delete
                  </button>
                  <button type="button" className="btn" title="Pick everything drawn the same way: all words, or all lines of this kind" onClick={lines.similar}>
                    Select similar
                  </button>
                  {lines.ungroup && (
                    <button type="button" className="btn" title="Pick its lines one by one (⇧⌘G). Double-click does it for a single line" onClick={lines.ungroup}>
                      Ungroup
                    </button>
                  )}
                  <button type="button" className="btn" title="Delete everything else" onClick={lines.keepPicked}>
                    Keep only this
                  </button>
                </>
              )}
              {lines.undo && (
                <button type="button" className="btn" title="Undo (⌘Z)" onClick={lines.undo}>
                  <Icon name="undo" size="sm" /> Undo
                </button>
              )}
              {!lines.picked.size && lines.gone.size > 0 && (
                <button type="button" className="btn" title="Bring back everything that was hidden" onClick={lines.showAll}>
                  Restore to original
                </button>
              )}
            </>
          )}
          {step === "crop" && level && (
            <>
              <p>{level.length ? "Now click further along the same wall. The drawing turns until it is straight." : "Click a point on a wall that should run straight across or straight up. A long wall works best."}</p>
              <button type="button" className="btn" onClick={() => setLevel(null)}>
                Leave it as it is
              </button>
            </>
          )}
          {step === "crop" && !level && page && crop && (
            <>
              {tilt && (
                <div className="fp-tilt">
                  <p>This drawing looks turned by {Math.abs(tilt)}°.</p>
                  <button type="button" className="btn" disabled={busy} onClick={() => void straighten(tilt)}>
                    Straighten it
                  </button>
                </div>
              )}
              <div className="seg" role="group" aria-label="Crop to">
                <button type="button" className={shaping ? "" : "on"} aria-pressed={!shaping} onClick={() => shaping && anyShape(false)}>
                  Rectangle
                </button>
                <button type="button" className={shaping ? "on" : ""} aria-pressed={shaping} onClick={() => !shaping && anyShape(true)}>
                  Any shape
                </button>
              </div>
              <p>
                {!shaping
                  ? "Drag the frame to what the sheet should show, or keep the whole page. You can change it later."
                  : shapeOpen
                    ? "Click around the part to keep, corner by corner, then the first corner again."
                    : "Drag a corner to move it. Press a side to add one, or pick one and press Delete to remove it."}
              </p>
              {shaping && !shapeOpen && (
                <button type="button" className="btn" onClick={() => (setShape([]), setShapeOpen(true), setCorner(null))}>
                  Start again
                </button>
              )}
              {(crop.width < page.width || crop.height < page.height) && (
                <button type="button" className="btn" onClick={() => (setCrop({ x: 0, y: 0, width: page.width, height: page.height }), setCropped(true), setShaping(false))}>
                  Whole page
                </button>
              )}
              {(lines.lines || traced) && (
                <button type="button" className="btn" disabled={busy} title="Turn the drawing until a wall you point out is straight" onClick={() => setLevel([])}>
                  Straighten by a wall
                </button>
              )}
            </>
          )}
          {step === "scale" && crop && (
            <>
              <p>
                {ends.length < 2
                  ? ends.length
                    ? "Now click its other end."
                    : known
                      ? `${!stored && says.mmPerUnit ? "This size comes from the drawing. " : ""}To check it, click both ends of something whose length you know, such as a door.`
                      : "Click one end of something whose length you know, such as a dimension line or a wall."
                  : measured
                    ? lengthMm > 0 && known
                      ? "The scale follows this length."
                      : "How long is it?"
                    : "That's how long it is at this scale. If it's wrong, type the right length and the scale follows."}
              </p>
              {known && measured && (
                <button type="button" className="btn" onClick={keepScale}>
                  Keep the scale as it was
                </button>
              )}
              {mmPerUnit && (
                <span className="muted">
                  This crop is {formatLength(crop.width * mmPerUnit, lengthMm > 0 ? lengthUnit : unit)} wide and {formatLength(crop.height * mmPerUnit, lengthMm > 0 ? lengthUnit : unit)} high.
                </span>
              )}
            </>
          )}
          {step === "openings" && <OpeningTools openings={openings} walls={planWalls} onWalls={(on) => (openings.letGo(), setOnWalls(on), setWall(null))} onAll={() => wall !== null && mmPerUnit && setWalls(room.map(() => wallThick({ walls: planWalls.all, mmPerUnit }, wall)))} unit={unit} />}
          {step === "look" && <p>Pick how the sheet shows the room. You can switch later, and the original is always kept. A trace is a close copy of the walls, windows and doors.</p>}
          {step === "room" && (
            <>
              <p>
                {looking
                  ? "Finding the walls…"
                  : byHand
                    ? `${notFound ? "Rigg couldn't find walls all the way round. " : ""}Click each corner of the room, then the first one again. Type a length to set a wall exactly.`
                    : closed
                      ? "Drag a corner to move it. Press a wall to add one, or pick one and press Delete to remove it. Click elsewhere to outline another room."
                      : "Click an empty part of the floor in this room, and Rigg outlines its walls."}
              </p>
              {!looking && corner !== null && (
                <button type="button" className="btn" disabled={closed && room.length <= 3} title={closed && room.length <= 3 ? "A room needs three corners" : "Remove this corner (⌫)"} onClick={() => removeCorner(corner)}>
                  <Icon name="trash" size="sm" /> Remove corner
                </button>
              )}
              {!looking && !byHand && (
                <button type="button" className="btn" onClick={drawByHand}>
                  Click the corners instead
                </button>
              )}
              {!looking && byHand && (
                <button type="button" className="btn" onClick={() => (setRoom([]), setByHand(false), setNotFound(false))}>
                  Find the walls
                </button>
              )}
            </>
          )}
        </div>
        {error && (
          <div className="auth-error" role="alert">
            <Icon name="alert" />
            <span>{error}</span>
          </div>
        )}
        <div className="btn-row">
            <button type="button" className="btn" disabled={busy} onClick={onClose}>
              Cancel
            </button>
            {stored && (
              <button type="button" className="btn primary" disabled={busy || looking || !mayNext} onClick={() => void done()}>
                {action}
              </button>
            )}
            {!stored && next && step !== "page" && carried === "yes" && (
              <button type="button" className="btn primary" disabled={busy || looking || !mayNext || !!match} onClick={() => void done()}>
                {busy ? <Waiting>Replacing</Waiting> : action}
              </button>
            )}
            {!stored && next && step !== "page" && (
              <button type="button" className={carried === "yes" ? "btn" : "btn primary"} disabled={!mayNext || looking || carried === "looking" || !!match} onClick={next}>
                Next
              </button>
            )}
            {!stored && !next && (step === "room" || step === "look") && (
              <button type="button" className="btn primary" disabled={busy || looking || !page} title={closed ? undefined : "You can outline the room later"} onClick={() => void done()}>
                {busy ? <Waiting>Adding</Waiting> : action}
              </button>
            )}
        </div>
      </div>
      {step === "lines" && <PlanLayers lines={lines} />}
    </div>
  );
  return (
    <>
      {step === "page" ? (
        file ? <Pages file={file} picked={pageNo} onPick={(no) => (no === pageNo && page ? setStep(lines.lines ? "lines" : "crop") : void openPage(file, no))} /> : <div className="fp-wait">{!error && <Waiting>Opening the file</Waiting>}</div>
      ) : step === "look" && page && crop && mmPerUnit ? (
        <PlanLooks plan={{ width: page.width, height: page.height, crop, mmPerUnit, room, walls: planWalls.all, openings: openings.kept }} url={page.url} unit={unit} clean={clean} onClean={setClean} />
      ) : page && crop && step !== "look" ? (
        <div className="fp-work">
          <Stage
            key={match ? (match.old.length < 2 ? "old" : "new") : "page"}
            gone={gone}
            lines={lines}
            openings={openings}
            walls={planWalls}
            page={match && match.old.length < 2 ? match.page : page}
            crop={match ? (match.old.length < 2 ? match.plan.crop : { x: 0, y: 0, width: page.width, height: page.height }) : crop}
            step={level || match ? "scale" : step}
            unit={unit}
            mmPerUnit={mmPerUnit}
            ends={match ? (match.old.length < 2 ? match.old : match.now) : (level ?? ends)}
            shaping={step === "crop" && shaping && !level && !match}
            cut={match ? undefined : cut}
            room={step === "crop" ? shape : room}
            byHand={step === "crop" ? shapeOpen : byHand}
            looking={looking}
            corners={corner === null ? [] : [corner]}
            onCorner={(to) => setCorner(to.length ? to[to.length - 1]! : null)}
            onCrop={(c) => (setCrop(c), setCropped(true))}
            onEnds={match ? matchPoints : level ? (p) => (p.length === 2 ? void straighten(toLevel(p[0]!, p[1]!)) : setLevel(p)) : measure}
            onRoom={step === "crop" ? (p) => cropTo(p, shapeOpen) : setRoom}
            onClosed={step === "crop" ? () => (setShapeOpen(false), cropTo(shape, false)) : () => (setByHand(false), setNotFound(false))}
            onInside={step === "crop" ? () => setCorner(null) : (p) => void pickRoom(p)}
          >
            {planWalls.picked !== null && mmPerUnit ? (
              <LengthField key={planWalls.picked} focus mm={wallThick({ walls: planWalls.all, mmPerUnit }, planWalls.picked) * mmPerUnit} unit={unit} label="How thick this wall is" title="You can type the unit too: 150 mm, 6 in" onSet={(mm) => setWalls(planWalls.all.map((t, i) => (i === planWalls.picked ? mm / mmPerUnit : t)))} />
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
                  onChange={(e) => (setLength(e.target.value), setMeasured(true))}
                  onKeyDown={(e) => e.key === "Enter" && mayNext && (stored ? void done() : next?.())}
                />
                <Select value={lengthUnit} aria-label="Unit of the length" onChange={(e) => pickUnit(e.target.value as LengthUnit)}>
                  {LENGTH_UNITS.filter((u) => u.id !== "pt").map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.label}
                    </option>
                  ))}
                </Select>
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
