import { formatMoney, type Bom } from "@signal/core";

/** The bar pinned under a BOM: the grand total beside its label, in line with the Item column. */
export function BomFoot({ bom, fallback = "" }: { bom: Bom; fallback?: string }) {
  return (
    <div className="bom-foot total-first">
      <div className="bom-total">
        <span>{bom.taxes.length ? "Grand total incl. tax" : "Grand total"}</span>
        <strong>{bom.grandTotal ? formatMoney(bom.grandTotal) : bom.currencies.join(" + ") || fallback}</strong>
      </div>
    </div>
  );
}
