import { productBrand } from "@signal/core";
import { size as tokenSize } from "@signal/tokens";
import { useState } from "react";

/**
 * Coloured name tiles for brands whose logo isn't in the library yet.
 * The colours are each manufacturer's own brand colour, so they are data, not
 * design tokens; the tile itself (radius, weight) comes from the .logo class.
 */
const NAME_TILES: Record<string, { bg: string; fg?: string; text: string }> = {
  AVer: { bg: "#ffffff", fg: "#1f3a93", text: "AVer" },
  Biamp: { bg: "#e5482f", text: "biamp" },
  Extron: { bg: "#004b8d", text: "Extron" },
  "Middle Atlantic": { bg: "#333a40", text: "MA" },
  QSC: { bg: "#111111", text: "QSC" },
  Belden: { bg: "#2d4f8f", text: "B" },
};

/** Logo tile sizes from the design tokens: xs 16, sm 24, md 32, lg 40. */
export type LogoSize = "xs" | "sm" | "row" | "md" | "card" | "lg";
const PX: Record<LogoSize, number> = { xs: tokenSize["icon-sm"], sm: tokenSize["tile-sm"], row: tokenSize["tile-row"], md: tokenSize["tile-md"], card: tokenSize["map-logo"], lg: tokenSize["tile-lg"] };

/**
 * A product's brand tile: the brand's own logo (core brands.ts finds
 * it, also from the item's name when no brand is set), a coloured name tile
 * for a brand whose logo we don't have, or two letters for any other.
 */
export function Logo({ brand, name = "", size: s = "sm" }: { brand: string; name?: string; size?: LogoSize }) {
  const size = PX[s];
  const known = productBrand({ brand, name });
  const [failed, setFailed] = useState("");
  if (known && failed !== known.id)
    return (
      <span className="logo mark" style={{ width: size, height: size, background: known.dark ? "#0c0c0c" : "#ffffff" }}>
        <img src={`/brand-logos/${known.id}.svg`} alt={known.name} loading="lazy" draggable={false} onError={() => setFailed(known.id)} />
      </span>
    );
  const label = brand || name;
  const b = NAME_TILES[label] ?? { bg: "var(--bg-marker)", fg: "var(--text-on-marker)", text: label.slice(0, 2).toUpperCase() };
  // Wordmarks shrink to fit the tile, like a logo would.
  const fontSize = Math.max(6, Math.min(11, (size * 1.6) / Math.max(2, b.text.length)));
  return (
    <span className={`logo ${b.bg === "#ffffff" ? "light" : ""}`} style={{ width: size, height: size, background: b.bg, color: b.fg ?? "#ffffff", fontSize }}>
      {b.text}
    </span>
  );
}
