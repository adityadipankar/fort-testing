import { ASSUMED_CEILING_MM, designLookup, deviceHeights, formatLength, hasWalls, noWall, openingsOnWalls, planDevices, planRoom as roomOf, takeCeiling, wallLine, type DeviceHeight, type FloorPlan, type PackageContent, type PackagePart, type PlanDevice } from "@signal/core";
import { fontFamily, palette } from "@signal/tokens";
import { lengthSize } from "./dims";
import { openingHeights } from "./elevation";
import { floorOf } from "./elevationMarks";
import { eachRoom, isIn, outerCornersOf } from "./floorPlan";
import { esc } from "./svg";

/*
 * A room in 3D, drawn from its floor plan (Aditya, 2026-12-26): seen from above
 * one of its corners, at the fixed angle of an isometric drawing. The walls on
 * the far side are solid and the near ones see-through, so nothing hides the
 * room, and every device is a block of its real size at its real height.
 */

const P = palette.print;
const N = palette.neutral;
const G = palette.primary;
const MONO = fontFamily.mono.replace(/"/g, "'");
const SANS = fontFamily.sans.replace(/"/g, "'");
/** Clear paper around the drawing, and the size of the notes under it. */
const EDGE = 8;
const NOTE = 2.6;
const NOTE_LINE = 4;
const GUESS = "1.2 0.8";

/** A quarter turn each, clockwise from the one at the bottom right of the plan. */
export type ViewCorner = 0 | 1 | 2 | 3;
export const VIEW_CORNERS: readonly ViewCorner[] = [0, 1, 2, 3];

interface Pt {
  x: number;
  y: number;
}
interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}
const minus = (a: Pt, b: Pt): Pt => ({ x: a.x - b.x, y: a.y - b.y });
const dot = (a: Pt, b: Pt) => a.x * b.x + a.y * b.y;
/** How much something on the ground faces whoever looks: they are far off to the right and the front. */
const faces = (v: Pt) => v.x + v.y;
const [ACROSS, DOWN] = [Math.cos(Math.PI / 6), Math.sin(Math.PI / 6)];
/** A place in the room, `z` off the floor, as the drawing has it. All in millimetres of the room. */
const seen = (p: Pt, z = 0): Pt => ({ x: (p.x - p.y) * ACROSS, y: (p.x + p.y) * DOWN - z });
const boxOf = (pts: readonly Pt[]): Box => {
  const [x, y] = [Math.min(...pts.map((p) => p.x)), Math.min(...pts.map((p) => p.y))];
  return { x, y, w: Math.max(...pts.map((p) => p.x)) - x, h: Math.max(...pts.map((p) => p.y)) - y };
};
const overlap = (a: Box, b: Box) => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));

/** Something upright: its outline on the floor, which has no dents, and how high it starts and ends. */
interface Block {
  base: Pt[];
  from: number;
  to: number;
}
interface Wall extends Block {
  /** Inside, from `a` to `b`, and the same outside. */
  a: Pt;
  b: Pt;
  outA: Pt;
  outB: Pt;
  solid: boolean;
  /** Its ends that no solid wall goes on from. */
  bareA: boolean;
  bareB: boolean;
  /** Openings, by their edges inside and outside. */
  holes: { kind: "door" | "window" | "gap"; a: Pt; b: Pt; outA: Pt; outB: Pt; from: number; to: number }[];
}
interface Device extends Block {
  d: PlanDevice;
  height: DeviceHeight;
  /** The way it faces. */
  front: Pt;
}
interface Scene {
  floors: Pt[][];
  walls: Wall[];
  /** From the furthest to the nearest. */
  devices: Device[];
}

/** What the view of a room is drawn from. */
export interface RoomViewInput {
  plan: FloorPlan;
  placed: PlanDevice[];
  heights: Map<string, DeviceHeight>;
  ceilingMm: number;
  ceilingKnown: boolean;
  /** Units that aren't on the floor plan yet, so nothing says where they are. */
  left: number;
}

