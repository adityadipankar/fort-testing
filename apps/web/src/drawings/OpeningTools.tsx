import { useEffect, useState } from "react";
import { formatLength, lengthFieldValue, parseLength, type LengthUnit, type OpeningOnWall, type Point } from "@signal/core";
import { openingShape, WALL_MM } from "@signal/report";
import { Icon } from "../ui/Icon";
import { Select } from "../ui/Select";
import { OPENING_KINDS, type OpeningKind, type Openings } from "./useOpenings";

/** The openings over the drawing, as the clean plan will draw them. */
export function OpeningMarks({ openings, room, S, unitPx, mmPerUnit, unit, onPick }: { openings: Openings; room: Point[]; S: (p: Point) => Point; /** Screen pixels to a unit of the page. */ unitPx: number; mmPerUnit: number; unit: LengthUnit; onPick: (o: OpeningOnWall, e: React.PointerEvent) => void }) {
  const thick = (WALL_MM / mmPerUnit) * unitPx;
  const mark = (o: OpeningOnWall, key: number | string, on: boolean, press?: (e: React.PointerEvent) => void) => {
    const { spot, wide, jambs, thin } = openingShape(o, room, S, thick);
    const [a, b, c, d] = [spot(0, 0), spot(wide, 0), spot(wide, thick), spot(0, thick)];
    const text = formatLength((wide / unitPx) * mmPerUnit, unit, { suffix: false });
    // Clear of the wall whichever way it runs: words are wider than they are high.
    const side = Math.abs(b.y - a.y) / wide;
    const mid = spot(wide / 2, thick + 14 + side * text.length * 4);
    return (
      <g key={key} className={`fp-mark${on ? " on" : ""}`} onPointerDown={press}>
        <polygon className="fp-mark-hit" points={[a, b, c, d].map((p) => `${p.x},${p.y}`).join(" ")} />
        <path d={jambs + thin} />
        {on && (
          <text className="fp-len" x={mid.x} y={mid.y}>
            {text}
          </text>
        )}
      </g>
    );
  };
  const { first, hover, drawing, pointAt } = openings;
  return (
    <>
      <polygon className="fp-walls" points={room.map((p) => `${S(p).x},${S(p).y}`).join(" ")} />
      {openings.placed.map((o, i) => mark(o, i, o === openings.picked, (e) => onPick(o, e)))}
      {drawing && mark(drawing, "new", true)}
      {[first, hover].map((s, i) => s && <circle key={i} className={`fp-edge${i ? "" : " set"}`} cx={S(pointAt(s)).x} cy={S(pointAt(s)).y} r={5} />)}
    </>
  );
}

/** Under the drawing: what to mark next, and what can be changed about the one that is picked. */
export function OpeningTools({ openings, unit }: { openings: Openings; unit: LengthUnit }) {
  const { picked, first, kind } = openings;
  const one = OPENING_KINDS.find((k) => k.id === kind)!.label.toLowerCase();
  return (
    <>
      <div className="seg" role="group" aria-label="What to mark">
        {OPENING_KINDS.map((k) => (
          <button key={k.id} type="button" className={!picked && k.id === kind ? "on" : ""} aria-pressed={!picked && k.id === kind} title={k.id === "gap" ? "An opening with nothing in it" : undefined} onClick={() => openings.setKind(k.id)}>
            {k.label}
          </button>
        ))}
      </div>
      {picked ? (
        <>
          <Select value={picked.opening.kind} aria-label="What this opening is" onChange={(e) => openings.become(e.target.value as OpeningKind)}>
            {OPENING_KINDS.map((k) => (
              <option key={k.id} value={k.id}>
                {k.label}
              </option>
            ))}
          </Select>
          <Width openings={openings} unit={unit} />
          {picked.opening.kind === "door" && (
            <>
              <button type="button" className="btn" title="Put the hinge at the other edge" onClick={() => openings.flip("flipX")}>
                <Icon name="flipH" size="sm" /> Swap hinge
              </button>
              <button type="button" className="btn" title="Open to the other side of the wall" onClick={() => openings.flip("flipY")}>
                <Icon name="flipV" size="sm" /> {picked.opening.flipY ? "Open in" : "Open out"}
              </button>
            </>
          )}
          <button type="button" className="btn" title="Delete (⌫)" onClick={openings.remove}>
            <Icon name="trash" size="sm" /> Delete
          </button>
        </>
      ) : (
        <p>{first ? `Now click the ${one}'s other edge.` : `Click one edge of a ${one} on a wall, then its other edge.${openings.placed.length ? " Click one you marked to change it." : ""}`}</p>
      )}
    </>
  );
}

function Width({ openings, unit }: { openings: Openings; unit: LengthUnit }) {
  const now = lengthFieldValue(openings.widthMm, unit);
  const [text, setText] = useState(now);
  useEffect(() => setText(now), [now]);
  const set = () => {
    const mm = parseLength(text, unit);
    if (text !== now && mm) openings.setWidth(mm);
    else setText(now);
  };
  return (
    <input
      className="input mono fp-width"
      value={text}
      aria-label="Width of this opening"
      title="Its width. You can type the unit too: 900 mm, 3 ft"
      onChange={(e) => setText(e.target.value)}
      onBlur={set}
      onKeyDown={(e) => e.key === "Enter" && set()}
    />
  );
}
