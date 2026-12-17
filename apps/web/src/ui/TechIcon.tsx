/**
 * Technical object symbols from the design (Site-Survey-App › Technical Objects):
 * the outline says where it is mounted (wall: circle with a wall tick, ceiling:
 * circle, floor: square) and the mark says what it is (object, clock, duplex or
 * quad outlet).
 */
export type TechContext = "wall" | "ceiling" | "floor";
export type TechMark = "object" | "clock" | "duplex" | "quad";

export function techContext(areaKind: string): TechContext {
  return areaKind === "wall" || areaKind === "ceiling" ? areaKind : "floor";
}

export function TechIcon({ context, mark, size = 24 }: { context: TechContext; mark: TechMark; size?: number }) {
  const cx = context === "wall" ? 10.5 : 12;
  const stroke = "#4b5753";
  const fill = "#e4e8e6";
  const r = 4;
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={stroke} strokeWidth={1.4} aria-hidden>
      {context === "floor" ? <rect x={5} y={5} width={14} height={14} fill={fill} /> : <circle cx={cx} cy={12} r={7} fill={fill} />}
      {context === "wall" && <path d="M17.5 12h3M20.5 8v8" />}
      {mark === "object" && (
        <g fill={stroke} stroke="none">
          <circle cx={cx - 1.6} cy={12} r={0.9} />
          <circle cx={cx + 1.6} cy={12} r={0.9} />
        </g>
      )}
      {mark !== "object" && <circle cx={cx} cy={12} r={r} />}
      {mark === "clock" && <path d={`M${cx - r} 12h${2 * r}`} />}
      {(mark === "duplex" || mark === "quad") && <path d={`M${cx - 1.2} ${12 - r - 1}v${2 * r + 2}M${cx + 1.2} ${12 - r - 1}v${2 * r + 2}`} />}
      {mark === "quad" && <path d={`M${cx - r - 1} 10.8h${2 * r + 2}M${cx - r - 1} 13.2h${2 * r + 2}`} />}
    </svg>
  );
}
