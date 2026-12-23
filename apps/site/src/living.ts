/**
 * The living system: Rigg's own drawing language (areas, speakers with their
 * coverage, displays and cameras, ports in and out, cable runs, a rack) drawn
 * on the page's dot grid, forever forming, working and fading. No text.
 *
 * Every point is a dot of the page grid (x = 50% ± n·pitch, y = n·pitch from
 * the top of the document), so the drawing lands on the faint dots behind it.
 * One canvas per `[data-living]`; the value picks what it shows:
 *   hero      everything: areas, devices, coverage, cables, rack
 *   survey    areas, devices and coverage
 *   flowmap   devices with ports, cable runs and a rack
 *   bom       a rack filling up as devices are wired in
 *   proposals a sheet the layout draws itself onto, then a tick
 *   approval  a sheet that fills with lines, then a large tick: the client's yes
 *   chain     a room, its device and its rack, one run end to end (a whole venue in a wide card)
 *   team      a flowmap with teammates' cursors drifting over it (in a wide card, wired from both sides)
 *   seats     a field of open ports, a few lit: only designers pay
 *   install   a flowmap whose cables carry their ID tags
 * Visitors who ask for reduced motion get one finished frame.
 */
import { grid, motion as ramp, opacity } from "@signal/tokens";
import { startBlocks } from "./blocks";

type Mode = "hero" | "survey" | "flowmap" | "bom" | "proposals" | "approval" | "chain" | "team" | "seats" | "install";
type P = { x: number; y: number };
type Kind = "speaker" | "display" | "camera";
type Device = P & { kind: Kind; reach: number; at: number; dir: number };
type Cable = { pts: P[]; len: number; at: number; dev: number; port: number };
type Layout = { areas: { x: number; y: number; w: number; h: number; at: number }[]; devices: Device[]; cables: Cable[]; rack: { x: number; y: number; h: number; w: number } | null; sheet: { x: number; y: number; w: number; h: number } | null };

/** A colour at zero alpha, so a gradient fades in the colour itself and not through black. */
export function clear(c: string) {
  const h = c.trim();
  if (/^#[0-9a-f]{6}$/i.test(h)) return `rgba(${parseInt(h.slice(1, 3), 16)}, ${parseInt(h.slice(3, 5), 16)}, ${parseInt(h.slice(5, 7), 16)}, 0)`; // ramp-exempt: converts a token colour to zero alpha
  const m = h.match(/^rgba?\(([^,]+),([^,]+),([^,)]+)/);
  return m ? `rgba(${m[1]},${m[2]},${m[3]}, 0)` : h; // ramp-exempt: converts a token colour to zero alpha
}

const PITCH = grid[1];
const ms = (v: string) => (v.endsWith("ms") ? parseFloat(v) : parseFloat(v) * 1000);
const DRAW = ms(ramp.draw);
const LINGER = ms(ramp.linger);
/** One cycle: form (areas, devices, cables), live, fade. Slow on purpose. */
const T = { areas: 0, devices: DRAW, cables: DRAW * 2, live: DRAW * 4, fade: DRAW * 4 + LINGER * 2, end: DRAW * 6 + LINGER * 2 };

const SHOW: Record<Mode, { areas: boolean; coverage: boolean; cables: boolean; rack: boolean; sheet: boolean }> = {
  hero: { areas: true, coverage: true, cables: true, rack: true, sheet: false },
  survey: { areas: true, coverage: true, cables: false, rack: false, sheet: false },
  flowmap: { areas: false, coverage: false, cables: true, rack: true, sheet: false },
  bom: { areas: false, coverage: false, cables: true, rack: true, sheet: false },
  proposals: { areas: true, coverage: true, cables: false, rack: false, sheet: true },
  approval: { areas: false, coverage: false, cables: false, rack: false, sheet: true },
  chain: { areas: true, coverage: true, cables: true, rack: true, sheet: false },
  team: { areas: false, coverage: false, cables: true, rack: true, sheet: false },
  seats: { areas: false, coverage: false, cables: false, rack: false, sheet: false },
  install: { areas: false, coverage: false, cables: true, rack: true, sheet: false },
};

const ease = (t: number) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
const span = (now: number, from: number, dur: number) => ease((now - from) / dur);
const rnd = (a: number, b: number) => a + Math.floor(Math.random() * (b - a + 1));
const pick = <X>(xs: readonly X[]) => xs[Math.floor(Math.random() * xs.length)]!;

function pathLen(pts: P[]) {
  let l = 0;
  for (let i = 1; i < pts.length; i++) l += Math.abs(pts[i]!.x - pts[i - 1]!.x) + Math.abs(pts[i]!.y - pts[i - 1]!.y);
  return l;
}
function pointAt(pts: P[], d: number): P {
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1]!;
    const b = pts[i]!;
    const l = Math.abs(b.x - a.x) + Math.abs(b.y - a.y);
    if (d <= l) return { x: a.x + Math.sign(b.x - a.x) * d, y: a.y + Math.sign(b.y - a.y) * d };
    d -= l;
  }
  return pts[pts.length - 1]!;
}

