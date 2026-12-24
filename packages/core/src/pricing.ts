import { z } from "zod";
import { TeamDeviceTypes } from "./deviceSpecs";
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

/**
 * What an hour of a kind of work costs the team and what it charges for it,
 * e.g. "Installation" at 95.00 an hour, costing 55.00. Minor units, in the
 * team's currency. Products say how many hours one unit takes to install.
 */
export const LabourRate = z.object({
  id: z.string().min(1).max(40),
  name: z.string().trim().min(1).max(40),
  /** What the client pays for an hour, in minor units of the team's currency. */
  rate: z.number().int().min(0).max(1e9),
  /** What an hour costs the team (wages, overheads), in minor units; missing = not known. */
  cost: z.number().int().min(0).max(1e9).optional(),
  /** Used for products that don't pick a rate. */
  default: z.boolean().optional(),
});
export type LabourRate = z.infer<typeof LabourRate>;

/** Prices older than this many days are flagged as old, unless the team picks its own age. */
export const PRICE_STALE_DAYS = 180;
/** The age a team can pick: whole days, up to ten years. */
export const PriceStaleDays = z.number().int().min(1).max(3650);

/** The tier whose products are on the drawing. Every team has it; it can be renamed but not removed. */
export const BASE_TIER = "standard";
/** How many tiers a team can have. */
export const MAX_TIERS = 10;
/** How many of them one proposal shows: more don't fit side by side. */
export const MAX_SHOWN_TIERS = 5;
/** The longest a tier's description can be. */
export const TIER_DESCRIPTION_MAX = 80;

/** A budget tier the team prices jobs in, e.g. "Premium". */
export const TeamTier = z.object({
  id: z.string().min(1).max(40),
  name: z.string().trim().min(1).max(24),
  /** What sets it apart, in the team's words for its clients: "Best available, for flagship rooms". */
  description: z.string().trim().max(TIER_DESCRIPTION_MAX).optional(),
});
export type TeamTier = z.infer<typeof TeamTier>;

/** The tiers of a team that hasn't set its own, lowest budget first. */
export const DEFAULT_TIERS: readonly TeamTier[] = [
  { id: "essential", name: "Essential" },
  { id: BASE_TIER, name: "Standard" },
  { id: "premium", name: "Premium" },
];

/** A team's own tiers, lowest budget first. */
export const TeamTiers = z
  .array(TeamTier)
  .min(1)
  .max(MAX_TIERS)
  .refine((ts) => ts.some((t) => t.id === BASE_TIER), "The tier on the drawing can't be removed.")
  .refine((ts) => new Set(ts.map((t) => t.id)).size === ts.length, "Each tier can be listed once.")
  .refine((ts) => new Set(ts.map((t) => t.name.toLowerCase())).size === ts.length, "Give each tier its own name.");