/** Whether a floor plan has all a 3D view needs: a room that was traced or found, and a scale, without which no height fits it. */
export const canView = (plan: FloorPlan | undefined): plan is FloorPlan => !!plan && !plan.unscaled && eachRoom(plan).some((r) => r.room.length >= 3 && hasWalls(r));

/** What a room's 3D view shows, or nothing until its floor plan has a room and a scale. */
export function roomViewInput(content: Pick<PackageContent, "doc" | "flowmaps" | "deviceTypes">, optionId: string): RoomViewInput | null {
  const design = content.flowmaps[optionId]?.design;
  const floor = floorOf(content, optionId)?.plan;
  if (!design || !canView(floor)) return null;
  const lookup = designLookup(design);
  // A ceiling plan on a page of its own has its devices there.
  const above = content.doc.parts.find((p) => p.kind === "ceiling" && p.optionId === optionId)?.plan;
  const plan = above ? takeCeiling(floor, above, design, lookup) : floor;
  const layers = (["floor", "ceiling"] as const).map((layer) => planDevices(plan, design, lookup, content.deviceTypes, layer));
  const known = design.sketch.ceilingHeightMm ?? undefined;
  const ceilingMm = known ?? ASSUMED_CEILING_MM;
  return {
    plan,
    placed: layers.flatMap((l) => l.placed),
    heights: deviceHeights(design, lookup, ceilingMm, content.deviceTypes),
    ceilingMm,
    ceilingKnown: known !== undefined,
    left: layers.flatMap((l) => l.items).reduce((n, i) => n + i.left.length, 0),
  };
}

// ── The room as blocks ──────────────────────────────────────────────────────

/** Which of two blocks is nearer: more than 0 for `a`. 0 when neither can be in front of the other. */
function nearer(a: Block, b: Block): number {
  const slack = 5;
  if (a.from >= b.to - slack) return 1;
  if (b.from >= a.to - slack) return -1;
  // A line on the floor with one on either side says it.
  const parted = (p: Block, q: Block): number => {
    const mid = p.base.reduce((s, c) => ({ x: s.x + c.x / p.base.length, y: s.y + c.y / p.base.length }), { x: 0, y: 0 });
    let best = 0;
    p.base.forEach((c, i) => {
      const e = minus(p.base[(i + 1) % p.base.length]!, c);
      const long = Math.hypot(e.x, e.y);
      if (long < 1e-6) return;
      const side = { x: e.y / long, y: -e.x / long };
      const out = dot(side, minus(c, mid)) < 0 ? { x: -side.x, y: -side.y } : side;
      if (q.base.every((k) => dot(minus(k, c), out) >= -slack) && Math.abs(faces(out)) > Math.abs(best)) best = -faces(out);
    });
    return best;
  };
  const [one, two] = [parted(a, b), -parted(b, a)];
  const best = Math.abs(one) >= Math.abs(two) ? one : two;
  if (Math.abs(best) > 1e-6) return best;
  // They are in each other's place.
  const middle = (p: Block) => p.base.reduce((s, c) => s + faces(c), 0) / p.base.length + p.from + p.to;
  return middle(a) - middle(b);
}

const outlineOf = (b: Block) => b.base.flatMap((p) => [seen(p, b.from), seen(p, b.to)]);

/** From the furthest to the nearest, so that each is drawn over what it hides. */
function byDepth<T extends Block>(blocks: readonly T[]): T[] {
  const boxes = blocks.map((b) => boxOf(outlineOf(b)));
  const behind = blocks.map((a, i) => blocks.flatMap((b, k) => (k !== i && overlap(boxes[i]!, boxes[k]!) > 0 && nearer(a, b) > 0 ? [k] : [])));
  const [out, done] = [[] as T[], new Set<number>()];
  const visit = (i: number, on: ReadonlySet<number>) => {
    if (done.has(i) || on.has(i)) return;
    for (const k of behind[i]!) visit(k, new Set([...on, i]));
    if (!done.has(i)) (done.add(i), out.push(blocks[i]!));
  };
  blocks.forEach((_, i) => visit(i, new Set()));
  return out;
}

