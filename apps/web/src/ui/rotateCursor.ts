import { palette } from "@signal/tokens";

/** The pointer beside a corner that turns what is selected, as in other design tools: an arrow bent round the corner. `deg`: which way the corner points, clockwise from up. */
export function rotateCursor(deg: number): string {
  const arrow = "M7 6A11 11 0 0 1 18 17M10 3L7 6L10 9M15 14L18 17L21 14";
  const line = (color: string, width: number) => `<path d="${arrow}" stroke="${color}" stroke-width="${width}"/>`;
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" fill="none" stroke-linecap="round" stroke-linejoin="round">` +
    `<g transform="rotate(${Math.round(deg - 45)} 12 12)">${line(palette.print.paper, 4.5)}${line(palette.print.ink, 1.8)}</g></svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}") 12 12, grab`;
}
