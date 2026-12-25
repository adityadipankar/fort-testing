import { useEffect, useState } from "react";
import { formatLength, lengthFieldValue, parseLength, wallLine, onWall, type LengthUnit, type OpeningOnWall, type Point } from "@signal/core";
import { openingShape, outerCorners, wallThick } from "@signal/report";
import { Icon } from "../ui/Icon";
import { Select } from "../ui/Select";
import { OPENING_KINDS, type OpeningKind, type Openings } from "./useOpenings";

/** How thick each wall is, and the one being corrected. */
export interface PlanWalls {
  /** In the page's units. Null is a usual wall, for one the drawing doesn't tell. */
  all: (number | null)[];
  /** They are what a click picks, rather than places for a door. */
  on: boolean;
  picked: number | null;
  pick: (wall: number | null) => void;
}

/** A wall's four corners on the page: its face in the room, then the back of it. */
export function wallBand(plan: { room: Point[]; walls: (number | null)[]; mmPerUnit: number }, wall: number): [Point, Point, Point, Point] | null {
  const line = wallLine(plan.room, wall);
  const by = wallThick(plan, wall);
  return line && [onWall(line, 0), onWall(line, line.long), onWall(line, line.long, by), onWall(line, 0, by)];
}

/** The openings over the drawing, as the clean plan will draw them. */
/** The tag with an opening's name, in screen pixels, and about how wide a letter of it is. */
const NAME_H = 18;
const NAME_CHAR = 6.5;

export function OpeningMarks({ bare, openings, walls, room, S, unitPx, mmPerUnit, unit, onPick }: { /** Without the walls around them. */ bare?: boolean; openings: Openings; walls: PlanWalls; room: Point[]; S: (p: Point) => Point; /** Screen pixels to a unit of the page. */ unitPx: number; mmPerUnit: number; /** Null without a scale: then nothing says how wide it is. */ unit: LengthUnit | null; onPick: (o: OpeningOnWall, e: React.PointerEvent) => void }) {
  const plan = { room, walls: walls.all, mmPerUnit };
  const mark = (o: OpeningOnWall, key: number | string, on: boolean, press?: (e: React.PointerEvent) => void) => {
    const thick = wallThick(plan, o.wall) * unitPx;
    const { spot, wide, jambs, thin } = openingShape(o, room, S, thick);
    const [a, b, c, d] = [spot(0, 0), spot(wide, 0), spot(wide, thick), spot(0, thick)];
    const text = unit ? formatLength((wide / unitPx) * mmPerUnit, unit, { suffix: false }) : "";
    // Clear of the wall whichever way it runs: words are wider than they are high.
    const side = Math.abs(b.y - a.y) / wide;
    const mid = spot(wide / 2, thick + 14 + side * text.length * 4);
    // Its name: in a door's swing, or in the room beside a window.
    const { kind, flipY } = o.opening;
    const name = OPENING_KINDS.find((k) => k.id === kind)!.label;
    const w = name.length * NAME_CHAR + NAME_H;
    const off = Math.max(kind === "door" ? wide * 0.35 : 0, NAME_H + (side * (w - NAME_H)) / 2);
    const tag = spot(wide / 2, kind === "door" && flipY ? thick + off : -off);
    return (
      <g key={key} className={`fp-mark ${kind}${on ? " on" : ""}`} onPointerDown={press}>
        <polygon className="fp-mark-hit" points={[a, b, c, d].map((p) => `${p.x},${p.y}`).join(" ")} />
        <path d={jambs} />
        <path className="fp-mark-in" d={thin} />
        <rect className="fp-mark-tag" x={tag.x - w / 2} y={tag.y - NAME_H / 2} width={w} height={NAME_H} rx={NAME_H / 2} />
        <text className="fp-mark-name" x={tag.x} y={tag.y}>
          {name}
        </text>
        {on && (
          <text className="fp-len" x={mid.x} y={mid.y}>
            {text}
          </text>
        )}
      </g>
    );
  };
  const { first, hover, drawing, pointAt } = openings;
  const points = (ring: Point[]) => ring.map((p) => `${S(p).x},${S(p).y}`).join(" ");
  return (
    <>
      {!bare && [room, outerCorners(plan)].map((ring, i) => (
        <polygon key={i} className="fp-walls" points={points(ring)} />
      ))}
      {walls.on &&
        room.map((_, i) => {
          const band = wallBand(plan, i);
          return (
            band && (
              <polygon key={i} className={`fp-band${i === walls.picked ? " on" : ""}`} points={points(band)} onPointerDown={(e) => e.button === 0 && (e.preventDefault(), e.stopPropagation(), walls.pick(i))}>
                {unit && <title>{formatLength(wallThick(plan, i) * mmPerUnit, unit)}</title>}
              </polygon>
            )
          );
        })}
      {openings.placed.map((o, i) => mark(o, i, o === openings.picked, (e) => onPick(o, e)))}
      {drawing && mark(drawing, "new", true)}
      {[first, hover].map((s, i) => s && <circle key={i} className={`fp-edge${i ? "" : " set"}`} cx={S(pointAt(s)).x} cy={S(pointAt(s)).y} r={5} />)}
    </>
  );
}

