import type { PackageContent } from "@signal/core";
import { palette } from "@signal/tokens";
import { isIn } from "./floorPlan";
import { bestCorner, boxOf, byDepth, canView, dot, minus, roomViewInput, sceneOf, type Block, type Pt, type RoomDevice, type RoomViewInput, type RoomWall, type ViewCorner } from "./roomView";
import { esc } from "./svg";

/*
 * The room on the cover of a drawing package, as it could look once it is built
 * (Aditya, 2026-12-26): in perspective from above one of its corners, with
 * painted walls, a wood floor, daylight, and devices that look like what they
 * are. The 3D view on its own sheet stays a technical drawing.
 *
 * It is drawn from the floor plan like every other sheet. Everything is a flat
 * shape, with no filters or see-through gradients, so it prints sharp.
 */

const N = palette.neutral;
const W = palette.warning;
const WHITE = palette.print.white;

/** Under the picture, as the devices are no one's in particular (Aditya, 2026-12-26). */
export const COVER_VIEW_NOTE = "Illustrative. Devices are not shown as the exact models.";

/** Boards on the floor, wider in a hall so that they don't turn into a gray. */
const BOARD = { wide: 190, long: 1900, most: 46 };
const TABLE = { margins: [420, 300, 180, 60], top: 40, leg: 60, inset: 90 };
const SKIRTING = 90;
const FLUSH = 25;

interface Face {
  /** A place on it, from its top left as someone in front of it sees it, in shares of its width and height. */
  at: (u: number, v: number) => string;
  /** In millimetres. */
  w: number;
  h: number;
}
interface Table extends Block {
  table: true;
}
type Thing = RoomDevice | Table;

