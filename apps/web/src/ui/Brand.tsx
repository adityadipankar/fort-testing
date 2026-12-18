import { useSession } from "../session";
/**
 * RiggStudio brand (Aditya's design, 24×24): an "r" drawn as the rounded
 * corner of a square, in five concentric cable lines, white on a green
 * square. The green comes from --logo-tile (the primary-action green).
 */
export const BRAND_PATH =
  "M21 4.13672H12.2842C7.78453 4.13672 4.13672 7.78456 4.13672 12.2842V21H3V12.2842C3 7.15671 7.15667 3 12.2842 3H21V4.13672ZM21 6.97949H12.2842C9.35426 6.97949 6.97866 9.35432 6.97852 12.2842V21H5.46289V12.2842C5.46303 8.51718 8.51712 5.46387 12.2842 5.46387H21V6.97949ZM21 8.11523H12.2842C9.98208 8.11529 8.11621 9.98208 8.11621 12.2842V21H7.3584V12.2842C7.3584 9.56352 9.56351 7.35748 12.2842 7.35742H21V8.11523ZM21 9.44141H12.2842C10.7147 9.44143 9.44263 10.7138 9.44238 12.2832V20.999H8.30566V12.2832C8.30591 10.0859 10.0869 8.30471 12.2842 8.30469H21V9.44141ZM21 5.08301H12.2842C8.30774 5.08301 5.08398 8.3068 5.08398 12.2832V20.998H4.32617V12.2832C4.32617 7.88823 7.88917 4.3252 12.2842 4.3252H21V5.08301Z";

/** `neutral`: the lines alone in the text colour, no green tile (editor top bar). */
/** `rounded`: soften the tile's corners (log-in page). */
export function BrandMark({ size = 32, neutral = false, rounded = false }: { size?: number; neutral?: boolean; rounded?: boolean }) {
  return (
    <svg className={`brand-mark${neutral ? " neutral" : ""}`} width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <rect className="brand-mark-tile" width="24" height="24" rx={rounded ? 5 : 0} />
      <path className="brand-mark-lines" d={BRAND_PATH} />
    </svg>
  );
}

export function BrandLockup({ product = "RiggStudio", size = 32 }: { product?: "RiggStudio" | "Rigg Survey"; size?: number }) {
  const [first, ...rest] = product === "RiggStudio" ? ["Rigg", "Studio"] : ["Rigg", " Survey"];
  return (
    <span className="brand-lockup">
      <BrandMark size={size} />
      <span className="brand-word">
        <b>{first}</b>
        {rest.join("")}
      </span>
    </span>
  );
}

/** The signed-in team's name, beside the logo in the navigation pane. */
export function OrgName() {
  const session = useSession();
  const name = session?.team.name ?? "";
  return (
    <span className="w-semibold grow ellipsis" title={name}>
      {name}
    </span>
  );
}
