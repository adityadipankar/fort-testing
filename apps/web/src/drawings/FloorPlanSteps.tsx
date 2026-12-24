import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { carryDims, formatLength, gridStepMm, keepWalls, LENGTH_UNITS, lengthFieldValue, LengthUnit as Unit, parseLength, tiltOf, typedUnit, type FloorPlan, type LengthUnit, type PlanOpening, type Point, type SnapGuide } from "@signal/core";
import { applyTyped, TYPED_LABELS, TypedBox, typeLength, type Draft, type Typed } from "../survey/typedLength";
import { useSketchView } from "../survey/viewPrefs";
import { Icon } from "../ui/Icon";
import { Select } from "../ui/Select";
import { snapKeys, useSnapTaps } from "../ui/snapTaps";
import { createPortal } from "react-dom";
import { besideLine } from "./besideLine";
import { cropAround, CROP_SIDES, handleAt, pullCrop, type Crop, type CropSide } from "./crop";
import { findRoom, linesPage, measureWalls, openPlanFile, openStoredPlan, MAX_SVG_BYTES, turnedPicture, uploadPackagePlan, type PageFile, type PlanFile, type PlanPage } from "./planFile";
import { PlanLayers } from "./PlanLayers";
import { LengthField, OpeningMarks, OpeningTools, wallBand, type PlanWalls } from "./OpeningTools";
import { PlanLooks } from "./PlanLooks";
import { wallThick } from "@signal/report";
import { extrasOf, goneFrom, offLike, keptPart, layerOutline, outlineOf, readPlanShapes, thinFor, writePlanShapes, type PlanShapes } from "./planShapes";
import { pointTurner, toLevel, turnPlanShapes } from "./planTurn";
import { carriedOver, findOldPlan, movedByPoints, movedWalls, type Moved } from "./planReplace";
import { usePlanLines, type PlanLines } from "./usePlanLines";
import { useOpenings, type Openings } from "./useOpenings";
import { movedCorner, nextCorner, type CornerSnap, type PlanGrid } from "./roomSnap";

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

/** The unit lengths were last typed in here: the next room's plan is mostly dimensioned the same way. */
const UNIT_KEY = "rigg.plan-length-unit";
function lastUnit(): LengthUnit | undefined {
  try {
    return Unit.safeParse(localStorage.getItem(UNIT_KEY)).data;
  } catch {
    return undefined;
  }
}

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
  noun?: "floor plan" | "ceiling plan";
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
  const [pickedUnit, setPickedUnit] = useState<LengthUnit>(() => lastUnit() ?? unit);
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
    sheet.current = c.sheet;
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
    sheet.current = undefined;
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
    try {
      localStorage.setItem(UNIT_KEY, u);
    } catch {
      // Not remembered, then.
    }
    if (span && known && !measured) return setLength(lengthFieldValue(span * known, u));
    // A bare number is now in this unit; one typed with its unit is converted to it.
    if (typed && lengthMm > 0) setLength(u === "ft-in" ? lengthFieldValue(lengthMm, u) : String(+(lengthMm / parseLength("1", u)!).toFixed(3)));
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
    const rest = { ...(placed.current ? { placed: placed.current } : {}), ...(dims.current ? { dims: dims.current } : {}), ...(carried === "yes" ? { sheet: sheet.current, fade: old?.fade, unlocked: old?.unlocked } : {}), width: page.width, height: page.height, crop: shown, cropShape: cut, mmPerUnit, room: room.length >= 3 ? room : [], walls: thick, openings: closed ? openings.kept : undefined, clean: (closed && clean) || undefined, ...(ends.length === 2 ? { measure: ends } : {}) };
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
              {lines.erasing && (
                <div className="seg" role="group" aria-label="The eraser takes">
                  <button type="button" className={lines.alike ? "" : "on"} aria-pressed={!lines.alike} title="A click deletes one thing" onClick={() => lines.setAlike(false)}>
                    One by one
                  </button>
                  <button type="button" className={lines.alike ? "on" : ""} aria-pressed={lines.alike} title="A click deletes everything drawn the same way" onClick={() => lines.setAlike(true)}>
                    All alike
                  </button>
                </div>
              )}
              <p>
                {lines.erasing
                  ? `Point at something and it turns red. A click deletes ${lines.alike ? "everything in red, which is all that is drawn the same way" : "what is red"}.`
                  : lines.picked.size
                    ? `${lines.picked.size.toLocaleString()} picked.`
                    : `${extras ? "Furniture, text and dimensions start switched off. Switch on the layers this sheet needs. " : layered ? "Switch layers on or off. " : ""}To delete something, use the eraser at the bottom of the drawing. A click only selects.`}
                {says.note && !lines.picked.size && !lines.erasing && <span className="muted"> {says.note}</span>}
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
                  Show everything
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
            corner={corner}
            onCorner={setCorner}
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

