import { PHOSPHOR, type PhosphorName } from "./phosphor";
import Svg, { Circle, Path, Rect } from "react-native-svg";
import { colors } from "../theme";

/** Small line icons drawn with react-native-svg (24×24 grid). */
const PATHS: Record<string, string> = {
  list: "M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01",
  more: "M5 12h.01M12 12h.01M19 12h.01",
  back: "M15 5l-7 7 7 7",
  chevron: "M9 5l7 7-7 7",
  undo: "M9 14L4 9l5-5M4 9h10a6 6 0 010 12h-3",
  redo: "M15 14l5-5-5-5M20 9H10a6 6 0 000 12h3",
  select: "M5 3l14 7-6 2-2 6z",
  pencil: "M4 20l4-1 11-11-3-3L5 16l-1 4zM14 6l3 3",
  cube: "M12 3l8 4.5v9L12 21l-8-4.5v-9zM12 12l8-4.5M12 12v9M12 12L4 7.5",
  plus: "M12 5v14M5 12h14",
  close: "M6 6l12 12M18 6L6 18",
  trash: "M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13",
  copy: "M8 8h11v11H8zM5 16V5h11",
  gear: "M12 9a3 3 0 100 6 3 3 0 000-6zM12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M5 19l2-2M17 7l2-2",
  play: "M7 5l12 7-12 7z",
  stop: "M7 7h10v10H7z",
  mic: "M12 3a3 3 0 00-3 3v6a3 3 0 006 0V6a3 3 0 00-3-3zM5 11a7 7 0 0014 0M12 18v3",
  camera: "M4 8h4l2-3h4l2 3h4v11H4zM12 11a3 3 0 100 6 3 3 0 000-6z",
  video: "M3 7h12v10H3zM15 10l6-3v10l-6-3",
  check: "M5 12l5 5L20 7",
  sync: "M20 12a8 8 0 01-14 5M4 12a8 8 0 0114-5M18 3v4h-4M6 21v-4h4",
  comment: "M4 5h16v11H9l-5 4z",
  flow: "M4 18c4 0 4-12 8-12s4 12 8 12M4 18h.01M20 18h.01",
  send: "M12 19V5M5 12l7-7 7 7",
  rect: "M4 6h16v12H4z",
  polygon: "M5 18l2-11 9-3 4 9-8 7z",
  line: "M5 19L19 5",
  circle: "M12 4a8 8 0 100 16 8 8 0 000-16z",
  door: "M5 20V4h1a14 14 0 0114 14v2",
  window: "M3 10h18v4H3zM3 12h18",
  text: "M5 6V4h14v2M12 4v16M9 20h6",
  info: "M12 3a9 9 0 100 18 9 9 0 000-18zM12 11v6M12 7.5h.01",
  eye: "M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12zM12 9a3 3 0 100 6 3 3 0 000-6z",
  alert: "M12 3L2 20h20L12 3zM12 10v4M12 17h.01",
  rotate: "M20 12a8 8 0 11-3-6.2M20 4v5h-5",
  search: "M11 4a7 7 0 100 14 7 7 0 000-14zM20 20l-4-4",
  ruler: "M3 16L16 3l5 5L8 21zM7 12l2 2M10 9l3 3M13 6l2 2",
  pdf: "M6 3h9l4 4v14H6zM14 3v5h5",
  fit: "M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5",
  lock: "M6 11h12v9H6zM9 11V8a3 3 0 016 0v3",
  scan: "M4 8V4h4M16 4h4v4M20 16v4h-4M8 20H4v-4M12 7.5l4 2.25v4.5L12 16.5l-4-2.25v-4.5zM12 12l4-2.25M12 12v4.5M12 12L8 9.75",
  unlock: "M6 11h12v9H6zM9 11V8a3 3 0 015.8-1",
};

/**
 * Filled versions of line icons that have an on state (the sketch toolbar's selected tool,
 * Aditya 2026-12-21): `solid` is filled, `cut` is drawn over it in the background colour.
 */
const FILLED: Record<string, { solid: string; cut?: string }> = {
  select: { solid: "M5 3l14 7-6 2-2 6z" },
  pencil: { solid: "M4 20l4-1 11-11-3-3L5 16l-1 4z", cut: "M14 6l3 3" },
  cube: { solid: "M12 3l8 4.5v9L12 21l-8-4.5v-9z", cut: "M12 12l8-4.5M12 12v9M12 12L4 7.5" },
};

export type IconName = keyof typeof PATHS | PhosphorName | "wallObj" | "ceilingObj" | "floorObj" | "duplex" | "quad" | "clock";

/** `filled` draws a Phosphor icon's fill weight (a starred star), or a line icon's filled version; `cutColor` is the colour behind it. */
export function Icon({
  name,
  size = 20,
  color = colors.text,
  strokeWidth = 1.7,
  filled = false,
  cutColor = colors.surface,
}: {
  name: IconName;
  size?: number;
  color?: string;
  strokeWidth?: number;
  filled?: boolean;
  cutColor?: string;
}) {
  if (name in PHOSPHOR) {
    const fill = `${name}Fill`;
    const d = filled && fill in PHOSPHOR ? PHOSPHOR[fill as PhosphorName] : PHOSPHOR[name as PhosphorName];
    return (
      <Svg width={size} height={size} viewBox="0 0 256 256">
        <Path d={d} fill={color} />
      </Svg>
    );
  }
  const common = { stroke: color, strokeWidth, fill: "none", strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
  const solid = filled ? FILLED[name] : undefined;
  if (solid) {
    return (
      <Svg width={size} height={size} viewBox="0 0 24 24">
        <Path d={solid.solid} {...common} fill={color} />
        {solid.cut && <Path d={solid.cut} {...common} stroke={cutColor} />}
      </Svg>
    );
  }
  if (name === "wallObj" || name === "ceilingObj") {
    return (
      <Svg width={size} height={size} viewBox="0 0 24 24">
        <Circle cx={11} cy={12} r={7} {...common} />
        <Path d="M9 12h.01M13 12h.01" {...common} />
        {name === "wallObj" && <Path d="M18 12h3M21 8v8" {...common} />}
      </Svg>
    );
  }
  if (name === "floorObj") {
    return (
      <Svg width={size} height={size} viewBox="0 0 24 24">
        <Rect x={5} y={5} width={14} height={14} {...common} />
        <Path d="M10 12h.01M14 12h.01" {...common} />
      </Svg>
    );
  }
  if (name === "duplex" || name === "quad" || name === "clock") {
    return (
      <Svg width={size} height={size} viewBox="0 0 24 24">
        <Circle cx={12} cy={12} r={7} {...common} />
        <Path d={name === "clock" ? "M5 12h14" : name === "quad" ? "M3 10h18M3 14h18M10 3v18M14 3v18" : "M3 10h18M3 14h18"} {...common} />
      </Svg>
    );
  }
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path d={PATHS[name as keyof typeof PATHS]} {...common} />
    </Svg>
  );
}
