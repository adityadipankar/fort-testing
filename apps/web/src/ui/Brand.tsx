/**
 * RiggStudio brand: the mark (a cable routed between three nodes, like a
 * signal path on a rack) and the wordmark. Colours come from CSS classes.
 */
export function BrandMark({ size = 32 }: { size?: number }) {
  return (
    <svg className="brand-mark" width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
      <rect className="brand-mark-bg" width="32" height="32" rx="8" />
      <path className="brand-mark-cable" d="M10 9.5v13M10 9.5h6.5a4.5 4.5 0 0 1 0 9H10M16.5 18.5l5.5 4" />
      <circle className="brand-mark-node" cx="10" cy="9.5" r="2.4" />
      <circle className="brand-mark-node" cx="10" cy="22.5" r="2.4" />
      <circle className="brand-mark-node accent" cx="22" cy="22.5" r="2.4" />
    </svg>
  );
}

export function BrandLockup({ product = "RiggStudio", size = 32 }: { product?: "RiggStudio" | "Rigg Survey"; size?: number }) {
  const [first, ...rest] = product === "RiggStudio" ? ["Rigg", "Studio"] : ["Rigg", " Survey"];
  return (
    <span className="brand-lockup">
      <BrandMark size={size} />
      <span className="brand-word">
        <b>{first}</b>
        {rest.join("")}
      </span>
    </span>
  );
}

/** A signal flow, drawn the way the map draws it: room objects cabled back to the rack. */
export function FlowSnippet() {
  const node = (x: number, y: number, label: string, code: string) => (
    <g transform={`translate(${x} ${y})`}>
      <rect className="hd-node" width="132" height="44" rx="8" />
      <text className="hd-label" x="14" y="19">
        {label}
      </text>
      <text className="hd-code" x="14" y="33">
        {code}
      </text>
      <circle className="hd-port" cx="132" cy="22" r="3.5" />
    </g>
  );
  return (
    <svg className="hero-diagram" viewBox="0 0 440 220" role="img" aria-label="Devices in a room cabled back to an equipment rack">
      <path className="hd-cable" d="M144 34 C 210 34, 210 64, 276 64" />
      <path className="hd-cable alt" d="M144 110 C 210 110, 210 98, 276 98" />
      <path className="hd-cable" d="M144 186 C 220 186, 220 132, 276 132" />
      <text className="hd-cable-label" x="166" y="26">
        HDMI · C-01
      </text>
      <text className="hd-cable-label" x="160" y="126">
        DANTE · C-02
      </text>
      <text className="hd-cable-label" x="168" y="206">
        USB · C-03
      </text>
      {node(12, 12, "Flat panel display", "FP-01 · Wall")}
      {node(12, 88, "Ceiling microphone", "MIC-01 · Ceiling")}
      {node(12, 164, "PTZ camera", "CAM-01 · Wall")}
      <g transform="translate(276 40)">
        <rect className="hd-node hd-rack" width="150" height="116" rx="8" />
        <text className="hd-label" x="14" y="22">
          Equipment rack
        </text>
        {["Matrix switcher", "DSP", "Codec"].map((t, i) => (
          <g key={t} transform={`translate(12 ${34 + i * 24})`}>
            <rect className="hd-slot" width="126" height="18" rx="3" />
            <text className="hd-code" x="8" y="13">
              {t}
            </text>
          </g>
        ))}
        <circle className="hd-port" cx="0" cy="24" r="3.5" />
        <circle className="hd-port" cx="0" cy="58" r="3.5" />
        <circle className="hd-port" cx="0" cy="92" r="3.5" />
      </g>
    </svg>
  );
}

/** A room sketched on site in Rigg Survey: the outline with its measurements. */
function SketchSnippet() {
  return (
    <svg className="sk" viewBox="0 0 200 170" aria-hidden="true">
      <path className="sk-room" d="M24 30 H176 V140 H96 V110 H24 Z" />
      <path className="sk-wall-obj" d="M60 30 h56" />
      <circle className="sk-obj" cx="88" cy="74" r="7" />
      <rect className="sk-obj" x="140" y="118" width="22" height="14" rx="2" />
      <text className="sk-dim" x="100" y="22" textAnchor="middle">
        6 400
      </text>
      <text className="sk-dim" x="186" y="88" textAnchor="start" transform="rotate(90 186 88)">
        4 600
      </text>
    </svg>
  );
}

/**
 * The panel beside the login form: pieces of the product (survey, signal
 * flow, BOM) laid out on the canvas, with the brand in the middle.
 */
export function ProductCollage() {
  return (
    <div className="collage" aria-hidden="true">
      <div className="cl-card cl-flow">
        <FlowSnippet />
      </div>
      <div className="cl-card cl-phone">
        <div className="cl-phone-bar">
          <span className="cl-dot" />
          Conference Room 4.02
        </div>
        <SketchSnippet />
        <div className="cl-phone-foot">Wall · Ceiling · Floor</div>
      </div>
      <div className="cl-block cl-survey">
        <span className="cl-block-k">01</span>Survey
      </div>
      <div className="cl-block cl-map">
        <span className="cl-block-k">02</span>Map
      </div>
      <div className="cl-block cl-bomb">
        <span className="cl-block-k">03</span>BOM
      </div>
      <div className="cl-brand">
        <BrandMark size={72} />
        <span className="cl-word">
          <b>Rigg</b>Studio
        </span>
      </div>
      <div className="cl-card cl-bom">
        <div className="cl-bom-head">
          <span>Bill of materials</span>
          <span className="cl-badge">Approved</span>
        </div>
        {[
          ["Flat panel display 75\"", "2", "$6,980"],
          ["PTZ camera", "1", "$2,450"],
          ["Ceiling microphone", "2", "$3,180"],
          ["DSP", "1", "$1,890"],
        ].map(([p, q, t]) => (
          <div key={p} className="cl-bom-row">
            <span>{p}</span>
            <span className="mono">{q}</span>
            <span className="mono">{t}</span>
          </div>
        ))}
        <div className="cl-bom-row total">
          <span>Total</span>
          <span />
          <span className="mono">$14,500</span>
        </div>
      </div>
      <div className="cl-tag cl-tag-1">HDMI</div>
      <div className="cl-tag cl-tag-2">DANTE</div>
      <div className="cl-tag cl-tag-3">42U</div>
    </div>
  );
}