/** Under the drawing: what to mark next, and what can be changed about the one that is picked. */
export function OpeningTools({ openings, walls, onWalls, onAll, unit, unscaled }: { openings: Openings; walls: PlanWalls; onWalls: (on: boolean) => void; /** Every wall as thick as the picked one. */ onAll: () => void; unit: LengthUnit; unscaled?: boolean }) {
  const { picked, first, kind } = openings;
  const one = OPENING_KINDS.find((k) => k.id === kind)!.label.toLowerCase();
  return (
    <>
      <div className="seg" role="group" aria-label="What to mark">
        {OPENING_KINDS.map((k) => (
          <button key={k.id} type="button" className={!walls.on && !picked && k.id === kind ? "on" : ""} aria-pressed={!walls.on && !picked && k.id === kind} title={k.id === "gap" ? "An opening with nothing in it" : undefined} onClick={() => (onWalls(false), openings.setKind(k.id))}>
            {k.label}
          </button>
        ))}
        <button type="button" className={walls.on ? "on" : ""} aria-pressed={walls.on} title="How thick each wall is" onClick={() => onWalls(true)}>
          Walls
        </button>
      </div>
      {walls.on ? (
        <>
          <p>{walls.picked === null ? "The trace draws each wall as thick as the drawing shows it. Click a wall to see how thick that is, or to correct it." : "Type how thick this wall is, or click another."}</p>
          {walls.picked !== null && (
            <button type="button" className="btn" onClick={onAll}>
              Use for every wall
            </button>
          )}
        </>
      ) : picked ? (
        <>
          <Select value={picked.opening.kind} aria-label="What this opening is" onChange={(e) => openings.become(e.target.value as OpeningKind)}>
            {OPENING_KINDS.map((k) => (
              <option key={k.id} value={k.id}>
                {k.label}
              </option>
            ))}
          </Select>
          {!unscaled && <OpeningWidth openings={openings} unit={unit} />}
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

export const OpeningWidth = ({ openings, unit }: { openings: Openings; unit: LengthUnit }) => <LengthField mm={openings.widthMm} unit={unit} label="Width of this opening" title="Its width. You can type the unit too: 900 mm, 3 ft" onSet={openings.setWidth} />;

/** A length that is known already, to be typed over. */
export function LengthField({ mm: known, unit, label, title, focus, onSet }: { mm: number; unit: LengthUnit; label: string; title: string; focus?: boolean; onSet: (mm: number) => void }) {
  // The unit shows in the box, so nobody has to guess what they are typing.
  const now = formatLength(known, unit);
  const [text, setText] = useState(now);
  useEffect(() => setText(now), [now]);
  const set = () => {
    const mm = parseLength(text, unit);
    if (text !== now && mm) onSet(mm);
    else setText(now);
  };
  return (
    <input
      className="input mono fp-width"
      value={text}
      aria-label={label}
      title={title}
      autoFocus={focus}
      onFocus={(e) => e.target.select()}
      onChange={(e) => setText(e.target.value)}
      onBlur={set}
      onKeyDown={(e) => e.key === "Enter" && set()}
    />
  );
}
