import type { PlanOpening } from "./drawingPackage";
import type { Point } from "./model";
import { alongWall, nearestWall, onWall, wallLine } from "./planOpenings";
import type { PlanPicture } from "./planOutline";
import { doorSwing } from "./planWallEdges";

/**
 * The windows and plain openings in a room's walls, read from the plan as a
 * picture like its outline (Aditya, 2026-12-25). Across a wall, a plan draws
 * one of three things: the wall itself, filled in or hatched or just its two
 * faces; a window, as lines along the wall between the faces; or nothing, an
 * opening. A door was found already from its swing (planDoors.ts), so an
 * opening under one is that door, and the rest are gaps. Rigg marks them, and
 * they are checked by hand: a plan draws these in many ways.
 */

const DARK = 215;
/** The wall's face in the room may be this far off the outline: into the room, and out of it. */
const FACE_MM = [5, 25] as const;
/** A wall nobody measured is this thick. */
const WALL_MM = 150;
/** A wall is no thicker than this; beyond it is the next room or outside. */
const MOST_MM = 400;
/** Nothing drawn for this long across the wall ends it: what comes after is the next room or outside. */
const GAP_MM = 60;
/** A line along this much of the wall is one of its faces, not glass. */
const FULL = 0.8;
/** A wall between two walls shorter than this is a recess, whose back is the window when it is drawn as lines along it with nothing across. */
const RECESS_MM = 400;
/** A solid run this long across the wall is the wall itself, filled in. */
const SOLID_MM = 60;
/** A line along the wall is dark this far along from any point of it, one way or both; hatching, drawn across, is not. */
const ALONG_MM = [10, 20] as const;
/** Narrower than this is a line across the wall, not an opening. */
const LEAST_MM = 450;
/** A line across the opening, a mullion, breaks it for no longer than this. */
const BREAK_MM = 80;
/** Nearer than this to the wall's ends, what looks like an opening is the next wall meeting it, unless the opening spans the wall. */
const END_MM = 100;
/** Of an opening's length, this much must be open: marks across a window break it only here and there. */
const OPEN = 0.6;
/** An opening this much under a found door is that door. */
const SAME = 0.5;
/** Of a wall's length, this much filled in makes it a filled wall, where any break in the fill is an opening. */
const FILLED = 0.5;

function reader({ width: w, height: h, light }: PlanPicture) {
  return (p: Point) => {
    const [x, y] = [Math.floor(p.x), Math.floor(p.y)];
    return x >= 0 && y >= 0 && x < w && y < h && light[y * w + x]! < DARK;
  };
}

/** The upper quartile: what most of the wall does, even where nearly half of it is a window. */
function upper(xs: number[]): number | undefined {
  if (!xs.length) return undefined;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.floor((s.length * 3) / 4)];
}

/** What is drawn across a wall at one point along it. */
export interface WallSample {
  /** A line on the outline: the wall's face in the room, or a window's frame. */
  face: boolean;
  /** Lines along the wall within it, that aren't its faces: glass. */
  glass: number;
  /** Marks across the wall within it: hatching, or a line crossing it. */
  hatch: number;
  /** Filled in. */
  solid: boolean;
}

/** One wall of a room, read from the picture. */
export interface WallReading {
  /** The wall's thickness in pixels: the measured one, or where its marks stop, whichever is more. */
  thick: number;
  /** Where lines run along most of the wall: its faces. */
  levels: number[];
  /** Each pixel along the wall. */
  seen: WallSample[];
  /** Filled in over most of its length. */
  filled: boolean;
  /** A recess between two short walls whose back is lines along it with nothing across: a window the outline went around. */
  recess: boolean;
}

/** Read one wall of a room from the picture; null for a wall of no length. The corners and thicknesses are in the picture's pixels. */
export function readWall(picture: PlanPicture, mmPerPx: number, room: readonly Point[], wall: number, walls: readonly (number | null | undefined)[]): WallReading | null {
  const dark = reader(picture);
  const px = (mm: number) => mm / mmPerPx;
  const line = wallLine(room, wall);
  if (!line) return null;
  const at = (s: number, t: number) => dark(onWall(line, s, t));
  const steps = Math.floor(line.long) + 1;
  // Where the wall's back is: where its marks stop, over most of its length. The measured thickness is only a floor, as hatching fools it.
  const backs: number[] = [];
  for (let s = 0; s < steps; s++) {
    let back = -1;
    for (let t = 0; t <= px(MOST_MM) && t - back <= px(GAP_MM); t += 0.5) if (at(s, t)) back = t;
    if (back >= 0) backs.push(back);
  }
  const thick = Math.max(walls[wall] ?? px(WALL_MM), upper(backs) ?? 0);
  /** A mark at `t` that runs along the wall: glass, or a face. Hatching runs across. */
  const along = (s: number, t: number) => ALONG_MM.every((mm) => at(s - px(mm), t) && at(s + px(mm), t)) || ALONG_MM.every((mm) => at(s - px(mm), t)) || ALONG_MM.every((mm) => at(s + px(mm), t));
  const inner = (t: number) => t > px(FACE_MM[1]) && t < thick - px(FACE_MM[0]);
  // Lines along most of the wall are its faces, or a cavity's: not glass.
  const tally = new Map<number, number>();
  for (let s = 0; s < steps; s++) for (let t = 0; t <= thick + px(FACE_MM[1]); t++) if (at(s, t) && along(s, t)) tally.set(t, (tally.get(t) ?? 0) + 1);
  const levels = [...tally].filter(([, n]) => n >= FULL * steps).map(([t]) => t);
  const onLevel = (t: number) => levels.some((l) => Math.abs(l - t) <= 1.5);
  /** Across the wall at `s`: a face on the outline, the fill, lines along the wall within it, and marks across it. */
  const across = (s: number) => {
    let face = false;
    let glass = 0;
    let hatch = 0;
    let run = 0;
    let solid = false;
    /** How much of the glass is its last line out: in a wall drawn as two lines, that is the wall's back where it is thinner than most of it. */
    let last = 0;
    let lastAt = -Infinity;
    for (let t = -px(FACE_MM[0]); t <= thick + px(FACE_MM[1]); t += 0.5) {
      if (!at(s, t)) {
        run = 0;
        continue;
      }
      run += 0.5;
      if (run >= px(SOLID_MM)) solid = true;
      if (t <= px(FACE_MM[1])) face = true;
      else if (inner(t)) {
        if (!along(s, t)) hatch++;
        else if (!onLevel(t)) {
          glass++;
          last = t - lastAt > 0.5 ? 1 : last + 1;
          lastAt = t;
        }
      }
    }
    return { face, glass, hatch, solid, last };
  };
  const read = Array.from({ length: steps }, (_, s) => across(s));
  const filled = read.filter((a) => a.solid).length >= FILLED * steps;
  // A filled wall's fill stops at a window, so every line there is glass; an unfilled wall's last line is its back.
  const seen: WallSample[] = read.map(({ last, ...a }) => (filled ? a : { ...a, glass: a.glass - last }));
  const flank = [wallLine(room, (wall + room.length - 1) % room.length), wallLine(room, (wall + 1) % room.length)];
  const recess = flank.every((f) => f && f.long < px(RECESS_MM)) && levels.filter(inner).length >= 2 && seen.filter((a) => a.hatch > 0 || a.solid).length < (1 - FULL) * steps;
  return { thick, levels, seen, filled, recess };
}

