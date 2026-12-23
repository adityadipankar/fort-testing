import type { TeamSettings } from "@signal/client";
import { CURRENCIES, DEFAULT_CURRENCY, PRICE_STALE_DAYS, PriceStaleDays, rateText, type LabourRate, type TaxRate } from "@signal/core";
import { useState } from "react";
import { api } from "../api";
import { featureLockedText, usePlanIncludes } from "../billing/plan";
import { linkProps } from "../router";
import { CurrencySelect } from "../ui/CurrencySelect";
import { Icon } from "../ui/Icon";

type RateRow = { code: string; rate: string };
type TaxRow = { id: string; name: string; percent: string; default: boolean };
type LabourRow = { id: string; name: string; rate: string; cost: string; default: boolean };

const newTaxId = () => `tax_${Math.random().toString(36).slice(2, 10)}`;
const newLabourId = () => `lab_${Math.random().toString(36).slice(2, 10)}`;
/** Minor units as typed text ("95", "95.5"), blank for none. */
const major = (n: number | undefined) => (n === undefined ? "" : String(n / 100));
const minor = (t: string) => Math.round(Number(t) * 100);
const okNumber = (t: string, max: number) => t.trim() === "" || (Number(t) >= 0 && Number(t) <= max);

/**
 * The team's pricing: the currency BOMs are shown in unless a project picks
 * another, exchange rates into it (the team's own, no live feed), and the tax
 * rates projects can add, and when a price counts as old. Owners and admins edit it; everyone can read it.
 */