/** The team's side: home currency, rates into it, tax rates, markup, labour rates and when a price counts as old. */
export const TeamPricing = z.object({
  currency: CurrencyCode.optional(),
  /** How much one unit of each currency is worth in the team's currency: { EUR: 1.08 } for a USD team. */
  exchangeRates: z.record(z.string(), z.number().positive()).optional(),
  taxRates: z.array(TaxRate).max(20).optional(),
  /** Added to a cost to suggest a sell price, e.g. 35 turns a cost of 100 into a price of 135. */
  markupPercent: z.number().min(0).max(1000).optional(),
  /** BOM lines whose margin falls below this are marked for the team. */
  minMarginPercent: z.number().min(0).max(99).optional(),
  labourRates: z.array(LabourRate).max(20).optional(),
  /** A price older than this many days is flagged as old. Missing = PRICE_STALE_DAYS. */
  priceStaleDays: PriceStaleDays.optional(),
  /** The team's budget tiers, lowest first. Missing = DEFAULT_TIERS. */
  tiers: TeamTiers.optional(),
  /** The team's changes to the specs of the built-in device types. Missing = as Rigg ships them. */
  deviceTypes: TeamDeviceTypes.optional(),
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
  /** The team's labour rates (minor units of `base`). Missing on BOMs shown to clients. */
  labourRates?: LabourRate[];
  markupPercent?: number;
  minMarginPercent?: number;
  /** The team's own age for flagging old prices, in days. Missing = PRICE_STALE_DAYS. */
  priceStaleDays?: number;
  /** The team's budget tiers, lowest first. Missing = DEFAULT_TIERS. */
  tiers?: TeamTier[];
  /** The team's changes to device types (deviceTypes.ts). Missing = as Rigg ships them. */
  deviceTypes?: TeamDeviceTypes;
}

/** The project's pricing, filled in from the team's. */
export function resolvePricing(team: TeamPricing | undefined, project?: ProjectPricing | null): Pricing {
  const base = team?.currency ?? DEFAULT_CURRENCY;
  const all = team?.taxRates ?? [];
  const taxIds = project?.taxIds;
  const taxes = (taxIds ? all.filter((t) => taxIds.includes(t.id)) : all.filter((t) => t.default)).map(({ id, name, percent }) => ({ id, name, percent }));
  return {
    currency: project?.currency ?? base,
    base,
    rates: { ...(team?.exchangeRates ?? {}), [base]: 1 },
    taxes,
    ...(team?.labourRates?.length ? { labourRates: team.labourRates } : {}),
    ...(team?.markupPercent !== undefined ? { markupPercent: team.markupPercent } : {}),
    ...(team?.minMarginPercent !== undefined ? { minMarginPercent: team.minMarginPercent } : {}),
    ...(team?.priceStaleDays !== undefined ? { priceStaleDays: team.priceStaleDays } : {}),
    ...(team?.tiers ? { tiers: team.tiers } : {}),
    ...(team?.deviceTypes ? { deviceTypes: team.deviceTypes } : {}),
  };
}

/** The labour rate a product's hours are charged at: its own, else the team's default, else the first. */
export function labourRateFor(pricing: Pick<Pricing, "labourRates"> | undefined, rateId?: string): LabourRate | undefined {
  const rates = pricing?.labourRates ?? [];
  return (rateId && rates.find((r) => r.id === rateId)) || rates.find((r) => r.default) || rates[0];
}

/** Whether install hours can be charged for: the team has a labour rate. */
export const teamHasLabourRate = (pricing: Pick<Pricing, "labourRates"> | undefined): boolean => !!labourRateFor(pricing)?.rate;

/**
 * Pricing as a client may see it: currency and taxes, and what labour is
 * charged at, but not what anything costs the team, its markup or margins, or
 * when it counts a price as old.
 */
export function clientPricing(p: Pricing): Pricing {
  const { labourRates, markupPercent: _m, minMarginPercent: _n, priceStaleDays: _s, deviceTypes: _d, ...rest } = p;
  return labourRates ? { ...rest, labourRates: labourRates.map(({ cost: _c, ...r }) => r) } : rest;
}

/** Margin as a percentage of the sell price: (price − cost) / price. Null without a price. */
export function marginPercent(price: number, cost: number): number | null {
  return price > 0 ? ((price - cost) / price) * 100 : null;
}

/** The sell price that gives a margin (percent of the price) on a cost. Minor units, rounded. */
export function priceForMargin(cost: number, margin: number): number {
  return margin >= 100 ? cost : Math.round(cost / (1 - margin / 100));
}

/** A cost with the team's markup added: 100 at 35% → 135. Minor units, rounded. */
export function priceWithMarkup(cost: number, markup: number): number {
  return Math.round(cost * (1 + markup / 100));
}

/** "32.5%", "-4%": a margin to one decimal place, trimmed. */
export function percentText(p: number): string {
  return `${Number(p.toFixed(1))}%`;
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