/**
 * In the picture's pixels: the room's corners, each wall's thickness (null
 * when it isn't known) and the doors found already. The openings found, with
 * their edges on the room's outline.
 */
export function windowsInWalls(picture: PlanPicture, mmPerPx: number, room: readonly Point[], walls: readonly (number | null | undefined)[], doors: readonly PlanOpening[], /** Only these walls, by index: a wall just drawn (Aditya, 2026-12-25). */ only?: readonly number[]): PlanOpening[] {
  const px = (mm: number) => mm / mmPerPx;
  const found: PlanOpening[] = [];
  room.forEach((_, wall) => {
    if (only && !only.includes(wall)) return;
    const line = wallLine(room, wall);
    const read = readWall(picture, mmPerPx, room, wall, walls);
    if (!line || !read) return;
    const { seen, filled, recess } = read;
    if (recess) {
      const inside = doors.some((d) => Math.min(alongWall(line, d.a), alongWall(line, d.b)) < line.long / 2 && Math.max(alongWall(line, d.a), alongWall(line, d.b)) > line.long / 2);
      if (!inside)
        found.push({
          kind: "window",
          a: onWall(line, 0),
          b: onWall(line, line.long),
        });
      return;
    }
    // A window's symbol may hold a few marks across (a sliding pane's arrow); hatching holds nothing along.
    const isWall = (a: WallSample) => a.solid || a.hatch > a.glass || (!filled && a.face && !a.glass);
    const doorsHere = doors.flatMap((d) => {
      const [s, t] = [alongWall(line, d.a), alongWall(line, d.b)];
      const far = Math.max(Math.hypot(onWall(line, s).x - d.a.x, onWall(line, s).y - d.a.y), Math.hypot(onWall(line, t).x - d.b.x, onWall(line, t).y - d.b.y));
      return far <= px(FACE_MM[0] + FACE_MM[1]) ? [[Math.min(s, t), Math.max(s, t)] as const] : [];
    });
    const runs: { from: number; to: number; open: number }[] = [];
    seen.forEach((a, s) => {
      if (isWall(a)) return;
      const last = runs[runs.length - 1];
      if (last && s - last.to <= px(BREAK_MM)) {
        last.to = s;
        last.open++;
      } else runs.push({ from: s, to: s, open: 1 });
    });
    for (let { from, to, open } of runs) {
      if (open < OPEN * (to - from + 1)) continue;
      const whole = from <= px(END_MM) && to >= line.long - px(END_MM);
      if (!whole) {
        from = Math.max(from, px(END_MM));
        to = Math.min(to, line.long - px(END_MM));
      }
      if (to - from < px(LEAST_MM)) continue;
      if (doorsHere.some(([s, t]) => Math.min(t, to) - Math.max(s, from) > SAME * (to - from))) continue;
      let glass = 0;
      for (let s = Math.ceil(from); s <= to; s++) if (seen[s]!.glass || (filled && seen[s]!.face)) glass++;
      found.push({
        kind: glass > 0 ? "window" : "gap",
        a: onWall(line, from),
        b: onWall(line, to),
      });
    }
  });
  return found;
}

/** What was found in the walls, with the doors told by the swings drawn beside them: a picture has no lines to find those by first. */
export function doorsAmong(picture: PlanPicture, mmPerPx: number, room: readonly Point[], found: readonly PlanOpening[]): PlanOpening[] {
  return found.flatMap((o) => {
    if (o.kind === "door") return [o];
    const near = nearestWall(room, { x: (o.a.x + o.b.x) / 2, y: (o.a.y + o.b.y) / 2 });
    const line = near && wallLine(room, near.wall);
    if (!line) return [o];
    const [s, t] = [alongWall(line, o.a), alongWall(line, o.b)];
    const swing = doorSwing(picture, mmPerPx, [...room], near.wall, Math.min(s, t), Math.max(s, t));
    return swing ? swing.map((d) => ({ ...d, kind: "door" as const })) : [o];
  });
}
