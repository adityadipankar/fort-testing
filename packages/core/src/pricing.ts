import { z } from "zod";
import type { Money } from "./model";

/**
 * Currencies and taxes on a BOM.
 *
 * A team picks its home currency, keeps its own exchange rates (no live feed:
 * the rate a team quotes at is a business decision) and its tax rates. Each
 * project shows its prices in one currency (the team's unless the project
 * picks another) and adds the taxes it picks (the team's defaults unless the
 * project picks others). Product prices keep the currency they were entered in.
 */

/** Common currencies, offered first in pickers. Any ISO 4217 code works. */
export const CURRENCIES: { code: string; name: string }[] = [
  { code: "USD", name: "US dollar" },
  { code: "EUR", name: "Euro" },
  { code: "GBP", name: "British pound" },
  { code: "INR", name: "Indian rupee" },
  { code: "AED", name: "UAE dirham" },
  { code: "SAR", name: "Saudi riyal" },
  { code: "QAR", name: "Qatari riyal" },
  { code: "SGD", name: "Singapore dollar" },
  { code: "AUD", name: "Australian dollar" },
  { code: "NZD", name: "New Zealand dollar" },
  { code: "CAD", name: "Canadian dollar" },
  { code: "CHF", name: "Swiss franc" },
  { code: "SEK", name: "Swedish krona" },
  { code: "NOK", name: "Norwegian krone" },
  { code: "DKK", name: "Danish krone" },
  { code: "PLN", name: "Polish złoty" },
  { code: "JPY", name: "Japanese yen" },
  { code: "CNY", name: "Chinese yuan" },
  { code: "HKD", name: "Hong Kong dollar" },
  { code: "KRW", name: "South Korean won" },
  { code: "MYR", name: "Malaysian ringgit" },
  { code: "THB", name: "Thai baht" },
  { code: "IDR", name: "Indonesian rupiah" },
  { code: "PHP", name: "Philippine peso" },
  { code: "ZAR", name: "South African rand" },
  { code: "BRL", name: "Brazilian real" },
  { code: "MXN", name: "Mexican peso" },
];

export const DEFAULT_CURRENCY = "USD";

export const CurrencyCode = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z]{3}$/, "Use a three-letter currency code, e.g. USD");

/** A tax the team charges, e.g. "VAT" 20 or "CGST" 9. Percent of the subtotal. */
export const TaxRate = z.object({
  id: z.string().min(1).max(40),
  name: z.string().trim().min(1).max(40),
  percent: z.number().min(0).max(100),
  /** Added to projects that haven't picked their own taxes. */
  default: z.boolean().optional(),
});
export type TaxRate = z.infer<typeof TaxRate>;

/** The team's side: home currency, rates into it, tax rates. */
export const TeamPricing = z.object({
  currency: CurrencyCode.optional(),
  /** How much one unit of each currency is worth in the team's currency: { EUR: 1.08 } for a USD team. */
  exchangeRates: z.record(z.string(), z.number().positive()).optional(),
  taxRates: z.array(TaxRate).max(20).optional(),
});
export type TeamPricing = z.infer<typeof TeamPricing>;

/** A project's own choice. Missing fields follow the team. */
export const ProjectPricing = z.object({
  currency: CurrencyCode.optional(),
  /** Which of the team's tax rates apply; [] = no tax. Missing = the team's defaults. */
  taxIds: z.array(z.string()).optional(),
});
export type ProjectPricing = z.infer<typeof ProjectPricing>;

/** Everything a BOM needs to show prices in one currency with taxes. */
export interface Pricing {
  /** The currency the BOM is shown in. */
  currency: string;
  /** The team's currency, which the rates are quoted against. */
  base: string;
  /** One unit of a currency in `base`. */
  rates: Record<string, number>;
  taxes: { id: string; name: string; percent: number }[];
}

/** The project's pricing, filled in from the team's. */
export function resolvePricing(team: TeamPricing | undefined, project?: ProjectPricing | null): Pricing {
  const base = team?.currency ?? DEFAULT_CURRENCY;
  const all = team?.taxRates ?? [];
  const taxIds = project?.taxIds;
  const taxes = (taxIds ? all.filter((t) => taxIds.includes(t.id)) : all.filter((t) => t.default)).map(({ id, name, percent }) => ({ id, name, percent }));
  return { currency: project?.currency ?? base, base, rates: { ...(team?.exchangeRates ?? {}), [base]: 1 }, taxes };
}

/** How many `to` one `from` is worth under these rates, or null without a rate. */
export function exchangeRate(pricing: Pick<Pricing, "base" | "rates">, from: string, to: string): number | null {
  if (from === to) return 1;
  const f = from === pricing.base ? 1 : pricing.rates[from];
  const t = to === pricing.base ? 1 : pricing.rates[to];
  return f && t ? f / t : null;
}

/** Money in the pricing's currency, or null when there's no rate for it. Minor units, rounded. */
export function convertMoney(m: Money, pricing: Pricing): Money | null {
  const r = exchangeRate(pricing, m.currency, pricing.currency);
  return r === null ? null : { amount: Math.round(m.amount * r), currency: pricing.currency };
}

/** The tax on a subtotal, rounded to the minor unit. */
export function taxAmount(subtotal: number, percent: number): number {
  return Math.round((subtotal * percent) / 100);
}

/** "VAT 20%", "CGST 9%", "Sales tax 8.875%". */
export function taxLabel(t: { name: string; percent: number }): string {
  return `${t.name} ${Number(t.percent.toFixed(3))}%`;
}

/** "1 EUR = 1.0800 USD" style rate text, trimmed of trailing zeros. */
export function rateText(rate: number): string {
  return String(Number(rate.toPrecision(6)));
}
