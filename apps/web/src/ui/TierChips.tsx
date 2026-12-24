import { BASE_TIER, type TeamTier } from "@signal/core";

/** The team's tiers as chips to tick: the ones a catalog item is in. One is always on, so the last one can't be unticked. */
export function TierChips({ tiers, value, disabled, onChange }: { tiers: readonly TeamTier[]; value: readonly string[]; disabled?: boolean; onChange: (ids: string[]) => void }) {
  return (
    <div className="tier-chips" role="group" aria-label="Tiers">
      {tiers.map((t) => {
        const on = value.includes(t.id);
        const last = on && value.length === 1;
        return (
          <button
            key={t.id}
            type="button"
            className={`filter-chip${on ? " on" : ""}`}
            aria-pressed={on}
            disabled={disabled || (last && t.id === BASE_TIER)}
            title={last ? "An item is always in a tier. Pick another first, or it goes to the one on the drawing." : t.description}
            onClick={() => onChange(on ? value.filter((id) => id !== t.id) : [...value, t.id])}
          >
            {t.name}
          </button>
        );
      })}
    </div>
  );
}
