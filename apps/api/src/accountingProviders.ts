import { lineAmount, type BillTo, type InvoiceLine } from "@signal/core";

/**
 * QuickBooks Online and Xero: OAuth 2 and the few accounting calls Rigg
 * makes to push an invoice, its payments and a void. Amounts in Rigg are
 * minor units (cents); both APIs take major units.
 *
 * Both are "data in" only: Rigg never reads the books beyond what it needs
 * to avoid duplicates (an invoice number already there) and to fill the
 * account / tax pickers.
 */

export type ProviderId = "quickbooks" | "xero";

export interface ProviderConfig {
  clientId: string;
  clientSecret: string;
  /** Override the callback URL (default: this API's /accounting/<provider>/callback). */
  redirectUri?: string;
  /** QuickBooks only: sandbox companies (Intuit developer keys) or real ones. */
  sandbox?: boolean;
}

export interface Tokens {
  accessToken: string;
  refreshToken: string;
  /** Seconds the access token lasts. */
  expiresIn: number;
}

export interface Company {
  tenantId: string;
  tenantName: string;
  meta: { country?: string; homeCurrency?: string; multiCurrency?: boolean; sandbox?: boolean };
}

/** What a provider call needs: an authorised request to the company's API. */
export type Call = (method: "GET" | "POST" | "PUT" | "DELETE", path: string, body?: unknown, headers?: Record<string, string>) => Promise<any>; // eslint-disable-line @typescript-eslint/no-explicit-any

/** The invoice as pushed. */
export interface PushInvoice {
  id: string;
  number: string;
  issueDate: string;
  dueDate: string;
  currency: string;
  billTo: BillTo;
  reference: string;
  lines: InvoiceLine[];
  taxes: { name: string; percent: number; amount: number }[];
  subtotal: number;
  total: number;
}

export interface PushPayment {
  id: string;
  amount: number;
  date: string;
  reference: string;
}

export interface Settings {
  accountCode?: string;
  taxCode?: string;
  noTaxCode?: string;
  paymentAccount?: string;
  itemId?: string;
}

export interface Option {
  id: string;
  name: string;
  /** Tax rates: the effective percent. */
  rate?: number;
}
export interface Options {
  /** Xero: revenue accounts (code). QuickBooks: products/services items (id). */
  sales: Option[];
  /** Tax rates (Xero TaxType / QuickBooks TaxCode id). */
  taxes: Option[];
  /** Where payments land: Xero bank accounts (code), QuickBooks bank / current asset accounts (id). */
  payments: Option[];
}

export interface Pushed {
  remoteId: string;
  remoteNumber: string;
  remoteTotal: number;
  /** True when an invoice with this number was already there (e.g. imported from a CSV) and Rigg linked to it. */
  linked: boolean;
}

/** An error the team can act on; its message is shown as is. */
export class AccountingError extends Error {
  constructor(
    message: string,
    /** The connection itself no longer works (refresh refused): reconnect. */
    readonly broken = false,
  ) {
    super(message);
  }
}

export interface Provider {
  id: ProviderId;
  label: string;
  authorizeUrl(config: ProviderConfig, p: { redirectUri: string; state: string }): string;
  /** Code -> tokens. */
  exchange(config: ProviderConfig, p: { code: string; redirectUri: string }, fetcher: typeof fetch): Promise<Tokens>;
  refresh(config: ProviderConfig, refreshToken: string, fetcher: typeof fetch): Promise<Tokens>;
  revoke(config: ProviderConfig, refreshToken: string, fetcher: typeof fetch): Promise<void>;
  /** The company the person just chose (QuickBooks sends realmId on the callback). */
  company(config: ProviderConfig, accessToken: string, query: Record<string, string | undefined>, fetcher: typeof fetch): Promise<Company>;
  /** Base URL and headers of the company's API. */
  api(config: ProviderConfig, tenantId: string): { base: string; headers: Record<string, string>; query?: string };
  /** Turns a failed API answer into a message for the team. */
  problem(status: number, body: unknown): string;
  options(call: Call): Promise<Options>;
  /** Sensible defaults right after connecting, so most teams push without opening the settings. */
  defaults(options: Options): Settings;
  pushInvoice(call: Call, inv: PushInvoice, s: Settings, meta: Company["meta"]): Promise<Pushed>;
  pushPayment(call: Call, remoteInvoiceId: string, inv: PushInvoice, p: PushPayment, s: Settings, meta: Company["meta"]): Promise<string>;
  deletePayment(call: Call, remotePaymentId: string): Promise<void>;
  voidInvoice(call: Call, remoteId: string): Promise<void>;
  /** Opens the invoice in the accounting app. */
  link(meta: Company["meta"], remoteId: string): string;
}