export function PricingBlock({ settings, canEdit, run }: { settings?: TeamSettings; canEdit: boolean; run: (f: () => Promise<unknown>) => Promise<void> }) {
  // Markup, margin targets and labour costs are cost-and-margin settings, on paid plans.
  const costOpen = usePlanIncludes("costMargin");
  const canCost = canEdit && costOpen;
  const saved = {
    currency: settings?.currency ?? DEFAULT_CURRENCY,
    rates: Object.entries(settings?.exchangeRates ?? {}).map(([code, rate]) => ({ code, rate: rateText(rate) })),
    taxes: (settings?.taxRates ?? []).map((t) => ({ id: t.id, name: t.name, percent: String(t.percent), default: !!t.default })),
    markup: settings?.markupPercent === undefined ? "" : String(settings.markupPercent),
    minMargin: settings?.minMarginPercent === undefined ? "" : String(settings.minMarginPercent),
    staleDays: String(settings?.priceStaleDays ?? PRICE_STALE_DAYS),
    labour: (settings?.labourRates ?? []).map((r) => ({ id: r.id, name: r.name, rate: major(r.rate), cost: major(r.cost), default: !!r.default })),
  };
  const [draft, setDraft] = useState<typeof saved | null>(null);
  const v = draft ?? saved;
  const edit = (patch: Partial<typeof saved>) => setDraft({ ...v, ...patch });
  const setRate = (i: number, patch: Partial<RateRow>) => edit({ rates: v.rates.map((r, j) => (j === i ? { ...r, ...patch } : r)) });
  const setTax = (i: number, patch: Partial<TaxRow>) => edit({ taxes: v.taxes.map((t, j) => (j === i ? { ...t, ...patch } : t)) });
  // One default labour rate: ticking one unticks the others.
  const setLabour = (i: number, patch: Partial<LabourRow>) =>
    edit({ labour: v.labour.map((r, j) => (j === i ? { ...r, ...patch } : patch.default ? { ...r, default: false } : r)) });

  const rateOk = (r: RateRow) => r.code !== v.currency && Number(r.rate) > 0;
  const taxOk = (t: TaxRow) => t.name.trim() && t.percent.trim() !== "" && Number(t.percent) >= 0 && Number(t.percent) <= 100;
  const dupes = new Set(v.rates.map((r) => r.code)).size !== v.rates.length;
  const labourOk = (r: LabourRow) => r.name.trim() && r.rate.trim() !== "" && okNumber(r.rate, 1e7) && okNumber(r.cost, 1e7);
  // Blank goes back to the default.
  const staleOk = v.staleDays.trim() === "" || PriceStaleDays.safeParse(Number(v.staleDays)).success;
  const valid = staleOk && !dupes && v.rates.every(rateOk) && v.taxes.every(taxOk) && v.labour.every(labourOk) && okNumber(v.markup, 1000) && okNumber(v.minMargin, 99);
  const unused = CURRENCIES.find((c) => c.code !== v.currency && !v.rates.some((r) => r.code === c.code))?.code;

  const save = () =>
    run(async () => {
      await api.updateTeamSettings({
        currency: v.currency === DEFAULT_CURRENCY ? null : v.currency,
        exchangeRates: v.rates.length ? Object.fromEntries(v.rates.map((r) => [r.code, Number(r.rate)])) : null,
        taxRates: v.taxes.length
          ? v.taxes.map((t): TaxRate => ({ id: t.id, name: t.name.trim(), percent: Number(t.percent), ...(t.default ? { default: true } : {}) }))
          : null,
        markupPercent: v.markup.trim() === "" ? null : Number(v.markup),
        minMarginPercent: v.minMargin.trim() === "" ? null : Number(v.minMargin),
        // The default is stored as "missing".
        priceStaleDays: v.staleDays.trim() === "" || Number(v.staleDays) === PRICE_STALE_DAYS ? null : Number(v.staleDays),
        labourRates: v.labour.length
          ? v.labour.map(
              (r, i): LabourRate => ({
                id: r.id,
                name: r.name.trim(),
                rate: minor(r.rate),
                ...(r.cost.trim() !== "" ? { cost: minor(r.cost) } : {}),
                // The first rate is the default until another is picked.
                ...(r.default || (i === 0 && !v.labour.some((x) => x.default)) ? { default: true } : {}),
              }),
            )
          : null,
      });
      setDraft(null);
    });

  return (
    <div className="card-block pricing-block">
      <h3>Pricing</h3>
      <p className="muted text-caption">
        Bills of materials, exports and proposals show prices in the team's currency unless a project picks another. Prices entered in other currencies
        convert at your rates below. Costs, markup and margins are for the team only.
      </p>
      {!costOpen && (
        <p className="muted text-caption">
          {featureLockedText("costMargin")}{" "}
          <a className="link-btn" {...linkProps("/billing")}>
            See plans
          </a>
        </p>
      )}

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

        <span className="pricing-label">Markup</span>
        <div className="row">
          <input
            className="input mono pricing-num"
            type="number"
            min="0"
            max="1000"
            step="any"
            disabled={!canCost}
            value={v.markup}
            placeholder="None"
            aria-label="Markup percent"
            onChange={(e) => edit({ markup: e.target.value })}
          />
          <span className="muted">%</span>
          <span className="muted text-caption">Added to a cost to suggest the sell price, when a product has no price yet.</span>
        </div>

        <span className="pricing-label">Minimum margin</span>
        <div className="row">
          <input
            className="input mono pricing-num"
            type="number"
            min="0"
            max="99"
            step="any"
            disabled={!canCost}
            value={v.minMargin}
            placeholder="None"
            aria-label="Minimum margin percent"
            onChange={(e) => edit({ minMargin: e.target.value })}
          />
          <span className="muted">%</span>
          <span className="muted text-caption">BOM lines below it are marked for the team. Clients never see costs or margins.</span>
        </div>

        <span className="pricing-label">Labour rates</span>
        <div className="pricing-rows">
          {v.labour.length === 0 && (
            <span className="muted text-caption">No labour rates yet. Add one, e.g. Installation, and install hours on products become labour lines on the BOM.</span>
          )}
          {v.labour.map((r, i) => (
            <div key={r.id} className="row">
              <input className="input pricing-name" disabled={!canEdit} value={r.name} maxLength={40} placeholder="Name, e.g. Installation" aria-label="Labour rate name" onChange={(e) => setLabour(i, { name: e.target.value })} />
              <input
                className="input mono pricing-num"
                type="number"
                min="0"
                step="any"
                disabled={!canEdit}
                value={r.rate}
                placeholder="Rate"
                aria-label={`${r.name || "Labour"} rate per hour`}
                onChange={(e) => setLabour(i, { rate: e.target.value })}
              />
              <span className="mono muted nowrap">{v.currency}/h</span>
              <input
                className="input mono pricing-num"
                type="number"
                min="0"
                step="any"
                disabled={!canCost}
                value={r.cost}
                placeholder="Cost"
                aria-label={`${r.name || "Labour"} cost per hour`}
                title="What an hour costs the team, for the margin"
                onChange={(e) => setLabour(i, { cost: e.target.value })}
              />
              <span className="mono muted nowrap">cost/h</span>
              <label className="check-label" title="Used for products that don't pick a rate">
                <input type="radio" name="labour-default" disabled={!canEdit} checked={r.default || (i === 0 && !v.labour.some((x) => x.default))} onChange={() => setLabour(i, { default: true })} />
                Default
              </label>
              {canEdit && (
                <button type="button" className="icon-btn" title="Remove this rate" aria-label="Remove this labour rate" onClick={() => edit({ labour: v.labour.filter((_, j) => j !== i) })}>
                  <Icon name="trash" size="sm" />
                </button>
              )}
            </div>
          ))}
          {canEdit && v.labour.length < 20 && (
            <button type="button" className="btn ghost pricing-add" onClick={() => edit({ labour: [...v.labour, { id: newLabourId(), name: v.labour.length ? "" : "Installation", rate: "", cost: "", default: v.labour.length === 0 }] })}>
              <Icon name="plus" size="sm" /> Add a labour rate
            </button>
          )}
        </div>

        {canEdit && (
          <>
            <span className="pricing-label">Old prices</span>
            <div className="row">
              <input
                className="input mono pricing-num"
                type="number"
                min="1"
                max="3650"
                step="1"
                value={v.staleDays}
                placeholder={String(PRICE_STALE_DAYS)}
                aria-label="Days before a price is flagged as old"
                onChange={(e) => edit({ staleDays: e.target.value })}
              />
              <span className="muted">days</span>
              <span className="muted text-caption">Library prices not updated for longer than this are flagged as old.</span>
            </div>
          </>
        )}
      </div>

      {canEdit && draft && (
        <div className="row mt-sm">
          <span className={`text-caption grow ${valid ? "muted" : "pattern-error"}`}>
            {valid ? "Every project that follows the team updates when you save." : dupes ? "Each currency needs one rate." : !staleOk ? "Old prices need a whole number of days, from 1 to 3650." : "Fill in each rate, tax and labour rate, or remove it."}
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
