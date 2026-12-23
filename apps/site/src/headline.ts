/**
 * The homepage headline's ending is drafted, then wired (Aditya, 2026-12-23). In "from X to Y", X and Y are two
 * devices on a drawing. One turn: thin drafting lines mark out where each stands, X comes in
 * on its highlight, a cable runs from X's port along the dot grid and plugs in, Y comes in on its own, a pulse
 * travels the cable once, and the lines clear to the two quiet boxes. It holds, unplugs, and the next of HERO_LINES is drafted.
 *
 * It holds while the headline is pointed at, while something beside it has the keyboard's focus, while the tab
 * is hidden or the headline is off screen, and for good with the pause button. Started after the splash.
 * Visitors who ask for reduced motion get the first ending once, connected and still.
 */
import { grid, motion as ramp, opacity, radius, space } from "@signal/tokens";

const ms = (v: string) => (v.endsWith("ms") ? parseFloat(v) : parseFloat(v) * 1000);
const T = { quick: ms(ramp.normal), step: ms(ramp.slow), run: ms(ramp.spin), hold: ms(ramp.linger) };
const PITCH = grid[1];
const HALF = grid.half;
/** The room beside a word in its box. */
const SIDE = grid.half;
const NS = "http://www.w3.org/2000/svg";

type Line = readonly [from: string, to: string];
type Pt = readonly [x: number, y: number];
type Row = { l: number; r: number; t: number; b: number };

/** Right-angle runs between the points, with the flowmap's rounded corners. */
export function rounded(pts: readonly Pt[], r: number) {
  let d = `M${pts[0]![0]} ${pts[0]![1]}`;
  for (let i = 1; i < pts.length - 1; i++) {
    const [p, c, n] = [pts[i - 1]!, pts[i]!, pts[i + 1]!];
    const len = (a: Pt, b: Pt) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]);
    const k = Math.min(r, len(p, c) / 2, len(c, n) / 2);
    const to = (q: Pt): Pt => [c[0] + Math.sign(q[0] - c[0]) * k, c[1] + Math.sign(q[1] - c[1]) * k];
    const [a, b] = [to(p), to(n)];
    d += ` L${a[0]} ${a[1]} Q${c[0]} ${c[1]} ${b[0]} ${b[1]}`;
  }
  const end = pts[pts.length - 1]!;
  return `${d} L${end[0]} ${end[1]}`;
}

/** The outline around a word: a box, or on phones the stepped shape of its rows. Clockwise from the top left. */
export function outline(rows: readonly Row[]) {
  const right = rows.flatMap((r) => [`L${r.r} ${r.t}`, `L${r.r} ${r.b}`]);
  const left = [...rows].reverse().flatMap((r) => [`L${r.l} ${r.b}`, `L${r.l} ${r.t}`]);
  return `M${rows[0]!.l} ${rows[0]!.t} ${[...right, ...left].join(" ")} Z`;
}

