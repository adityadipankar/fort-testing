/**
 * What each calculator shows: reads the form's fields, runs the maths in
 * calc.ts and turns the result into the strings the page prints. Used by the
 * build (for the example the HTML ships with) and by client.ts in the browser,
 * so both always say the same thing.
 *
 * Output keys ending in "Html" are small HTML fragments (table rows, notes);
 * every other key is plain text.
 */
import {
  type Aspect,
  type Circuit,
  CIRCUITS,
  type Layout,
  type Units,
  type ViewingTask,
  displaySize,
  gaugeLabel,
  len,
  num,
  screenLen,
  speakerLayout,
  toM,
  voltageDrop,
} from "./calc";

export type Field = (name: string) => string;
export type Outputs = Record<string, string>;

export type ToolView = {
  id: string;
  /** Field values the page starts with, in metric. Fields named in `lengths` are converted when the visitor switches units. */
  defaults: Record<string, string>;
  lengths: string[];
  /** Plain-text outputs (or Html fragments) for the current fields, or null when the input can't be calculated. */
  outputs: (f: Field, u: Units) => Outputs | null;
};

const n = (f: Field, name: string) => Number(String(f(name)).replace(",", "."));

// ------------------------------------------------------------------ display

export const DISPLAY: ToolView = {
  id: "display",
  defaults: { farthest: "6", task: "presentation", aspect: "16:9" },
  lengths: ["farthest"],
  outputs(f, u) {
    const r = displaySize({ farthest: toM(n(f, "farthest"), u), task: f("task") as ViewingTask, aspect: f("aspect") as Aspect });
    if (!r) return null;
    const rows = r.table
      .map(
        (t) =>
          `<tr${t.size === r.panel ? ' class="is-pick"' : ""}><td>${t.size}″</td><td>${screenLen(t.height, u)}</td><td>${len(t.farthest, u, 1)}</td><td>${
            t.fits ? '<span class="pill pill-ok">Big enough</span>' : '<span class="pill">Too small</span>'
          }</td></tr>`,
      )
      .join("");
    return {
      panel: r.panel ? `${r.panel}″` : "LED wall or projector",
      panelNote: r.panel
        ? `The smallest common flat panel that's big enough. It needs at least ${num(Math.ceil(r.diagonalIn))}″ diagonal.`
        : `No common flat panel is big enough. You need about ${num(Math.ceil(r.diagonalIn))}″ diagonal: a projection screen, an LED wall or a video wall.`,
      height: screenLen(r.height, u),
      width: screenLen(r.width, u),
      diagonal: `${num(r.diagonalIn, 1)}″ (${num(r.diagonal * 100)} cm)`,
      closest: len(r.closest, u, 1),
      tableHtml: rows,
    };
  },
};

// ------------------------------------------------------------------ speakers

export const SPEAKERS: ToolView = {
  id: "speakers",
  defaults: { length: "10", width: "8", ceiling: "3", ear: "1.2", angle: "90", layout: "minimum", sensitivity: "88", tap: "7.5" },
  lengths: ["length", "width", "ceiling", "ear"],
  outputs(f, u) {
    const r = speakerLayout({
      length: toM(n(f, "length"), u),
      width: toM(n(f, "width"), u),
      ceiling: toM(n(f, "ceiling"), u),
      ear: toM(n(f, "ear"), u),
      angle: n(f, "angle"),
      layout: f("layout") as Layout,
      sensitivity: n(f, "sensitivity"),
      tap: n(f, "tap"),
    });
    if (!r) return null;
    return {
      count: num(r.count),
      grid: `${r.cols} × ${r.rows} grid`,
      spacing: len(r.spacing, u),
      actual: r.cols === 1 && r.rows === 1 ? "One speaker, centered" : `${len(r.spacingL, u)} along, ${len(r.spacingW, u)} across`,
      fromWall: `${len(r.spacingL / 2, u)} and ${len(r.spacingW / 2, u)}`,
      radius: len(r.radius, u),
      spl: `${num(r.spl)} dB SPL`,
      amp: `${num(r.ampWatts, r.ampWatts % 1 ? 1 : 0)} W`,
    };
  },
};

// ------------------------------------------------------------------ voltage drop

export const DROP: ToolView = {
  id: "drop",
  defaults: { circuit: "dc", volts: "24", watts: "60", line: "100", lineWatts: "120", ohms: "8", length: "30", gauge: "mm2:1.5", maxPct: "5" },
  lengths: ["length"],
  outputs(f, u) {
    const circuit = f("circuit") as Circuit;
    if (!(circuit in CIRCUITS)) return null;
    const cv = circuit === "cv";
    const r = voltageDrop({
      circuit,
      volts: cv ? n(f, "line") : n(f, "volts"),
      watts: cv ? n(f, "lineWatts") : n(f, "watts"),
      ohms: n(f, "ohms"),
      length: toM(n(f, "length"), u),
      gauge: f("gauge"),
      maxPct: n(f, "maxPct"),
    });
    if (!r) return null;
    const max = n(f, "maxPct");
    const verdict = r.pass
      ? `<span class="pill pill-ok">Within ${num(max, max % 1 ? 1 : 0)}%</span>`
      : `<span class="pill pill-warn">Over ${num(max, max % 1 ? 1 : 0)}%</span>`;
    const thinnest = r.thinnest
      ? `${gaugeLabel(r.thinnest)} is the thinnest ${r.thinnest.startsWith("awg") ? "AWG size" : "metric size"} that stays within ${num(max, max % 1 ? 1 : 0)}%.`
      : `No ${f("gauge").startsWith("awg") ? "AWG size" : "metric size"} in the list is thick enough. Shorten the run${circuit === "dc" ? ", raise the voltage" : ""} or split the load.`;
    return {
      dropPct: `${num(r.dropPct, 1)}%`,
      verdictHtml: verdict,
      drop: circuit === "lowz" ? "n/a" : `${num(r.drop, 2)} V`,
      atLoad: circuit === "lowz" ? "n/a" : `${num(r.atLoad, 1)} V`,
      lossDb: r.lossDb === null ? "n/a" : `${num(r.lossDb, 2)} dB`,
      lost: circuit === "lowz" ? "n/a" : `${num(r.lostW, 1)} W`,
      current: circuit === "lowz" ? "n/a" : `${num(r.current, 2)} A`,
      resistance: `${num(r.resistance, 3)} Ω`,
      maxLength: len(r.maxLength, u, 0),
      thinnest,
    };
  },
};

export const VIEWS = { display: DISPLAY, speakers: SPEAKERS, drop: DROP } as const;
export type ToolId = keyof typeof VIEWS;

/** Reads a field from a plain record (the build's defaults). */
export const fromRecord =
  (r: Record<string, string>): Field =>
  (name) =>
    r[name] ?? "";
