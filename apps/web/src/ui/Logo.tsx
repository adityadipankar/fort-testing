import { nameTile, productBrand } from "@signal/core";
import { size as tokenSize } from "@signal/tokens";
import { useState } from "react";

/** Logo tile sizes from the design tokens: xs 16, sm 24, md 32, lg 40. */
export type LogoSize = "xs" | "sm" | "row" | "md" | "card" | "lg";
const PX: Record<LogoSize, number> = { xs: tokenSize["icon-sm"], sm: tokenSize["tile-sm"], row: tokenSize["tile-row"], md: tokenSize["tile-md"], card: tokenSize["map-logo"], lg: tokenSize["tile-lg"] };

/** How wide a bold capital runs, as a share of the type size. */
const WIDEST_LETTER = 0.75;

/**
 * A product's brand tile: the brand's own logo (core brands.ts finds
 * it, also from the item's name when no brand is set), or two letters for a
 * brand whose logo we don't have.
 */
export function Logo({ brand, name = "", size: s = "sm" }: { brand: string; name?: string; size?: LogoSize }) {
  const size = PX[s];
  const known = productBrand({ brand, name });
  const [failed, setFailed] = useState("");
  if (known && failed !== known.id) {
    // Clear space round the logo, growing with the tile. The picture gets an exact square to
    // sit in (object-fit keeps its shape), so a wide or tall logo can't grow past the tile.
    const fit = size - 2 * (Math.floor(size * 0.12) + 1);
    return (
      <span className="logo mark" style={{ width: size, height: size, background: known.dark ? "#0c0c0c" : "#ffffff" }}>
        <img src={`/brand-logos/${known.id}.svg`} alt={known.name} width={fit} height={fit} loading="lazy" draggable={false} onError={() => setFailed(known.id)} />
      </span>
    );
  }
  // Two letters, shrunk to fit inside the smallest tiles.
  const fontSize = Math.min(11, (size - 4) / (2 * WIDEST_LETTER));
  return (
    <span className="logo" style={{ width: size, height: size, background: "var(--bg-marker)", color: "var(--text-on-marker)", fontSize }}>
      {nameTile(brand || name)}
    </span>
  );
}
