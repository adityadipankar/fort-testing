/**
 * The maths behind the free AV calculators on rigg.design. Pure functions,
 * shared by the build (which renders a worked example into the HTML, so
 * crawlers and visitors without JavaScript see real numbers) and by the small
 * script that recalculates in the browser (client.ts).
 *
 * Every length here is in metres; units.ts-style conversion happens at the
 * edges (`toM` / `fromM`) so the formulas stay readable.
 */

export type Units = "metric" | "imperial";
export const FT = 0.3048;
export const INCH = 0.0254;

/** A visitor's length (metres or feet) to metres. */
export const toM = (v: number, u: Units) => (u === "imperial" ? v * FT : v);

function fixed(n: number, digits: number): string {
  return n.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits });
}

/** A length for people: "3.20 m" or "10.5 ft" (feet below 10 get two decimals). */
export function len(m: number, u: Units, digits?: number): string {
  if (u === "imperial") {
    const ft = m / FT;
    return `${fixed(ft, digits ?? (ft < 10 ? 2 : 1))} ft`;
  }
  return `${fixed(m, digits ?? 2)} m`;
}

/** A screen dimension: centimetres or inches. */
export function screenLen(m: number, u: Units): string {
  return u === "imperial" ? `${fixed(m / INCH, 1)} in` : `${fixed(m * 100, 0)} cm`;
}

const ok = (...ns: number[]) => ns.every((n) => Number.isFinite(n) && n > 0);

// ------------------------------------------------------------------ display size

export const ASPECTS = { "16:9": 16 / 9, "16:10": 16 / 10, "4:3": 4 / 3, "21:9": 21 / 9 } as const;
export type Aspect = keyof typeof ASPECTS;

/** How small the smallest thing people must read is, as a share of image height. */
export const VIEWING_TASKS = {
  detail: { pct: 2, label: "Detailed viewing", hint: "Spreadsheets, CAD, small text" },
  presentation: { pct: 3, label: "Presentations", hint: "Slides, video calls, dashboards" },
  passive: { pct: 4, label: "Passive viewing", hint: "Video, signage, big headlines" },
} as const;
export type ViewingTask = keyof typeof VIEWING_TASKS;

/** Common flat-panel sizes, diagonal in inches. Above these, it's a projector or an LED wall. */
export const PANEL_SIZES = [32, 43, 50, 55, 65, 75, 85, 98, 100, 110, 115];

export type DisplayInput = { farthest: number; task: ViewingTask; aspect: Aspect };

export type DisplayResult = {
  height: number;
  width: number;
  /** Diagonal in metres. */
  diagonal: number;
  diagonalIn: number;
  /** The smallest common panel that is big enough, or null if none is. */
  panel: number | null;
  /** The panel's image height, and how far back it can be read. */
  panelHeight: number | null;
  closest: number;
  /** For each common panel: the farthest seat it serves for this task. */
  table: { size: number; height: number; farthest: number; fits: boolean }[];
};

/** Image height of a panel from its diagonal (inches) and aspect ratio, in metres. */
export function panelHeight(diagonalIn: number, aspect: Aspect): number {
  const r = ASPECTS[aspect];
  return (diagonalIn * INCH) / Math.sqrt(1 + r * r);
}

/**
 * The 200x element-height rule (the basic decision-making approach of
 * ANSI/AVIXA V202.01, "DISCAS"): the farthest viewer should sit no more than
 * 200 times the height of the smallest element they must read. With that
 * element at p% of the image height, image height = farthest / (200 * p/100).
 * At 2%, 3% and 4% this is the classic 4-6-8 rule (1/4, 1/6, 1/8 of the distance).
 */
