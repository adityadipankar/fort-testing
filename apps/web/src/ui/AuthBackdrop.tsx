/**
 * The flowmap canvas drawn faintly behind the log-in and sign-up forms:
 * areas with object cards, cabled back to a rack, the way the editor draws
 * them. Decorative only; colours come from the map tokens so it follows the
 * theme.
 */

type Port = { name: string; made?: boolean };
type Card = {
  x: number;
  y: number;
  name: string;
  code: string;
  model: string;
  maker: string;
  ins: Port[];
  outs: Port[];
};

const CARD_W = 236;
const HEAD = 34;
const BAND = 44;
const ROW = 17;

const cardHeight = (c: Card) =>
  HEAD + BAND + 22 + Math.max(c.ins.length, c.outs.length) * ROW + 12;
/** Where a port's dot sits, in canvas units. */
const portAt = (c: Card, side: "in" | "out", i: number) => ({
  x: c.x + (side === "in" ? 0 : CARD_W),
  y: c.y + HEAD + BAND + 22 + i * ROW + 6,
});

function ObjectCard({ c }: { c: Card }) {
  const h = cardHeight(c);
  const sym = c.code.slice(0, 2);
  return (
    <g transform={`translate(${c.x} ${c.y})`}>
      <rect className="ab-card" width={CARD_W} height={h} rx="8" />
      <circle className="ab-sym" cx="18" cy={HEAD / 2} r="8.5" />
      <text className="ab-sym-t" fontSize={7} x="18" y={HEAD / 2 + 3} textAnchor="middle">
        {sym}
      </text>
      <text className="ab-name" fontSize={12} x="34" y={HEAD / 2 + 4}>
        {c.name}
      </text>
      <text
        className="ab-mono" fontSize={9}
        x={CARD_W - 12}
        y={HEAD / 2 + 3}
        textAnchor="end"
      >
        {c.code}
      </text>
      <rect
        className="ab-band"
        x="1"
        y={HEAD}
        width={CARD_W - 2}
        height={BAND}
      />
      <rect
        className="ab-maker"
        x="12"
        y={HEAD + 8}
        width="28"
        height="28"
        rx="4"
      />
      <text className="ab-maker-t" fontSize={12} x="26" y={HEAD + 26} textAnchor="middle">
        {c.maker}
      </text>
      <text className="ab-model" fontSize={11} x="50" y={HEAD + 20}>
        {c.model}
      </text>
      <text className="ab-sub" fontSize={9} x="50" y={HEAD + 33}>
        {c.name}
      </text>
      <text className="ab-io" fontSize={9} x="12" y={HEAD + BAND + 16}>
        IN
      </text>
      <text
        className="ab-io" fontSize={9}
        x={CARD_W - 12}
        y={HEAD + BAND + 16}
        textAnchor="end"
      >
        OUT
      </text>
      {c.ins.map((p, i) => (
        <g key={`i${p.name}`}>
          <circle
            className={p.made ? "ab-port made" : "ab-port"}
            cx="0"
            cy={HEAD + BAND + 28 + i * ROW}
            r="3"
          />
          <text className="ab-port-t" fontSize={9} x="12" y={HEAD + BAND + 31 + i * ROW}>
            {p.name}
          </text>
        </g>
      ))}
      {c.outs.map((p, i) => (
        <g key={`o${p.name}`}>
          <circle
            className={p.made ? "ab-port made" : "ab-port"}
            cx={CARD_W}
            cy={HEAD + BAND + 28 + i * ROW}
            r="3"
          />
          <text
            className="ab-port-t" fontSize={9}
            x={CARD_W - 12}
            y={HEAD + BAND + 31 + i * ROW}
            textAnchor="end"
          >
            {p.name}
          </text>
        </g>
      ))}
    </g>
  );
}

function Area({
  x,
  y,
  w,
  h,
  label,
}: {
  x: number;
  y: number;
  w: number;
  h: number;
  label: string;
}) {
  return (
    <g>
      <rect className="ab-area" x={x} y={y} width={w} height={h} rx="10" />
      <rect
        className="ab-area-chip"
        x={x + 10}
        y={y - 13}
        width={label.length * 8 + 30}
        height="26"
        rx="6"
      />
      <rect
        className="ab-area-ico"
        x={x + 18}
        y={y - 5}
        width="10"
        height="10"
        rx="2"
      />
      <text className="ab-area-t" fontSize={15} x={x + 34} y={y + 5}>
        {label}
      </text>
    </g>
  );
}

