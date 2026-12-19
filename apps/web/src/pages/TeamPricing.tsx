import type { TeamSettings } from "@signal/client";
import { CURRENCIES, DEFAULT_CURRENCY, rateText, type TaxRate } from "@signal/core";
import { useState } from "react";
import { api } from "../api";
import { CurrencySelect } from "../ui/CurrencySelect";
import { Icon } from "../ui/Icon";

type RateRow = { code: string; rate: string };
type TaxRow = { id: string; name: string; percent: string; default: boolean };

const newTaxId = () => `tax_${Math.random().toString(36).slice(2, 10)}`;

/**
 * The team's pricing: the currency BOMs are shown in unless a project picks
 * another, exchange rates into it (the team's own, no live feed), and the tax
 * rates projects can add. Owners and admins edit it; everyone can read it.
 */
export function PricingBlock({ settings, canEdit, run }: { settings?: TeamSettings; canEdit: boolean; run: (f: () => Promise<unknown>) => Promise<void> }) {
  const saved = {
    currency: settings?.currency ?? DEFAULT_CURRENCY,
    rates: Object.entries(settings?.exchangeRates ?? {}).map(([code, rate]) => ({ code, rate: rateText(rate) })),
    taxes: (settings?.taxRates ?? []).map((t) => ({ id: t.id, name: t.name, percent: String(t.percent), default: !!t.default })),
  };
  const [draft, setDraft] = useState<typeof saved | null>(null);
  const v = draft ?? saved;
  const edit = (patch: Partial<typeof saved>) => setDraft({ ...v, ...patch });
  const setRate = (i: number, patch: Partial<RateRow>) => edit({ rates: v.rates.map((r, j) => (j === i ? { ...r, ...patch } : r)) });
  const setTax = (i: number, patch: Partial<TaxRow>) => edit({ taxes: v.taxes.map((t, j) => (j === i ? { ...t, ...patch } : t)) });

  const rateOk = (r: RateRow) => r.code !== v.currency && Number(r.rate) > 0;
  const taxOk = (t: TaxRow) => t.name.trim() && t.percent.trim() !== "" && Number(t.percent) >= 0 && Number(t.percent) <= 100;
  const dupes = new Set(v.rates.map((r) => r.code)).size !== v.rates.length;
  const valid = !dupes && v.rates.every(rateOk) && v.taxes.every(taxOk);
  const unused = CURRENCIES.find((c) => c.code !== v.currency && !v.rates.some((r) => r.code === c.code))?.code;

  const save = () =>
    run(async () => {
      await api.updateTeamSettings({
        currency: v.currency === DEFAULT_CURRENCY ? null : v.currency,
        exchangeRates: v.rates.length ? Object.fromEntries(v.rates.map((r) => [r.code, Number(r.rate)])) : null,
        taxRates: v.taxes.length
          ? v.taxes.map((t): TaxRate => ({ id: t.id, name: t.name.trim(), percent: Number(t.percent), ...(t.default ? { default: true } : {}) }))
          : null,
      });
      setDraft(null);
    });

  return (
    <div className="card-block pricing-block">
      <h3>Pricing</h3>
      <p className="muted text-caption">
        Bills of materials, exports and proposals show prices in the team's currency unless a project picks another. Prices entered in other currencies
        convert at your rates below.
      </p>

      <div className="pricing-grid">
        <span className="pricing-label">Currency</span>
        <div>
          <CurrencySelect value={v.currency} disabled={!canEdit} onChange={(currency) => edit({ currency, rates: v.rates.filter((r) => r.code !== currency) })} />
        </div>

        <span className="pricing-label">Exchange rates</span>
        <div className="pricing-rows">
          {v.rates.length === 0 && <span className="muted text-caption">No rates yet. Add one for each currency your suppliers quote in.</span>}
          {v.rates.map((r, i) => (
            <div key={i} className="row">
              <span className="muted">1</span>
              <CurrencySelect inline label="From currency" value={r.code} disabled={!canEdit} onChange={(code) => setRate(i, { code })} />
              <span className="muted">=</span>
              <input
                className="input mono pricing-num"
                type="number"
                min="0"
                step="any"
                disabled={!canEdit}
                value={r.rate}
                aria-label={`${v.currency} per ${r.code}`}
                onChange={(e) => setRate(i, { rate: e.target.value })}
              />
              <span className="mono muted">{v.currency}</span>
              {canEdit && (
                <button type="button" className="icon-btn" title="Remove this rate" aria-label="Remove this rate" onClick={() => edit({ rates: v.rates.filter((_, j) => j !== i) })}>
                  <Icon name="trash" size="sm" />
                </button>
              )}
            </div>
          ))}
          {canEdit && unused && (
            <button type="button" className="btn ghost pricing-add" onClick={() => edit({ rates: [...v.rates, { code: unused, rate: "" }] })}>
              <Icon name="plus" size="sm" /> Add a rate
            </button>
          )}
        </div>

        <span className="pricing-label">Tax rates</span>
        <div className="pricing-rows">
          {v.taxes.length === 0 && <span className="muted text-caption">No taxes yet, e.g. VAT 20%, or CGST 9% and SGST 9%.</span>}
          {v.taxes.map((t, i) => (
            <div key={t.id} className="row">
              <input className="input pricing-name" disabled={!canEdit} value={t.name} maxLength={40} placeholder="Name, e.g. VAT" aria-label="Tax name" onChange={(e) => setTax(i, { name: e.target.value })} />
              <input
                className="input mono pricing-num"
                type="number"
                min="0"
                max="100"
                step="any"
                disabled={!canEdit}
                value={t.percent}
                placeholder="0"
                aria-label={`${t.name || "Tax"} percent`}
                onChange={(e) => setTax(i, { percent: e.target.value })}
              />
              <span className="muted">%</span>
              <label className="check-label" title="Added to projects that haven't picked their own taxes">
                <input type="checkbox" disabled={!canEdit} checked={t.default} onChange={(e) => setTax(i, { default: e.target.checked })} />
                Default
              </label>
              {canEdit && (
                <button type="button" className="icon-btn" title="Remove this tax" aria-label="Remove this tax" onClick={() => edit({ taxes: v.taxes.filter((_, j) => j !== i) })}>
                  <Icon name="trash" size="sm" />
                </button>
              )}
            </div>
          ))}
          {canEdit && v.taxes.length < 20 && (
            <button type="button" className="btn ghost pricing-add" onClick={() => edit({ taxes: [...v.taxes, { id: newTaxId(), name: "", percent: "", default: v.taxes.length === 0 }] })}>
              <Icon name="plus" size="sm" /> Add a tax
            </button>
          )}
        </div>
      </div>

      {canEdit && draft && (
        <div className="row mt-sm">
          <span className={`text-caption grow ${valid ? "muted" : "pattern-error"}`}>
            {valid ? "Every project that follows the team updates when you save." : dupes ? "Each currency needs one rate." : "Fill in each rate and tax, or remove it."}
          </span>
          <button type="button" className="btn" onClick={() => setDraft(null)}>
            Cancel
          </button>
          <button type="button" className="btn primary" disabled={!valid} onClick={() => void save()}>
            Save
          </button>
        </div>
      )}
    </div>
  );
}
