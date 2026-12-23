import { motion, opacity, radius, size, space } from "@signal/tokens";
import { useEffect, useId, useState, type ReactNode } from "react";
import { Icon, iconPx, type IconName, type IconSize } from "../ui/Icon";
import { TechIcon, type TechContext } from "../ui/TechIcon";

/**
 * The little films in the guided tours' popups. Each shows one thing being
 * done, with the app's own shapes and colours on its dot grid: a pointer
 * moves, clicks, and the result appears and holds. Drawn on a 360 by 200
 * stage, shown at that size, so what's in it is as big as in the app.
 */
export const ART_W = size["popover-w"];
export const ART_H = space[12] * 2.5;

/** One pass: the pointer acts, the result holds, and it starts over. */
const LOOP_MS = parseFloat(motion.linger) * 1000 * 1.25;
/** Where a film rests for people who ask for less motion: done, before it fades out. */
const HELD = 0.86;

const clamp = (n: number) => Math.min(1, Math.max(0, n));
const easeOut = (p: number) => 1 - (1 - p) ** 3;
const easeInOut = (p: number) => (p < 0.5 ? 4 * p ** 3 : 1 - (-2 * p + 2) ** 3 / 2);
/** Runs from `from` to `to` between two points of the loop (0 to 1). */
const at = (t: number, a: number, b: number, from = 0, to = 1) => from + (to - from) * easeOut(clamp((t - a) / (b - a)));

type Scene = (t: number) => ReactNode;

function useLoop(): number {
  const [t, setT] = useState(() => (window.matchMedia("(prefers-reduced-motion: reduce)").matches ? HELD : 0));
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let raf = 0;
    let start = 0;
    const tick = (now: number) => {
      start ||= now;
      setT(((now - start) % LOOP_MS) / LOOP_MS);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);
  return t;
}

export function TourArt({ art }: { art: ArtId }) {
  const t = useLoop();
  const dots = `tour${useId().replace(/:/g, "")}`;
  const p = space[5];
  return (
    <svg className="tour-art" viewBox={`0 0 ${ART_W} ${ART_H}`} aria-hidden>
      <defs>
        <pattern id={dots} width={p} height={p} patternUnits="userSpaceOnUse" x={space[2]} y={space[2]}>
          <circle cx={p / 2} cy={p / 2} r={1} fill="var(--map-grid)" />
        </pattern>
      </defs>
      <rect width={ART_W} height={ART_H} fill={`url(#${dots})`} />
      {/* The film fades in at the start of a pass and out at its end, so the next starts clean. */}
      <g opacity={Math.min(at(t, 0, 0.05), at(t, 0.94, 1, 1, 0))}>{SCENES[art](t)}</g>
    </svg>
  );
}

// ----------------------------------------------------------------- pieces

const INK = "var(--text-primary)";
const SOFT = "var(--text-tertiary)";
const LINE = "var(--line-subtle)";
const RAISED = "var(--bg-surface-raised)";
const ACCENT = "var(--bg-action-primary)";
const PICK = "var(--border-canvas)";