const n = (v: number) => String(Math.round(v * 100) / 100);
const middleOf = (pts: readonly Pt[]): Pt => pts.reduce((s, p) => ({ x: s.x + p.x / pts.length, y: s.y + p.y / pts.length }), { x: 0, y: 0 });
const shape = (d: string, fill: string, opacity = 1) => `<path d="${d}" fill="${fill}"${opacity < 1 ? ` fill-opacity="${opacity}"` : ""}/>`;
const edged = (d: string, fill: string, stroke: string, width = 0.12) => `<path d="${d}" fill="${fill}" stroke="${stroke}" stroke-width="${width}" stroke-linejoin="round"/>`;
/** Always the same for the same number, so that a room keeps its floor. */
const scatter = (i: number) => {
  const x = Math.sin(i * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};

/** The room as a picture as wide as `space`, and as high as it needs to be up to that. */
export function realRoomSvg(input: RoomViewInput, space: { width: number; height: number }, corner?: number): string {
  const scene = sceneOf(input, (corner as ViewCorner | undefined) ?? bestCorner(input));
  const { ceilingMm } = input;
  const { floors } = scene;
  const ground = boxOf(floors.flat());

  // ── Where it is seen from ───────────────────────────────────────────────
  // Out past the near corner and well above the walls, a little more along the short way of the room.
  const span = Math.hypot(ground.w, ground.h);
  const target = { x: ground.x + ground.w / 2, y: ground.y + ground.h / 2, z: ceilingMm * 0.35 };
  const around = (Math.PI / 180) * (45 + 11 * Math.max(-1, Math.min(1, (2 * (ground.w - ground.h)) / (ground.w + ground.h))));
  const pitch = (Math.PI / 180) * 33;
  const far = span * 1.25 + ceilingMm;
  const eye = { x: target.x + Math.cos(around) * Math.cos(pitch) * far, y: target.y + Math.sin(around) * Math.cos(pitch) * far, z: target.z + Math.sin(pitch) * far };
  /** A place in the room, `z` off the floor, as the eye has it. */
  const seen = (p: Pt, z = 0): Pt => {
    const [x, y, h] = [p.x - eye.x, p.y - eye.y, z - eye.z];
    const ahead = -(x * Math.cos(around) + y * Math.sin(around));
    const depth = ahead * Math.cos(pitch) - h * Math.sin(pitch);
    const up = ahead * Math.sin(pitch) + h * Math.cos(pitch);
    return { x: ((x * Math.sin(around) - y * Math.cos(around)) * far) / depth, y: (-up * far) / depth };
  };
  /** Whether a side at `p` that faces `out` can be seen. */
  const facesEye = (p: Pt, out: Pt) => dot(minus(eye, p), out) > 0;
  const outlineOf = (b: Block) => b.base.flatMap((p) => [seen(p, b.from), seen(p, b.to)]);
  /** Which of two blocks is nearer: more than 0 for `a`. */
  const nearer = (a: Block, b: Block): number => {
    const slack = 5;
    if (a.from >= b.to - slack) return eye.z > a.from ? 1 : -1;
    if (b.from >= a.to - slack) return eye.z > b.from ? -1 : 1;
    // With one on either side of a line, the nearer one is on the eye's.
    const parted = (p: Block, q: Block): number => {
      const mid = middleOf(p.base);
      for (const [i, c] of p.base.entries()) {
        const e = minus(p.base[(i + 1) % p.base.length]!, c);
        const long = Math.hypot(e.x, e.y);
        if (long < 1e-6) continue;
        const side = { x: e.y / long, y: -e.x / long };
        const out = dot(side, minus(c, mid)) < 0 ? { x: -side.x, y: -side.y } : side;
        if (q.base.every((k) => dot(minus(k, c), out) >= -slack)) return facesEye(c, out) ? -1 : 1;
      }
      return 0;
    };
    const away = (p: Block) => Math.hypot(middleOf(p.base).x - eye.x, middleOf(p.base).y - eye.y);
    return parted(a, b) || -parted(b, a) || away(b) - away(a);
  };

  // ── What stands ─────────────────────────────────────────────────────────
  const inward = (w: RoomWall): Pt => {
    const v = minus(w.a, w.outA);
    const e = minus(w.b, w.a);
    const long = Math.hypot(e.x, e.y) || 1;
    const side = { x: -e.y / long, y: e.x / long };
    return dot(side, v) < 0 ? { x: -side.x, y: -side.y } : side;
  };
  /** Whether a wall would stand in front of a floor: where a look past it, at any height, ends on one. */
  const hides = (w: RoomWall) => {
    const out = inward(w);
    const spots = [0.05, 0.2, 0.35, 0.5, 0.65, 0.8, 0.95].map((t) => ({ x: w.outA.x + (w.outB.x - w.outA.x) * t, y: w.outA.y + (w.outB.y - w.outA.y) * t }));
    const steps = Array.from({ length: 12 }, (_, i) => ((ceilingMm - 100) * (i + 1)) / 12);
    return (
      spots.filter((p) =>
        steps.some((z) => {
          const t = z / (eye.z - z);
          const end = { x: p.x + (p.x - eye.x) * t - out.x * 50, y: p.y + (p.y - eye.y) * t - out.y * 50 };
          return floors.some((f) => isIn(end, f));
        }),
      ).length >= 2
    );
  };
  const up = new Set(scene.walls.filter((w) => facesEye(w.a, inward(w)) && !hides(w)));
  const walls = byDepth([...up], outlineOf, nearer);
  const cut = scene.walls.filter((w) => !up.has(w));
  // Of what is set into the ceiling, only the part below it shows.
  const devices = scene.devices.map((d) => (d.height.on === "ceiling" && (d.d.icon === "speaker" || d.d.icon === "wifi") && d.to >= ceilingMm - 5 ? { ...d, from: Math.max(d.from, d.to - FLUSH) } : d));
  const things = byDepth<Thing>([...devices, ...tableOf(devices, floors)], outlineOf, nearer);

  // ── On paper ────────────────────────────────────────────────────────────
  const all = boxOf([...walls, ...things].flatMap(outlineOf).concat(scene.walls.flatMap((w) => w.base.map((p) => seen(p))), floors.flat().map((p) => seen(p))));
  const edge = 0.5;
  const height = Math.min(space.height, ((space.width - 2 * edge) * all.h) / Math.max(1, all.w) + 2 * edge);
  const scale = Math.min((space.width - 2 * edge) / Math.max(1, all.w), (height - 2 * edge) / Math.max(1, all.h));
  const off = { x: (space.width - all.w * scale) / 2 - all.x * scale, y: (height - all.h * scale) / 2 - all.y * scale };
  const place = (s: Pt) => `${n(off.x + s.x * scale)} ${n(off.y + s.y * scale)}`;
  const on = (p: Pt, z = 0): string => place(seen(p, z));
  const ring = (pts: readonly string[]) => `M${pts.join("L")}Z`;
  const flat = (pts: readonly Pt[], z = 0) => ring(pts.map((p) => on(p, z)));
  const upright = (a: Pt, b: Pt, from: number, to: number) => ring([on(a, from), on(b, from), on(b, to), on(a, to)]);
  const between = (a: Pt, b: Pt, t: number): Pt => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
  const faceOf = (left: Pt, right: Pt, from: number, to: number): Face => ({ at: (u, v) => on(between(left, right, u), to + (from - to) * v), w: Math.hypot(right.x - left.x, right.y - left.y), h: to - from });

  // ── The floor and the light on it ───────────────────────────────────────
  const outline = floors.map((f) => flat(f)).join("");
  const id = `cv-floor-${[...outline].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7).toString(36)}`;
  // Along the longer way of the room.
  const long = ground.w >= ground.h;
  const [run, rise] = long ? [ground.w, ground.h] : [ground.h, ground.w];
  const wide = Math.max(BOARD.wide, rise / BOARD.most);
  const length = (BOARD.long * wide) / BOARD.wide;
  const board = (from: number, to: number, row: number) => {
    const at = (s: number, t: number): Pt => (long ? { x: ground.x + s, y: ground.y + t } : { x: ground.x + t, y: ground.y + s });
    const [t0, t1] = [row * wide, Math.min(rise, (row + 1) * wide)];
    return flat([at(from, t0), at(to, t0), at(to, t1), at(from, t1)]);
  };
  const boards = Array.from({ length: Math.ceil(rise / wide) }, (_, row) => {
    const out: string[] = [];
    for (let s = -scatter(row) * length, i = 0; s < run; s += length, i++) out.push(edged(board(Math.max(0, s), Math.min(run, s + length), row), [W[100], W[150], W[150]][Math.floor(scatter(row * 57 + i) * 3)]!, W[200], 0.1));
    return out.join("");
  }).join("");
  // The sun is on one side only: that with the most glass.
  const glassOf = (w: RoomWall) => w.holes.filter((h) => h.kind === "window").reduce((s, h) => s + Math.hypot(h.b.x - h.a.x, h.b.y - h.a.y), 0);
  const sunny = walls.reduce<RoomWall | undefined>((best, w) => (glassOf(w) > (best ? glassOf(best) : 0) ? w : best), undefined);
  const sun = (sunny ? walls.filter((w) => dot(inward(w), inward(sunny)) > 0.9) : []).flatMap((w) => {
    const into = inward(w);
    const fall = (p: Pt, z: number): Pt => ({ x: p.x + into.x * z * 1.15 - into.y * z * 0.35, y: p.y + into.y * z * 1.15 + into.x * z * 0.35 });
    return w.holes.filter((h) => h.kind === "window").flatMap((h) => panes(h.a, h.b).map(([p, q]) => shape(flat([fall(p, h.from + 60), fall(q, h.from + 60), fall(q, h.to - 60), fall(p, h.to - 60)]), WHITE, 0.45)));
  });
  /** Soft, from a few flat shapes on top of each other: wider and fainter the higher something is. */
  const shadow = (b: Block) => {
    const mid = middleOf(b.base);
    const reach = Math.min(320, 45 + b.from * 0.07 + (b.to - b.from) * 0.05);
    const drift = Math.min(160, b.to * 0.06);
    const strength = 0.075 / (1 + b.from / 900);
    return [1, 0.7, 0.42, 0.18].map((k) => {
      const pts = b.base.map((p) => {
        const v = minus(p, mid);
        const r = Math.hypot(v.x, v.y) || 1;
        return { x: p.x + (v.x / r) * reach * k + drift, y: p.y + (v.y / r) * reach * k + drift * 0.6 };
      });
      return shape(flat(pts), N[900], +strength.toFixed(3));
    });
  };
  // Where the walls meet the floor.
  const corners = walls.flatMap((w) => {
    const into = inward(w);
    return [340, 200, 90].map((d) => shape(flat([w.a, w.b, { x: w.b.x + into.x * d, y: w.b.y + into.y * d }, { x: w.a.x + into.x * d, y: w.a.y + into.y * d }]), N[900], 0.035));
  });
  const floor = `<clipPath id="${id}"><path d="${outline}"/></clipPath><g clip-path="url(#${id})">${boards}${sun.join("")}${corners.join("")}${things
    .filter((t) => t.to > 1 && !("d" in t && t.height.on === "table"))
    .flatMap(shadow)
    .join("")}</g>`;
  // The walls left out show where they stand, open at the doors.
  const footings = cut
    .map((w) => shape(flat(w.base), N[300]) + w.holes.filter((h) => !h.from).map((h) => shape(flat([h.a, h.b, h.outB, h.outA]), W[150])).join(""))
    .join("");

  // ── The walls ───────────────────────────────────────────────────────────
  const wallsSvg = walls.map((w) => {
    const into = inward(w);
    // One way is in the light and the other isn't.
    const lit = Math.abs(into.y) > Math.abs(into.x);
    const [paint, reveal] = lit ? [N[75], N[200]] : [N[200], N[100]];
    const line = N[400];
    const openings = w.holes.map((h) => {
      const jamb = facesEye(h.a, minus(h.b, h.a)) ? upright(h.a, h.outA, h.from, h.to) : upright(h.b, h.outB, h.from, h.to);
      const sill = shape(flat([h.a, h.b, h.outB, h.outA], h.from), h.from ? WHITE : W[200]);
      const [ga, gb] = [between(h.a, h.outA, 0.6), between(h.b, h.outB, 0.6)];
      let fill = "";
      if (h.kind === "window")
        fill =
          shape(upright(ga, gb, h.from, h.to), WHITE) +
          panes(ga, gb)
            .map(([p, q]) => {
              const f = faceOf(p, q, h.from + 60, h.to - 60);
              return edged(ring([f.at(0, 0), f.at(1, 0), f.at(1, 1), f.at(0, 1)]), palette.info[100], N[300]) + shape(ring([f.at(0.12, 0), f.at(0.42, 0), f.at(0.12, 1), f.at(0, 1), f.at(0, 0.4)]), WHITE, 0.5);
            })
            .join("");
      if (h.kind === "door") {
        const across = Math.hypot(gb.x - ga.x, gb.y - ga.y);
        const leaves = across > 1200 ? 2 : 1;
        fill = Array.from({ length: leaves }, (_, i) => {
          const f = faceOf(between(ga, gb, i / leaves), between(ga, gb, (i + 1) / leaves), h.from, h.to);
          const u = leaves === 2 && !i ? 0.9 : 0.1;
          const hold = 0.02;
          return edged(ring([f.at(0, 0), f.at(1, 0), f.at(1, 1), f.at(0, 1)]), W[250], W[400]) + shape(ring([f.at(u - hold, 0.47), f.at(u + hold, 0.47), f.at(u + hold, 0.56), f.at(u - hold, 0.56)]), N[700]);
        }).join("");
      }
      return sill + fill + shape(jamb, reveal);
    });
    const joined = (p: Pt) => walls.some((o) => o !== w && [o.a, o.b].some((q) => Math.hypot(q.x - p.x, q.y - p.y) < 5));
    const caps = [
      ...(!joined(w.a) && facesEye(w.a, minus(w.a, w.b)) ? [upright(w.a, w.outA, 0, w.to)] : []),
      ...(!joined(w.b) && facesEye(w.b, minus(w.b, w.a)) ? [upright(w.b, w.outB, 0, w.to)] : []),
    ].map((d) => edged(d, N[250], line));
    const inside = upright(w.a, w.b, 0, w.to) + w.holes.map((h) => upright(h.a, h.b, h.from, h.to)).join("");
    // The skirting stops at doors.
    const along = (p: Pt) => dot(minus(p, w.a), minus(w.b, w.a)) / (dot(minus(w.b, w.a), minus(w.b, w.a)) || 1);
    const stops = w.holes.filter((h) => !h.from).map((h) => [along(h.a), along(h.b)].sort((a, b) => a - b) as [number, number]).sort((a, b) => a[0] - b[0]);
    const skirting = [...stops, [1, 1] as [number, number]].map(([from], i) => [i ? stops[i - 1]![1] : 0, from] as const).filter(([s, t]) => t - s > 1e-3).map(([s, t]) => edged(upright(between(w.a, w.b, s), between(w.a, w.b, t), 0, SKIRTING), WHITE, N[250], 0.1));
    const trims = w.holes.filter((h) => h.kind !== "gap").map((h) => `<path d="${h.from ? upright(h.a, h.b, h.from, h.to) : `M${[on(h.a, 0), on(h.a, h.to), on(h.b, h.to), on(h.b, 0)].join("L")}`}" fill="none" stroke="${WHITE}" stroke-width="${n(Math.max(0.3, 60 * scale))}"/>`);
    return `<g class="cv-wall">${openings.join("")}${caps.join("")}<path d="${inside}" fill="${paint}" fill-rule="evenodd" stroke="${line}" stroke-width="0.1" stroke-linejoin="round"/>${skirting.join("")}${trims.join("")}${edged(flat(w.base, w.to), N[350], line)}</g>`;
  });

  // ── The devices ─────────────────────────────────────────────────────────
  /** The sides of a block that can be seen, by the index of the corner they start at. */
  const sidesOf = (b: Block) =>
    b.base.flatMap((p, i) => {
      const q = b.base[(i + 1) % b.base.length]!;
      const mid = middleOf(b.base);
      const e = minus(q, p);
      const side = { x: e.y, y: -e.x };
      const out = dot(side, minus(p, mid)) < 0 ? { x: -side.x, y: -side.y } : side;
      return facesEye(p, out) ? [{ i, p, q, lit: Math.abs(out.y) > Math.abs(out.x) }] : [];
    });
  const drum = (d: RoomDevice, body: string, top: string, line: string) =>
    edged(ring(hullOf(d.base.flatMap((p) => [seen(p, d.from), seen(p, d.to)])).map(place)), body, line) + edged(flat(d.base, d.to), top, line);
  const box = (b: Block, [top, light, dark, line]: readonly [string, string, string, string], front?: (f: Face) => string) =>
    sidesOf(b)
      // The front last, as it can have more on it than the others.
      .sort((a, z) => Number(a.i === 2) - Number(z.i === 2))
      .map(({ i, p, q, lit }) => edged(upright(p, q, b.from, b.to), lit ? light : dark, line) + (i === 2 && front ? front(faceOf(q, p, b.from, b.to)) : ""))
      .join("") + edged(flat(b.base, b.to), top, line);
  const part = (f: Face, u0: number, v0: number, u1: number, v1: number) => ring([f.at(u0, v0), f.at(u1, v0), f.at(u1, v1), f.at(u0, v1)]);
  /** A round thing on a face, `r` in millimetres. */
  const dotOn = (f: Face, u: number, v: number, r: number) => ring(Array.from({ length: 16 }, (_, i) => f.at(u + (Math.cos((i / 8) * Math.PI) * r) / f.w, v + (Math.sin((i / 8) * Math.PI) * r) / f.h)));
  /** A face within a frame of so many millimetres. */
  const within = (f: Face, mm: number) => {
    const [u, v] = [Math.min(0.3, mm / f.w), Math.min(0.3, mm / f.h)];
    return part(f, u, v, 1 - u, 1 - v);
  };
  /** On a drum or a tile, from above. */
  const inTop = (d: RoomDevice, share: number) => {
    const mid = middleOf(d.base);
    return flat(d.base.map((p) => between(mid, p, share)), d.to);
  };
  const BLACK = [N[700], N[850], N[900], N[950]] as const;
  const LIGHT = [WHITE, N[100], N[200], N[400]] as const;
  const STEEL = [N[250], N[300], N[350], N[500]] as const;
  const WOOD = [W[250], W[300], W[350], W[450]] as const;

  const draw = (d: RoomDevice): string => {
    const lens = (f: Face, u: number) => {
      const r = Math.min(f.w, f.h) * 0.3;
      return shape(dotOn(f, u, 0.5, r), N[950]) + shape(dotOn(f, u, 0.5, r * 0.6), palette.info[800]) + shape(dotOn(f, u - (r * 0.2) / f.w, 0.5 - (r * 0.25) / f.h, r * 0.2), WHITE, 0.8);
    };
    const grille = (f: Face, fill: string) => shape(within(f, 14), fill);
    switch (d.d.icon) {
      case "display":
        return box(d, BLACK, (f) => shape(within(f, 14), N[825]) + shape(ring([f.at(0.52, 14 / f.h), f.at(0.8, 14 / f.h), f.at(0.5, 1 - 14 / f.h), f.at(0.22, 1 - 14 / f.h)]), N[700], 0.55));
      case "screen":
        return box(d, LIGHT, (f) => shape(part(f, 0, 0, 1, 1), N[850]) + shape(within(f, 45), WHITE));
      case "touchpanel":
        return box(d, BLACK, (f) => shape(within(f, 12), palette.info[850]) + [0, 1, 2].map((i) => shape(part(f, 0.18 + i * 0.23, 0.3, 0.35 + i * 0.23, 0.6), palette.info[300])).join(""));
      case "camera":
        return box(d, BLACK, (f) => lens(f, 0.5));
      case "projector":
        return box(d, LIGHT, (f) => lens(f, 0.7));
      case "videobar":
        return box(d, BLACK, (f) => shape(within(f, 10), N[750]) + lens(f, 0.5));
      case "rack":
        return box(d, BLACK, (f) => {
          const units = Math.max(4, Math.min(24, Math.round(f.h / 90)));
          const [u, v] = [Math.min(0.2, 45 / f.w), Math.min(0.2, 45 / f.h)];
          const row = (1 - 2 * v) / units;
          return (
            shape(part(f, u, v, 1 - u, 1 - v), N[950]) +
            Array.from({ length: units }, (_, i) => shape(part(f, u * 1.4, v + row * (i + 0.12), 1 - u * 1.4, v + row * (i + 0.88)), i % 4 === 3 ? N[800] : N[700]) + (i % 4 === 3 ? "" : shape(part(f, 1 - u * 2.6, v + row * (i + 0.4), 1 - u * 2.1, v + row * (i + 0.62)), palette.primary[500]))).join("")
          );
        });
      case "speaker":
        if (d.d.size.round) return drum(d, N[250], WHITE, N[400]) + edged(inTop(d, 0.8), N[150], N[350], 0.1) + shape(inTop(d, 0.3), N[250]);
        return box(d, d.height.on === "ceiling" ? LIGHT : BLACK, (f) => grille(f, d.height.on === "ceiling" ? N[300] : N[750]));
      case "microphone":
        if (d.height.on === "ceiling") return (d.d.size.round ? drum(d, N[250], WHITE, N[400]) : box(d, LIGHT)) + edged(inTop(d, 0.86), N[75], N[300], 0.1);
        return (d.d.size.round ? drum(d, N[850], N[700], N[950]) : box(d, BLACK)) + shape(inTop(d, 0.6), N[800]);
      case "wifi":
        return (d.d.size.round ? drum(d, N[250], WHITE, N[400]) : box(d, LIGHT)) + shape(inTop(d, 0.2), palette.primary[400]);
      case "box":
        return d.to - d.from > 1 ? box(d, STEEL) + edged(inTop(d, 0.75), N[200], N[500], 0.1) : edged(flat(d.base, d.to), N[350], N[600]) + edged(inTop(d, 0.8), N[250], N[500], 0.1);
      case "plate":
      case "power":
        return d.to - d.from > 1 ? box(d, LIGHT, (f) => [0.3, 0.7].map((v) => shape(dotOn(f, 0.5, v, Math.min(f.w, f.h) * 0.12), N[600])).join("")) : edged(flat(d.base, d.to), N[200], N[500]);
      case "lectern":
      case "furniture":
        return box(d, WOOD);
      default:
        return d.to - d.from > 1 ? (d.d.size.round ? drum(d, N[300], N[200], N[500]) : box(d, STEEL)) : edged(flat(d.base, d.to), N[300], N[500]);
    }
  };
  const drawTable = (t: Table) => {
    const mid = middleOf(t.base);
    const legs = byDepth(
      t.base.map((c): Block => {
        const v = minus(mid, c);
        const at = { x: c.x + Math.sign(v.x) * TABLE.inset, y: c.y + Math.sign(v.y) * TABLE.inset };
        const r = TABLE.leg / 2;
        return { base: [{ x: at.x - r, y: at.y - r }, { x: at.x + r, y: at.y - r }, { x: at.x + r, y: at.y + r }, { x: at.x - r, y: at.y + r }], from: 0, to: t.to - TABLE.top };
      }),
      outlineOf,
      nearer,
    );
    return `<g class="cv-table">${legs.map((l) => box(l, BLACK)).join("")}${box({ ...t, from: t.to - TABLE.top }, WOOD)}</g>`;
  };

  const drawn = things.map((t) => ("table" in t ? drawTable(t) : `<g class="cv-device" data-key="${esc(t.d.key)}">${draw(t)}</g>`));
  return `<svg xmlns="http://www.w3.org/2000/svg" class="cover-room" viewBox="0 0 ${n(space.width)} ${n(height)}">${footings}${floor}${wallsSvg.join("")}${drawn.join("")}</svg>`;
}

/** The outline around these places. */
function hullOf(pts: readonly Pt[]): Pt[] {
  const sorted = [...pts].sort((a, b) => a.x - b.x || a.y - b.y);
  const half = (list: readonly Pt[]) => {
    const out: Pt[] = [];
    for (const p of list) {
      while (out.length > 1 && (out.at(-1)!.x - out.at(-2)!.x) * (p.y - out.at(-2)!.y) - (out.at(-1)!.y - out.at(-2)!.y) * (p.x - out.at(-2)!.x) <= 0) out.pop();
      out.push(p);
    }
    return out.slice(0, -1);
  };
  return [...half(sorted), ...half(sorted.reverse())];
}

/** A window's panes, between its frame and the bars in it. */
function panes(a: Pt, b: Pt): [Pt, Pt][] {
  const across = Math.hypot(b.x - a.x, b.y - a.y);
  const count = Math.max(1, Math.round(across / 1100));
  const bar = Math.min(0.2 / count, 30 / Math.max(1, across));
  const at = (t: number): Pt => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
  return Array.from({ length: count }, (_, i) => [at(i / count + bar), at((i + 1) / count - bar)]);
}

/**
 * A plain table under what is on one, as a room's floor plan has none and
 * nothing hangs in the air. It keeps clear of the walls and of what stands
 * there. Nothing where a piece of furniture already holds them all up.
 */
function tableOf(devices: readonly RoomDevice[], floors: readonly Pt[][]): Table[] {
  const held = devices.filter((d) => d.d.icon === "furniture" || d.d.icon === "lectern");
  const up = devices.filter((d) => d.height.on === "table" && d.from > 300 && !held.some((f) => isIn(middleOf(d.base), f.base)));
  // Those near each other share one.
  const groups: RoomDevice[][] = [];
  for (const d of up) {
    const near = groups.filter((g) => g.some((o) => Math.hypot(middleOf(o.base).x - middleOf(d.base).x, middleOf(o.base).y - middleOf(d.base).y) < 2200));
    for (const g of near) groups.splice(groups.indexOf(g), 1);
    groups.push([d, ...near.flat()]);
  }
  return groups.map((g) => {
    const b = boxOf(g.flatMap((d) => d.base));
    const least = Math.min(...g.map((d) => d.from));
    const long = b.w >= b.h;
    const tries = TABLE.margins.map((m) => {
      // A table is at least so big, if there is room for it.
      const [w, h] = [Math.max(b.w + 2 * m, m * (long ? 4.4 : 2.4)), Math.max(b.h + 2 * m, m * (long ? 2.4 : 4.4))];
      const [x, y] = [b.x + b.w / 2 - w / 2, b.y + b.h / 2 - h / 2];
      return [{ x, y }, { x: x + w, y }, { x: x + w, y: y + h }, { x, y: y + h }];
    });
    const clear = (base: Pt[]) => {
      const t = boxOf(base);
      return base.every((p) => floors.some((f) => isIn(p, f))) && devices.every((d) => d.height.on === "table" || d.height.on === "ceiling" || d.to < 1 || d.base.every((p) => p.x < t.x || p.x > t.x + t.w || p.y < t.y || p.y > t.y + t.h));
    };
    return { table: true, base: tries.find(clear) ?? tries.at(-1)!, from: 0, to: least };
  });
}

/** The flowmaps whose rooms can be on the cover in 3D, in the order of their floor plans. */
export const coverViewsOf = (content: PackageContent): string[] => content.doc.parts.flatMap((p) => (p.kind === "floor" && canView(p.plan) && content.flowmaps[p.optionId] ? [p.optionId] : []));

/** The room on the cover, seen from the same corner as on its own sheet, or nothing. */
export function coverViewSvg(content: PackageContent, room: { width: number; height: number }): string | null {
  const { doc } = content;
  if (!content.coverViews || doc.coverView === null) return null;
  const can = coverViewsOf(content);
  const optionId = can.find((o) => o === doc.coverView) ?? can[0];
  const input = optionId ? roomViewInput(content, optionId) : null;
  return input && realRoomSvg(input, room, doc.parts.find((p) => p.kind === "view" && p.optionId === optionId)?.corner);
}
