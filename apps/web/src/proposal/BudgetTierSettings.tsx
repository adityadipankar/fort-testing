import { formatMoney, percentText, type Pricing, type ProposalDoc } from "@signal/core";
import type { ProposalChoice } from "@signal/client";
import type { ProposalTier } from "@signal/report";
import { Field } from "../editor/PropertiesPanel";
import { Icon } from "../ui/Icon";
import { Select } from "../ui/Select";

/**
 * Print the proposal's budget tiers side by side, after the Investment page.
 * Tiers with an unpriced alternative, or a cable that doesn't fit, are left
 * out until they're fixed on the flowmap. Margins are for the team only.
 */
export function BudgetTierSettings({
  value,
  tiers,
  pricing,
  canEdit,
  choice,
  onChoice,
  onChange,
}: {
  value: ProposalDoc["budgetTiers"];
  /** Null when no device in the total has an alternative. */
  tiers: ProposalTier[] | null;
  pricing?: Pricing;
  canEdit: boolean;
  /** The client's choice page, and opening it. */
  choice: ProposalChoice | null;
  onChoice: () => void;
  onChange: (v: ProposalDoc["budgetTiers"]) => void;
}) {
  if (!tiers)
    return canEdit ? (
      <div className="section pp-stack">
        <h3>Budget tiers</h3>
        <p className="faint pp-note">Offer this job at several budgets: select a device on a flowmap and add an alternative under Budget tiers.</p>
      </div>
    ) : null;
  const ready = tiers.filter((t) => t.ready);
  const show = !!value?.show;
  return (
    <div className="section pp-stack">
      <h3>Budget tiers</h3>
      <label className="check-label">
        <input type="checkbox" checked={show} disabled={!canEdit || (!show && ready.length < 2)} onChange={(e) => onChange({ ...value, show: e.target.checked })} />
        Show side by side
      </label>
      {show && (
        <Field label="Recommend">
          <Select aria-label="Recommended tier" disabled={!canEdit} value={ready.some((t) => t.tier.id === value?.recommended) ? value!.recommended : ""} onChange={(e) => onChange({ show, ...(value?.shown ? { shown: value.shown } : {}), ...(e.target.value ? { recommended: e.target.value } : {}) })}>
            <option value="">None</option>
            {ready.map((t) => (
              <option key={t.tier.id} value={t.tier.id}>
                {t.tier.name}
              </option>
            ))}
          </Select>
        </Field>
      )}
      <ul className="tier-sums">
        {tiers.map((t) => {
          const m = canEdit && t.sums?.cost.amount ? t.sums.marginPercent : null;
          const low = m !== null && pricing?.minMarginPercent !== undefined && m < pricing.minMarginPercent;
          return (
            <li key={t.tier.id}>
              <span className="grow ellipsis">{t.tier.name}</span>
              {m !== null && (
                <span className={`text-caption ${low ? "tier-low" : "muted"}`} title={low ? `Below the team's ${percentText(pricing!.minMarginPercent!)} minimum margin` : "Your margin. Clients don't see it."}>
                  {percentText(m)} margin
                </span>
              )}
              <span className="mono">{t.sums ? formatMoney(t.sums.total) : "—"}</span>
            </li>
          );
        })}
      </ul>
      {tiers
        .filter((t) => !t.ready)
        .map((t) => (
          <p key={t.tier.id} className="pp-warn">
            <Icon name="alert" size="xs" />
            <span>
              {t.tier.name} is left out.{" "}
              {t.unpriced.length ? `No price for ${t.unpriced.join(", ")}. ` : ""}
              {t.problems.length ? `${t.problems.join(". ")}. ` : ""}
              {!t.sums && !t.unpriced.length ? "Its prices mix currencies. " : ""}
            </span>
          </p>
        ))}
      {canEdit && (choice?.available || choice?.link) && (
        <button type="button" className="btn" onClick={onChoice}>
          {choice.review ? "Review the client's choice" : choice.link ? "Client choice" : "Let the client choose"}
        </button>
      )}
    </div>
  );
}