const distance = (p: readonly Point[]) => Math.hypot(p[1]!.x - p[0]!.x, p[1]!.y - p[0]!.y);

const Waiting = ({ children }: { children: ReactNode }) => (
  <span className="fp-waiting" role="status">
    <span className="auth-spinner" aria-hidden="true" /> {children}
  </span>
);

// ── Pages ────────────────────────────────────────────────────────────────

const THUMB_PX = 480;

function Pages({ file, picked, onPick }: { file: PlanFile; picked: number | null; onPick: (page: number) => void }) {
  const [thumbs, setThumbs] = useState<Record<number, string>>({});
  useEffect(() => {
    let on = true;
    // One after another, in the order they are listed.
    void (async () => {
      for (const { page } of file.pages) {
        const url = await file.thumbnail(page, THUMB_PX).catch(() => "");
        if (!on) return;
        setThumbs((t) => ({ ...t, [page]: url }));
      }
    })();
    return () => void (on = false);
  }, [file]);
  return (
    <div className="fp-pages">
      {file.pages.map(({ page, title }) => (
        <button key={page} type="button" className={`fp-page${page === picked ? " on" : ""}`} onClick={() => onPick(page)}>
          <span className="fp-thumb">{thumbs[page] && <img src={thumbs[page]} alt="" />}</span>
          <span className="ellipsis" title={title || undefined}>
            {title || `Page ${page}`}
          </span>
          {title && <span className="faint text-caption">Page {page}</span>}
        </button>
      ))}
    </div>
  );
}

// ── The page itself ──────────────────────────────────────────────────────