const ROUND = 24;

function sceneOf({ plan, placed, heights, ceilingMm }: RoomViewInput, corner: ViewCorner): Scene {
  const rooms = eachRoom(plan).filter((r) => r.room.length >= 3 && hasWalls(r));
  // Square to the room, however it lies on the page.
  const right = roomOf(rooms[0]!)!.ways[1].out;
  const turn = Math.atan2(right.y, right.x) + (corner * Math.PI) / 2;
  const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
  const way = (v: Pt): Pt => ({ x: v.x * cos + v.y * sin, y: -v.x * sin + v.y * cos });
  const at = (p: Pt): Pt => {
    const q = way(p);
    return { x: q.x * plan.mmPerUnit, y: q.y * plan.mmPerUnit };
  };
  const floors = rooms.map((r) => r.room.map(at));

  const walls = rooms.flatMap((r) => {
    const n = r.room.length;
    const outer = outerCornersOf(r);
    const cuts = openingsOnWalls(r);
    const own = r.room.map((_, i): Wall | null => {
      const line = noWall(r, i) ? null : wallLine(r.room, i);
      const next = (i + 1) % n;
      if (!line) return null;
      const [p, q] = [outer[i]!.at(-1), outer[next]![0]];
      if (!p || !q) return null;
      const [a, b, outA, outB] = [r.room[i]!, r.room[next]!, p, q].map(at) as [Pt, Pt, Pt, Pt];
      const out = way(line.out);
      const thick = Math.abs(dot(minus(outA, a), out));
      const past = (e: Pt): Pt => ({ x: e.x + out.x * thick, y: e.y + out.y * thick });
      const holes = cuts
        .filter((c) => c.wall === i)
        .map(({ opening, from, to }) => {
          const h = openingHeights({ kind: opening.kind, fromMm: 0, toMm: 0 }, ceilingMm);
          const [s, t] = [at(from), at(to)];
          return { kind: opening.kind, a: s, b: t, outA: past(s), outB: past(t), from: h.fromMm, to: h.toMm };
        });
      return { a, b, outA, outB, base: [a, b, outB, outA], from: 0, to: ceilingMm, solid: faces(out) < -0.05 && !hides(a, b, thick, floors, ceilingMm), bareA: true, bareB: true, holes };
    });
    own.forEach((w, i) => {
      if (!w) return;
      w.bareA = !own[(i + n - 1) % n]?.solid;
      w.bareB = !own[(i + 1) % n]?.solid;
    });
    return own.filter((w) => w !== null);
  });

  const devices = placed.flatMap((d): Device[] => {
    const height = heights.get(d.id);
    if (!height) return [];
    const c = at(d);
    const t = (d.angle * Math.PI) / 180;
    const [side, front] = [way({ x: Math.cos(t), y: Math.sin(t) }), way({ x: -Math.sin(t), y: Math.cos(t) })];
    const [w, h] = [d.size.widthMm / 2, d.size.depthMm / 2];
    const spot = (x: number, y: number): Pt => ({ x: c.x + side.x * x + front.x * y, y: c.y + side.y * x + front.y * y });
    const base = d.size.round
      ? Array.from({ length: ROUND }, (_, i) => spot(Math.cos((i / ROUND) * 2 * Math.PI) * w, Math.sin((i / ROUND) * 2 * Math.PI) * w))
      : [spot(-w, -h), spot(w, -h), spot(w, h), spot(-w, h)];
    return [{ d, height, front, base, from: height.fromMm, to: height.toMm }];
  });
  return { floors, walls: byDepth(walls), devices: byDepth(devices) };
}