export function displaySize({ farthest, task, aspect }: DisplayInput): DisplayResult | null {
  if (!ok(farthest) || !(task in VIEWING_TASKS) || !(aspect in ASPECTS)) return null;
  const k = 200 * (VIEWING_TASKS[task].pct / 100);
  const height = farthest / k;
  const width = height * ASPECTS[aspect];
  const diagonal = Math.hypot(height, width);
  const table = PANEL_SIZES.map((size) => {
    const h = panelHeight(size, aspect);
    return { size, height: h, farthest: h * k, fits: h >= height - 1e-9 };
  });
  const best = table.find((t) => t.fits) ?? null;
  return {
    height,
    width,
    diagonal,
    diagonalIn: diagonal / INCH,
    panel: best?.size ?? null,
    panelHeight: best?.height ?? null,
    closest: 2 * (best?.height ?? height),
    table,
  };
}

// ------------------------------------------------------------------ speaker spacing

export const LAYOUTS = {
  edge: { label: "Edge to edge", hint: "Fewest speakers, gaps between them. Background music." },
  minimum: { label: "Minimum overlap", hint: "No gaps at ear height. Paging and music." },
  centre: { label: "Edge to center", hint: "Most even. Speech and conferencing." },
} as const;
export type Layout = keyof typeof LAYOUTS;

export type SpeakerInput = {
  ceiling: number;
  ear: number;
  /** Conical coverage angle in degrees, e.g. 90. */
  angle: number;
  layout: Layout;
  length: number;
  width: number;
  /** Sensitivity, dB SPL at 1 W / 1 m. */
  sensitivity: number;
  /** Tap power per speaker, watts. */
  tap: number;
};

export type SpeakerResult = {
  /** Ceiling to ear height. */
  drop: number;
  /** Radius of the circle each speaker covers at ear height. */
  radius: number;
  /** Largest centre-to-centre spacing for the layout. */
  spacing: number;
  cols: number;
  rows: number;
  count: number;
  /** Actual spacing once the speakers are spread evenly over the room. */
  spacingL: number;
  spacingW: number;
  /** On-axis level at ear height from one speaker at its tap power. */
  spl: number;
  ampWatts: number;
};

/**
 * Ceiling speakers on a square grid. Each speaker covers a circle at ear
 * height of radius r = (ceiling - ear) * tan(angle / 2). Square-grid spacing:
 * edge to edge 2r, minimum overlap r * sqrt(2) (circles meet at the corners,
 * so no gaps), edge to centre r.
 */
export function speakerLayout(i: SpeakerInput): SpeakerResult | null {
  if (!ok(i.ceiling, i.length, i.width, i.angle, i.tap) || !(i.layout in LAYOUTS) || !Number.isFinite(i.ear) || i.ear < 0) return null;
  if (i.angle >= 180 || !Number.isFinite(i.sensitivity)) return null;
  const drop = i.ceiling - i.ear;
  if (drop <= 0.05) return null;
  const radius = drop * Math.tan(((i.angle / 2) * Math.PI) / 180);
  const spacing = i.layout === "edge" ? 2 * radius : i.layout === "minimum" ? radius * Math.SQRT2 : radius;
  const cols = Math.max(1, Math.ceil(i.length / spacing - 1e-9));
  const rows = Math.max(1, Math.ceil(i.width / spacing - 1e-9));
  return {
    drop,
    radius,
    spacing,
    cols,
    rows,
    count: cols * rows,
    spacingL: i.length / cols,
    spacingW: i.width / rows,
    spl: i.sensitivity + 10 * Math.log10(i.tap) - 20 * Math.log10(drop),
    ampWatts: cols * rows * i.tap,
  };
}

// ------------------------------------------------------------------ voltage drop

/** Resistivity of annealed copper at 20 °C, ohm·mm²/m. */
export const RHO_CU = 0.017241;

export const AWG = [8, 10, 12, 14, 16, 18, 20, 22, 24];
export const MM2 = [0.5, 0.75, 1, 1.5, 2.5, 4, 6, 10];

/** Cross-section of an AWG size in mm². */
export const awgArea = (n: number) => 0.012668 * Math.pow(92, (36 - n) / 19.5);

/** "awg:14" or "mm2:1.5" to a cross-section in mm². */
export function gaugeArea(gauge: string): number {
  const [kind, v] = gauge.split(":");
  const n = Number(v);
  if (kind === "awg" && Number.isFinite(n)) return awgArea(n);
  if (kind === "mm2" && n > 0) return n;
  return NaN;
}