interface View {
  /** Screen pixels to a unit of the page, and where its corner is. */
  k: number;
  x: number;
  y: number;
}
/** Clear space around what is fitted, in screen pixels. */
const MARGIN = 32;
const MAX_ZOOM = 40;
/** A press that moves less than this is a click. */
const CLICK_PX = 4;
/** How near a corner counts as on it. */
const NEAR_PX = 12;
/** How far from a thin line a press still picks it. */
const LINE_PX = 5;
/** How near another corner's line a corner snaps to it, as on the sketch. */
const SNAP_PX = 6;
/** How near a wall a press is on it, and how near an edge the drawing shows it lands on that. */
const WALL_PX = 24;
const WALL_REACH_MM = 350;
const EDGE_PX = 10;
function Stage({
  gone,
  lines,
  openings,
  walls,
  page,
  crop,
  step,
  unit,
  mmPerUnit,
  ends,
  shaping,
  cut,
  room,
  byHand,
  looking,
  corner,
  onCorner,
  onCrop,
  onEnds,
  onRoom,
  onClosed,
  onInside,
  children,
}: {
  /** Walls to point out, as the drawing has nothing there. */
  gone: readonly (boolean | undefined)[];
  lines: PlanLines;
  openings: Openings;
  walls: PlanWalls;
  page: PlanPage;
  crop: Crop;
  step: Exclude<Step, "page" | "look">;
  unit: LengthUnit;
  mmPerUnit: number | null;
  ends: Point[];
  /** Outlining what to keep of the page, in place of the room. */
  shaping: boolean;
  /** The shape of a crop that isn't a rectangle. */
  cut?: Point[];
  room: Point[];
  byHand: boolean;
  looking: boolean;
  corner: number | null;
  onCorner: (i: number | null) => void;
  onCrop: (c: Crop) => void;
  onEnds: (p: Point[]) => void;
  onRoom: (p: Point[]) => void;
  onClosed: () => void;
  onInside: (p: Point) => void;
  /** Asks how long the line between the two ends is, right beside it. */
  children: ReactNode;
}) {
  const outlining = step === "room" || shaping;
  const box = useRef<HTMLDivElement>(null);
  const [desk, setDesk] = useState<Element | null>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [view, setView] = useState<View | null>(null);
  const [hover, setHover] = useState<Point | null>(null);
  // The room's corners snap as on the sketch, and "Snap to grid" is the sketch's own setting.
  const [prefs, setPrefs] = useSketchView();
  const [guides, setGuides] = useState<SnapGuide[]>([]);
  const [typed, setTyped] = useState<Typed | null>(null);
  const taps = useSnapTaps();
  useLayoutEffect(() => {
    const el = box.current!;
    setDesk(el.closest(".fp-desk"));
    const measure = () => setSize({ w: el.clientWidth, h: el.clientHeight });
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  // The crop step shows the whole page; the rest, only what was kept.
  const cropNow = useRef(crop);
  cropNow.current = crop;
  const fitted = useCallback((): View | null => {
    if (!size.w || !size.h) return null;
    const on = step === "crop" || step === "lines" ? { x: 0, y: 0, width: page.width, height: page.height } : cropNow.current;
    const k = Math.min((size.w - 2 * MARGIN) / on.width, (size.h - 2 * MARGIN) / on.height);
    return { k, x: (size.w - on.width * k) / 2 - on.x * k, y: (size.h - on.height * k) / 2 - on.y * k };
  }, [size, step, page.width, page.height]);
  useLayoutEffect(() => {
    const v = fitted();
    if (v) setView(v);
  }, [fitted]);

  const zoom = useCallback(
    (by: number, at?: Point) =>
      setView((v) => {
        const least = fitted()?.k;
        if (!v || !least) return v;
        const p = at ?? { x: size.w / 2, y: size.h / 2 };
        const k = Math.min(Math.max(v.k * by, least / 2), least * MAX_ZOOM);
        return { k, x: p.x - ((p.x - v.x) * k) / v.k, y: p.y - ((p.y - v.y) * k) / v.k };
      }),
    [fitted, size],
  );
  useEffect(() => {
    const el = box.current!;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      if (e.ctrlKey || e.metaKey) zoom(Math.exp(-e.deltaY / 200), { x: e.clientX - r.left, y: e.clientY - r.top });
      else setView((v) => v && { ...v, x: v.x - e.deltaX, y: v.y - e.deltaY });
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [zoom]);

  const toPage = (e: { clientX: number; clientY: number }): Point => {
    const r = box.current!.getBoundingClientRect();
    return { x: (e.clientX - r.left - view!.x) / view!.k, y: (e.clientY - r.top - view!.y) / view!.k };
  };
  const S = (p: Point) => ({ x: p.x * view!.k + view!.x, y: p.y * view!.k + view!.y });
  /** Follow a press until it ends. `click` runs when it never went anywhere. */
  const follow = (e: ReactPointerEvent, move: (e: PointerEvent, from: Point) => void, click?: (p: Point) => void, end?: () => void) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    const start = { x: e.clientX, y: e.clientY };
    const from = toPage(e);
    let moved = false;
    const onMove = (m: PointerEvent) => {
      if (!moved && Math.hypot(m.clientX - start.x, m.clientY - start.y) < CLICK_PX) return;
      moved = true;
      move(m, from);
    };
    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
      if (!moved) click?.(from);
      end?.();
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
  };
  /** Shift keeps a line level, upright or at 45°. */
  const straight = (p: Point, from: Point | undefined, on: boolean): Point => {
    if (!on || !from) return p;
    const len = Math.hypot(p.x - from.x, p.y - from.y);
    const angle = (Math.round(Math.atan2(p.y - from.y, p.x - from.x) / (Math.PI / 4)) * Math.PI) / 4;
    return { x: from.x + len * Math.cos(angle), y: from.y + len * Math.sin(angle) };
  };
  const near = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y) * view!.k <= NEAR_PX;

  // ── Snapping the room's corners ─────────────────────────────────────────
  /** The grid runs through the first corner, so walls along it get round lengths. */
  const grid: PlanGrid | null = outlining && view && mmPerUnit ? { step: gridStepMm(view.k / mmPerUnit) / mmPerUnit, origin: room[0] ?? crop } : null;
  type Keys = { metaKey: boolean; ctrlKey: boolean; shiftKey: boolean };
  /** Show what a corner snapped to, and give the trackpad a tap when that is new. ⌘/Ctrl puts it anywhere. */
  const snapped = (e: Keys, raw: Point, by: (g: PlanGrid | null) => CornerSnap, prev?: Point): CornerSnap => {
    const free = e.metaKey || e.ctrlKey;
    const s = free ? { point: raw, guides: [], closes: false } : by(prefs.snapGrid ? grid : null);
    setGuides(s.guides);
    const square = free || !prev || near(prev, s.point) ? [] : (["x", "y"] as const).filter((k) => s.point[k] === prev[k]).map((k) => `square-${k}`);
    taps.hold(s.closes ? ["close"] : [...square, ...snapKeys(s.guides, prefs.snapGrid && !free ? s.point : null)]);
    return s;
  };
  const next = (p: Point, e: Keys) => {
    const last = room[room.length - 1];
    // Shift holds the wall to 45° steps instead.
    if (last && e.shiftKey) return { point: straight(p, last, true), guides: [], closes: false };
    return snapped(e, p, (g) => nextCorner(room, p, SNAP_PX / view!.k, NEAR_PX / view!.k, g), last);
  };
  const moveCorner = (points: Point[], i: number) => (m: PointerEvent) => {
    const at = toPage(m);
    const { point } = snapped(m, at, (g) => movedCorner(points, i, at, SNAP_PX / view!.k, g));
    onRoom(points.map((q, k) => (k === i ? point : q)));
  };
  const letGo = () => (setGuides([]), taps.reset());

  // Typed lengths, in millimeters like the sketch's.
  const mm = mmPerUnit ?? 1;
  const toMm = (p: Point): Point => ({ x: p.x * mm, y: p.y * mm });
  const wall: Draft | null = outlining && byHand && !looking && !!mmPerUnit && room.length > 0 && hover ? { kind: "polygon", points: room.map(toMm), cursor: toMm(hover) } : null;
  const typedWall = wall && typed ? applyTyped(wall, typed, unit) : null;
  const to: Point | null = typedWall ? { x: typedWall.cursor!.x / mm, y: typedWall.cursor!.y / mm } : hover;
  const place = (p: Point) => {
    onRoom([...room, p]);
    setTyped(null);
    letGo();
  };
  if (typed && !(outlining && byHand && room.length)) setTyped(null);
  useEffect(() => {
    if (!outlining || !byHand || !room.length) return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as Element).closest?.("input, select")) return;
      const now = wall ? typeLength(typed, e, TYPED_LABELS.polygon.length) : undefined;
      const enter = e.key === "Enter" && (typed ? to : room.length >= 3);
      if (now === undefined && !enter) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      if (now !== undefined) setTyped(now);
      else if (typed) place(to!);
      else (onClosed(), letGo());
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  });

  /** The box being drawn around lines, in page units. */
  const [boxed, setBoxed] = useState<[Point, Point] | null>(null);
  const pickedPath = useMemo(() => (step === "lines" && lines.lines ? outlineOf(lines.lines, lines.picked) : ""), [step, lines.lines, lines.picked]);
  const aimedPath = useMemo(() => (step === "lines" && lines.lines ? outlineOf(lines.lines, lines.aimed) : ""), [step, lines.lines, lines.aimed]);
  /** Once a frame: a large drawing takes a while to look through. */
  const aiming = useRef(0);
  const soon = (look: () => void) => {
    cancelAnimationFrame(aiming.current);
    aiming.current = requestAnimationFrame(look);
  };
  const aim = (p: Point | null) => soon(() => lines.aim(p, LINE_PX / view!.k));
  useEffect(() => () => cancelAnimationFrame(aiming.current), []);
  const lit = useMemo(() => (step === "lines" && lines.lines && lines.lit !== null ? layerOutline(lines.lines, lines.lit) : null), [step, lines.lines, lines.lit]);
  const press = (e: ReactPointerEvent) => {
    if (!view) return;
    if (step === "lines" && !lines.erasing) {
      const more = e.shiftKey;
      let last: [Point, Point] | null = null;
      return follow(
        e,
        (m, from) => {
          const box: [Point, Point] = [from, toPage(m)];
          setBoxed((last = box));
          soon(() => lines.aimIn(...box));
        },
        (p) => lines.pickAt(p, LINE_PX / view.k, more),
        () => {
          cancelAnimationFrame(aiming.current);
          if (last) lines.pickIn(...last, more);
          setBoxed(null);
        },
      );
    }
    const was = view;
    const start = { x: e.clientX, y: e.clientY };
    const shift = e.shiftKey;
    const finger = e.pointerType === "touch";
    const keys = { metaKey: e.metaKey, ctrlKey: e.ctrlKey, shiftKey: e.shiftKey };
    follow(
      e,
      (m) => setView({ ...was, x: was.x + m.clientX - start.x, y: was.y + m.clientY - start.y }),
      (p) => {
        if (step === "lines") lines.eraseAt(p, LINE_PX / view.k, finger);
        else if (step === "scale") onEnds(ends.length === 1 ? [ends[0]!, straight(p, ends[0], shift)] : [p]);
        else if (step === "openings" && walls.on) walls.pick(null);
        else if (step === "openings") openings.press(p, reach(), keys.metaKey || keys.ctrlKey);
        else if (outlining && !looking) {
          // A press beside a picked corner lets go of it, rather than starting on another room.
          if (corner !== null) return onCorner(null);
          if (!byHand) onInside(p);
          else if (typedWall && to) place(to);
          else {
            const s = next(p, keys);
            if (s.closes) onClosed();
            else onRoom([...room, s.point]);
            letGo();
          }
        }
      },
    );
  };
  /** The wall's own thickness counts as on it, however small it is drawn. */
  const reach = () => ({ wall: Math.max(WALL_PX / view!.k, WALL_REACH_MM / mm), edge: EDGE_PX / view!.k });
  const pullEdge = (end: "from" | "to") => (e: ReactPointerEvent) => follow(e, (m) => openings.pull(end, toPage(m), reach(), m.metaKey || m.ctrlKey));
  const resize = (side: CropSide) => (e: ReactPointerEvent) => {
    const was = crop;
    follow(e, (m, from) => {
      const p = toPage(m);
      onCrop(pullCrop(was, side, p.x - from.x, p.y - from.y, page));
    });
  };
  const dragEnd = (i: number) => (e: ReactPointerEvent) =>
    follow(e, (m) => onEnds(ends.map((p, k) => (k === i ? straight(toPage(m), ends.length === 2 ? ends[1 - i] : undefined, m.shiftKey) : p))));
  const dragCorner = (i: number) => (e: ReactPointerEvent) =>
    follow(
      e,
      moveCorner(room, i),
      () => {
        if (byHand && i === 0 && room.length >= 3) onClosed();
        else onCorner(i === corner ? null : i);
      },
      letGo,
    );
  /** Press a wall to put a corner there, and pull it on from there. */
  const addCorner = (i: number) => (e: ReactPointerEvent) => {
    if (e.button !== 0) return;
    const [a, b] = [room[i]!, room[(i + 1) % room.length]!];
    const p = toPage(e);
    const l = { x: b.x - a.x, y: b.y - a.y };
    const t = Math.min(1, Math.max(0, ((p.x - a.x) * l.x + (p.y - a.y) * l.y) / (l.x * l.x + l.y * l.y || 1)));
    const next = [...room.slice(0, i + 1), { x: a.x + t * l.x, y: a.y + t * l.y }, ...room.slice(i + 1)];
    onRoom(next);
    onCorner(i + 1);
    follow(e, moveCorner(next, i + 1), undefined, letGo);
  };

  const drawing = (step === "scale" && ends.length === 1) || (outlining && byHand && room.length > 0);
  const path = (pts: Point[]) => pts.map((p) => `${S(p).x},${S(p).y}`).join(" ");
  const back = walls.picked !== null && mmPerUnit ? wallBand({ room, walls: walls.all, mmPerUnit }, walls.picked) : null;
  const outlined = outlining && room.length >= 3 && !byHand;
  /** The same toolbar as the sketch and the flowmap have, at the bottom of the stage and not on the sheet. */
  const tools = (
    <div className="toolbar" role="toolbar" aria-label="Floor plan tools" onPointerDown={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()}>
      {step === "lines" && lines.lines && (
        <>
          <div className="tool-grid">
            <button type="button" className={`icon-btn${lines.erasing ? "" : " on"}`} aria-pressed={!lines.erasing} title="Select (V)" aria-label="Select" onClick={() => lines.erase(false)}>
              <Icon name="select" size="lg" />
            </button>
            <button type="button" className={`icon-btn${lines.erasing ? " on" : ""}`} aria-pressed={lines.erasing} title="Eraser (E): click things to delete them" aria-label="Eraser" onClick={() => lines.erase(!lines.erasing)}>
              <Icon name="eraser" size="lg" />
            </button>
            <button type="button" className="icon-btn" title="Undo (⌘Z)" aria-label="Undo" disabled={!lines.undo} onClick={lines.undo}>
              <Icon name="undo" size="lg" />
            </button>
          </div>
          <span className="sep" />
        </>
      )}
      {grid && (
        <>
          <div className="tool-grid">
            <button type="button" className={`icon-btn${prefs.showGrid ? " on" : ""}`} aria-pressed={prefs.showGrid} title={prefs.showGrid ? "Hide dot grid" : "Show dot grid"} aria-label="Dot grid" onClick={() => setPrefs({ showGrid: !prefs.showGrid })}>
              <Icon name="gridDots" size="lg" />
            </button>
            <button type="button" className={`icon-btn${prefs.snapGrid ? " on" : ""}`} aria-pressed={prefs.snapGrid} title="Snap to grid" aria-label="Snap to grid" onClick={() => setPrefs({ snapGrid: !prefs.snapGrid })}>
              <Icon name="magnet" size="lg" />
            </button>
          </div>
          <span className="sep" />
        </>
      )}
      <div className="tool-grid">
        <button type="button" className="icon-btn" title="Zoom out" aria-label="Zoom out" onClick={() => zoom(1 / 1.5)}>
          <Icon name="zoomOut" size="lg" />
        </button>
        <button type="button" className="icon-btn" title="Zoom to fit" aria-label="Zoom to fit" onClick={() => setView(fitted())}>
          <Icon name="fit" size="lg" />
        </button>
        <button type="button" className="icon-btn" title="Zoom in" aria-label="Zoom in" onClick={() => zoom(1.5)}>
          <Icon name="zoomIn" size="lg" />
        </button>
      </div>
    </div>
  );
  return (
    <div
      ref={box}
      className={`fp-stage${step === "crop" && !shaping ? "" : step === "lines" ? (lines.erasing ? " erase" : " pick") : " aim"}${looking ? " busy" : ""}`}
      onPointerDown={press}
      onDoubleClick={(e) => step === "lines" && !lines.erasing && view && lines.pickAt(toPage(e), LINE_PX / view.k, false, true)}
      onPointerMove={(e) => {
        if (step === "openings" && walls.on) return;
        if (step === "openings" && view && !e.buttons) return openings.move((e.target as Element).closest(".fp-mark, .fp-corner") && !openings.first ? null : toPage(e), reach(), e.metaKey || e.ctrlKey);
        if (step === "lines" && view && !e.buttons) return aim(toPage(e));
        if (!drawing || !view || e.buttons) return;
        setHover(outlining ? next(toPage(e), e).point : straight(toPage(e), ends[0], e.shiftKey));
      }}
      onPointerLeave={(e) => {
        if (step === "lines" && view) aim(null);
        // A length being typed still needs its direction.
        if (typed || e.buttons) return;
        setHover(null);
        setGuides([]);
        if (step === "openings" && view) openings.move(null, reach(), false);
      }}
    >
      {view && (
        <>
          <img className="fp-image" src={page.url} alt="" draggable={false} style={{ left: view.x, top: view.y, width: page.width * view.k, height: page.height * view.k }} />
          {grid && prefs.showGrid && <div className="fp-grid" style={{ backgroundSize: `${grid.step * view.k}px ${grid.step * view.k}px`, backgroundPosition: `${S(grid.origin).x - (grid.step * view.k) / 2}px ${S(grid.origin).y - (grid.step * view.k) / 2}px` }} />}
          <svg className="fp-over" width={size.w} height={size.h} aria-hidden="true">
            {step !== "lines" && <path
              className="fp-outside"
              fillRule="evenodd"
              d={`M0 0H${size.w}V${size.h}H0z${cut ? `M${path(cut).replace(/ /g, "L")}z` : shaping ? `M0 0H${size.w}V${size.h}H0z` : `M${S(crop).x} ${S(crop).y}h${crop.width * view.k}v${crop.height * view.k}h${-crop.width * view.k}z`}`}
            />}
            {step === "lines" && lines.lines && (
              <>
                {lit && (
                  <>
                    {/* The rest steps back; the layer's words stay as they are, on a tint. */}
                    <mask id="fp-lit-words">
                      <rect width={size.w} height={size.h} fill="white" />
                      <path transform={`translate(${view.x} ${view.y}) scale(${view.k / lines.lines.steps})`} d={lit.words} fill="black" />
                    </mask>
                    <rect className="fp-outside" width={size.w} height={size.h} mask="url(#fp-lit-words)" />
                    <g className="fp-lit" transform={`translate(${view.x} ${view.y}) scale(${view.k / lines.lines.steps})`}>
                      <path className="fp-lit-words" d={lit.words} />
                      <path className="fp-picked" d={lit.lines} />
                    </g>
                  </>
                )}
                {aimedPath && <path className={lines.erasing ? "fp-picked fp-erase" : "fp-picked"} transform={`translate(${view.x} ${view.y}) scale(${view.k / lines.lines.steps})`} d={aimedPath} />}
                {pickedPath && <path className="fp-picked" transform={`translate(${view.x} ${view.y}) scale(${view.k / lines.lines.steps})`} d={pickedPath} />}
                {boxed && <rect className="fp-box" x={Math.min(S(boxed[0]).x, S(boxed[1]).x)} y={Math.min(S(boxed[0]).y, S(boxed[1]).y)} width={Math.abs(boxed[1].x - boxed[0].x) * view.k} height={Math.abs(boxed[1].y - boxed[0].y) * view.k} />}
              </>
            )}
            {step === "crop" && !shaping && (
              <>
                <rect className="fp-frame" x={S(crop).x} y={S(crop).y} width={crop.width * view.k} height={crop.height * view.k} />
                {CROP_SIDES.map((side) => {
                  const p = S(handleAt(side, crop));
                  const [w, h] = [crop.width * view.k, crop.height * view.k];
                  const flat = side === "n" || side === "s";
                  return (
                    <g key={side} className={`fp-handle ${side}`} onPointerDown={resize(side)}>
                      {side.length === 1 && <rect className="fp-hit" x={flat ? p.x - w / 2 : p.x - NEAR_PX / 2} y={flat ? p.y - NEAR_PX / 2 : p.y - h / 2} width={flat ? w : NEAR_PX} height={flat ? NEAR_PX : h} />}
                      {side.length === 2 && <rect className="fp-hit" x={p.x - NEAR_PX} y={p.y - NEAR_PX} width={2 * NEAR_PX} height={2 * NEAR_PX} />}
                      {side.length === 2 && <rect className="fp-knob" x={p.x - 5} y={p.y - 5} width={10} height={10} rx={2} />}
                    </g>
                  );
                })}
              </>
            )}
            {step === "scale" && ends.length > 0 && (
              <>
                <polyline className="fp-line" points={path(ends.length === 1 && hover ? [ends[0]!, hover] : ends)} />
                {ends.map((p, i) => (
                  <Knob key={i} at={S(p)} onPointerDown={dragEnd(i)} />
                ))}
              </>
            )}
            {step === "openings" && mmPerUnit && (
              <>
                <OpeningMarks openings={openings} walls={walls} room={room} S={S} unitPx={view.k} mmPerUnit={mmPerUnit} unit={unit} onPick={(o, e) => !walls.on && !openings.first && follow(e, () => undefined, () => openings.pick(o.opening))} />
                {openings.picked && !openings.first && (["from", "to"] as const).map((end) => <Knob key={end} at={S(openings.picked![end])} onPointerDown={pullEdge(end)} />)}
              </>
            )}
            {outlining && room.length > 0 && (
              <>
                {outlined ? <polygon className="fp-room" points={path(room)} /> : <polyline className="fp-line" points={path(to ? [...room, to] : room)} />}
                {guides.map((l, i) => {
                  const [a, b] = l.axis === "x" ? [S({ x: l.at, y: l.from }), S({ x: l.at, y: l.to })] : [S({ x: l.from, y: l.at }), S({ x: l.to, y: l.at })];
                  return <line key={`g${i}`} className="sk-guide" x1={a.x} y1={a.y} x2={b.x} y2={b.y} />;
                })}
                {!looking &&
                  room.map((p, i) => {
                    if (!outlined && i === room.length - 1) return null;
                    const [a, b] = [S(p), S(room[(i + 1) % room.length]!)];
                    // A small dot halfway shows that a wall can be pressed, where there is room for one.
                    const dot = Math.hypot(b.x - a.x, b.y - a.y) > 5 * NEAR_PX;
                    return (
                      <g key={`w${i}`} className="fp-wall" onPointerDown={addCorner(i)}>
                        <title>Press to add a corner</title>
                        {outlined && step === "room" && gone[i] && <line className="fp-wall-gone" x1={a.x} y1={a.y} x2={b.x} y2={b.y} />}
                        <line className="fp-wall-hit" x1={a.x} y1={a.y} x2={b.x} y2={b.y} strokeWidth={NEAR_PX} />
                        {dot && <circle className="fp-wall-dot" cx={(a.x + b.x) / 2} cy={(a.y + b.y) / 2} r={3} />}
                      </g>
                    );
                  })}
                {room.map((p, i) => (
                  <Knob key={i} at={S(p)} on={i === corner} first={byHand && i === 0 && room.length >= 3} onPointerDown={dragCorner(i)} />
                ))}
                {typedWall && typed && <TypedBox draft={typedWall} typed={typed} v={{ scale: view.k / mm, tx: view.x, ty: view.y }} />}
                {mmPerUnit && <Lengths room={outlined || !to ? room : [...room, to]} open={!outlined} S={S} text={(units) => formatLength(units * mmPerUnit, unit, { suffix: false })} />}
              </>
            )}
          </svg>
          {step === "openings" && walls.picked !== null && mmPerUnit && back && (
            <LengthBox key={walls.picked} a={S(back[3])} b={S(back[2])} size={size}>
              {children}
            </LengthBox>
          )}
          {step === "scale" && ends.length === 2 && (
            <LengthBox a={S(ends[0]!)} b={S(ends[1]!)} size={size}>
              {children}
            </LengthBox>
          )}
        </>
      )}
      {desk && createPortal(tools, desk)}
      {looking && (
        <div className="fp-looking">
          <Waiting>Finding the walls</Waiting>
        </div>
      )}
    </div>
  );
}

