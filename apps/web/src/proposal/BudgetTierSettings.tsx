import { BASE_TIER, MAX_SHOWN_TIERS, formatMoney, leadTier, percentText, shownTiers, type Pricing, type ProposalDoc } from "@signal/core";
import type { ProposalChoice } from "@signal/client";
import type { ProposalTier } from "@signal/report";
import { Field } from "../editor/PropertiesPanel";
import { linkProps } from "../router";
import { Icon } from "../ui/Icon";
import { Select } from "../ui/Select";

/**
 * Print the proposal's budget tiers side by side, after the Investment page.
 * Tiers where a device needs a pick, an alternative has no price or a cable
 * doesn't fit are left out until they're fixed on the flowmap. Margins are for the team only.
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
        <p className="faint pp-note">Offer this job at several budgets: select a device on a flowmap, switch to a tier and add an alternative.</p>
      </div>
    ) : null;
  const ready = tiers.filter((t) => t.ready);
  const show = !!value?.show;
  const readyIds = ready.map((t) => t.tier.id);
  const shown = shownTiers({ budgetTiers: value }, readyIds);
  const full = shown.length >= MAX_SHOWN_TIERS;
  const lead = leadTier({ budgetTiers: value });
  const tick = (id: string, on: boolean) => {
    // The team's order, and a tier held back for now keeps its tick.
    const held = (value?.shown ?? []).filter((x) => !readyIds.includes(x));
    const next = tiers.map((t) => t.tier.id).filter((x) => held.includes(x) || (x === id ? on : shown.includes(x)));
    const { recommended, ...rest } = value ?? { show };
    onChange({ ...rest, shown: next, ...(recommended && next.includes(recommended) ? { recommended } : {}) });
  };
  return (
    <div className="section pp-stack">
      <h3>Budget tiers</h3>
      <label className="check-label">
        <input type="checkbox" checked={show} disabled={!canEdit || (!show && shown.length < 2)} onChange={(e) => onChange({ ...value, show: e.target.checked })} />
        Show side by side
      </label>
      {show && (
        <Field label="Recommend">
          <Select aria-label="Recommended tier" disabled={!canEdit} value={shown.includes(value?.recommended ?? "") ? value!.recommended : ""} onChange={(e) => onChange({ show, ...(value?.shown ? { shown: value.shown } : {}), ...(e.target.value ? { recommended: e.target.value } : {}) })}>
            <option value="">None</option>
            {ready.filter((t) => shown.includes(t.tier.id)).map((t) => (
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
            <li key={t.tier.id} title={t.tier.description}>
              {canEdit && t.ready && (ready.length > 2 || !shown.includes(t.tier.id)) ? (
                <label className="check-label grow">
                  <input
                    type="checkbox"
                    checked={shown.includes(t.tier.id)}
                    disabled={shown.includes(t.tier.id) ? shown.length < 3 : full}
                    title={!shown.includes(t.tier.id) && full ? `A proposal shows up to ${MAX_SHOWN_TIERS} tiers. Untick one first.` : undefined}
                    onChange={(e) => tick(t.tier.id, e.target.checked)}
                  />
                  <span className="ellipsis">{t.tier.name}</span>
                </label>
              ) : (
                <span className={`grow ellipsis ${shown.includes(t.tier.id) ? "" : "muted"}`}>{t.tier.name}</span>
              )}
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
              {t.tier.id === lead && lead !== BASE_TIER ? `The totals are in ${t.tier.name}, but it isn't ready.` : `${t.tier.name} is left out.`}{" "}
              {t.needs.map((n) => (
                <span key={n.flowmapId}>
                  {n.products.slice(0, 3).join(", ")}
                  {n.products.length > 3 ? ` and ${n.products.length - 3} more` : ""} {n.products.length === 1 ? "needs" : "need"} a pick on <a {...linkProps(`/options/${n.flowmapId}`)}>{n.flowmap}</a>.{" "}
                </span>
              ))}
              {t.unpriced.length ? `No price for ${t.unpriced.join(", ")}. ` : ""}
              {t.problems.length ? `${t.problems.join(". ")}. ` : ""}
              {!t.sums && !t.unpriced.length ? "Its prices mix currencies. " : ""}
            </span>
          </p>
        ))}
      {ready
        .filter((t) => shown.includes(t.tier.id) && t.unchanged.length > 0)
        .map((t) => (
          <p key={t.tier.id} className="faint pp-note">
            {t.unchanged.join(", ")} {t.unchanged.length === 1 ? "is" : "are"} the same in {t.tier.name}.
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
