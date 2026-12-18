/**
 * RiggStudio brand: the mark is an "r" drawn as the rounded corner of a
 * square, made of a cable cut along its length: blue jacket, orange
 * insulation, copper core. Colours come from CSS classes (the jacket is
 * lighter on dark backgrounds).
 */
export const BRAND_MARK_PATH = "M9.5 28V16.5A7 7 0 0 1 16.5 9.5H28";

export function BrandMark({ size = 32 }: { size?: number }) {
  return (
    <svg className="brand-mark" width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
      <path className="brand-mark-jacket" d={BRAND_MARK_PATH} />
      <path className="brand-mark-insulation" d={BRAND_MARK_PATH} />
      <path className="brand-mark-core" d={BRAND_MARK_PATH} />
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
