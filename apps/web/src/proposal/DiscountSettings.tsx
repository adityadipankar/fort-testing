import { formatMoney, percentText, type Pricing, type ProposalDoc, type ProposalDiscount } from "@signal/core";
import type { ProposalSums } from "@signal/report";
import { useState } from "react";
import { TextField } from "../editor/PropertiesPanel";

/**
 * One discount on the whole proposal, taken off before tax (Investment page).
 * The margin it leaves is for the team only; the client sees the discount.
 */
export function DiscountSettings({
  discount,
  sums,
  pricing,
  canEdit,
  onChange,
}: {
  discount: ProposalDoc["discount"];
  sums: ProposalSums | null;
  pricing?: Pricing;
  canEdit: boolean;
  onChange: (d: ProposalDiscount | undefined) => void;
}) {
  const currency = sums?.subtotal.currency ?? pricing?.currency ?? "USD";
  const [picked, setPicked] = useState<ProposalDiscount["kind"]>("percent");
  const kind = discount?.kind ?? picked;
  const make = (k: ProposalDiscount["kind"], value: number): ProposalDiscount | undefined =>
    !value ? undefined : k === "percent" ? { kind: k, value: Math.min(100, Math.round(value * 100) / 100) } : { kind: k, value: Math.round(value * 100), currency };
  const setKind = (k: ProposalDiscount["kind"]) => {
    setPicked(k);
    if (!discount || k === discount.kind) return;
    // The same money off, given the other way.
    const before = sums?.discount?.before.amount;
    const off = sums?.discount?.amount.amount;
    onChange(before && off ? make(k, k === "percent" ? (off / before) * 100 : off / 100) : undefined);
  };
  if (!canEdit && !discount) return null;
  const otherCurrency = discount?.kind === "amount" && discount.currency !== currency;
  const low = sums?.marginPercent != null && pricing?.minMarginPercent !== undefined && sums.marginPercent < pricing.minMarginPercent;
  return (
    <div className="section pp-stack">
      <h3>Discount</h3>
      <div className="row">
        <div className="seg" role="group" aria-label="Discount as">
          <button className={kind === "percent" ? "on" : ""} aria-pressed={kind === "percent"} disabled={!canEdit} onClick={() => setKind("percent")}>
            %
          </button>
          <button className={kind === "amount" ? "on" : ""} aria-pressed={kind === "amount"} disabled={!canEdit} onClick={() => setKind("amount")}>
            {currency}
          </button>
        </div>
        <TextField
          key={kind}
          value={!discount ? "" : String(discount.kind === "percent" ? discount.value : discount.value / 100)}
          type="number"
          mono
          disabled={!canEdit}
          placeholder="None"
          title={kind === "percent" ? "Percent off everything in the total" : `${currency} off the total`}
          onCommit={(v) => {
            const n = Number(v);
            if (Number.isFinite(n) && n >= 0) onChange(make(kind, n));
          }}
        />
      </div>
      {otherCurrency ? (
        <p className="pp-warn">This discount was typed in {discount.currency}, and the proposal is now in {currency}. Type it again to use it.</p>
      ) : (
        <p className="faint pp-note">Taken off before tax. It carries through to acceptance, change orders and invoices.</p>
      )}
      {discount && canEdit && !!sums?.cost.amount && sums.marginPercent !== null && (
        <p className={low ? "pp-warn" : "faint pp-note"}>
          {`Your margin after the discount: ${percentText(sums.marginPercent)} (${formatMoney(sums.margin)})${low ? `, below the team's ${percentText(pricing!.minMarginPercent!)} minimum` : ""}.`}
          {sums.uncosted > 0 && ` ${sums.uncosted} line${sums.uncosted === 1 ? " has" : "s have"} no cost, so the real margin is lower.`}
        </p>
      )}
    </div>
  );
}