/** Whether a wall on the far side would stand in front of a room: one behind it, or another part of its own. */
function hides(a: Pt, b: Pt, thick: number, floors: readonly Pt[][], ceilingMm: number): boolean {
  const spots = [0.05, 0.2, 0.35, 0.5, 0.65, 0.8, 0.95].map((t) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }));
  // A step back on the floor goes up the drawing by as much, so a wall covers as far back as it is high.
  const steps = Array.from({ length: 12 }, (_, i) => thick * 1.5 + 50 + ((ceilingMm - 100) * (i + 1)) / 12);
  return spots.filter((p) => steps.some((s) => floors.some((f) => isIn({ x: p.x - s, y: p.y - s }, f)))).length >= 2;
}

/** How many devices a corner shows: those that face it, and aren't behind others. */
function shows({ devices }: Scene): number {
  const boxes = devices.map((d) => boxOf(outlineOf(d)));
  return devices.filter((d, i) => {
    if (d.height.on === "wall" && faces(d.front) < 0) return false;
    const covered = boxes.slice(i + 1).reduce((sum, b) => sum + overlap(boxes[i]!, b), 0);
    return covered < 0.6 * Math.max(1, boxes[i]!.w * boxes[i]!.h);
  }).length;
}

/** The corner that shows the most devices; of several, the first. */
export function bestCorner(input: RoomViewInput): ViewCorner {
  return VIEW_CORNERS.map((c) => ({ c, n: shows(sceneOf(input, c)) })).reduce((a, b) => (b.n > a.n ? b : a)).c;
}

// ── On paper ────────────────────────────────────────────────────────────────

export interface RoomViewLook {
  corner?: number;
  /** Only the room and its devices, without tags and notes. */
  plain?: boolean;
}