/** A white panel, card or page. `on` outlines it as selected. */
const Box = ({ x, y, w, h, r = radius.md, on, fill = RAISED }: { x: number; y: number; w: number; h: number; r?: number; on?: boolean; fill?: string }) => (
  <rect x={x} y={y} width={w} height={h} rx={r} fill={fill} stroke={on ? PICK : "var(--map-card-border)"} strokeWidth={on ? 2 : 1} strokeOpacity={on ? 1 : opacity.muted} />
);
/** A line of text drawn as a bar. */
const Bar = ({ x, y, w, h = space[3], strong }: { x: number; y: number; w: number; h?: number; strong?: boolean }) => (
  <rect x={x} y={y} width={Math.max(0, w)} height={h} rx={radius.sm} fill={strong ? "var(--icon-default)" : LINE} />
);
const T = ({ x, y, children, soft, end, mid, mono, light }: { x: number; y: number; children: ReactNode; soft?: boolean; end?: boolean; mid?: boolean; mono?: boolean; light?: boolean }) => (
  <text x={x} y={y} className={`tour-text${mono ? " mono" : ""}`} textAnchor={end ? "end" : mid ? "middle" : "start"} fill={light ? "var(--text-on-primary)" : soft ? SOFT : INK}>
    {children}
  </text>
);
/** An icon with its middle at x, y. */
const Ic = ({ x, y, name, size: s = "md", color = "var(--icon-default)" }: { x: number; y: number; name: IconName; size?: IconSize; color?: string }) => (
  <g transform={`translate(${x - iconPx(s) / 2} ${y - iconPx(s) / 2})`} color={color}>
    <Icon name={name} size={s} />
  </g>
);
const Tech = ({ x, y, context }: { x: number; y: number; context: TechContext }) => (
  <g transform={`translate(${x - iconPx("lg") / 2} ${y - iconPx("lg") / 2})`}>
    <TechIcon context={context} mark="object" size="lg" />
  </g>
);
/** A file's coloured tile, as on its card. */
const KINDS = {
  sketch: ["sketch", "var(--bg-sketch-paper)", "var(--icon-on-paper)"],
  flowmap: ["flow", "var(--bg-stage-flowmap)", "var(--icon-on-stage)"],
  bom: ["bom", "var(--bg-stage-billing)", "var(--icon-on-stage)"],
  proposal: ["proposal", "var(--bg-stage-proposal)", "var(--icon-on-stage)"],
} as const;
const Tile = ({ x, y, kind }: { x: number; y: number; kind: keyof typeof KINDS }) => {
  const [icon, bg, fg] = KINDS[kind];
  const s = size["tile-md"];
  return (
    <g>
      <rect x={x} y={y} width={s} height={s} rx={radius.md} fill={bg} />
      <Ic x={x + s / 2} y={y + s / 2} name={icon} color={fg} />
    </g>
  );
};
/** A button; `press` (0 to 1) darkens it while the pointer is down. */
const Button = ({ x, y, w, label, icon, quiet }: { x: number; y: number; w: number; label: string; icon?: IconName; quiet?: boolean }) => (
  <g>
    <rect x={x} y={y} width={w} height={size["row-lg"]} rx={radius.md} fill={quiet ? "var(--bg-action-secondary)" : ACCENT} />
    {icon && <Ic x={x + 18} y={y + 16} name={icon} size="sm" color={quiet ? "var(--icon-default)" : "var(--icon-on-primary)"} />}
    <T x={icon ? x + 32 : x + w / 2} y={y + 20} mid={!icon} light={!quiet}>
      {label}
    </T>
  </g>
);
/** Appears at `a`: fades in and settles down into place. */
const In = ({ t, a, children, from = space[3] }: { t: number; a: number; children: ReactNode; from?: number }) => (
  <g opacity={at(t, a, a + 0.06)} transform={`translate(0 ${at(t, a, a + 0.1, from, 0)})`}>
    {children}
  </g>
);
/** The pointer: `path` lists when it is where, `clicks` when it presses. */
function Pointer({ t, path, clicks = [] }: { t: number; path: [when: number, x: number, y: number][]; clicks?: number[] }) {
  const i = Math.max(0, path.findIndex(([w], n) => t >= w && (n === path.length - 1 || t < path[n + 1]![0])));
  const [w0, x0, y0] = path[i]!;
  const [w1, x1, y1] = path[i + 1] ?? path[i]!;
  const p = w1 > w0 ? easeInOut(clamp((t - w0) / (w1 - w0))) : 0;
  const x = x0 + (x1 - x0) * p;
  const y = y0 + (y1 - y0) * p;
  return (
    <>
      {clicks.map((c) => t >= c && t < c + 0.1 && <circle key={c} cx={x} cy={y} r={at(t, c, c + 0.1, space[2], space[6])} fill="none" stroke={PICK} strokeWidth={2} opacity={at(t, c, c + 0.1, 1, 0)} />)}
      <path transform={`translate(${x} ${y}) scale(1.25)`} d="M0 0L5.2 14.6L7.6 8.4L13.8 6Z" fill={INK} stroke={RAISED} strokeWidth={1.25} strokeLinejoin="round" />
    </>
  );
}
/** A path drawing itself from start to end. */
const Draw = ({ d, p, stroke = PICK, w = 2 }: { d: string; p: number; stroke?: string; w?: number }) => <path d={d} pathLength={1} fill="none" stroke={stroke} strokeWidth={w} strokeDasharray="1 1" strokeDashoffset={1 - p} strokeLinejoin="round" strokeLinecap="butt" opacity={p > 0 ? 1 : 0} />;
/** A floating toolbar of icons, 36 to a button; `on` is the picked one. */
const Toolbar = ({ x, y, icons, on }: { x: number; y: number; icons: ReactNode[]; on: number | null }) => (
  <g>
    <Box x={x} y={y} w={icons.length * 40 + 8} h={44} r={radius.lg} />
    {on !== null && <rect x={x + 6 + on * 40} y={y + 4} width={36} height={36} rx={radius.md} fill="var(--bg-selected)" />}
    {icons.map((ic, i) => (
      <g key={i} transform={`translate(${x + 24 + i * 40} ${y + 22})`}>
        {ic}
      </g>
    ))}
  </g>
);
/** Types `text` out between two points of the loop. */
const typed = (t: number, a: number, b: number, text: string) => text.slice(0, Math.round(clamp((t - a) / (b - a)) * text.length));

/** A device on the flowmap: a card with its name and a port on one side. */
const Device = ({ x, y, w = 104, name, icon, on }: { x: number; y: number; w?: number; name: string; icon: IconName; on?: boolean }) => (
  <g>
    <Box x={x} y={y} w={w} h={52} on={on} />
    <Ic x={x + 20} y={y + 26} name={icon} />
    <T x={x + 36} y={y + 30}>
      {name}
    </T>
  </g>
);
const Port = ({ x, y, on }: { x: number; y: number; on?: boolean }) => <circle cx={x} cy={y} r={5} fill={on ? "var(--map-port-made)" : RAISED} stroke={on ? "var(--map-port-made)" : "var(--map-card-border)"} strokeWidth={2} />;

/** A table row: a name on the left, a quantity and an amount on the right. */
const Row = ({ y, name, qty, amount, on }: { y: number; name: string; qty?: string; amount?: string; on?: boolean }) => (
  <g>
    {on && <rect x={41} y={y} width={278} height={31} fill="var(--bg-selected)" />}
    <T x={56} y={y + 20}>
      {name}
    </T>
    <T x={226} y={y + 20} end mono soft>
      {qty}
    </T>
    <T x={304} y={y + 20} end mono>
      {amount}
    </T>
    <path d={`M40 ${y + 32}H320`} stroke={LINE} />
  </g>
);

const ROOM = { x: 84, y: 36, w: 192, h: 124 };
const AREA = "var(--map-area-border)";

// ----------------------------------------------------------------- scenes