/** Sets the ending out at once; the caller starts the turns when the splash is over. */
export function startHeadline(still: boolean): (() => void) | undefined {
  const title = document.querySelector<HTMLElement>(".hero-title");
  const rest = title?.querySelector<HTMLElement>(".hero-title-rest");
  const shown = rest?.querySelector<HTMLElement>(".hero-line");
  const button = document.querySelector<HTMLButtonElement>(".hero-pause");
  const reduce = matchMedia("(prefers-reduced-motion: reduce)");
  if (!title || !rest || !shown || !button) return;

  const text = (el: Element | undefined) => (el?.textContent ?? "").trim();
  const first: Line = [text(shown.children[0]), text(shown.children[1])];
  const lines: Line[] = [first, ...Array.from(rest.querySelectorAll<HTMLElement>(".hero-line-space")).map((e): Line => [e.dataset.from ?? "", e.dataset.to ?? ""])];

  // Screen readers keep the whole sentence with the first ending, and hear nothing change.
  const spoken = document.createElement("span");
  spoken.className = "sr-only";
  spoken.textContent = first.join(" ");
  title.append(spoken);
  rest.setAttribute("aria-hidden", "true");
  const svg = document.createElementNS(NS, "svg");
  svg.setAttribute("class", "hero-draft");
  rest.append(svg);

  /** The words of the ending on show: "from", X, "to" and Y. */
  let words: { from: HTMLElement[]; x: HTMLElement[]; to: HTMLElement[]; y: HTMLElement[] };
  const write = (line: Line) => {
    shown.replaceChildren();
    const halves = line.map((half, h) => {
      const part = document.createElement("span");
      const spans = half.split(" ").map((word, i) => {
        const w = document.createElement("span");
        w.className = "w";
        w.textContent = word;
        if (i) part.append(" ");
        part.append(w);
        return w;
      });
      if (h) shown.append(" ");
      shown.append(part);
      return spans;
    });
    words = { from: halves[0]!.slice(0, 1), x: halves[0]!.slice(1), to: halves[1]!.slice(0, 1), y: halves[1]!.slice(1) };
  };

  /** The rows a word stands on, each a stretch of its box: one, or on phones up to two. */
  type Box = Row[];
  /** The page's dot columns, seen from the drawing's left edge: the first line halfway between two of them at or after x. */
  const between = (x: number, left: number) => {
    const mid = document.documentElement.clientWidth / 2 - left + HALF;
    return mid + Math.ceil((x - mid) / PITCH) * PITCH;
  };

  /**
   * Give each word its box, a row of text tall, its top and foot halfway between the dots. The first box starts
   * halfway between two dots after "from", and that gap is then kept on both sides of "to". Every word has the
   * same room at its sides, so the words are set a little apart to make space for it. On phones the words keep
   * their places and the box follows them from row to row.
   */
  const place = (): { x: Box; y: Box; way: "under" | "beside" | "simple" } => {
    const all = [...words.x, ...words.to, ...words.y];
    for (const w of all) w.style.removeProperty("margin-left");
    const o = rest.getBoundingClientRect();
    const row = parseFloat(getComputedStyle(title).lineHeight);
    const span = (els: HTMLElement[]) => ({ l: els[0]!.getBoundingClientRect().left - o.left, r: els[els.length - 1]!.getBoundingClientRect().right - o.left });
    /** Words stand on a row of dots; their box runs from half a step below the row above to half a step below it. */
    const foot = (el: HTMLElement) => Math.round((el.getBoundingClientRect().top + scrollY + row - HALF) / PITCH) * PITCH + HALF - scrollY - o.top;
    const way = innerWidth <= 640 ? "simple" : foot(words.from[0]!) === foot(words.to[0]!) ? "under" : "beside";
    if (way === "simple") {
      const rows = (els: HTMLElement[]) => {
        const out: Row[] = [];
        for (const e of els) {
          const { l, r } = span([e]);
          const b = foot(e);
          const last = out[out.length - 1];
          if (last?.b === b) last.r = r + space[2];
          else out.push({ l: l - space[2], r: r + space[2], t: b - row, b });
        }
        // Rows that end almost together end together, so the shape has no slivers.
        const [p, q] = out;
        if (p && q && Math.abs(p.r - q.r) < space[4]) p.r = q.r = Math.max(p.r, q.r);
        return out;
      };
      return { x: rows(words.x), y: rows(words.y), way };
    }
    const push = (el: HTMLElement, to: number) => {
      el.style.marginLeft = `${(to - (el.getBoundingClientRect().left - o.left)).toFixed(2)}px`;
    };
    /** A box whose left edge is at l, around its word. */
    const boxed = (els: HTMLElement[], l: number): Row => {
      push(els[0]!, l + SIDE);
      const b = foot(els[0]!);
      return { l, r: span(els).r + SIDE, t: b - row, b };
    };
    const after = span(words.from).r;
    const start = between(after + space[3], o.left);
    const gap = start - after;
    const x = boxed(words.x, start);
    if (way === "under") push(words.to[0]!, x.r + gap);
    const l = span(words.to).r + gap;
    return { x: [x], y: [boxed(words.y, l)], way };
  };

  type Drawing = { boxes: Record<"x" | "y", { fill: SVGElement; edge: SVGElement; rules: SVGElement[]; crosses: SVGElement[] }>; cable: SVGElement; pulse: SVGElement; ports: [SVGElement, SVGElement] };
  /** Draw the ending on show, finished: every line, port and cable in place. */
  const draw = (): Drawing => {
    svg.replaceChildren();
    const { x, y, way } = place();
    const left = rest.getBoundingClientRect().left;
    const add = (tag: string, cls: string, attrs: Record<string, string | number>) => {
      const e = document.createElementNS(NS, tag);
      e.setAttribute("class", cls);
      for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
      svg.append(e);
      return e;
    };
    const run = (d: string, cls: string) => add("path", cls, { d, pathLength: 1, "stroke-dasharray": "1 1" });
    const device = (b: Box) => {
      const d = outline(b);
      const [a, z] = [b[0]!, b[b.length - 1]!];
      const corners: Pt[] = b.length > 1 || way === "simple" ? [[a.l, a.t], [z.r, z.b]] : [[a.l, a.t], [a.r, a.t], [a.l, a.b], [a.r, a.b]];
      return {
        fill: add("path", "draft-fill", { d }),
        edge: run(d, "draft-edge"),
        // The drafting lines the box is set out with run on past its corners.
        rules: way === "simple" ? [] : [...[a.t, a.b].map((at) => run(`M${a.l - PITCH} ${at} H${a.r + PITCH}`, "draft-line")), ...[a.l, a.r].map((at) => run(`M${at} ${a.t - space[2]} V${a.b + (way === "under" ? HALF : space[2])}`, "draft-line"))],
        crosses: corners.map(([cx, cy]) => add("path", "draft-cross", { d: `M${cx - space[2]} ${cy} h${space[2] * 2} M${cx} ${cy - space[2]} v${space[2] * 2}` })),
      };
    };
    const boxes = { x: device(x), y: device(y) };
    svg.prepend(boxes.x.fill, boxes.y.fill); // under every line

    const [a, z] = [x[0]!, y[y.length - 1]!];
    /** The dot column nearest x, or the first one at or after it. */
    const column = (at: number, snap: (n: number) => number = Math.round) => {
      const mid = document.documentElement.clientWidth / 2 - left;
      return mid + snap((at - mid) / PITCH) * PITCH;
    };
    let route: Pt[];
    if (way === "under") {
      // Out of the foot of X, down to the next row of dots, along it, and up into Y.
      const [from, to] = [column((a.l + a.r) / 2), column((z.l + z.r) / 2)];
      route = [[from, a.b], [from, a.b + HALF], [to, z.b + HALF], [to, z.b]];
    } else if (way === "beside") {
      // X above Y: out of X's side to a column of dots clear of both, down, and back into Y's side.
      const out = column(Math.max(a.r, z.r) + HALF, Math.ceil);
      route = [[a.r, a.b - PITCH], [out, a.b - PITCH], [out, z.b - PITCH], [z.r, z.b - PITCH]];
    } else {
      // Phones: one straight run under the ending.
      route = [[0, z.b + HALF], [column(Math.max(...[...x, ...y].map((r) => r.r)), Math.floor), z.b + HALF]];
    }
    const d = rounded(route, radius.lg);
    const cable = run(d, "draft-cable");
    const pulse = run(d, "draft-pulse");
    pulse.setAttribute("stroke-dasharray", "0.12 2");
    pulse.style.opacity = "0";
    const port = ([cx, cy]: Pt) => add("circle", "draft-port", { cx, cy, r: space[2] / 2 });
    return { boxes, cable, pulse, ports: [port(route[0]!), port(route[route.length - 1]!)] };
  };

  let now: Drawing;
  /** At rest a box keeps its fill, its crosshairs and a quiet edge; the lines it was set out with are gone. */
  const QUIET = opacity.soft;
  const finished = () => {
    now = draw();
    for (const b of Object.values(now.boxes)) {
      b.edge.style.opacity = String(QUIET);
      for (const l of b.rules) l.style.opacity = "0";
    }
  };

  let at = 0;
  let turn = 0; // goes up when the drawing is started over, so a turn under way stops
  let paused = false;
  let pointed = false;
  let focused = false;
  let onScreen = true;
  let timer = 0;
  let rested: (() => void) | null = null;

  const held = () => paused || pointed || focused || !onScreen || document.hidden || reduce.matches;
  /** Start (or start over, or hold) the wait before the ending on show gives way. */
  const wait = () => {
    clearTimeout(timer);
    if (rested && !held()) timer = window.setTimeout(() => rested?.(), T.hold);
  };
  const go = (els: Element[], frames: Keyframe[], duration: number, easing: string = "ease-in-out") =>
    Promise.all(els.map((e) => e.animate(frames, { duration, easing, fill: "both" }).finished.catch(() => undefined)));
  const fade = (els: Element[], from: number, to: number, duration = T.step) => go(els, [{ opacity: from }, { opacity: to }], duration);
  const DRAWN = [{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }];
  const BACK = [{ strokeDashoffset: 0 }, { strokeDashoffset: 1 }];

  /** Draft, wire and rest. `fresh`: the words are new and come in with their boxes; otherwise they are there already. */
  const wire = async (id: number, fresh: boolean, toStays: boolean) => {
    now = draw();
    const { boxes, cable, pulse, ports } = now;
    const early = fresh ? [...words.x, ...(toStays ? [] : words.to)] : [];
    const later = fresh ? words.y : [];
    for (const e of [...early, ...later, ...ports, ...[boxes.x, boxes.y].flatMap((b) => [b.fill, ...b.crosses])]) e.style.opacity = "0";
    for (const e of [cable, ...[boxes.x, boxes.y].flatMap((b) => [b.edge, ...b.rules])]) e.style.strokeDashoffset = "1";
    const alive = () => id === turn;
    const draft = (b: Drawing["boxes"]["x"]) => Promise.all([go([b.edge, ...b.rules], DRAWN, T.step), fade(b.crosses, 0, 1)]);
    const settle = (b: Drawing["boxes"]["x"]) => Promise.all([go(b.rules, [{ opacity: 1 }, { opacity: 0 }], T.step), go([b.edge], [{ opacity: 1 }, { opacity: QUIET }], T.step)]);
    // Draft the first box; its word and highlight come in as it closes.
    await draft(boxes.x);
    if (!alive()) return;
    await fade([boxes.x.fill, ports[0], ...early], 0, 1, T.quick);
    if (!alive()) return;
    // Wire: the second box is drafted as the cable sets out for it, and its word comes in as the cable plugs in.
    void draft(boxes.y);
    await go([cable], DRAWN, T.run);
    if (!alive()) return;
    await fade([boxes.y.fill, ports[1], ...later], 0, 1);
    if (!alive()) return;
    await Promise.all([settle(boxes.x), settle(boxes.y)]);
    if (!alive()) return;
    void go([pulse], [{ opacity: opacity.soft, strokeDashoffset: 0.12 }, { opacity: opacity.soft, strokeDashoffset: -1 }], T.run);
  };

  const loop = async (id: number) => {
    for (;;) {
      await new Promise<void>((done) => {
        rested = done;
        wait();
      });
      rested = null;
      if (id !== turn) return;
      // Clear: unplug and draw back, then both words go.
      const { boxes, cable, ports } = now;
      await Promise.all([go([cable], BACK, T.step, "ease-in"), fade([ports[1]], 1, 0, T.quick)]);
      if (id !== turn) return;
      const before = words.to[0]!.getBoundingClientRect();
      const row = words.to[0]!.parentElement!;
      const stays = getComputedStyle(row).display === "block" && innerWidth > 640;
      await Promise.all([fade([...words.x, ...words.y, ...(stays ? [] : words.to), ports[0], ...[boxes.x, boxes.y].flatMap((b) => [b.fill, ...b.crosses])], 1, 0, T.quick), go([boxes.x.edge, boxes.y.edge], [{ opacity: QUIET }, { opacity: 0 }], T.quick)]);
      if (id !== turn) return;
      at = (at + 1) % lines.length;
      write(lines[at]!);
      await wire(id, true, stays && words.to[0]!.getBoundingClientRect().top === before.top);
      if (id !== turn) return;
    }
  };

  write(first);
  place(); // the words stand where their boxes will be from the start
  if (still) finished();

  /** After the splash. */
  const begin = () => {
    document.querySelector(".hero")?.classList.add("has-lines");
    const id = ++turn;
    void wire(id, false, true).then(() => loop(id));
  };

  /** The page was resized or its fonts arrived: draw the ending again, finished, and carry on from there. */
  let settle = 0;
  const again = () => {
    clearTimeout(settle);
    settle = window.setTimeout(() => {
            write(lines[at]!);
      if (!still && !turn) return void place(); // the splash is still playing
      const id = ++turn;
      rested = null;
      finished();
      if (!still) void loop(id);
    }, T.quick);
  };
  let width = innerWidth;
  addEventListener("resize", () => {
    if (innerWidth === width) return; // a phone's address bar coming and going
    width = innerWidth;
    again();
  });
  addEventListener("load", again);
  void document.fonts?.ready.then(again);
  if (still) return;

  title.addEventListener("pointerenter", (e) => {
    pointed = e.pointerType === "mouse";
    wait();
  });
  title.addEventListener("pointerleave", () => {
    pointed = false;
    wait();
  });
  const copy = title.parentElement;
  copy?.addEventListener("focusin", (e) => {
    focused = (e.target as HTMLElement).matches(":focus-visible");
    wait();
  });
  copy?.addEventListener("focusout", () => {
    focused = false;
    wait();
  });
  button.addEventListener("click", () => {
    paused = !paused;
    button.classList.toggle("is-paused", paused);
    button.setAttribute("aria-label", paused ? "Play the changing headline" : "Pause the changing headline");
    wait();
  });
  new IntersectionObserver(([e]) => {
    onScreen = !!e?.isIntersecting;
    wait();
  }).observe(title);
  document.addEventListener("visibilitychange", wait);
  reduce.addEventListener("change", () => {
    if (reduce.matches) at = 0;
    document.querySelector(".hero")?.classList.toggle("has-lines", !reduce.matches);
    again();
  });
  return begin;
}
