import type { StarterOutline } from "@signal/core";

/*
 * A small drawing of a template's flowmap, for templates without a cover
 * picture yet: its areas with their devices on the left, the rack on the
 * right and the cables between them, in the flowmap's own colours.
 */

const W = 300;
const H = 200;
const M = 14;
const RACK_W = 58;
/** Room between rows and before the rack, for the cables to run in. */
const GAP = 16;
const CARD = { w: 15, h: 9, gap: 5 };

interface Frame {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** The areas in rows and columns, filling the space left of the rack. */
function frames(count: number, width: number): Frame[] {
  const cols = count <= 2 ? 1 : count <= 8 ? 2 : 3;
  const rows = Math.ceil(count / cols);
  const w = (width - (cols - 1) * GAP) / cols;
  const h = (H - 2 * M - rows * GAP) / rows;
  // The last area takes the rest of its row.
  const wide = (i: number) => (i === count - 1 ? cols - (i % cols) : 1);
  return Array.from({ length: count }, (_, i) => ({ x: M + (i % cols) * (w + GAP), y: M + Math.floor(i / cols) * (h + GAP), w: wide(i) * w + (wide(i) - 1) * GAP, h }));
}

/** As many device cards as an area has, or as fit in it. */
function cards(n: number, f: Frame): { x: number; y: number }[] {
  const pad = 7;
  const perRow = Math.max(1, Math.floor((f.w - 2 * pad + CARD.gap) / (CARD.w + CARD.gap)));
  const rows = Math.max(1, Math.floor((f.h - 2 * pad + CARD.gap) / (CARD.h + CARD.gap)));
  return Array.from({ length: Math.min(n, perRow * rows) }, (_, i) => ({ x: f.x + pad + (i % perRow) * (CARD.w + CARD.gap), y: f.y + pad + Math.floor(i / perRow) * (CARD.h + CARD.gap) }));
}

export function TemplatePicture({ outline }: { outline: StarterOutline }) {
  const { areas, rack, links } = outline;
  const rackX = W - M - RACK_W;
  const areaFrames = frames(areas.length, (rack ? rackX : W - M) - M - GAP);
  const cabled = links.filter((l) => !rack || l.to === areas.length);
  const slot = (H - 2 * M - 24) / Math.max(1, cabled.length - 1);
  const busX = rack ? rackX - GAP / 2 : W - M;
  /** Out of the bottom of an area, along the space under it, then into the rack (or the shared line when there is none). */
  const run = (i: number, k: number) => {
    const f = areaFrames[i]!;
    const x = f.x + f.w / 2;
    const y = f.y + f.h + GAP / 2 - ((i % 3) - 1) * 3;
    const out = `M${x},${f.y + f.h} V${y} H${busX - (k % 3) * 2}`;
    return rack ? `${out} V${cabled.length > 1 ? M + 12 + k * slot : H / 2} H${rackX}` : out;
  };
  const ends = rack ? cabled.map((l) => l.from) : [...new Set(cabled.flatMap((l) => [l.from, l.to]))];
  const busY = ends.map((i) => areaFrames[i]!.y + areaFrames[i]!.h + GAP / 2);
  return (
    <svg className="template-map" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      {ends.map((i, k) => (
        <path key={i} className={`tm-cable${rack && cabled[k]!.cables > 4 ? " trunk" : ""}`} d={run(i, k)} />
      ))}
      {!rack && busY.length > 1 && <path className="tm-cable trunk" d={`M${busX},${Math.min(...busY)} V${Math.max(...busY)}`} />}
      {areaFrames.map((f, i) => (
        <g key={i}>
          <rect className="tm-area" x={f.x} y={f.y} width={f.w} height={f.h} rx="4" />
          {cards(areas[i]!, f).map((c, k) => (
            <rect key={k} className="tm-card" x={c.x} y={c.y} width={CARD.w} height={CARD.h} rx="1.5" />
          ))}
        </g>
      ))}
      {rack > 0 && (
        <g>
          <rect className="tm-rack" x={rackX} y={M} width={RACK_W} height={H - 2 * M} rx="4" />
          {Array.from({ length: Math.min(rack, 13) }, (_, i) => (
            <rect key={i} className="tm-card" x={rackX + 6} y={M + 7 + i * 12.5} width={RACK_W - 12} height="9" rx="1.5" />
          ))}
        </g>
      )}
    </svg>
  );
}