const Knob = ({ at, first, on, onPointerDown }: { at: Point; first?: boolean; /** Picked. */ on?: boolean; onPointerDown: (e: ReactPointerEvent) => void }) => (
  <g className={`fp-corner${first || on ? " first" : ""}`} onPointerDown={onPointerDown}>
    <circle className="fp-hit" cx={at.x} cy={at.y} r={NEAR_PX} />
    <circle className="fp-knob" cx={at.x} cy={at.y} r={first || on ? 7 : 5} />
  </g>
);

/** Beside the line it asks about: above it, or to its right or left, wherever there is room. */
function LengthBox({ a, b, size, children }: { a: Point; b: Point; size: { w: number; h: number }; children: ReactNode }) {
  const el = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState({ w: 0, h: 0 });
  useLayoutEffect(() => setBox({ w: el.current!.offsetWidth, h: el.current!.offsetHeight }), []);
  const at = besideLine(a, b, box, size);
  return (
    <div ref={el} className="fp-measure" style={{ left: at.x, top: at.y }} onPointerDown={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()}>
      {children}
    </div>
  );
}

/** Each wall's length, just outside it, where it is long enough to carry one. */
function Lengths({ room, open, S, text }: { room: Point[]; /** Still being drawn: nothing joins its last corner to its first. */ open: boolean; S: (p: Point) => Point; text: (units: number) => string }) {
  const area = room.reduce((sum, p, i) => sum + p.x * room[(i + 1) % room.length]!.y - room[(i + 1) % room.length]!.x * p.y, 0);
  return (
    <>
      {room.map((p, i) => {
        if (open && i === room.length - 1) return null;
        const q = room[(i + 1) % room.length]!;
        const [a, b] = [S(p), S(q)];
        const len = Math.hypot(b.x - a.x, b.y - a.y);
        const label = text(Math.hypot(q.x - p.x, q.y - p.y));
        if (len < label.length * 9) return null;
        const out = (area > 0 ? 1 : -1) * 12;
        const [x, y] = [(a.x + b.x) / 2 + ((b.y - a.y) / len) * out, (a.y + b.y) / 2 - ((b.x - a.x) / len) * out];
        let turn = (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;
        if (turn > 90 || turn <= -90) turn += 180;
        return (
          <text key={i} className="fp-len" x={x} y={y} transform={`rotate(${turn} ${x} ${y})`}>
            {label}
          </text>
        );
      })}
    </>
  );
}