const SCENES = {
  // --------------------------------------------------------------- dashboard
  /** One click makes a project, and the job's files collect inside it. */
  newProject: (t) => (
    <>
      <Button x={121} y={20} w={118} label="New project" icon="plus" />
      <In t={t} a={0.3}>
        <Box x={72} y={72} w={216} h={104} r={radius.lg} />
        <T x={92} y={98}>
          Frankfurt HQ Refit
        </T>
        <Bar x={92} y={108} w={88} />
      </In>
      {(["sketch", "flowmap", "bom", "proposal"] as const).map((k, i) => (
        <In key={k} t={t} a={0.42 + i * 0.07}>
          <Tile x={92 + i * 48} y={130} kind={k} />
        </In>
      ))}
      <Pointer t={t} path={[[0, 300, 120], [0.05, 300, 120], [0.22, 196, 42], [0.36, 196, 42], [0.5, 316, 60]]} clicks={[0.24]} />
    </>
  ),
  /** Picking a template fills a flowmap. */
  template: (t) => (
    <>
      {[0, 1, 2].map((i) => (
        <g key={i} opacity={i === 1 ? 1 : at(t, 0.32, 0.42, 1, opacity.tint)}>
          <Box x={24 + i * 108} y={24} w={96} h={60} on={i === 1 && t > 0.24} />
          <rect x={24 + i * 108 + 14} y={42} width={22} height={24} rx={radius.sm} fill={LINE} />
          <path d={`M${60 + i * 108} 54H${84 + i * 108}`} stroke="var(--map-cable-done)" strokeWidth={2} />
          <rect x={24 + i * 108 + 60} y={i === 2 ? 46 : 38} width={22} height={i === 2 ? 16 : 32} rx={radius.sm} fill={i === 0 ? LINE : "var(--map-area-border)"} />
        </g>
      ))}
      <In t={t} a={0.36}>
        <Device x={48} y={116} name="Codec" icon="device" />
        <Device x={208} y={116} name="Display" icon="monitor" />
      </In>
      <Draw d="M152 142H208" p={at(t, 0.48, 0.6)} stroke="var(--map-cable-done)" w={2.5} />
      <Pointer t={t} path={[[0, 300, 168], [0.04, 300, 168], [0.22, 186, 58], [0.36, 186, 58], [0.52, 178, 176]]} clicks={[0.24]} />
    </>
  ),
  /** A product kept once in the library is ready for every project. */
  library: (t) => (
    <>
      <Box x={24} y={24} w={136} h={152} r={radius.lg} />
      <T x={40} y={48}>
        Library
      </T>
      {(["monitor", "device", "rack"] as const).map((ic, i) => (
        <g key={ic}>
          <rect x={32} y={60 + i * 36} width={120} height={32} rx={radius.md} fill={i === 0 && t > 0.2 ? "var(--bg-selected)" : "none"} />
          <Ic x={50} y={76 + i * 36} name={ic} />
          <T x={68} y={80 + i * 36}>
            {["Display 75″", "Codec", "Rack 12U"][i]}
          </T>
        </g>
      ))}
      {[0, 1].map((i) => (
        <g key={i}>
          <Box x={208} y={24 + i * 80} w={128} h={72} r={radius.lg} />
          <T x={224} y={48 + i * 80} soft>
            {i ? "Project B" : "Project A"}
          </T>
          <In t={t} a={0.36 + i * 0.16}>
            <Ic x={232} y={72 + i * 80} name="monitor" />
            <T x={250} y={76 + i * 80}>
              Display 75″
            </T>
          </In>
        </g>
      ))}
      <Draw d="M160 76H184V60H208" p={at(t, 0.24, 0.38)} stroke="var(--border-selected)" />
      <Draw d="M160 76H184V140H208" p={at(t, 0.38, 0.54)} stroke="var(--border-selected)" />
    </>
  ),
  // ----------------------------------------------------------------- project
  /** A room's files, one made from the other. */
  roomFiles: (t) => (
    <>
      <T x={32} y={38}>
        Boardroom
      </T>
      {(["sketch", "flowmap", "bom"] as const).map((k, i) => (
        <In key={k} t={t} a={0.08 + i * 0.2}>
          <Box x={32 + i * 108} y={56} w={80} h={96} r={radius.lg} />
          <Tile x={56 + i * 108} y={72} kind={k} />
          <T x={72 + i * 108} y={132} mid>
            {["Sketch", "Flowmap", "BOM"][i]}
          </T>
        </In>
      ))}
      {[0, 1].map((i) => (
        <g key={i} opacity={at(t, 0.2 + i * 0.2, 0.28 + i * 0.2)}>
          <Ic x={126 + i * 108} y={104} name="arrowRight" size="sm" color={SOFT} />
        </g>
      ))}
    </>
  ),
  /** The New button's menu. */
  addMenu: (t) => (
    <>
      <Button x={104} y={16} w={118} label="New Room" icon="plus" quiet />
      <rect x={224} y={16} width={32} height={32} rx={radius.md} fill="var(--bg-action-secondary)" />
      <Ic x={240} y={32} name="chevron" size="sm" />
      <In t={t} a={0.26} from={-space[2]}>
        <Box x={104} y={56} w={152} h={128} r={radius.lg} />
        <rect x={110} y={92 - 30 + 30 * Math.min(1, Math.round(clamp((t - 0.42) / 0.1)))} width={140} height={28} rx={radius.md} fill="var(--bg-hover)" />
        {(["sketch", "flow", "bom", "proposal"] as const).map((ic, i) => (
          <g key={ic}>
            <Ic x={126} y={76 + i * 30} name={ic} size="sm" />
            <T x={144} y={80 + i * 30}>
              {["Sketch", "Flowmap", "BOM", "Proposal"][i]}
            </T>
          </g>
        ))}
      </In>
      <Pointer t={t} path={[[0, 316, 120], [0.04, 316, 120], [0.2, 240, 34], [0.32, 240, 34], [0.5, 206, 106]]} clicks={[0.22, 0.56]} />
    </>
  ),
  /** Rooms become a proposal, and an accepted proposal becomes an invoice. */
  proposalInvoice: (t) => (
    <>
      <Box x={60} y={28} w={104} h={144} />
      <T x={76} y={54}>
        Proposal
      </T>
      <Bar x={76} y={68} w={72} />
      <Bar x={76} y={84} w={56} />
      <rect x={76} y={102} width={72} height={26} rx={radius.sm} fill={LINE} />
      <In t={t} a={0.24}>
        <rect x={76} y={138} width={76} height={24} rx={radius.full} fill="var(--bg-success-subtle)" />
        <Ic x={88} y={150} name="check" size="xs" color="var(--icon-success)" />
        <T x={97} y={154}>
          Accepted
        </T>
      </In>
      <g opacity={at(t, 0.4, 0.48)}>
        <Ic x={181} y={100} name="arrowRight" color={SOFT} />
      </g>
      <In t={t} a={0.48}>
        <Box x={196} y={28} w={104} h={144} />
        <T x={212} y={54}>
          Invoice
        </T>
        <Bar x={212} y={68} w={72} />
        <Bar x={212} y={84} w={72} />
        <Bar x={212} y={100} w={72} />
        <T x={284} y={154} end mono>
          €9,240
        </T>
      </In>
    </>
  ),
  // ------------------------------------------------------------------ sketch
  /** Pick the rectangle, drag a room, and its length shows. */
  drawArea: (t) => {
    const p = easeInOut(clamp((t - 0.3) / 0.3));
    const w = 200 * p;
    const h = 96 * p;
    return (
      <>
        <rect x={80} y={28} width={w} height={h} fill="var(--bg-selected)" fillOpacity={opacity.muted} stroke={PICK} strokeWidth={2} strokeDasharray="6 4" opacity={p > 0 ? 1 : 0} />
        <g opacity={p > 0.15 ? 1 : 0}>
          <rect x={80 + w / 2 - 26} y={8} width={52} height={20} rx={radius.sm} fill={PICK} />
          <T x={80 + w / 2} y={22} mid mono light>
            {(6 * p).toFixed(1)} m
          </T>
        </g>
        <Toolbar x={96} y={144} on={t > 0.17 ? 0 : null} icons={[<Ic key="r" x={0} y={0} name="rect" size="lg" />, <Ic key="p" x={0} y={0} name="pen" size="lg" />, <Ic key="l" x={0} y={0} name="line" size="lg" />, <Ic key="c" x={0} y={0} name="circle" size="lg" />]} />
        <Pointer t={t} path={[[0, 180, 100], [0.03, 180, 100], [0.15, 122, 168], [0.2, 122, 168], [0.3, 80, 28], [0.6, 280, 124]]} clicks={[0.16]} />
      </>
    );
  },
  /** Pick an object, click in the area, and it's placed. */
  placeObject: (t) => (
    <>
      <rect x={72} y={20} width={216} height={108} fill="var(--map-area-fill)" stroke={AREA} strokeWidth={1.5} strokeDasharray="6 4" />
      <Toolbar x={116} y={144} on={t < 0.16 ? null : t < 0.5 ? 0 : 1} icons={[<Tech key="w" x={0} y={0} context="wall" />, <Tech key="c" x={0} y={0} context="ceiling" />, <Tech key="f" x={0} y={0} context="floor" />]} />
      <In t={t} a={0.33} from={0}>
        <Tech x={272} y={60} context="wall" />
        <T x={254} y={64} end>
          Display
        </T>
      </In>
      <In t={t} a={0.67} from={0}>
        <Tech x={144} y={72} context="ceiling" />
        <T x={144} y={104} mid>
          Speaker
        </T>
      </In>
      <Pointer t={t} path={[[0, 210, 110], [0.02, 210, 110], [0.14, 142, 170], [0.18, 142, 170], [0.32, 272, 62], [0.36, 272, 62], [0.48, 182, 170], [0.52, 182, 170], [0.66, 144, 74]]} clicks={[0.15, 0.33, 0.49, 0.67]} />
    </>
  ),
  /** The client's plan lands under the drawing, and a known length sets its scale. */
  floorPlan: (t) => (
    <>
      <In t={t} a={0.06} from={-space[6]}>
        <Box x={ROOM.x - 20} y={ROOM.y - 16} w={ROOM.w + 40} h={ROOM.h + 32} r={radius.sm} />
        <path d={`M${ROOM.x} ${ROOM.y}H${ROOM.x + ROOM.w}V${ROOM.y + ROOM.h}H${ROOM.x + 60}M${ROOM.x + 28} ${ROOM.y + ROOM.h}H${ROOM.x}V${ROOM.y}M${ROOM.x + 116} ${ROOM.y}V${ROOM.y + 44}M${ROOM.x + 116} ${ROOM.y + 80}V${ROOM.y + ROOM.h}`} fill="none" stroke="var(--icon-muted)" strokeWidth={5} />
        <path d={`M${ROOM.x + 60} ${ROOM.y + ROOM.h}V${ROOM.y + ROOM.h - 32}A32 32 0 0 0 ${ROOM.x + 28} ${ROOM.y + ROOM.h}`} fill="none" stroke="var(--icon-muted)" strokeWidth={1.5} />
      </In>
      <Draw d={`M${ROOM.x} ${ROOM.y + 60}H${ROOM.x + 116}`} p={easeInOut(clamp((t - 0.36) / 0.18))} w={2.5} />
      {t > 0.34 && <circle cx={ROOM.x} cy={ROOM.y + 60} r={5} fill={PICK} />}
      {t > 0.55 && <circle cx={ROOM.x + 116} cy={ROOM.y + 60} r={5} fill={PICK} />}
      <In t={t} a={0.6}>
        <rect x={ROOM.x + 30} y={ROOM.y + 28} width={56} height={24} rx={radius.sm} fill={PICK} />
        <T x={ROOM.x + 58} y={ROOM.y + 44} mid mono light>
          4.2 m
        </T>
      </In>
      <Pointer t={t} path={[[0, 320, 176], [0.18, 320, 176], [0.33, ROOM.x, ROOM.y + 60], [0.36, ROOM.x, ROOM.y + 60], [0.54, ROOM.x + 116, ROOM.y + 60], [0.64, ROOM.x + 116, ROOM.y + 60], [0.76, 304, 178]]} clicks={[0.34, 0.55]} />
    </>
  ),
  /** Select something, and the panel is about it. */
  sketchPanel: (t) => (
    <>
      <rect x={24} y={36} width={152} height={124} fill="var(--map-area-fill)" stroke={AREA} strokeWidth={1.5} strokeDasharray="6 4" />
      <Tech x={100} y={92} context="ceiling" />
      {t > 0.24 && <rect x={82} y={74} width={36} height={36} rx={radius.sm} fill="none" stroke={PICK} strokeWidth={2} />}
      <Box x={204} y={20} w={132} h={160} r={radius.lg} />
      <In t={t} a={0.3}>
        <T x={220} y={46}>
          Speaker
        </T>
        <path d="M204 60H336" stroke={LINE} />
        {["Label", "Height", "Notes"].map((l, i) => (
          <g key={l}>
            <T x={220} y={86 + i * 34} soft>
              {l}
            </T>
            <rect x={266} y={70 + i * 34} width={58} height={24} rx={radius.sm} fill="var(--bg-surface-subtle)" stroke={i === 1 && t > 0.54 ? PICK : "none"} strokeWidth={1.5} />
            {i === 1 ? (
              <T x={274} y={120} mono>
                {typed(t, 0.58, 0.7, "2.7 m")}
              </T>
            ) : (
              <Bar x={274} y={78 + i * 34} w={i ? 34 : 42} />
            )}
          </g>
        ))}
      </In>
      <Pointer t={t} path={[[0, 160, 176], [0.05, 160, 176], [0.22, 102, 94], [0.38, 102, 94], [0.52, 300, 122]]} clicks={[0.24, 0.54]} />
    </>
  ),
  // ----------------------------------------------------------------- flowmap
  /** An area goes on the map, then a device in it. */
  addDevices: (t) => (
    <>
      <In t={t} a={0.2}>
        <rect x={64} y={16} width={232} height={112} rx={radius.md} fill="var(--map-area-fill)" stroke={AREA} strokeWidth={1.5} strokeDasharray="6 4" />
        <T x={78} y={36} soft>
          Front wall
        </T>
      </In>
      <In t={t} a={0.54}>
        <Device x={128} y={52} name="Display" icon="monitor" on={t < 0.8} />
      </In>
      <Toolbar x={116} y={144} on={t < 0.14 ? null : t < 0.42 ? 2 : 0} icons={[<Tech key="w" x={0} y={0} context="wall" />, <Tech key="c" x={0} y={0} context="ceiling" />, <Ic key="a" x={0} y={0} name="areaPlus" size="lg" />]} />
      <Pointer t={t} path={[[0, 292, 120], [0.02, 292, 120], [0.14, 222, 170], [0.34, 222, 170], [0.46, 142, 170], [0.6, 142, 170], [0.72, 88, 176]]} clicks={[0.16, 0.48]} />
    </>
  ),
  /** A cable, dragged from one device's port to another's. */
  connectPorts: (t) => {
    const p = easeInOut(clamp((t - 0.24) / 0.32));
    const x = 132 + 96 * p;
    const y = 58 + 84 * p;
    const done = t > 0.58;
    return (
      <>
        <Device x={28} y={32} name="Codec" icon="device" />
        <Device x={228} y={116} name="Display" icon="monitor" />
        {!done && p > 0 && <path d={`M132 58L${x} ${y}`} stroke="var(--map-cable-missing)" strokeWidth={2.5} />}
        {done && <path d="M132 58H172A8 8 0 0 1 180 66V134A8 8 0 0 0 188 142H228" fill="none" stroke="var(--map-cable-done)" strokeWidth={2.5} />}
        <Port x={132} y={58} on={p > 0} />
        <Port x={228} y={142} on={done} />
        <In t={t} a={0.62} from={0}>
          <rect x={156} y={88} width={48} height={24} rx={radius.full} fill="var(--map-cable-done)" />
          <T x={180} y={104} mid mono light>
            HDMI
          </T>
        </In>
        <Pointer t={t} path={[[0, 76, 150], [0.04, 76, 150], [0.2, 132, 58], [0.24, 132, 58], [0.56, 228, 142], [0.66, 228, 142], [0.78, 268, 184]]} clicks={[0.21, 0.58]} />
      </>
    );
  },
  /** A check finds a problem, and clicking it goes to the cable. */
  checks: (t) => {
    const hit = t > 0.38;
    return (
      <>
        <Box x={204} y={20} w={132} h={160} r={radius.lg} />
        <T x={220} y={46}>
          Checks
        </T>
        <circle cx={312} cy={42} r={10} fill="var(--bg-error-subtle)" />
        <T x={312} y={46} mid mono>
          1
        </T>
        <path d="M204 60H336" stroke={LINE} />
        <rect x={210} y={66} width={120} height={48} rx={radius.md} fill={hit ? "var(--bg-hover)" : "none"} />
        <Ic x={226} y={82} name="alert" size="sm" color="var(--icon-error)" />
        <T x={240} y={86}>
          Wrong cable
        </T>
        <T x={240} y={104} soft>
          HDMI to LAN
        </T>
        <Device x={24} y={24} w={112} name="Codec" icon="device" />
        <Device x={64} y={124} w={112} name="Switch" icon="rack" />
        <path d="M80 76V124" stroke={hit ? "var(--map-cable-error)" : "var(--map-cable-rest)"} strokeWidth={hit ? 3 : 2} />
        {hit && <circle cx={80} cy={100} r={at(t, 0.38, 0.56, space[2], space[7])} fill="none" stroke="var(--map-cable-error)" strokeWidth={2} opacity={at(t, 0.38, 0.56, 1, 0)} />}
        <Port x={80} y={76} on={!hit} />
        <Port x={80} y={124} on={!hit} />
        <Pointer t={t} path={[[0, 300, 164], [0.08, 300, 164], [0.32, 292, 94]]} clicks={[0.36]} />
      </>
    );
  },
  /** The name's menu holds what comes next. */
  fileMenu: (t) => {
    const on = clamp((t - 0.44) / 0.16) * 2;
    return (
      <>
        <T x={60} y={36}>
          Option A
        </T>
        <rect x={114} y={20} width={24} height={24} rx={radius.sm} fill={t > 0.24 ? "var(--bg-hover)" : "none"} />
        <Ic x={126} y={32} name="chevron" size="sm" />
        <In t={t} a={0.28} from={-space[2]}>
          <Box x={56} y={52} w={184} h={124} r={radius.lg} />
          {t > 0.44 && <rect x={62} y={60 + 36 * Math.min(2, Math.round(on))} width={172} height={36} rx={radius.md} fill="var(--bg-hover)" />}
          {(["bom", "download", "send"] as const).map((ic, i) => (
            <g key={ic}>
              <Ic x={80} y={78 + i * 36} name={ic} size="sm" />
              <T x={98} y={82 + i * 36}>
                {["Create BOM", "Export", "Send for approval"][i]}
              </T>
            </g>
          ))}
        </In>
        <Pointer t={t} path={[[0, 288, 128], [0.05, 288, 128], [0.22, 128, 34], [0.34, 128, 34], [0.46, 206, 80], [0.64, 206, 152]]} clicks={[0.24]} />
      </>
    );
  },
  // --------------------------------------------------------------------- BOM
  /** Devices on the map count themselves into lines. */
  counted: (t) => {
    const n = 1 + Number(t > 0.28) + Number(t > 0.48);
    return (
      <>
        {[0, 1, 2].map((i) => (
          <In key={i} t={t} a={i === 0 ? 0 : 0.08 + i * 0.2}>
            <Box x={40 + i * 100} y={20} w={80} h={56} />
            <Ic x={80 + i * 100} y={48} name="monitor" size="lg" />
          </In>
        ))}
        <Ic x={180} y={94} name="arrowDown" color={SOFT} />
        <Box x={40} y={112} w={280} h={68} />
        <Row y={113} name="Display 75″" qty={`× ${n}`} amount={`€${(2190 * n).toLocaleString("en")}`} on={(t > 0.28 && t < 0.36) || (t > 0.48 && t < 0.58)} />
        <Row y={146} name="HDMI cable" qty={`× ${n}`} amount={`€${89 * n}`} on={(t > 0.28 && t < 0.36) || (t > 0.48 && t < 0.58)} />
      </>
    );
  },
  /** An extra line typed under the counted ones. */
  extraLine: (t) => (
    <>
      <Box x={40} y={24} w={280} h={136} />
      <Row y={25} name="Display 75″" qty="× 3" amount="€6,570" />
      <Row y={58} name="HDMI cable" qty="× 3" amount="€267" />
      <T x={56} y={111} soft>
        Other items
      </T>
      <rect x={41} y={126} width={278} height={33} rx={radius.sm} fill={RAISED} stroke={t > 0.24 ? PICK : "none"} strokeWidth={2} />
      <T x={56} y={147} soft={t < 0.3}>
        {t < 0.3 ? "Add a row" : typed(t, 0.3, 0.52, "Installation")}
      </T>
      <T x={226} y={147} end mono soft>
        {t > 0.56 ? "× 16" : ""}
      </T>
      <T x={304} y={147} end mono>
        {t > 0.64 ? "€1,520" : ""}
      </T>
      <Pointer t={t} path={[[0, 300, 184], [0.04, 300, 184], [0.2, 130, 146], [0.28, 130, 146], [0.42, 200, 184]]} clicks={[0.22]} />
    </>
  ),
  /** Rows pasted from another spreadsheet land in the grid. */
  pasteRows: (t) => (
    <>
      <Box x={40} y={24} w={280} h={136} />
      <path d="M40 57H320M40 90H320M40 123H320M176 24V160M240 24V160" stroke={LINE} />
      <rect x={40} y={24} width={at(t, 0.3, 0.38, 136, 280)} height={at(t, 0.3, 0.38, 33, 136)} rx={radius.sm} fill="var(--bg-selected)" fillOpacity={t > 0.3 ? opacity.muted : 0} stroke={PICK} strokeWidth={2} />
      {(
        [
          ["Projector", "2", "€3,180"],
          ["Screen 120″", "1", "€740"],
          ["Speaker", "6", "€870"],
          ["Amplifier", "1", "€780"],
        ] as const
      ).map(([a, b, c], i) => (
        <In key={a} t={t} a={0.3 + i * 0.05} from={space[2]}>
          <T x={56} y={45 + i * 33}>
            {a}
          </T>
          <T x={226} y={45 + i * 33} end mono>
            {b}
          </T>
          <T x={304} y={45 + i * 33} end mono>
            {c}
          </T>
        </In>
      ))}
      <In t={t} a={0.12}>
        <rect x={148} y={148} width={64} height={32} rx={radius.md} fill="var(--bg-inverse)" opacity={t > 0.24 && t < 0.32 ? opacity.soft : 1} />
        <text x={180} y={168} className="tour-text" textAnchor="middle" fill="var(--text-inverse)">
          Paste
        </text>
      </In>
    </>
  ),
  /** The table leaves as a spreadsheet. */
  exportBom: (t) => (
    <>
      <Box x={32} y={64} w={136} h={104} />
      {[0, 1, 2].map((i) => (
        <g key={i}>
          <Bar x={48} y={82 + i * 28} w={48 + (i % 2) * 14} />
          <Bar x={130} y={82 + i * 28} w={24} />
          {i < 2 && <path d={`M32 ${100 + i * 28}H168`} stroke={LINE} />}
        </g>
      ))}
      <Button x={56} y={20} w={88} label="Export" icon="download" quiet />
      <g opacity={at(t, 0.3, 0.36)} transform={`translate(${at(t, 0.3, 0.5, -space[10], 0)} 0)`}>
        <Ic x={196} y={116} name="arrowRight" color={SOFT} />
        <Box x={224} y={64} w={96} h={104} r={radius.lg} />
        <Ic x={272} y={102} name="bom" size="lg" color="var(--icon-success)" />
        <T x={272} y={142} mid mono>
          bom.xlsx
        </T>
      </g>
      <Pointer t={t} path={[[0, 200, 180], [0.04, 200, 180], [0.22, 104, 40], [0.36, 104, 40], [0.5, 188, 34]]} clicks={[0.24]} />
    </>
  ),
  // ---------------------------------------------------------------- proposal
  /** A page dragged to another place in the list. */
  movePages: (t) => {
    const p = easeInOut(clamp((t - 0.3) / 0.28));
    const held = t > 0.22 && t < 0.64;
    const page = (label: string, icon: IconName, x: number, lift = 0) => (
      <g key={label} transform={`translate(${x} ${-lift})`}>
        <Box x={0} y={48} w={80} h={104} r={radius.sm} on={lift > 0} />
        <Ic x={40} y={92} name={icon} size="lg" />
        <T x={40} y={136} mid>
          {label}
        </T>
      </g>
    );
    return (
      <>
        {page("Cover", "proposal", 32)}
        {page("Flowmap", "flow", 140 + 108 * p)}
        {page("Sketch", "sketch", 248 - 108 * p, held ? at(t, 0.22, 0.28, 0, space[4]) : at(t, 0.64, 0.7, space[4], 0) * Number(t >= 0.64))}
        <Pointer t={t} path={[[0, 320, 184], [0.03, 320, 184], [0.2, 296, 112], [0.3, 296, 100], [0.58, 188, 100], [0.68, 188, 112], [0.8, 216, 180]]} clicks={[0.21]} />
      </>
    );
  },
  /** A page is clicked, and the note typed in its settings shows on it. */
  pageNote: (t) => (
    <>
      <Box x={24} y={16} w={152} h={168} r={radius.sm} on={t > 0.18} />
      <T x={40} y={42}>
        Boardroom
      </T>
      <T x={40} y={64} soft>
        {typed(t, 0.42, 0.62, "Seats 14 people")}
      </T>
      <rect x={40} y={80} width={120} height={84} fill="var(--map-area-fill)" stroke={AREA} strokeDasharray="6 4" />
      <Tech x={72} y={122} context="ceiling" />
      <Tech x={128} y={122} context="floor" />
      <In t={t} a={0.22}>
        <Box x={196} y={48} w={140} h={92} r={radius.lg} />
        <T x={212} y={74}>
          Page note
        </T>
        <rect x={208} y={88} width={116} height={32} rx={radius.md} fill="var(--bg-surface-subtle)" stroke={t > 0.38 ? PICK : "none"} strokeWidth={2} />
        <T x={216} y={108}>
          {typed(t, 0.42, 0.62, "Seats 14 people")}
        </T>
      </In>
      <Pointer t={t} path={[[0, 188, 188], [0.04, 188, 188], [0.16, 100, 108], [0.24, 100, 108], [0.36, 264, 108], [0.42, 264, 108], [0.54, 308, 164]]} clicks={[0.17, 0.37]} />
    </>
  ),
  /** The document's size changes, and every page with it. */
  pageLook: (t) => {
    const p = at(t, 0.44, 0.58);
    const w = 88 + 40 * p;
    const h = 128 - 40 * p;
    return (
      <>
        <g>
          <Box x={104 - w / 2} y={100 - h / 2} w={w} h={h} r={radius.sm} />
          <Bar x={104 - w / 2 + 14} y={100 - h / 2 + 16} w={w - 48} strong />
          <Bar x={104 - w / 2 + 14} y={100 - h / 2 + 32} w={w - 28} />
          <rect x={104 - w / 2 + 14} y={100 - h / 2 + 48} width={w - 28} height={h - 62} rx={radius.xs} fill={LINE} />
        </g>
        <Box x={204} y={36} w={132} h={128} r={radius.lg} />
        <T x={220} y={62}>
          Page
        </T>
        {["Portrait", "Landscape"].map((l, i) => {
          const on = t > 0.42 ? i === 1 : i === 0;
          return (
            <g key={l}>
              <rect x={212} y={78 + i * 38} width={116} height={32} rx={radius.md} fill={on ? "var(--bg-selected)" : "none"} />
              <T x={224} y={98 + i * 38}>
                {l}
              </T>
              {on && <Ic x={312} y={94 + i * 38} name="check" size="sm" color="var(--text-selected)" />}
            </g>
          );
        })}
        <Pointer t={t} path={[[0, 180, 184], [0.08, 180, 184], [0.36, 292, 136]]} clicks={[0.4]} />
      </>
    );
  },
  /** Your client opens the link and signs. */
  clientLink: (t) => (
    <>
      <Button x={24} y={24} w={88} label="Share" icon="share" />
      <In t={t} a={0.26} from={-space[2]}>
        <Box x={24} y={64} w={128} h={44} r={radius.lg} />
        <Ic x={44} y={86} name="link" size="sm" />
        <T x={60} y={90}>
          Client link
        </T>
      </In>
      <In t={t} a={0.42}>
        <Box x={196} y={20} w={136} h={160} r={radius.sm} />
        <T x={212} y={46}>
          AV proposal
        </T>
        <Bar x={212} y={60} w={104} />
        <Bar x={212} y={76} w={80} />
        <path d="M212 128H316" stroke="var(--border-strong)" />
        <Draw d="M220 122C228 96 236 96 234 114S244 126 250 110S262 104 262 116S276 122 296 106" p={clamp((t - 0.54) / 0.16)} stroke={INK} />
      </In>
      <In t={t} a={0.74}>
        <rect x={212} y={142} width={84} height={26} rx={radius.full} fill="var(--bg-success-subtle)" />
        <Ic x={226} y={155} name="check" size="xs" color="var(--icon-success)" />
        <T x={236} y={159}>
          Accepted
        </T>
      </In>
      <Pointer t={t} path={[[0, 140, 172], [0.04, 140, 172], [0.2, 76, 42], [0.28, 76, 42], [0.36, 112, 90]]} clicks={[0.22, 0.38]} />
    </>
  ),
  // ----------------------------------------------------------------- invoice
  /** The lines of a flowmap or BOM become the invoice's. */
  fillLines: (t) => (
    <>
      <Tile x={52} y={56} kind="flowmap" />
      <Tile x={52} y={112} kind="bom" />
      <Draw d="M92 72H120V100H152" p={at(t, 0.14, 0.32)} stroke="var(--border-selected)" />
      <Draw d="M92 128H120V100H152" p={at(t, 0.14, 0.32)} stroke="var(--border-selected)" />
      <Box x={156} y={16} w={164} h={168} r={radius.sm} />
      <T x={172} y={42}>
        Invoice
      </T>
      {(
        [
          ["Displays", "€6,570"],
          ["Audio", "€2,140"],
          ["Labor", "€1,520"],
        ] as const
      ).map(([a, b], i) => (
        <In key={a} t={t} a={0.34 + i * 0.1}>
          <T x={172} y={74 + i * 26}>
            {a}
          </T>
          <T x={304} y={74 + i * 26} end mono>
            {b}
          </T>
        </In>
      ))}
      <path d="M172 140H304" stroke={LINE} />
      <In t={t} a={0.66}>
        <T x={172} y={164}>
          Total
        </T>
        <T x={304} y={164} end mono>
          €10,230
        </T>
      </In>
    </>
  ),
  /** What you type in the panel shows on the paper. */
  billTo: (t) => (
    <>
      <Box x={32} y={16} w={136} h={168} r={radius.sm} />
      <T x={48} y={42}>
        Invoice
      </T>
      <T x={48} y={70} soft>
        Bill to
      </T>
      <T x={48} y={88}>
        {typed(t, 0.32, 0.6, "Riverside College")}
      </T>
      <Bar x={48} y={108} w={104} />
      <Bar x={48} y={126} w={104} />
      <Bar x={112} y={158} w={40} strong />
      <Box x={196} y={48} w={140} h={92} r={radius.lg} />
      <T x={212} y={74}>
        Bill to
      </T>
      <rect x={208} y={88} width={116} height={32} rx={radius.md} fill="var(--bg-surface-subtle)" stroke={t > 0.26 ? PICK : "none"} strokeWidth={2} />
      <T x={216} y={108} soft={t < 0.32}>
        {t < 0.32 ? "Client name" : typed(t, 0.32, 0.6, "Riverside College")}
      </T>
      <Pointer t={t} path={[[0, 312, 184], [0.05, 312, 184], [0.24, 264, 106], [0.34, 264, 106], [0.46, 308, 160]]} clicks={[0.26]} />
    </>
  ),
  /** Sent, then paid. */
  sendInvoice: (t) => (
    <>
      <Button x={36} y={84} w={88} label="Send" icon="send" />
      <g opacity={at(t, 0.28, 0.34)} transform={`translate(${at(t, 0.28, 0.48, -space[10], 0)} 0)`}>
        <Box x={176} y={24} w={136} h={152} r={radius.sm} />
        <T x={192} y={50}>
          INV-0042
        </T>
        <Bar x={192} y={64} w={104} />
        <Bar x={192} y={80} w={76} />
        <T x={296} y={116} end mono>
          €10,230
        </T>
        <rect x={192} y={134} width={t > 0.64 ? 60 : 48} height={26} rx={radius.full} fill={t > 0.64 ? "var(--bg-success-subtle)" : "var(--bg-info-subtle)"} />
        {t > 0.64 && <Ic x={206} y={147} name="check" size="xs" color="var(--icon-success)" />}
        <T x={t > 0.64 ? 216 : 204} y={151}>
          {t > 0.64 ? "Paid" : "Sent"}
        </T>
      </g>
      <Pointer t={t} path={[[0, 140, 176], [0.04, 140, 176], [0.2, 84, 104], [0.34, 84, 104], [0.48, 116, 150]]} clicks={[0.22]} />
    </>
  ),
} satisfies Record<string, Scene>;

export type ArtId = keyof typeof SCENES;
