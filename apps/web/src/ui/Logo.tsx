import { size as tokenSize } from "@signal/tokens";

/**
 * Small brand marks drawn as coloured tiles (no third-party logo files).
 * The colours are each manufacturer's own brand colour, so they are data, not
 * design tokens; the tile itself (radius, weight) comes from the .logo class.
 */
const BRANDS: Record<string, { bg: string; fg?: string; text: string }> = {
  NEC: { bg: "#1b2a99", text: "NEC" },
  AVer: { bg: "#ffffff", fg: "#1f3a93", text: "AVer" },
  Ubiquiti: { bg: "#0559c9", text: "UI" },
  Legrand: { bg: "#e1251b", text: "legrand" },
  Epson: { bg: "#1b3d94", text: "EPSON" },
  Bosch: { bg: "#e20015", text: "BOSCH" },
  Shure: { bg: "#111111", fg: "#c6f03b", text: "S" },
  Biamp: { bg: "#e5482f", text: "biamp" },
  Extron: { bg: "#004b8d", text: "Extron" },
  Netgear: { bg: "#5a2d82", text: "NG" },
  "Middle Atlantic": { bg: "#333a40", text: "MA" },
  Samsung: { bg: "#0c0c0c", text: "SAMSUNG" },
  LG: { bg: "#ffffff", fg: "#a50034", text: "LG" },
  Sony: { bg: "#0c0c0c", text: "SONY" },
  Cisco: { bg: "#049fd9", text: "cisco" },
  QSC: { bg: "#111111", text: "QSC" },
  Belden: { bg: "#2d4f8f", text: "B" },
};

/** Logo tile sizes from the design tokens: xs 16, sm 24, md 32, lg 40. */
export type LogoSize = "xs" | "sm" | "row" | "md" | "card" | "lg";
const PX: Record<LogoSize, number> = { xs: tokenSize["icon-sm"], sm: tokenSize["tile-sm"], row: tokenSize["tile-row"], md: tokenSize["tile-md"], card: tokenSize["map-logo"], lg: tokenSize["tile-lg"] };

export function Logo({ brand, size: s = "sm" }: { brand: string; size?: LogoSize }) {
  const size = PX[s];
  const b = BRANDS[brand] ?? { bg: "var(--bg-marker)", fg: "var(--text-on-marker)", text: brand.slice(0, 2).toUpperCase() };
  // Wordmarks shrink to fit the tile, like a logo would.
  const fontSize = Math.max(6, Math.min(11, (size * 1.6) / Math.max(2, b.text.length)));
  return (
    <span className={`logo ${b.bg === "#ffffff" ? "light" : ""}`} style={{ width: size, height: size, background: b.bg, color: b.fg ?? "#ffffff", fontSize }}>
      {b.text}
    </span>
  );
}