/** A small composition for a product card: the same language, arranged to fit a card. */
function cardLayout(mode: Mode, cols: number, rows: number): Layout {
  const L: Layout = { areas: [], devices: [], cables: [], rack: null, sheet: null };
  const dev = (x: number, y: number, kind: Kind, i: number, dir = 0): Device => ({ x, y, kind, dir, reach: kind === "speaker" ? rnd(2, 3) : kind === "camera" ? 3 : 0, at: T.devices + i * (DRAW / 4) });
  const ys = (n: number, top: number, bottom: number) => {
    const all: number[] = [];
    for (let y = top; y <= bottom; y++) all.push(y);
    const out: number[] = [];
    while (out.length < n && all.length) out.push(all.splice(Math.floor(Math.random() * all.length), 1)[0]!);
    return out.sort((a, b) => a - b);
  };
  if (mode === "survey" || mode === "proposals") {
    let x0 = 1;
    let y0 = 1;
    let w = cols - 2;
    let h = rows - 2;
    if (mode === "proposals") {
      L.sheet = { x: 1, y: 1, w: cols - 2, h: rows - 2 };
      x0 = 2;
      y0 = 2;
      w = cols - 4;
      h = rows - 5;
    }
    L.areas.push({ x: x0, y: y0, w, h, at: 0 });
    const spots: P[] = [];
    for (let x = x0 + 1; x < x0 + w; x++) for (let y = y0 + 1; y < y0 + h; y++) spots.push({ x, y });
    const n = mode === "survey" ? 3 : 2;
    for (let i = 0; i < n * 8 && L.devices.length < n && spots.length; i++) {
      const p = pick(spots);
      if (L.devices.some((d) => Math.abs(d.x - p.x) + Math.abs(d.y - p.y) < 2)) continue;
      L.devices.push(dev(p.x, p.y, "speaker", L.devices.length));
    }
    if (mode === "survey" && w > 2) L.devices.push(dev(x0 + rnd(1, w - 1), y0, "display", L.devices.length, 1));
    return L;
  }
  if (mode === "chain") {
    const h = Math.min(3, rows - 2);
    L.areas.push({ x: 1, y: 1, w: 2, h, at: 0 });
    const y = 1 + Math.floor(h / 2);
    L.devices.push(dev(2, y, "speaker", 0));
    L.rack = { x: cols - 2, y: 1, h, w: 1 };
    const pts: P[] = [{ x: 2, y }, { x: cols - 2, y }];
    L.cables.push({ pts, len: pathLen(pts), at: T.cables, dev: 0, port: y });
    return L;
  }
  if (mode === "seats") return L;
  if (mode === "approval") {
    const w = Math.min(cols - 2, rows - 2);
    L.sheet = { x: Math.floor((cols - w) / 2), y: 1, w, h: rows - 2 };
    return L;
  }
  if (mode === "team" && cols > 24) {
    // A wide card: the rack in the middle, devices wired in from both sides.
    const n = Math.min(3, rows - 2);
    const r = { x: Math.floor(cols / 2) - 1, y: Math.max(1, Math.floor((rows - n * 2) / 2)), h: Math.min(n * 2, rows - 2), w: 2 };
    L.rack = r;
    const kinds: Kind[] = ["display", "speaker", "camera"];
    for (const side of [0, 1])
      ys(n, 1, rows - 1).forEach((y, i) => {
        const k = side * n + i;
        const x = side ? cols - rnd(2, 5) : rnd(1, 4);
        const port = r.y + Math.min(r.h - 1, i * 2 + side);
        const lane = side ? r.x + r.w + n - i : r.x - n + i;
        const end = side ? r.x + r.w : r.x;
        L.devices.push(dev(x, y, kinds[(i + side) % 3]!, k));
        const pts: P[] = [{ x, y }, { x: lane, y }, { x: lane, y: port }, { x: end, y: port }].filter((p, j, all) => j === 0 || p.x !== all[j - 1]!.x || p.y !== all[j - 1]!.y);
        L.cables.push({ pts, len: pathLen(pts), at: T.cables + k * (DRAW / 6), dev: k, port });
      });
    return L;
  }
  // flowmap, bom, team and install: devices down the left, each on its own lane into a rack on the right.
  const n = mode === "bom" ? Math.min(rows - 3, 4) : Math.min(cols > 18 ? 6 : 3, rows - 2); // a wide card has room for more
  const rack = { x: cols - 2, y: 1, h: rows - 2, w: 1 };
  if (mode !== "bom") rack.y = Math.max(1, Math.floor((rows - n) / 2));
  if (mode !== "bom") rack.h = n;
  L.rack = rack;
  const kinds: Kind[] = ["display", "speaker", "camera", "speaker"];
  ys(n, 1, rows - 2).forEach((y, i) => L.devices.push(dev(1, y, kinds[i % kinds.length]!, i)));
  L.devices.forEach((d, k) => {
    const port = mode === "bom" ? rack.y + rnd(0, rack.h - 1) : rack.y + k;
    const lane = rack.x - n + k;
    const pts: P[] = [{ x: d.x, y: d.y }, { x: lane, y: d.y }, { x: lane, y: port }, { x: rack.x, y: port }].filter(
      (p, j, all) => j === 0 || p.x !== all[j - 1]!.x || p.y !== all[j - 1]!.y,
    );
    L.cables.push({ pts, len: pathLen(pts), at: T.cables + k * (DRAW / 3), dev: k, port });
  });
  return L;
}