// ------------------------------------------------------------------ shared

const major = (minor: number) => Math.round(minor) / 100;
const basic = (c: ProviderConfig) => `Basic ${Buffer.from(`${c.clientId}:${c.clientSecret}`).toString("base64")}`;
const clip = (s: string, n: number) => (s.length > n ? s.slice(0, n) : s);

async function tokenRequest(url: string, config: ProviderConfig, form: Record<string, string>, fetcher: typeof fetch, label: string): Promise<Tokens> {
  const res = await fetcher(url, {
    method: "POST",
    headers: { Authorization: basic(config), "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
    body: new URLSearchParams(form).toString(),
  });
  const body = (await res.json().catch(() => ({}))) as { access_token?: string; refresh_token?: string; expires_in?: number; error?: string };
  if (!res.ok || !body.access_token || !body.refresh_token) {
    // invalid_grant: the refresh token expired or the person disconnected Rigg in the accounting app.
    const broken = form.grant_type === "refresh_token" && (res.status === 400 || res.status === 401);
    throw new AccountingError(broken ? `${label} disconnected Rigg. Reconnect it on the Team page.` : `${label} didn't accept the sign-in (${body.error ?? res.status}). Try connecting again.`, broken);
  }
  return { accessToken: body.access_token, refreshToken: body.refresh_token, expiresIn: body.expires_in ?? 1800 };
}

/** Each line's share of the invoice's tax, adding up to it exactly. */
export function lineTaxShares(inv: Pick<PushInvoice, "lines" | "taxes" | "subtotal">): number[] {
  const tax = inv.taxes.reduce((a, t) => a + t.amount, 0);
  let cum = 0;
  let given = 0;
  return inv.lines.map((l) => {
    cum += lineAmount(l);
    const upTo = inv.subtotal ? Math.round((tax * cum) / inv.subtotal) : 0;
    const share = upTo - given;
    given = upTo;
    return share;
  });
}

const taxPercent = (inv: PushInvoice) => Math.round(inv.taxes.reduce((a, t) => a + t.percent, 0) * 1000) / 1000;
const hasTax = (inv: PushInvoice) => inv.taxes.some((t) => t.amount !== 0);
const addressLines = (a: string) => a.split(/\r?\n|,\s*/).map((l) => l.trim()).filter(Boolean);

// -------------------------------------------------------------- QuickBooks

const QB_AUTHORIZE = "https://appcenter.intuit.com/connect/oauth2";
const QB_TOKEN = "https://oauth.platform.intuit.com/oauth2/v1/tokens/bearer";
const QB_REVOKE = "https://developer.api.intuit.com/v2/oauth2/tokens/revoke";
const QB_MINOR = "75";
/** QuickBooks query strings quote with single quotes, escaped with a backslash. */
const qbq = (s: string) => `'${s.replace(/\\/g, "\\\\").replace(/'/g, "\\'")}'`;
const isUs = (meta: Company["meta"]) => (meta.country ?? "US") === "US";

export const quickbooks: Provider = {
  id: "quickbooks",
  label: "QuickBooks",
  authorizeUrl(config, p) {
    const u = new URL(QB_AUTHORIZE);
    u.search = new URLSearchParams({ client_id: config.clientId, response_type: "code", scope: "com.intuit.quickbooks.accounting", redirect_uri: p.redirectUri, state: p.state }).toString();
    return u.toString();
  },
  exchange: (config, p, f) => tokenRequest(QB_TOKEN, config, { grant_type: "authorization_code", code: p.code, redirect_uri: p.redirectUri }, f, "QuickBooks"),
  refresh: (config, refreshToken, f) => tokenRequest(QB_TOKEN, config, { grant_type: "refresh_token", refresh_token: refreshToken }, f, "QuickBooks"),
  async revoke(config, refreshToken, f) {
    await f(QB_REVOKE, { method: "POST", headers: { Authorization: basic(config), "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify({ token: refreshToken }) }).catch(() => null);
  },
  api(config, tenantId) {
    return {
      base: `${config.sandbox ? "https://sandbox-quickbooks.api.intuit.com" : "https://quickbooks.api.intuit.com"}/v3/company/${encodeURIComponent(tenantId)}`,
      headers: {},
      query: `minorversion=${QB_MINOR}`,
    };
  },
  async company(config, accessToken, query, f) {
    const realm = query.realmId;
    if (!realm) throw new AccountingError("QuickBooks didn't say which company you chose. Try connecting again.");
    const { base } = this.api(config, realm);
    const get = async (path: string) => {
      const res = await f(`${base}${path}${path.includes("?") ? "&" : "?"}minorversion=${QB_MINOR}`, { headers: { Authorization: `Bearer ${accessToken}`, Accept: "application/json" } });
      if (!res.ok) throw new AccountingError("Couldn't read the QuickBooks company. Try connecting again.");
      return res.json() as Promise<any>; // eslint-disable-line @typescript-eslint/no-explicit-any
    };
    const info = (await get(`/companyinfo/${encodeURIComponent(realm)}`)).CompanyInfo ?? {};
    const prefs = (await get("/preferences").catch(() => ({}))).Preferences ?? {};
    return {
      tenantId: realm,
      tenantName: info.CompanyName ?? "QuickBooks company",
      meta: {
        country: info.Country || undefined,
        homeCurrency: prefs.CurrencyPrefs?.HomeCurrency?.value,
        multiCurrency: !!prefs.CurrencyPrefs?.MultiCurrencyEnabled,
        sandbox: !!config.sandbox,
      },
    };
  },
  problem(status, body) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const e = (body as any)?.Fault?.Error?.[0] ?? (body as any)?.fault?.error?.[0];
    if (e) return clip(`QuickBooks: ${e.Message ?? e.message}${e.Detail || e.detail ? ` (${e.Detail ?? e.detail})` : ""}`, 500);
    if (status === 429) return "QuickBooks is busy. Rigg will try again; or push again in a minute.";
    return `QuickBooks answered ${status}.`;
  },
  async options(call) {
    const q = (s: string) => call("GET", `/query?query=${encodeURIComponent(s)}`);
    const [items, codes, accounts] = await Promise.all([
      q("select * from Item where Active = true maxresults 500"),
      q("select * from TaxCode where Active = true maxresults 500").catch(() => ({})),
      q("select * from Account where Active = true maxresults 1000"),
    ]);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const list = (r: any, k: string): any[] => r?.QueryResponse?.[k] ?? [];
    return {
      sales: list(items, "Item")
        .filter((i) => i.Type === "Service" || i.Type === "NonInventory")
        .map((i) => ({ id: String(i.Id), name: i.FullyQualifiedName ?? i.Name })),
      taxes: list(codes, "TaxCode").map((t) => ({ id: String(t.Id), name: t.Name })),
      payments: list(accounts, "Account")
        .filter((a) => a.AccountType === "Bank" || a.AccountType === "Other Current Asset")
        .map((a) => ({ id: String(a.Id), name: a.FullyQualifiedName ?? a.Name })),
    };
  },
  defaults(o) {
    const item = o.sales.find((i) => /^(services?|sales)$/i.test(i.name)) ?? o.sales.find((i) => /service/i.test(i.name));
    return item ? { itemId: item.id } : {};
  },
  async pushInvoice(call, inv, s, meta) {
    const q = (sql: string) => call("GET", `/query?query=${encodeURIComponent(sql)}`);
    const number = clip(inv.number, 21);
    const found = (await q(`select * from Invoice where DocNumber = ${qbq(number)}`)).QueryResponse?.Invoice?.[0];
    if (found) return { remoteId: String(found.Id), remoteNumber: found.DocNumber, remoteTotal: Math.round(Number(found.TotalAmt) * 100), linked: true };

    const multi = !!meta.multiCurrency;
    if (!multi && meta.homeCurrency && meta.homeCurrency !== inv.currency)
      throw new AccountingError(`This invoice is in ${inv.currency} but the QuickBooks company works in ${meta.homeCurrency}. Turn on Multicurrency in QuickBooks, or invoice in ${meta.homeCurrency}.`);

    const customerId = await qbCustomer(call, inv, multi);
    const itemId = s.itemId || (await qbItem(call));
    const us = isUs(meta);
    const taxed = hasTax(inv);
    const lineCode = us ? (taxed ? "TAX" : "NON") : taxed ? s.taxCode || (await qbTaxCodeFor(call, taxPercent(inv))) : s.noTaxCode || (await qbTaxCodeFor(call, 0));
    if (!us && !lineCode)
      throw new AccountingError(`Choose the QuickBooks tax code for ${taxed ? `${taxPercent(inv)}% tax` : "untaxed lines"} under Team › Accounting, then push again.`);
    const tax = inv.taxes.reduce((a, t) => a + t.amount, 0);
    const body: Record<string, unknown> = {
      DocNumber: number,
      TxnDate: inv.issueDate,
      DueDate: inv.dueDate,
      CustomerRef: { value: customerId },
      ...(inv.billTo.email ? { BillEmail: { Address: inv.billTo.email } } : {}),
      ...(inv.reference ? { CustomerMemo: { value: clip(inv.reference, 1000) } } : {}),
      PrivateNote: clip(`From Rigg${inv.reference ? `: ${inv.reference}` : ""}`, 4000),
      ...(multi ? { CurrencyRef: { value: inv.currency } } : {}),
      ...(us ? {} : { GlobalTaxCalculation: "TaxExcluded" }),
      Line: inv.lines.map((l) => ({
        DetailType: "SalesItemLineDetail",
        Amount: major(lineAmount(l)),
        Description: clip(l.description, 4000),
        SalesItemLineDetail: { ItemRef: { value: itemId }, Qty: l.quantity, UnitPrice: l.unitAmount / 100, ...(lineCode ? { TaxCodeRef: { value: lineCode } } : {}) },
      })),
      ...(taxed ? { TxnTaxDetail: { ...(us && s.taxCode ? { TxnTaxCodeRef: { value: s.taxCode } } : {}), TotalTax: major(tax) } } : {}),
    };
    const made = (await call("POST", "/invoice", body)).Invoice;
    return { remoteId: String(made.Id), remoteNumber: made.DocNumber ?? number, remoteTotal: Math.round(Number(made.TotalAmt) * 100), linked: false };
  },
  async pushPayment(call, remoteInvoiceId, inv, p, s, meta) {
    const remote = (await call("GET", `/invoice/${encodeURIComponent(remoteInvoiceId)}`)).Invoice;
    const made = (
      await call("POST", "/payment", {
        CustomerRef: remote.CustomerRef,
        TotalAmt: major(p.amount),
        TxnDate: p.date,
        ...(p.reference ? { PaymentRefNum: clip(p.reference, 21) } : {}),
        ...(meta.multiCurrency ? { CurrencyRef: { value: inv.currency } } : {}),
        ...(s.paymentAccount ? { DepositToAccountRef: { value: s.paymentAccount } } : {}),
        PrivateNote: `Recorded in Rigg against ${inv.number}`,
        Line: [{ Amount: major(p.amount), LinkedTxn: [{ TxnId: remoteInvoiceId, TxnType: "Invoice" }] }],
      })
    ).Payment;
    return String(made.Id);
  },
  async deletePayment(call, id) {
    const p = (await call("GET", `/payment/${encodeURIComponent(id)}`)).Payment;
    await call("POST", "/payment?operation=delete", { Id: p.Id, SyncToken: p.SyncToken });
  },
  async voidInvoice(call, id) {
    const inv = (await call("GET", `/invoice/${encodeURIComponent(id)}`)).Invoice;
    await call("POST", "/invoice?operation=void", { Id: inv.Id, SyncToken: inv.SyncToken });
  },
  link: (meta, id) => `https://app.${meta.sandbox ? "sandbox." : ""}qbo.intuit.com/app/invoice?txnId=${encodeURIComponent(id)}`,
};

async function qbCustomer(call: Call, inv: PushInvoice, multi: boolean): Promise<string> {
  const q = (sql: string) => call("GET", `/query?query=${encodeURIComponent(sql)}`);
  // Display names can't hold ':' and must be unique; a customer has one currency, so another currency gets its own name.
  const base = clip((inv.billTo.name || "Rigg client").replace(/:/g, " -").trim(), 90);
  const names = [base, `${base} (${inv.currency})`];
  for (const name of names) {
    const c = (await q(`select * from Customer where DisplayName = ${qbq(name)}`)).QueryResponse?.Customer?.[0];
    if (!c) continue;
    if (!multi || !c.CurrencyRef?.value || c.CurrencyRef.value === inv.currency) return String(c.Id);
  }
  const takenBase = !!(await q(`select * from Customer where DisplayName = ${qbq(base)}`)).QueryResponse?.Customer?.[0];
  const lines = addressLines(inv.billTo.address);
  const made = (
    await call("POST", "/customer", {
      DisplayName: takenBase ? names[1] : base,
      CompanyName: clip(inv.billTo.name, 100) || undefined,
      ...(inv.billTo.email ? { PrimaryEmailAddr: { Address: inv.billTo.email } } : {}),
      ...(lines.length ? { BillAddr: Object.fromEntries(lines.slice(0, 5).map((l, i) => [`Line${i + 1}`, clip(l, 500)])) } : {}),
      ...(multi ? { CurrencyRef: { value: inv.currency } } : {}),
      ...(inv.billTo.taxNumber ? { ResaleNum: clip(inv.billTo.taxNumber, 16) } : {}),
    })
  ).Customer;
  return String(made.Id);
}

/** The item lines are booked to when none was chosen: "Rigg services" (made once, on the first income account). */
async function qbItem(call: Call): Promise<string> {
  const q = (sql: string) => call("GET", `/query?query=${encodeURIComponent(sql)}`);
  const found = (await q(`select * from Item where Name = 'Rigg services'`)).QueryResponse?.Item?.[0];
  if (found) return String(found.Id);
  const accounts = (await q("select * from Account where AccountType = 'Income' and Active = true")).QueryResponse?.Account ?? [];
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const income = accounts.find((a: any) => /services|sales/i.test(a.Name)) ?? accounts[0];
  if (!income) throw new AccountingError("QuickBooks has no income account to book sales to. Choose a product or service under Team › Accounting.");
  const made = (await call("POST", "/item", { Name: "Rigg services", Type: "Service", IncomeAccountRef: { value: String(income.Id) } })).Item;
  return String(made.Id);
}

/** A sales tax code (outside the US) whose rates add up to this percent, if there's exactly one obvious one. */
async function qbTaxCodeFor(call: Call, percent: number): Promise<string | undefined> {
  const q = (sql: string) => call("GET", `/query?query=${encodeURIComponent(sql)}`);
  const [codes, rates] = await Promise.all([q("select * from TaxCode where Active = true maxresults 500"), q("select * from TaxRate maxresults 1000")]);
  const rateOf = new Map<string, number>(
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (rates.QueryResponse?.TaxRate ?? []).map((r: any) => [String(r.Id), Number(r.RateValue ?? 0)]),
  );
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const fits = (codes.QueryResponse?.TaxCode ?? []).filter((c: any) => {
    const list = c.SalesTaxRateList?.TaxRateDetail;
    if (!Array.isArray(list) || !list.length) return false;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const sum = list.reduce((a: number, d: any) => a + (rateOf.get(String(d.TaxRateRef?.value)) ?? 0), 0);
    return Math.abs(sum - percent) < 0.001;
  });
  return fits.length === 1 ? String(fits[0].Id) : undefined;
}

// -------------------------------------------------------------------- Xero

const XERO_AUTHORIZE = "https://login.xero.com/identity/connect/authorize";
const XERO_TOKEN = "https://identity.xero.com/connect/token";
const XERO_REVOKE = "https://identity.xero.com/connect/revocation";
const XERO_API = "https://api.xero.com/api.xro/2.0";
/** Granular scopes (Xero apps made since March 2026): invoices, payments, contacts, and read-only settings for accounts and tax rates. */
export const XERO_SCOPES = "openid profile email offline_access accounting.invoices accounting.payments accounting.contacts accounting.settings.read";
const xq = (s: string) => `"${s.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;

export const xero: Provider = {
  id: "xero",
  label: "Xero",
  authorizeUrl(config, p) {
    const u = new URL(XERO_AUTHORIZE);
    u.search = new URLSearchParams({ response_type: "code", client_id: config.clientId, redirect_uri: p.redirectUri, scope: XERO_SCOPES, state: p.state }).toString();
    return u.toString();
  },
  exchange: (config, p, f) => tokenRequest(XERO_TOKEN, config, { grant_type: "authorization_code", code: p.code, redirect_uri: p.redirectUri }, f, "Xero"),
  refresh: (config, refreshToken, f) => tokenRequest(XERO_TOKEN, config, { grant_type: "refresh_token", refresh_token: refreshToken }, f, "Xero"),
  async revoke(config, refreshToken, f) {
    await f(XERO_REVOKE, { method: "POST", headers: { Authorization: basic(config), "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ token: refreshToken }).toString() }).catch(() => null);
  },
  api: (_config, tenantId) => ({ base: XERO_API, headers: { "xero-tenant-id": tenantId } }),
  async company(_config, accessToken, _query, f) {
    const res = await f("https://api.xero.com/connections", { headers: { Authorization: `Bearer ${accessToken}`, Accept: "application/json" } });
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const list = ((await res.json().catch(() => [])) as any[]).filter((c) => c.tenantType === "ORGANISATION");
    if (!res.ok || !list.length) throw new AccountingError("Choose a Xero organisation to connect. Try connecting again.");
    // The organisation just authorised is the one updated last.
    const chosen = [...list].sort((a, b) => String(b.updatedDateUtc ?? b.createdDateUtc ?? "").localeCompare(String(a.updatedDateUtc ?? a.createdDateUtc ?? "")))[0];
    const orgRes = await f(`${XERO_API}/Organisation`, { headers: { Authorization: `Bearer ${accessToken}`, "xero-tenant-id": chosen.tenantId, Accept: "application/json" } });
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const org = orgRes.ok ? ((await orgRes.json()) as any).Organisations?.[0] ?? {} : {};
    return {
      tenantId: chosen.tenantId,
      tenantName: org.Name ?? chosen.tenantName ?? "Xero organisation",
      meta: { country: org.CountryCode || undefined, homeCurrency: org.BaseCurrency || undefined, multiCurrency: true },
    };
  },
  problem(status, body) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const b = body as any;
    const errs: string[] = (b?.Elements ?? []).flatMap((e: any) => [...(e.ValidationErrors ?? []), ...(e.LineItems ?? []).flatMap((l: any) => l.ValidationErrors ?? [])]).map((e: any) => e.Message); // eslint-disable-line @typescript-eslint/no-explicit-any
    if (errs.length) return clip(`Xero: ${[...new Set(errs)].join(" ")}`, 500);
    if (status === 429) return "Xero is busy (too many requests). Push again in a minute.";
    if (status === 401 || status === 403) return "Xero refused: Rigg's access may have been removed. Reconnect Xero on the Team page.";
    return clip(`Xero: ${b?.Detail ?? b?.Message ?? b?.Title ?? `answered ${status}`}`, 500);
  },
  async options(call) {
    const [accounts, rates] = await Promise.all([call("GET", "/Accounts"), call("GET", "/TaxRates")]);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const acc: any[] = (accounts.Accounts ?? []).filter((a: any) => a.Status === "ACTIVE");
    return {
      sales: acc.filter((a) => (a.Class === "REVENUE" || a.Type === "REVENUE" || a.Type === "SALES") && a.Code).map((a) => ({ id: a.Code, name: `${a.Code} · ${a.Name}` })),
      taxes: (rates.TaxRates ?? [])
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        .filter((r: any) => r.Status === "ACTIVE" && r.CanApplyToRevenue !== false)
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        .map((r: any) => ({ id: r.TaxType, name: r.Name, rate: Number(r.EffectiveRate ?? r.DisplayTaxRate ?? 0) })),
      payments: acc.filter((a) => a.Type === "BANK" || a.EnablePaymentsToAccount).map((a) => ({ id: a.Code || a.AccountID, name: a.Code ? `${a.Code} · ${a.Name}` : a.Name })),
    };
  },
  defaults(o) {
    const sales = o.sales.find((a) => /^sales$/i.test(a.name.split(" · ")[1] ?? "")) ?? o.sales[0];
    const noTax = o.taxes.find((t) => t.rate === 0 && /no (vat|gst|tax)|tax exempt|exempt|zero/i.test(t.name)) ?? o.taxes.find((t) => t.rate === 0);
    const bank = o.payments[0];
    return { ...(sales ? { accountCode: sales.id } : {}), ...(noTax ? { noTaxCode: noTax.id } : {}), ...(bank ? { paymentAccount: bank.id } : {}) };
  },
  async pushInvoice(call, inv, s) {
    const found = (await call("GET", `/Invoices?InvoiceNumbers=${encodeURIComponent(inv.number)}&Statuses=DRAFT,SUBMITTED,AUTHORISED,PAID`)).Invoices?.[0];
    if (found) return { remoteId: found.InvoiceID, remoteNumber: found.InvoiceNumber, remoteTotal: Math.round(Number(found.Total) * 100), linked: true };
    if (!s.accountCode) throw new AccountingError("Choose the Xero sales account invoice lines go to under Team › Accounting, then push again.");
    const taxed = hasTax(inv);
    let taxType = taxed ? s.taxCode : s.noTaxCode;
    if (!taxType) {
      // A revenue tax rate with exactly this percent, when there's only one.
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const rates: any[] = (await call("GET", "/TaxRates")).TaxRates ?? [];
      const want = taxed ? taxPercent(inv) : 0;
      const fits = rates.filter((r) => r.Status === "ACTIVE" && r.CanApplyToRevenue !== false && Math.abs(Number(r.EffectiveRate ?? 0) - want) < 0.001);
      if (fits.length === 1) taxType = fits[0].TaxType;
      else if (taxed) throw new AccountingError(`Choose the Xero tax rate for ${want}% tax under Team › Accounting, then push again.`);
    }
    const contactId = await xeroContact(call, inv);
    const shares = lineTaxShares(inv);
    const res = await call(
      "PUT",
      "/Invoices",
      {
        Invoices: [
          {
            Type: "ACCREC",
            Contact: { ContactID: contactId },
            Date: inv.issueDate,
            DueDate: inv.dueDate,
            InvoiceNumber: inv.number,
            Reference: clip(inv.reference, 255),
            CurrencyCode: inv.currency,
            Status: "AUTHORISED",
            LineAmountTypes: "Exclusive",
            LineItems: inv.lines.map((l, i) => ({
              Description: clip(l.description || "Item", 4000),
              Quantity: l.quantity,
              UnitAmount: l.unitAmount / 100,
              LineAmount: major(lineAmount(l)),
              AccountCode: s.accountCode,
              ...(taxType ? { TaxType: taxType } : {}),
              ...(taxed ? { TaxAmount: major(shares[i] ?? 0) } : {}),
            })),
          },
        ],
      },
      { "Idempotency-Key": `rigg-${inv.id}` },
    );
    const made = res.Invoices?.[0];
    return { remoteId: made.InvoiceID, remoteNumber: made.InvoiceNumber ?? inv.number, remoteTotal: Math.round(Number(made.Total) * 100), linked: false };
  },
  async pushPayment(call, remoteInvoiceId, _inv, p, s) {
    if (!s.paymentAccount) throw new AccountingError("Choose the Xero bank account payments go to under Team › Accounting, then push again.");
    const account = /^[0-9a-f]{8}-[0-9a-f]{4}-/i.test(s.paymentAccount) ? { AccountID: s.paymentAccount } : { Code: s.paymentAccount };
    const res = await call("PUT", "/Payments", { Payments: [{ Invoice: { InvoiceID: remoteInvoiceId }, Account: account, Date: p.date, Amount: major(p.amount), Reference: clip(p.reference || "Rigg", 255) }] }, { "Idempotency-Key": `rigg-${p.id}` });
    return res.Payments?.[0]?.PaymentID;
  },
  async deletePayment(call, id) {
    await call("POST", `/Payments/${encodeURIComponent(id)}`, { Payments: [{ PaymentID: id, Status: "DELETED" }] });
  },
  async voidInvoice(call, id) {
    await call("POST", `/Invoices/${encodeURIComponent(id)}`, { Invoices: [{ InvoiceID: id, Status: "VOIDED" }] });
  },
  link: (_meta, id) => `https://go.xero.com/AccountsReceivable/View.aspx?InvoiceID=${encodeURIComponent(id)}`,
};

async function xeroContact(call: Call, inv: PushInvoice): Promise<string> {
  const name = clip(inv.billTo.name || "Rigg client", 255);
  const found = (await call("GET", `/Contacts?where=${encodeURIComponent(`Name==${xq(name)}`)}`)).Contacts?.[0];
  if (found) return found.ContactID;
  const lines = addressLines(inv.billTo.address);
  const res = await call("POST", "/Contacts", {
    Contacts: [
      {
        Name: name,
        ...(inv.billTo.email ? { EmailAddress: inv.billTo.email } : {}),
        ...(inv.billTo.taxNumber ? { TaxNumber: clip(inv.billTo.taxNumber, 50) } : {}),
        ...(lines.length ? { Addresses: [{ AddressType: "POBOX", ...Object.fromEntries(lines.slice(0, 4).map((l, i) => [`AddressLine${i + 1}`, clip(l, 500)])) }] } : {}),
      },
    ],
  });
  return res.Contacts[0].ContactID;
}

export const PROVIDERS: Record<ProviderId, Provider> = { quickbooks, xero };
