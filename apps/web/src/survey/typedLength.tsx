/** Typing lengths while drawing, on the sketch and on a floor plan's room outline. */
import { parseLength, pointAtLength, rectCorner, toScreen, type LengthUnit, type Point, type ShapeKind, type Viewport } from "@signal/core";

/** A shape being drawn. `armed`: a line, box or circle started with a click, following the pointer until the next click. */
export type Draft = { kind: ShapeKind; points: Point[]; /** Where a box drawn from its centre (⌥/Alt) started. */ anchor?: Point; cursor?: Point; closes?: boolean; armed?: boolean };
/** Lengths typed while drawing (CAD-style dynamic input): length/angle, width/height or radius. */
export type Typed = { fields: string[]; active: number };

export const TYPED_LABELS: Record<ShapeKind, string[]> = { polygon: ["Length", "Angle"], line: ["Length", "Angle"], rectangle: ["Width", "Height"], circle: ["Radius"] };

/** The draft with what was typed applied: the next point lands at the typed length (and angle), towards the pointer. */
export function applyTyped(dr: Draft, typed: Typed | null, unit: LengthUnit): Draft {
  if (!typed) return dr;
  const len = (i: number) => {
    const v = typed.fields[i] ? parseLength(typed.fields[i]!, unit) : null;
    return v !== null && v > 0 ? v : null;
  };
  const deg = (i: number) => {
    const n = parseFloat((typed.fields[i] ?? "").replace(",", ".").replace("°", ""));
    return Number.isFinite(n) ? n : null;
  };
  if (dr.kind === "polygon") {
    const prev = dr.points[dr.points.length - 1];
    const L = len(0);
    if (!prev || !dr.cursor || L === null) return dr;
    return { ...dr, cursor: pointAtLength(prev, dr.cursor, L, deg(1)), closes: false };
  }
  const [a, b] = dr.points as [Point, Point];
  if (dr.kind === "rectangle") return { ...dr, points: [a, rectCorner(a, b, len(0), len(1))] };
  const L = len(0);
  if (L === null) return dr;
  return { ...dr, points: [a, pointAtLength(a, b, L, dr.kind === "line" ? deg(1) : null)] };
}

/**
 * What is typed after a key, in one of `n` fields; null when nothing is left.
 * Undefined when the key isn't for typing (Enter, or a letter before any number).
 */
export function typeLength(typed: Typed | null, e: Pick<KeyboardEvent, "key" | "metaKey" | "ctrlKey" | "altKey" | "shiftKey">, n: number): Typed | null | undefined {
  const plain = !e.metaKey && !e.ctrlKey && !e.altKey;
  if (plain && e.key.length === 1 && (/[0-9.]/.test(e.key) || (typed && /[0-9.,'"/ a-z°-]/i.test(e.key)))) {
    const c = typed ?? { fields: Array<string>(n).fill(""), active: 0 };
    return { ...c, fields: c.fields.map((f, i) => (i === c.active ? f + e.key : f)) };
  }
  if (!typed) return undefined;
  if (e.key === "Backspace") {
    if (!typed.fields[typed.active] && typed.active > 0) return { ...typed, active: typed.active - 1 };
    const fields = typed.fields.map((f, i) => (i === typed.active ? f.slice(0, -1) : f));
    return fields.every((f) => !f) ? null : { ...typed, fields };
  }
  if (e.key === "Tab") return { ...typed, active: (typed.active + (e.shiftKey ? n - 1 : 1)) % n };
  if (e.key === "Escape") return null;
  return undefined;
}

/** The typed length (and angle or height) by the point it places, the field being typed into marked. */
export function TypedBox({ draft, typed, v }: { draft: Draft; typed: Typed; v: Viewport }) {
  const end = draft.kind === "polygon" ? draft.cursor : draft.points[1];
  if (!end) return null;
  const at = toScreen(end, v);
  const labels = TYPED_LABELS[draft.kind];
  let x = at.x + 16;
  return (
    <g className="sk-typed">
      {labels.map((label, i) => {
        const text = `${label} ${typed.fields[i] || "–"}${i === typed.active ? "▏" : ""}${label === "Angle" && typed.fields[i] ? "°" : ""}`;
        const w = text.length * 6.8 + 12;
        const g = (
          <g key={label} className={i === typed.active ? "on" : ""}>
            <rect x={x} y={at.y + 14} width={w} height={20} rx={4} />
            <text x={x + 6} y={at.y + 28}>
              {text}
            </text>
          </g>
        );
        x += w + 4;
        return g;
      })}
    </g>
  );
}
