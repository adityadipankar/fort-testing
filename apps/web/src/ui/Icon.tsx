const PATHS: Record<string, string> = {
  flow: "M4 18c4 0 4-12 8-12s4 12 8 12M4 18h0M20 6h0",
  bom: "M4 5h16v14H4zM4 10h16M4 14h16M9 5v14",
  pencil: "M4 20l4-1 11-11-3-3L5 16l-1 4zM14 6l3 3",
  search: "M11 18a7 7 0 1 1 0-14 7 7 0 0 1 0 14zM20 20l-4-4",
  plus: "M12 5v14M5 12h14",
  close: "M6 6l12 12M18 6L6 18",
  undo: "M9 14L4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3",
  redo: "M15 14l5-5-5-5M20 9H10a6 6 0 0 0 0 12h3",
  zoomIn: "M11 18a7 7 0 1 1 0-14 7 7 0 0 1 0 14zM20 20l-4-4M11 8v6M8 11h6",
  zoomOut: "M11 18a7 7 0 1 1 0-14 7 7 0 0 1 0 14zM20 20l-4-4M8 11h6",
  fit: "M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5",
  rack: "M5 3h14v18H5zM5 8h14M5 13h14M8 5.5h0M8 10.5h0M8 15.5h0",
  area: "M4 4h16v16H4z",
  chevron: "M6 9l6 6 6-6",
  right: "M9 6l6 6-6 6",
  back: "M15 6l-6 6 6 6",
  comment: "M4 5h16v11H9l-5 4z",
  download: "M12 4v11M7 10l5 5 5-5M5 20h14",
  check: "M5 12l5 5 9-10",
  select: "M5 3l14 8-6 2-2 6z",
  hand: "M8 12V6a1.5 1.5 0 0 1 3 0v5V4.5a1.5 1.5 0 0 1 3 0V11V6a1.5 1.5 0 0 1 3 0v8a6 6 0 0 1-6 6h-1a6 6 0 0 1-5-3l-2.5-4a1.5 1.5 0 0 1 2.5-1.5L8 13",
  folder: "M3 6h7l2 2h9v11H3z",
  history: "M12 7v5l3 2M4 12a8 8 0 1 0 2.3-5.6L4 9M4 4v5h5",
  trash: "M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13",
  link: "M10 14a4 4 0 0 0 6 0l3-3a4 4 0 0 0-6-6l-1 1M14 10a4 4 0 0 0-6 0l-3 3a4 4 0 0 0 6 6l1-1",
  alert: "M12 4l9 16H3zM12 10v4M12 17h0",
  eye: "M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z",
  list: "M8 6h12M8 12h12M8 18h12M4 6h0M4 12h0M4 18h0",
  areaPlus: "M4 8V5a1 1 0 0 1 1-1h3M12 4h2M18 4h1a1 1 0 0 1 1 1v3M4 12v2M4 18v1a1 1 0 0 0 1 1h3M12 20h1M20 12v1M18 18h5M20.5 15.5v5",
  flowArrow: "M5 18a1.6 1.6 0 1 0 0 .01M6.5 17c5 0 4-10 11-10M15 4l3 3-3 3",
};

export type IconName = keyof typeof PATHS;

export function Icon({ name, size = 16, color = "currentColor", stroke = 1.6 }: { name: IconName; size?: number; color?: string; stroke?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={stroke} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={PATHS[name]} />
    </svg>
  );
}