/** A new venue: grid units, inside cols × rows. */
function layout(mode: Mode, cols: number, rows: number): Layout {
  // A wide chain card has room for a whole venue: rooms, devices, coverage, cables and rack.
  const wide = mode === "chain" && cols > 18;
  if (wide) mode = "hero";
  if (mode !== "hero") return cardLayout(mode, cols, rows);
  const m = mode as Mode;
  const show = SHOW[m];
  const L: Layout = { areas: [], devices: [], cables: [], rack: null, sheet: null };
  let left = 1;
  let right = cols - 1;
  let top = 1;
  let bottom = rows - 1;
  if (show.sheet) {
    const w = Math.min(cols - 2, Math.round((rows - 2) * 1.4));
    L.sheet = { x: Math.floor((cols - w) / 2), y: 1, w, h: rows - 2 };
    left = L.sheet.x + 1;
    right = L.sheet.x + w - 1;
    top = 2;
    bottom = rows - 2;
  }
  if (show.rack) {
    L.rack = { x: 0, y: 0, h: 0, w: 2 }; // placed once the devices are
    right = Math.max(left + 3, cols - 3 - (m === "hero" ? 8 : 5));
  }
  if (right - left < 3) right = left + 3;
  // Areas: one or two rooms, sometimes an L of two.
  if (show.areas || m === "hero") {
    const w1 = Math.max(3, Math.min(right - left, m === "hero" ? rnd(7, 10) : rnd(4, 8)));
    const h1 = Math.max(3, Math.min(bottom - top, m === "hero" ? rnd(4, 6) : rnd(3, 6)));
    L.areas.push({ x: left, y: top, w: w1, h: h1, at: 0 });
    if (bottom - top - h1 >= 3 && right - left >= 5 && Math.random() < 0.8) {
      const w2 = Math.max(3, Math.min(right - left - 1, rnd(3, 6)));
      L.areas.push({ x: left + rnd(0, right - left - w2), y: top + h1, w: w2, h: Math.min(bottom - top - h1, rnd(3, 4)), at: DRAW / 3 });
    }
  }
  // Devices on the walls and ceilings of the areas (or free on the canvas).
  const spots: { p: P; kind: Kind; dir: number }[] = [];
  const zones = L.areas.length ? L.areas : [{ x: left, y: top, w: Math.max(2, right - left), h: Math.max(2, bottom - top), at: 0 }];
  for (const a of zones) {
    for (let x = a.x + 1; x < a.x + a.w; x++) for (let y = a.y + 1; y < a.y + a.h; y++) spots.push({ p: { x, y }, kind: "speaker", dir: 0 });
    for (let x = a.x + 1; x < a.x + a.w; x++) spots.push({ p: { x, y: a.y }, kind: "display", dir: 1 });
    for (let y = a.y + 1; y < a.y + a.h; y++) spots.push({ p: { x: a.x, y }, kind: "camera", dir: 0 });
  }
  const want = m === "hero" ? rnd(5, 7) : rnd(3, 4);
  const taken = new Set<string>();
  for (let i = 0; i < want * 6 && L.devices.length < want && spots.length; i++) {
    const s = pick(spots);
    const key = `${s.p.x},${s.p.y}`;
    const near = L.devices.some((d) => Math.abs(d.x - s.p.x) + Math.abs(d.y - s.p.y) < 2 || (show.cables && d.y === s.p.y));
    if (taken.has(key) || near) continue;
    taken.add(key);
    const kind: Kind = m === "survey" || m === "proposals" ? (s.kind === "camera" && Math.random() < 0.5 ? "speaker" : s.kind) : s.kind;
    L.devices.push({ ...s.p, kind, dir: s.dir, reach: kind === "speaker" ? rnd(2, 3) : kind === "camera" ? 3 : 0, at: T.devices + L.devices.length * (DRAW / 4) });
  }
  // The rack sits just past the rooms; cables leave each device on its own row,
  // drop down their own lane of dots, and enter the rack a unit each.
  if (show.rack && L.rack) {
    const n = Math.max(1, L.devices.length);
    const edge = Math.max(...L.devices.map((d) => d.x), ...L.areas.map((a) => a.x + a.w), left);
    const h = Math.max(3, Math.min(rows - 2, n + (m === "bom" ? 2 : 1)));
    const ys = L.devices.map((d) => d.y);
    const mid = ys.length ? Math.round((Math.min(...ys) + Math.max(...ys)) / 2) : Math.floor(rows / 2);
    const x = wide ? cols - 3 : Math.min(cols - 3, edge + 2 + (show.cables ? n : 0));
    L.rack = { x, y: Math.max(1, Math.min(rows - 1 - h, mid - Math.floor(h / 2))), h, w: 2 };
  }
  if (show.cables && L.rack) {
    const r = L.rack;
    const order = L.devices.map((d, i) => ({ d, i })).sort((a, b) => a.d.y - b.d.y);
    order.forEach(({ d, i }, k) => {
      const port = r.y + k;
      const lane = r.x - order.length + k;
      const pts: P[] = [{ x: d.x, y: d.y }, { x: lane, y: d.y }, { x: lane, y: port }, { x: r.x, y: port }].filter(
        (p, j, all) => j === 0 || p.x !== all[j - 1]!.x || p.y !== all[j - 1]!.y,
      );
      L.cables[i] = { pts, len: pathLen(pts), at: T.cables + k * (DRAW / 3), dev: i, port };
    });
  }
  return L;
}

