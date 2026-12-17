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

/** A small signal flow, drawn the way the map draws it: survey objects cabled back to the rack. */
export function HeroDiagram() {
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
        {[0, 1, 2].map((i) => (
          <g key={i} transform={`translate(12 ${34 + i * 24})`}>
            <rect className="hd-slot" width="126" height="18" rx="3" />
            <text className="hd-code" x="8" y="13">
              {["Matrix switcher", "DSP", "Codec"][i]}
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