export const gaugeLabel = (gauge: string) => {
  const [kind, v] = gauge.split(":");
  return kind === "awg" ? `${v} AWG` : `${v} mm²`;
};

/** Every gauge, thinnest first. */
export const GAUGES = [...AWG.map((n) => `awg:${n}`), ...MM2.map((n) => `mm2:${n}`)].sort((a, b) => gaugeArea(a) - gaugeArea(b));

export const CIRCUITS = {
  dc: { label: "DC power", hint: "12/24/48 V supplies, PoE, LED strips" },
  cv: { label: "70 V / 100 V line", hint: "Constant-voltage speaker runs" },
  lowz: { label: "4 / 8 Ω speaker", hint: "Low-impedance speaker runs" },
} as const;
export type Circuit = keyof typeof CIRCUITS;

export type DropInput = {
  circuit: Circuit;
  /** DC supply voltage, or the line voltage (70.7 / 100) for constant-voltage. */
  volts: number;
  /** DC load or total tap power, watts. */
  watts: number;
  /** Speaker impedance for low-impedance runs, ohms. */
  ohms: number;
  /** One-way cable length, metres. */
  length: number;
  gauge: string;
  /** Largest acceptable voltage drop, percent. */
  maxPct: number;
};

export type DropResult = {
  area: number;
  /** Round-trip resistance of the run, ohms. */
  resistance: number;
  current: number;
  drop: number;
  dropPct: number;
  atLoad: number;
  /** Power lost in the cable, watts (DC and 70/100 V). */
  lostW: number;
  /** Level lost at the speaker, dB (speaker circuits only). */
  lossDb: number | null;
  /** Longest one-way run on this gauge within maxPct. */
  maxLength: number;
  /** The thinnest gauge (same family: AWG or mm²) within maxPct, or null. */
  thinnest: string | null;
  pass: boolean;
};

/** Load impedance seen by the cable. */
function loadOhms(i: DropInput): number {
  if (i.circuit === "lowz") return i.ohms;
  return (i.volts * i.volts) / i.watts; // DC (as a resistive load) and constant-voltage lines
}

/**
 * Two-conductor copper run: R = 2 * length * rho / area. The load is treated
 * as a resistance (Z = V² / P, or the speaker's impedance), so the share of the
 * voltage lost in the cable is R / (Z + R), and the level lost at a speaker is
 * 20 * log10(Z / (Z + R)).
 */
export function voltageDrop(i: DropInput): DropResult | null {
  if (!(i.circuit in CIRCUITS) || !ok(i.length, i.maxPct) || i.maxPct >= 100) return null;
  if (i.circuit === "lowz" ? !ok(i.ohms) : !ok(i.volts, i.watts)) return null;
  const area = gaugeArea(i.gauge);
  if (!ok(area)) return null;
  const z = loadOhms(i);
  const rOf = (a: number, l = i.length) => (2 * l * RHO_CU) / a;
  const share = (a: number) => rOf(a) / (z + rOf(a));
  const resistance = rOf(area);
  const frac = resistance / (z + resistance);
  // A low-impedance run has no fixed source voltage: report the drop as a share only.
  const source = i.circuit === "lowz" ? 0 : i.volts;
  const current = source / (z + resistance);
  const t = i.maxPct / 100;
  const family = i.gauge.split(":")[0];
  const thinnest = GAUGES.filter((g) => g.startsWith(family + ":")).find((g) => share(gaugeArea(g)) <= t + 1e-12) ?? null;
  return {
    area,
    resistance,
    current,
    drop: source * frac,
    dropPct: frac * 100,
    atLoad: source * (1 - frac),
    lostW: current * current * resistance,
    lossDb: i.circuit === "dc" ? null : 20 * Math.log10(1 - frac),
    maxLength: ((t / (1 - t)) * z * area) / (2 * RHO_CU),
    thinnest,
    pass: frac <= t + 1e-12,
  };
}

// ------------------------------------------------------------------ number formatting for the pages

export const num = (n: number, digits = 0) => fixed(n, digits);