type Palette = { line: string; quiet: string; live: string; made: string; tile: string; surface: string; rack: string; dot: string };
function palette(el: Element): Palette {
  const cs = getComputedStyle(el);
  const v = (n: string) => cs.getPropertyValue(`--${n}`).trim();
  return { line: v("text-tertiary"), quiet: v("map-cable-rest"), live: v("map-cable"), made: v("map-port-made"), tile: v("logo-tile"), surface: v("bg-surface-raised"), rack: v("bg-stage-flowmap"), dot: v("site-dot") };
}

function start(canvas: HTMLCanvasElement, mode: Mode, still: boolean) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  let pal = palette(canvas);
  let dpr = 1;
  let cols = 0;
  let rows = 0;
  let ox = 0; // canvas px of grid unit 0
  let oy = 0;
  let L: Layout | null = null;
  let cursors: { color: string; path: P[] }[] = [];
  const newCursors = () => {
    const colors = ["bg-stage-sketch", "bg-stage-flowmap", "bg-stage-project"].map((n) => getComputedStyle(canvas).getPropertyValue(`--${n}`).trim());
    cursors = colors.slice(0, 2).map((color) => ({ color, path: Array.from({ length: 5 }, () => ({ x: rnd(1, Math.max(1, cols - 1)), y: rnd(1, Math.max(1, rows - 1)) })) }));
  };
  // Cards start at different points of the cycle, so they never move in step.
  let t0 = performance.now() - (mode === "hero" ? 0 : Math.random() * T.fade);
  let raf = 0;
  let visible = true;

  const measure = () => {
    const r = canvas.getBoundingClientRect();
    dpr = Math.min(2, devicePixelRatio || 1);
    canvas.width = Math.round(r.width * dpr);
    canvas.height = Math.round(r.height * dpr);
    // The first page dot inside the canvas, in canvas px.
    const docX = r.left + scrollX;
    const docY = r.top + scrollY;
    const cx = document.documentElement.clientWidth / 2;
    ox = (((cx - docX) % PITCH) + PITCH) % PITCH;
    oy = ((-docY % PITCH) + PITCH) % PITCH;
    cols = Math.floor((r.width - ox) / PITCH);
    rows = Math.floor((r.height - oy) / PITCH);
    pal = palette(canvas);
  };
  const X = (gx: number) => (ox + gx * PITCH) * dpr;
  const Y = (gy: number) => (oy + gy * PITCH) * dpr;
  const px = (n: number) => n * dpr;

  const frame = (now: number) => {
    if (!L) {
      L = layout(mode, cols, rows);
      newCursors();
    }
    let t = now - t0;
    if (still) t = T.live + LINGER;
    if (t > T.end) {
      t0 = now;
      L = layout(mode, cols, rows);
      newCursors();
      t = 0;
    }
    const fade = 1 - span(t, T.fade, T.end - T.fade);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.globalAlpha = fade;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    const show = SHOW[mode];

    // The sheet (proposals): a page with margins, drawn first.
    if (L.sheet) {
      const s = L.sheet;
      const k = span(t, 0, DRAW);
      ctx.fillStyle = pal.surface;
      ctx.globalAlpha = fade * k;
      ctx.fillRect(X(s.x), Y(s.y), px(s.w * PITCH), px(s.h * PITCH));
      ctx.strokeStyle = pal.quiet;
      ctx.lineWidth = px(1);
      ctx.strokeRect(X(s.x), Y(s.y), px(s.w * PITCH), px(s.h * PITCH));
      ctx.globalAlpha = fade;
    }

    // For approval: a letterhead, lines with their amounts, then a rule to sign off under.
    if (mode === "approval" && L.sheet) {
      const s = L.sheet;
      const bar = (x: number, y: number, w: number, at: number, color: string, thick: number) => {
        const k = span(t, at, DRAW / 2);
        if (k <= 0) return;
        ctx.globalAlpha = fade * k;
        ctx.strokeStyle = color;
        ctx.lineWidth = px(thick);
        ctx.beginPath();
        ctx.moveTo(X(x), Y(y));
        ctx.lineTo(X(x + w * k), Y(y));
        ctx.stroke();
      };
      const left = s.x + 1;
      const right = s.x + s.w - 1;
      bar(left, s.y + 1, 1, DRAW / 2, pal.made, 4);
      const last = s.y + s.h - 2;
      for (let y = s.y + 2, i = 0; y < last; y++, i++) {
        const at = T.devices + i * (DRAW / 3);
        bar(left, y, Math.max(1, (right - left) * (i % 2 ? 0.4 : 0.55)), at, pal.quiet, 1.5);
        bar(right - 0.5, y, 0.5, at + DRAW / 4, pal.line, 1.5);
      }
      bar(left, last, right - left, T.live - DRAW, pal.line, 1);
      ctx.globalAlpha = fade;
    }

    // Areas: their dots wake, the dashed outline traces round, a faint hatch fills in.
    for (const a of L.areas) {
      const k = span(t, a.at, DRAW);
      if (k <= 0) continue;
      ctx.fillStyle = pal.tile;
      for (let x = a.x; x <= a.x + a.w; x++)
        for (let y = a.y; y <= a.y + a.h; y++) {
          ctx.globalAlpha = fade * k * opacity.tint;
          ctx.beginPath();
          ctx.arc(X(x), Y(y), px(1.5), 0, Math.PI * 2);
          ctx.fill();
        }
      ctx.globalAlpha = fade * k * opacity.wash;
      ctx.fillRect(X(a.x), Y(a.y), px(a.w * PITCH), px(a.h * PITCH));
      ctx.globalAlpha = fade;
      const per = 2 * (a.w + a.h);
      const ring: P[] = [{ x: a.x, y: a.y }, { x: a.x + a.w, y: a.y }, { x: a.x + a.w, y: a.y + a.h }, { x: a.x, y: a.y + a.h }, { x: a.x, y: a.y }];
      ctx.strokeStyle = pal.line;
      ctx.lineWidth = px(1);
      ctx.setLineDash([px(4), px(2.5)]);
      polyline(ring, per * k);
      ctx.setLineDash([]);
    }

    // The rack: units light as their cable arrives.
    if (L.rack) {
      const r = L.rack;
      const k = span(t, T.devices, DRAW);
      if (k > 0) {
        ctx.globalAlpha = fade * k;
        ctx.fillStyle = pal.surface;
        ctx.fillRect(X(r.x), Y(r.y) - px(PITCH / 2), px(r.w * PITCH), px(r.h * PITCH));
        for (const c of L.cables) {
          const lit = span(t, c.at + DRAW, DRAW / 2);
          if (lit <= 0) continue;
          ctx.globalAlpha = fade * k * lit * opacity.faint;
          ctx.fillStyle = pal.rack;
          ctx.fillRect(X(r.x), Y(c.port) - px(PITCH / 2), px(r.w * PITCH), px(PITCH));
        }
        ctx.globalAlpha = fade * k;
        ctx.strokeStyle = pal.line;
        ctx.lineWidth = px(1);
        ctx.strokeRect(X(r.x), Y(r.y) - px(PITCH / 2), px(r.w * PITCH), px(r.h * PITCH));
        ctx.globalAlpha = fade * k * opacity.disabled;
        for (let u = 1; u < r.h; u++) {
          ctx.beginPath();
          ctx.moveTo(X(r.x), Y(r.y + u) - px(PITCH / 2));
          ctx.lineTo(X(r.x + r.w), Y(r.y + u) - px(PITCH / 2));
          ctx.stroke();
        }
        ctx.globalAlpha = fade;
      }
    }

    // Coverage: speakers' and cameras' reach, breathing slowly.
    if (show.coverage)
      for (const d of L.devices) {
        if (!d.reach) continue;
        const k = span(t, d.at + DRAW / 2, DRAW);
        if (k <= 0) continue;
        const breathe = 0.85 + 0.15 * Math.sin((t + d.x * 700 + d.y * 400) / (LINGER / 2));
        const R = px(d.reach * PITCH) * k * breathe;
        const g = ctx.createRadialGradient(X(d.x), Y(d.y), 0, X(d.x), Y(d.y), R);
        g.addColorStop(0, pal.made);
        g.addColorStop(1, clear(pal.made));
        ctx.globalAlpha = fade * opacity.faint;
        ctx.fillStyle = g;
        ctx.beginPath();
        if (d.kind === "camera") {
          ctx.moveTo(X(d.x), Y(d.y));
          ctx.arc(X(d.x), Y(d.y), R, -Math.PI / 5, Math.PI / 5);
        } else ctx.arc(X(d.x), Y(d.y), R, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = fade;
      }

    // Cables: drawn out from the device's out-port, then signals run along them.
    for (const c of L.cables) {
      const k = span(t, c.at, DRAW);
      if (k <= 0) continue;
      const done = span(t, c.at + DRAW, DRAW / 2);
      ctx.strokeStyle = pal.quiet;
      ctx.lineWidth = px(1.5);
      polyline(c.pts, c.len * k);
      if (done > 0) {
        ctx.globalAlpha = fade * done * opacity.muted;
        ctx.strokeStyle = pal.live;
        polyline(c.pts, c.len);
        ctx.globalAlpha = fade;
        // A pulse every so often, gliding towards the rack.
        const speed = c.len / (LINGER / 2);
        const at = ((t - c.at + c.dev * 900) * speed) % (c.len * 2);
        if (at < c.len && !still) {
          const p = pointAt(c.pts, at);
          ctx.save();
          ctx.shadowColor = pal.live;
          ctx.shadowBlur = px(8);
          ctx.fillStyle = pal.live;
          ctx.globalAlpha = fade * done;
          ctx.beginPath();
          ctx.arc(X(p.x), Y(p.y), px(2.5), 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
      }
      // Ports: out at the device end, in at the rack.
      port(c.pts[c.pts.length - 1]!, done > 0, span(t, c.at + DRAW, DRAW / 3));
    }

    // Devices, on top.
    for (const [i, d] of L.devices.entries()) {
      const k = span(t, d.at, DRAW / 2);
      if (k <= 0) continue;
      ctx.globalAlpha = fade * k;
      device(d, k);
      if (show.cables) {
        const c = L.cables[i];
        if (c) port({ x: d.x, y: d.y }, span(t, c.at + DRAW, DRAW / 3) > 0, k, Math.sign(c.pts[1]!.x - d.x));
      }
      ctx.globalAlpha = fade;
    }

    // Proposals and approval: a tick in a ring, drawn once the page is complete.
    if (L.sheet) {
      const k = span(t, T.live, DRAW);
      if (k > 0) {
        const cx = X(L.sheet.x + L.sheet.w - 1);
        const cy = Y(L.sheet.y + L.sheet.h - 1);
        ctx.strokeStyle = pal.made;
        const big = mode === "approval" ? 1.75 : 1;
        ctx.lineWidth = px(2 * big);
        ctx.beginPath();
        ctx.arc(cx, cy, px((PITCH / 3) * big), -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * k);
        ctx.stroke();
        const tick = span(t, T.live + DRAW / 2, DRAW / 2);
        if (tick > 0) {
          ctx.beginPath();
          ctx.moveTo(cx - px(5 * big), cy);
          ctx.lineTo(cx - px(5 * big) + px(3.5 * big) * Math.min(1, tick * 2), cy + px(3.5 * big) * Math.min(1, tick * 2));
          if (tick > 0.5) ctx.lineTo(cx - px(1.5 * big) + px(7 * big) * (tick - 0.5) * 2, cy + px(3.5 * big) - px(7 * big) * (tick - 0.5) * 2);
          ctx.stroke();
        }
      }
    }
    // Seats: a field of open ports; a few light up and stay lit (the designers).
    if (mode === "seats") {
      const lit = new Set([`${Math.floor(cols / 2)},${Math.floor(rows / 2)}`, `${Math.floor(cols / 2) - 2},${Math.floor(rows / 2) - 1}`]);
      for (let x = 1; x < cols; x++)
        for (let y = 1; y < rows; y++) {
          const k = span(t, (x + y) * (DRAW / 10), DRAW);
          if (k <= 0) continue;
          const on = lit.has(`${x},${y}`) && span(t, T.cables, DRAW) > 0;
          ctx.globalAlpha = fade * k;
          port({ x, y }, on, k);
          if (on && !still) {
            const r = (((t - T.cables) % LINGER) / LINGER) * PITCH * 0.6;
            ctx.globalAlpha = fade * (1 - r / (PITCH * 0.6)) * opacity.muted;
            ctx.strokeStyle = pal.made;
            ctx.lineWidth = px(1);
            ctx.beginPath();
            ctx.arc(X(x), Y(y), px(3 + r), 0, Math.PI * 2);
            ctx.stroke();
          }
        }
      ctx.globalAlpha = fade;
    }

    // Install: every run carries its ID tag, on the lane where installers read it.
    if (mode === "install")
      for (const c of L.cables) {
        const k = span(t, c.at + DRAW, DRAW / 2);
        if (k <= 0) continue;
        const p = pointAt(c.pts, c.len * 0.35);
        ctx.globalAlpha = fade * k;
        ctx.fillStyle = pal.surface;
        ctx.strokeStyle = pal.live;
        ctx.lineWidth = px(1);
        ctx.beginPath();
        ctx.rect(X(p.x) - px(9), Y(p.y) - px(5), px(18), px(10));
        ctx.fill();
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(X(p.x) - px(5), Y(p.y));
        ctx.lineTo(X(p.x) + px(5), Y(p.y));
        ctx.stroke();
        ctx.globalAlpha = fade;
      }

    // Team: teammates' cursors drift from dot to dot over the work.
    if (mode === "team" && !still)
      cursors.forEach((cur, i) => {
        const k = span(t, T.devices + i * DRAW / 2, DRAW);
        if (k <= 0) return;
        const hop = LINGER / 2;
        const step = Math.floor((t + i * 1300) / hop);
        const f = ease(((t + i * 1300) % hop) / (hop * 0.6));
        const a = cur.path[step % cur.path.length]!;
        const b = cur.path[(step + 1) % cur.path.length]!;
        const x = X(a.x + (b.x - a.x) * f);
        const y = Y(a.y + (b.y - a.y) * f);
        ctx.globalAlpha = fade * k;
        ctx.fillStyle = cur.color;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x, y + px(13));
        ctx.lineTo(x + px(3.5), y + px(9.5));
        ctx.lineTo(x + px(9), y + px(9.5));
        ctx.closePath();
        ctx.fill();
        ctx.globalAlpha = fade;
      });
    ctx.globalAlpha = 1;
  };

  function polyline(pts: P[], upTo: number) {
    if (upTo <= 0 || !ctx) return;
    ctx.beginPath();
    ctx.moveTo(X(pts[0]!.x), Y(pts[0]!.y));
    let left = upTo;
    for (let i = 1; i < pts.length && left > 0; i++) {
      const a = pts[i - 1]!;
      const b = pts[i]!;
      const l = Math.abs(b.x - a.x) + Math.abs(b.y - a.y);
      const f = Math.min(1, left / l);
      ctx.lineTo(X(a.x + (b.x - a.x) * f), Y(a.y + (b.y - a.y) * f));
      left -= l;
    }
    ctx.stroke();
  }
  function port(p: P, made: boolean, k: number, out = 0) {
    if (!ctx || k <= 0) return;
    const x = X(p.x) + out * px(PITCH / 3);
    ctx.beginPath();
    ctx.arc(x, Y(p.y), px(3), 0, Math.PI * 2);
    ctx.fillStyle = made ? pal.made : pal.surface;
    ctx.fill();
    ctx.strokeStyle = made ? pal.made : pal.quiet;
    ctx.lineWidth = px(1.5);
    ctx.stroke();
  }
  function device(d: Device, k: number) {
    if (!ctx) return;
    const x = X(d.x);
    const y = Y(d.y);
    const s = px(PITCH / 3) * (0.6 + 0.4 * k);
    ctx.fillStyle = pal.surface;
    ctx.strokeStyle = pal.line;
    ctx.lineWidth = px(1.5);
    ctx.beginPath();
    if (d.kind === "speaker") {
      ctx.arc(x, y, s, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(x, y, s / 2.5, 0, Math.PI * 2);
      ctx.stroke();
    } else if (d.kind === "display") {
      ctx.rect(x - s * 1.6, y - s / 2.5, s * 3.2, s / 1.25);
      ctx.fill();
      ctx.stroke();
    } else {
      ctx.rect(x - s / 1.4, y - s / 1.8, s * 1.1, s * 1.1);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(x + s * 0.4, y);
      ctx.lineTo(x + s, y - s / 2);
      ctx.lineTo(x + s, y + s / 2);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
  }

  const loop = (now: number) => {
    frame(now);
    if (!still && visible) raf = requestAnimationFrame(loop);
  };
  const go = () => {
    cancelAnimationFrame(raf);
    if (visible || still) raf = requestAnimationFrame(loop);
  };
  measure();
  go();
  new ResizeObserver(() => {
    measure();
    L = null;
    go();
  }).observe(canvas);
  new IntersectionObserver(([e]) => {
    visible = !!e?.isIntersecting && !document.hidden;
    go();
  }).observe(canvas);
  document.addEventListener("visibilitychange", () => {
    visible = !document.hidden;
    go();
  });
}

export function startLiving() {
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  for (const c of Array.from(document.querySelectorAll<HTMLCanvasElement>("canvas[data-blocks]"))) startBlocks(c, still);
  for (const c of Array.from(document.querySelectorAll<HTMLCanvasElement>("canvas[data-living]"))) start(c, c.dataset.living as Mode, still);
}
