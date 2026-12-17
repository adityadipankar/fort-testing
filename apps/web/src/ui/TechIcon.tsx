import { useId, type ReactNode } from "react";
import { iconPx, type IconSize } from "./Icon";

/**
 * Technical object symbols, copied from the design (Figma: Technical Objects,
 * node 7845:15093). The outline says where it is mounted (wall: circle with a
 * wall tick, ceiling: circle, floor: square) and the mark says what it is
 * (object, or a clock, duplex or quad outlet). Colours are the design tokens
 * the Figma swatches resolve to: icon-default, bg-surface-subtle, bg-surface.
 */
export type TechContext = "wall" | "ceiling" | "floor";
export type TechMark = "object" | "clock" | "duplex" | "quad";

export function techContext(areaKind: string): TechContext {
  return areaKind === "wall" || areaKind === "ceiling" ? areaKind : "floor";
}

const INK = "var(--icon-default)";
const FILL = "var(--bg-surface-subtle)";
const PAPER = "var(--bg-surface)";

/** Two dots: a plain object, centred on x. */
const dots = (x: number) => (
  <g fill={INK}>
    <circle cx={x - 2.38} cy={11.9} r={1.1} />
    <circle cx={x + 2.38} cy={11.9} r={1.1} />
  </g>
);

/** Outlet ring (ceiling round, floor square): filled body with an inside 1.5 stroke around a hole of radius 4. */
function Ring({ shape, id }: { shape: "round" | "square"; id: string }) {
  const outer = shape === "round" ? "M12 3C16.9706 3 21 7.02944 21 12C21 16.9706 16.9706 21 12 21C7.02944 21 3 16.9706 3 12C3 7.02944 7.02944 3 12 3Z" : "M3 3H21V21H3Z";
  const d = `${outer}M12 8C9.79086 8 8 9.79086 8 12C8 14.2091 9.79086 16 12 16C14.2091 16 16 14.2091 16 12C16 9.79086 14.2091 8 12 8Z`;
  return (
    <>
      <path d={d} fill={FILL} fillRule="evenodd" />
      <mask id={id} fill="white">
        <path d={d} fillRule="evenodd" />
      </mask>
      <path d={d} stroke={INK} strokeWidth={3} mask={`url(#${id})`} fillRule="evenodd" />
    </>
  );
}

const DUPLEX = (
  <g fill={INK}>
    <path d="M12.75 4.25H14.25V20.25H12.75Z" />
    <path d="M9.75 4.25H11.25V20.25H9.75Z" />
  </g>
);
const QUAD_BARS = (
  <g fill={INK}>
    <path d="M4 9.75H20V11.25H4Z" />
    <path d="M4 12.75H20V14.25H4Z" />
  </g>
);
const WALL_TICK = <path d="M20.75 7H22.25V17H20.75Z" fill={INK} />;

function glyph(context: TechContext, mark: TechMark, id: string): ReactNode {
  if (mark === "object") {
    if (context === "floor")
      return (
        <>
          <path d="M3.75 3.75H20.25V20.25H3.75Z" fill={FILL} stroke={INK} strokeWidth={1.5} />
          {dots(12)}
        </>
      );
    if (context === "ceiling")
      return (
        <>
          <circle cx={12} cy={12} r={8.25} fill={FILL} stroke={INK} strokeWidth={1.5} />
          {dots(12)}
        </>
      );
    return (
      <>
        <circle cx={10} cy={12} r={8.25} fill={FILL} stroke={INK} strokeWidth={1.5} />
        <path d="M22 11V12.5H18.5V11Z" fill={INK} />
        <path d="M21.5 6H23V18H21.5Z" fill={INK} />
        {dots(10)}
      </>
    );
  }
  if (context === "wall") {
    if (mark === "clock")
      return (
        <>
          <circle cx={10.5} cy={12.5} r={7} fill={PAPER} />
          <circle cx={11} cy={12.5} r={6.25} fill={FILL} stroke={INK} strokeWidth={1.5} />
          <path d="M2.5 11.75H21.5V13.25H2.5Z" fill={INK} />
          <path d="M20.5 7.25H22V17.25H20.5Z" fill={INK} />
        </>
      );
    return (
      <>
        {mark === "duplex" && <circle cx={10.5} cy={12} r={7} fill={PAPER} />}
        <circle cx={11.5} cy={12} r={6.25} fill={FILL} stroke={INK} strokeWidth={1.5} />
        {WALL_TICK}
        <g fill={INK}>
          <path d="M1.75 9.75H20.87V11.25H1.75Z" />
          <path d="M1.75 12.75H20.87V14.25H1.75Z" />
        </g>
        {mark === "quad" && (
          <g fill={INK}>
            <path d="M9.2 2.44H10.7V21.56H9.2Z" />
            <path d="M12.2 2.44H13.7V21.56H12.2Z" />
          </g>
        )}
      </>
    );
  }
  return (
    <>
      <Ring shape={context === "floor" ? "square" : "round"} id={id} />
      {mark === "clock" && <path d="M4 11.25H20V12.75H4Z" fill={INK} />}
      {(mark === "duplex" || mark === "quad") && DUPLEX}
      {mark === "quad" && QUAD_BARS}
    </>
  );
}

export function TechIcon({ context, mark, size = "lg" }: { context: TechContext; mark: TechMark; size?: IconSize }) {
  const px = iconPx(size);
  const id = `tech${useId().replace(/:/g, "")}`;
  return (
    <svg width={px} height={px} viewBox="0 0 24 24" fill="none" aria-hidden>
      {glyph(context, mark, id)}
    </svg>
  );
}