/** The view as a picture as large as `room`, in millimetres of paper. A plain one is only as high as it needs to be. */
export function roomViewSvg(input: RoomViewInput, unit: PackageContent["doc"]["unit"], room: { width: number; height: number }, { corner, plain }: RoomViewLook = {}): string {
  const { floors, walls, devices } = sceneOf(input, (corner as ViewCorner | undefined) ?? bestCorner(input));
  const all = boxOf([...walls, ...devices].flatMap(outlineOf).concat(floors.flat().map((p) => seen(p))));
  const edge = plain ? 0.5 : EDGE;
  const space = plain ? { width: room.width, height: Math.min(room.height, ((room.width - 2 * edge) * all.h) / Math.max(1, all.w) + 2 * edge) } : room;
  const usual = [...new Set(devices.filter((d) => d.height.usual).map((d) => d.d.ref))];
  const holes = new Set(walls.flatMap((w) => w.holes.map((h) => h.kind)));
  const guessed = [...(holes.has("door") || holes.has("gap") ? ["doors"] : []), ...(holes.has("window") ? ["windows"] : [])].join(" and ");
  const notes = plain
    ? []
    : [
        input.ceilingKnown ? `Ceiling ${formatLength(input.ceilingMm, unit)}.` : `The ceiling height isn't set, so it is drawn at a usual ${formatLength(input.ceilingMm, unit)}.`,
        ...(guessed ? [`Heights of ${guessed} are the usual ones.`] : []),
        ...(usual.length ? [`At a usual height, as none is set: ${usual.length > 8 ? `${usual.slice(0, 8).join(", ")} and ${usual.length - 8} more` : usual.join(", ")}.`] : []),
        ...(devices.some((d) => d.d.size.typical || d.d.size.typicalFront) ? ["Dashed: the typical size for its type."] : []),
        ...(input.left ? [`${input.left === 1 ? "1 device isn't" : `${input.left} devices aren't`} on the floor plan yet, so not shown here.`] : []),
      ];
  const lines = wrap(notes, (space.width - 2 * edge) / (NOTE * 0.56));
  const foot = lines.length ? lines.length * NOTE_LINE + 4 : 0;
  // Tags around the drawing need some of the paper too.
  const inner = { x: edge, y: edge, w: space.width - 2 * edge, h: space.height - 2 * edge - foot };
  const scale = Math.min(inner.w / Math.max(1, all.w), inner.h / Math.max(1, all.h));
  const off = { x: inner.x + (inner.w - all.w * scale) / 2 - all.x * scale, y: inner.y + (inner.h - all.h * scale) / 2 - all.y * scale };
  const on = (p: Pt, z = 0): Pt => {
    const s = seen(p, z);
    return { x: off.x + s.x * scale, y: off.y + s.y * scale };
  };
  const n = (v: number) => String(Math.round(v * 100) / 100);
  const ring = (pts: readonly Pt[]) => `M${pts.map((p) => `${n(p.x)} ${n(p.y)}`).join("L")}Z`;
  const shape = (d: string, fill: string, stroke = "none", width = 0, more = "") => `<path d="${d}" fill="${fill}"${stroke === "none" ? "" : ` stroke="${stroke}" stroke-width="${width}" stroke-linejoin="round"`}${more}/>`;
  /** An upright face from one place to another. */
  const face = (a: Pt, b: Pt, from: number, to: number) => ring([on(a, from), on(b, from), on(b, to), on(a, to)]);
  const flat = (pts: readonly Pt[], z: number) => ring(pts.map((p) => on(p, z)));
  const line = plain ? 0.15 : 0.25;

  const ground = shape(floors.map((f) => flat(f, 0)).join(""), N[50], P.line, line) + walls.filter((w) => !w.solid).map((w) => shape(flat(w.base, 0), N[200])).join("");

  const solid = walls.filter((w) => w.solid).map((w) => {
    const u = minus(w.b, w.a);
    // Which way the inside of the wall is, to shade it by.
    const lit = -(w.outA.x - w.a.x + w.outB.x - w.b.x) < -(w.outA.y - w.a.y + w.outB.y - w.b.y);
    const [side, reveal] = lit ? [N[75], N[250]] : [N[200], N[100]];
    const through = w.holes.map((h) => {
      const sill = shape(flat([h.a, h.b, h.outB, h.outA], h.from), h.from ? N[300] : N[50], P.ink, line * 0.6);
      const jamb = faces(u) > 0 ? face(h.a, h.outA, h.from, h.to) : face(h.b, h.outB, h.from, h.to);
      const mid = (p: Pt, q: Pt): Pt => ({ x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 });
      const [ga, gb] = [mid(h.a, h.outA), mid(h.b, h.outB)];
      const glass = h.kind === "window" ? shape(face(ga, gb, h.from, h.to), palette.info[100], P.grey, line * 0.6, ' fill-opacity="0.7"') : "";
      return sill + shape(jamb, reveal, P.ink, line * 0.6) + glass;
    });
    const caps = [
      ...(w.bareA && faces(minus(w.a, w.b)) > 0 ? [face(w.a, w.outA, 0, w.to)] : []),
      ...(w.bareB && faces(minus(w.b, w.a)) > 0 ? [face(w.b, w.outB, 0, w.to)] : []),
    ].map((d) => shape(d, reveal, P.ink, line));
    const inside = face(w.a, w.b, 0, w.to) + w.holes.map((h) => face(h.a, h.b, h.from, h.to)).join("");
    return `<g class="rv-wall">${through.join("")}${caps.join("")}${shape(inside, side, P.ink, line, ' fill-rule="evenodd"')}${shape(flat(w.base, w.to), N[400], P.ink, line)}</g>`;
  });

  const clear = walls.filter((w) => !w.solid).map((w) => {
    const look = (d: string, opacity: number) => shape(d, N[400], P.grey, line * 0.7, ` fill-opacity="${opacity}" fill-rule="evenodd"`);
    const outside = face(w.outA, w.outB, 0, w.to) + w.holes.map((h) => face(h.outA, h.outB, h.from, h.to)).join("");
    return `<g class="rv-wall near">${look(outside, 0.1)}${look(flat(w.base, w.to), 0.3)}</g>`;
  });

  // What hangs or is on a table has a line down to its place on the floor.
  const drops = devices
    .filter((d) => (d.height.on === "ceiling" || d.height.on === "table") && d.from > 50)
    .map((d) => {
      const c = d.base.reduce((s, p) => ({ x: s.x + p.x / d.base.length, y: s.y + p.y / d.base.length }), { x: 0, y: 0 });
      const [p, q] = [on(c, 0), on(c, d.from)];
      return `<line x1="${n(p.x)}" y1="${n(p.y)}" x2="${n(q.x)}" y2="${n(q.y)}" stroke="${P.grey}" stroke-width="${line * 0.6}" stroke-dasharray="0.8 0.8"/><circle cx="${n(p.x)}" cy="${n(p.y)}" r="0.4" fill="${P.grey}"/>`;
    });

  const blocks = devices.map((d) => {
    const dash = d.d.size.typical || d.d.size.typicalFront ? ` stroke-dasharray="${GUESS}"` : "";
    const edges = (path: string, fill: string) => shape(path, fill, G[900], line * 0.8, dash);
    const top = edges(flat(d.base, d.to), G[150]);
    const title = plain ? "" : `<title>${esc(`${d.d.ref} ${d.d.name}`)}</title>`;
    const tall = d.to - d.from > 1;
    let sides = "";
    if (tall && d.d.size.round) {
      // The near half of its rim, down one side and back up the other.
      const pts = d.base.map((p) => ({ p, x: seen(p).x }));
      const [l, r] = [pts.reduce((a, b) => (b.x < a.x ? b : a)), pts.reduce((a, b) => (b.x > a.x ? b : a))];
      const mid = seen({ x: (l.p.x + r.p.x) / 2, y: (l.p.y + r.p.y) / 2 }).y;
      const near = pts.filter((e) => e === l || e === r || seen(e.p).y > mid).sort((a, b) => a.x - b.x).map((e) => e.p);
      sides = edges(ring([...near.map((p) => on(p, d.from)), ...near.reverse().map((p) => on(p, d.to))]), G[300]);
    } else if (tall) {
      const c = d.base;
      sides = c
        .map((p, i) => {
          const q = c[(i + 1) % c.length]!;
          // Out from the middle, across this side.
          const out = minus({ x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 }, { x: (c[0]!.x + c[2]!.x) / 2, y: (c[0]!.y + c[2]!.y) / 2 });
          if (faces(out) <= 1e-6) return "";
          const screen = d.d.icon === "display" && i === 2;
          return edges(face(p, q, d.from, d.to), screen ? G[800] : out.y > out.x ? G[250] : G[350]);
        })
        .join("");
    }
    return `<g class="rv-device" data-key="${esc(d.d.key)}">${title}${sides}${top}</g>`;
  });

  const tags = plain ? "" : tagsSvg(devices.map((d) => ({ ref: d.d.ref, box: boxOf(d.base.flatMap((p) => [on(p, d.from), on(p, d.to)])) })), space, foot, n);
  const text = lines.map((s, i) => `<text class="rv-note" x="${edge}" y="${n(space.height - edge - (lines.length - 1 - i) * NOTE_LINE)}" font-size="${NOTE}" font-family="${SANS}" fill="${P.grey}">${esc(s)}</text>`).join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" class="room-view" viewBox="0 0 ${n(space.width)} ${n(space.height)}">${ground}${solid.join("")}${drops.join("")}${blocks.join("")}${clear.join("")}${tags}${text}</svg>`;
}

/** Each device's tag by its block, where nothing else is, with a line to it when it is further off. */
function tagsSvg(list: { ref: string; box: Box }[], space: { width: number; height: number }, foot: number, n: (v: number) => string): string {
  const size = lengthSize(space.width) * 0.8;
  const taken = list.map((t) => t.box);
  const page: Box = { x: 1, y: 1, w: space.width - 2, h: space.height - 2 - foot };
  const tags: Box[] = [];
  return list
    .map(({ ref, box }) => {
      const [w, h] = [ref.length * size * 0.62, size];
      const c = { x: box.x + box.w / 2, y: box.y + box.h / 2 };
      const ways = [[0, -1], [1, 0], [-1, 0], [0, 1], [1, -1], [-1, -1], [1, 1], [-1, 1]] as const;
      const spots = [0, 1, 2, 3].flatMap((far) =>
        ways.map(([x, y], i) => {
          const at = { x: c.x + x * (box.w / 2 + 0.8 + w / 2 + far * size), y: c.y + y * (box.h / 2 + 0.6 + h / 2 + far * size * 1.3) };
          const own = { x: at.x - w / 2, y: at.y - h / 2, w, h };
          const over = tags.reduce((s, t) => s + overlap(own, t), 0) * 40 + taken.reduce((s, t) => s + overlap(own, t), 0) * 4 + (w * h - overlap(own, page)) * 40;
          return { at, own, far, cost: over + far * 3 + i * 0.1 };
        }),
      );
      const best = spots.reduce((a, b) => (b.cost < a.cost - 1e-6 ? b : a));
      tags.push(best.own);
      const to = { x: Math.min(best.own.x + w, Math.max(best.own.x, c.x)), y: best.at.y < c.y ? best.own.y + h : best.own.y };
      const lead = best.far ? `<line x1="${n(c.x)}" y1="${n(c.y)}" x2="${n(to.x)}" y2="${n(to.y)}" stroke="${P.ink}" stroke-width="0.15"/>` : "";
      return `${lead}<text class="rv-tag" x="${n(best.at.x)}" y="${n(best.at.y + size * 0.35)}" font-size="${n(size)}" font-family="${MONO}" text-anchor="middle" fill="${P.ink}" stroke="${P.white}" stroke-width="${n(size / 4)}" stroke-linejoin="round" paint-order="stroke">${esc(ref)}</text>`;
    })
    .join("");
}

/** Sentences over as many lines as they take. */
function wrap(sentences: readonly string[], most: number): string[] {
  const out: string[] = [];
  for (const word of sentences.join(" ").split(" ").filter(Boolean)) {
    const last = out.at(-1);
    if (last !== undefined && last.length + 1 + word.length <= most) out[out.length - 1] = `${last} ${word}`;
    else out.push(word);
  }
  return out;
}

/** The flowmaps whose rooms can be on the cover in 3D, in the order of their floor plans. */
export const coverViewsOf = (content: PackageContent): string[] => content.doc.parts.flatMap((p) => (p.kind === "floor" && canView(p.plan) && content.flowmaps[p.optionId] ? [p.optionId] : []));

/** The room on the cover, seen from the same corner as on its own sheet, or nothing. */
export function coverViewSvg(content: PackageContent, room: { width: number; height: number }): string | null {
  const { doc } = content;
  if (!content.coverViews || doc.coverView === null) return null;
  const can = coverViewsOf(content);
  const optionId = can.find((o) => o === doc.coverView) ?? can[0];
  if (!optionId) return null;
  return packageRoomView(content, { optionId, corner: doc.parts.find((p) => p.kind === "view" && p.optionId === optionId)?.corner }, room, true);
}

/** The view a part of a package draws. */
export const packageRoomView = (content: PackageContent, part: Pick<PackagePart, "optionId" | "corner">, space: { width: number; height: number }, plain = false): string | null => {
  const input = roomViewInput(content, part.optionId);
  return input && roomViewSvg(input, content.doc.unit, space, { corner: part.corner, plain });
};