const cards: [Card, Card, Card, Card, Card, Card, Card] = [
  {
    x: 76,
    y: 132,
    name: "Flat Panel Display",
    code: "FP-01",
    maker: "N",
    model: "NEC-P501",
    ins: [
      { name: "HDMI 1", made: true },
      { name: "HDMI 2" },
      { name: "LAN 1", made: true },
    ],
    outs: [{ name: "CEC 1" }],
  },
  {
    x: 76,
    y: 368,
    name: "PTZ Camera",
    code: "CA-01",
    maker: "A",
    model: "AVER-PTZ310",
    ins: [{ name: "PoE 1", made: true }],
    outs: [{ name: "USB 1" }, { name: "NDI 1" }],
  },
  {
    x: 76,
    y: 584,
    name: "Wireless AP",
    code: "AP-01",
    maker: "U",
    model: "UAP-U6-PRO",
    ins: [{ name: "PoE 1", made: true }],
    outs: [],
  },
  {
    x: 1296,
    y: 132,
    name: "Projector",
    code: "PR-01",
    maker: "E",
    model: "EB-2247U",
    ins: [
      { name: "HDBT 1", made: true },
      { name: "LAN 1", made: true },
    ],
    outs: [],
  },
  {
    x: 1296,
    y: 338,
    name: "Ceiling Speaker",
    code: "SP-01",
    maker: "B",
    model: "LB6-606",
    ins: [{ name: "SPK 1", made: true }],
    outs: [],
  },
  {
    x: 1296,
    y: 520,
    name: "Ceiling Mic Array",
    code: "MI-01",
    maker: "S",
    model: "MXA910",
    ins: [{ name: "PoE 1", made: true }],
    outs: [{ name: "DANTE 1", made: true }],
  },
  {
    x: 680,
    y: 70,
    name: "Floor Box",
    code: "FB-01",
    maker: "L",
    model: "LEGR-441",
    ins: [{ name: "PWR 1" }],
    outs: [{ name: "LAN 1", made: true }],
  },
];

const RACK = {
  x: 610,
  y: 760,
  w: 380,
  slots: [
    "DSP · DS-01",
    "Matrix Switcher · MX-01",
    "Network Switch · SW-01",
    "Codec · CO-01",
  ],
};
const rackPort = (i: number, side: "l" | "r") => ({
  x: side === "l" ? RACK.x : RACK.x + RACK.w,
  y: RACK.y + 46 + i * 34 + 12,
});

/** An orthogonal cable from a port, out sideways, along a lane, into the rack. */
function cable(
  from: { x: number; y: number },
  out: number,
  lane: number,
  to: { x: number; y: number },
  stub = 24,
) {
  return `M${from.x} ${from.y}H${from.x + out}V${lane}H${to.x + (to.x <= RACK.x ? -stub : stub)}V${to.y}H${to.x}`;
}

const cables = [
  cable(portAt(cards[0], "in", 0), -26, 930, rackPort(1, "l"), 32),
  cable(portAt(cards[0], "in", 2), -36, 950, rackPort(2, "l"), 40),
  cable(portAt(cards[1], "in", 0), -16, 910, rackPort(0, "l")),
  cable(portAt(cards[3], "in", 0), -20, 930, rackPort(1, "r"), 32),
  cable(portAt(cards[4], "in", 0), -30, 910, rackPort(0, "r")),
  cable(portAt(cards[5], "in", 0), -40, 950, rackPort(2, "r"), 40),
];

export function AuthBackdrop() {
  return (
    <div className="auth-backdrop" aria-hidden="true">
      <svg viewBox="0 0 1600 1000" preserveAspectRatio="xMidYMid slice">
        <defs>
          <pattern
            id="ab-dots"
            width="24"
            height="24"
            patternUnits="userSpaceOnUse"
          >
            <circle className="ab-dot" cx="1" cy="1" r="1" />
          </pattern>
        </defs>
        <rect width="1600" height="1000" fill="url(#ab-dots)" />
        <g className="ab-content">
          <Area x={56} y={96} w={276} h={640} label="North Wall" />
          <Area x={1276} y={96} w={276} h={600} label="Ceiling" />
          <Area x={660} y={34} w={276} h={210} label="Floor" />
          {cables.map((d, i) => (
            <path key={i} className="ab-cable" d={d} />
          ))}
          <path
            className="ab-cable"
            d={`M${portAt(cards[6], "out", 0).x} ${portAt(cards[6], "out", 0).y}H1060V${portAt(cards[3], "in", 1).y}H${portAt(cards[3], "in", 1).x}`}
          />
          {cards.map((c) => (
            <ObjectCard key={c.code} c={c} />
          ))}
          <g>
            <rect
              className="ab-card"
              x={RACK.x}
              y={RACK.y}
              width={RACK.w}
              height={46 + RACK.slots.length * 34 + 10}
              rx="8"
            />
            <text className="ab-name" fontSize={12} x={RACK.x + 16} y={RACK.y + 27}>
              RK-01 · Main Rack
            </text>
            <text
              className="ab-mono" fontSize={9}
              x={RACK.x + RACK.w - 16}
              y={RACK.y + 26}
              textAnchor="end"
            >
              18U
            </text>
            {RACK.slots.map((s, i) => (
              <g key={s}>
                <rect
                  className="ab-slot"
                  x={RACK.x + 12}
                  y={RACK.y + 46 + i * 34}
                  width={RACK.w - 24}
                  height="26"
                  rx="4"
                />
                <text
                  className="ab-port-t" fontSize={9}
                  x={RACK.x + 24}
                  y={RACK.y + 46 + i * 34 + 17}
                >
                  {s}
                </text>
                <circle
                  className="ab-port made"
                  cx={RACK.x}
                  cy={rackPort(i, "l").y}
                  r="3"
                />
                <circle
                  className="ab-port made"
                  cx={RACK.x + RACK.w}
                  cy={rackPort(i, "r").y}
                  r="3"
                />
              </g>
            ))}
          </g>
        </g>
      </svg>
    </div>
  );
}
