import { randomBytes } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { getAccountingConnection, listAccountingConnections, openDb, seed, updateAccountingTokens, type DbHandle } from "@signal/db";
import { createApp } from "../src/app";
import { lineTaxShares } from "../src/accountingProviders";
import { openToken, readState, sealToken } from "../src/accounting";

/**
 * QuickBooks and Xero pushes against fake accounting APIs: the fakes keep
 * what was created and answer the way the real ones do (field names, ids).
 */

type Req = { method: string; url: URL; body: any }; // eslint-disable-line @typescript-eslint/no-explicit-any
const calls: Req[] = [];
let xeroInvoices: any[] = []; // eslint-disable-line @typescript-eslint/no-explicit-any
let xeroFailNext: string | null = null;
let refreshRefused = false;
let tokenN = 0;
let qbInvoices: any[] = []; // eslint-disable-line @typescript-eslint/no-explicit-any
let qbItemMade = 0;

const ok = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

const fakeFetch = (async (input: string | URL | Request, init?: RequestInit) => {
  const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url);
  const method = init?.method ?? "GET";
  const raw = typeof init?.body === "string" ? init.body : "";
  const body = raw.startsWith("{") || raw.startsWith("[") ? JSON.parse(raw) : Object.fromEntries(new URLSearchParams(raw));
  calls.push({ method, url, body });
  const path = url.pathname;

  // ---- token endpoints (both)
  if (url.host === "identity.xero.com" && path === "/connect/token") {
    if (body.grant_type === "refresh_token" && refreshRefused) return ok({ error: "invalid_grant" }, 400);
    return ok({ access_token: `xat-${++tokenN}`, refresh_token: `xrt-${tokenN}`, expires_in: 1800 });
  }
  if (url.host === "identity.xero.com" && path === "/connect/revocation") return new Response("", { status: 200 });
  if (url.host === "oauth.platform.intuit.com") return ok({ access_token: `qat-${++tokenN}`, refresh_token: `qrt-${tokenN}`, expires_in: 3600 });

  // ---- Xero
  if (url.host === "api.xero.com") {
    if (path === "/connections") return ok([{ id: "c1", tenantId: "org-1", tenantType: "ORGANISATION", tenantName: "Studio Ltd", updatedDateUtc: "2026-12-21T10:00:00" }]);
    const p = path.replace("/api.xro/2.0", "");
    if (p === "/Organisation") return ok({ Organisations: [{ Name: "Studio Ltd", CountryCode: "GB", BaseCurrency: "GBP" }] });
    if (p === "/Accounts")
      return ok({
        Accounts: [
          { Code: "200", Name: "Sales", Type: "REVENUE", Class: "REVENUE", Status: "ACTIVE" },
          { Code: "090", Name: "Business Account", Type: "BANK", Status: "ACTIVE", AccountID: "a-bank" },
        ],
      });
    if (p === "/TaxRates")
      return ok({
        TaxRates: [
          { Name: "20% (VAT on Income)", TaxType: "OUTPUT2", EffectiveRate: 20, Status: "ACTIVE", CanApplyToRevenue: true },
          { Name: "No VAT", TaxType: "NONE", EffectiveRate: 0, Status: "ACTIVE", CanApplyToRevenue: true },
        ],
      });
    if (p === "/Contacts" && method === "GET") return ok({ Contacts: [] });
    if (p === "/Contacts" && method === "POST") return ok({ Contacts: [{ ContactID: "contact-1", Name: body.Contacts[0].Name }] });
    if (p === "/Invoices" && method === "GET") {
      const n = url.searchParams.get("InvoiceNumbers");
      return ok({ Invoices: xeroInvoices.filter((i) => i.InvoiceNumber === n) });
    }
    if (p === "/Invoices" && method === "PUT") {
      if (xeroFailNext) {
        const m = xeroFailNext;
        xeroFailNext = null;
        return ok({ ErrorNumber: 10, Type: "ValidationException", Message: "A validation exception occurred", Elements: [{ ValidationErrors: [{ Message: m }] }] }, 400);
      }
      const i = body.Invoices[0];
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const total = i.LineItems.reduce((a: number, l: any) => a + l.LineAmount + (l.TaxAmount ?? 0), 0);
      const made = { ...i, InvoiceID: `xinv-${xeroInvoices.length + 1}`, Total: Math.round(total * 100) / 100 };
      xeroInvoices.push(made);
      return ok({ Invoices: [made] });
    }
    if (p.startsWith("/Invoices/") && method === "POST") return ok({ Invoices: [{ InvoiceID: p.split("/")[2], Status: body.Invoices[0].Status }] });
    if (p === "/Payments" && method === "PUT") return ok({ Payments: [{ PaymentID: `xpay-${calls.length}` }] });
    if (p.startsWith("/Payments/") && method === "POST") return ok({ Payments: [{ PaymentID: p.split("/")[2], Status: "DELETED" }] });
  }

  // ---- QuickBooks
  if (url.host === "sandbox-quickbooks.api.intuit.com") {
    const p = path.replace("/v3/company/realm-9", "");
    if (p === "/companyinfo/realm-9") return ok({ CompanyInfo: { CompanyName: "Studio Inc", Country: "US" } });
    if (p === "/preferences") return ok({ Preferences: { CurrencyPrefs: { HomeCurrency: { value: "USD" }, MultiCurrencyEnabled: false } } });
    if (p === "/query") {
      const q = url.searchParams.get("query") ?? "";
      if (q.startsWith("select * from Invoice")) return ok({ QueryResponse: { Invoice: qbInvoices.filter((i) => q.includes(`'${i.DocNumber}'`)) } });
      if (q.startsWith("select * from Customer")) return ok({ QueryResponse: {} });
      if (q.startsWith("select * from Item where Name")) return ok({ QueryResponse: qbItemMade ? { Item: [{ Id: "it-1", Name: "Rigg services" }] } : {} });
      if (q.startsWith("select * from Item")) return ok({ QueryResponse: { Item: [] } });
      if (q.includes("AccountType = 'Income'")) return ok({ QueryResponse: { Account: [{ Id: "79", Name: "Sales of Product Income" }, { Id: "80", Name: "Services" }] } });
      if (q.startsWith("select * from Account")) return ok({ QueryResponse: { Account: [{ Id: "35", Name: "Checking", AccountType: "Bank" }] } });
      if (q.startsWith("select * from TaxCode")) return ok({ QueryResponse: { TaxCode: [{ Id: "2", Name: "California" }] } });
    }
    if (p === "/customer") return ok({ Customer: { Id: "cust-1" } });
    if (p === "/item") {
      qbItemMade++;
      return ok({ Item: { Id: "it-1" } });
    }
    if (p === "/invoice" && method === "POST") {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const lines = body.Line.reduce((a: number, l: any) => a + l.Amount, 0);
      const made = { ...body, Id: `qinv-${qbInvoices.length + 1}`, SyncToken: "0", TotalAmt: Math.round((lines + (body.TxnTaxDetail?.TotalTax ?? 0)) * 100) / 100 };
      qbInvoices.push(made);
      return ok({ Invoice: made });
    }
    if (p.startsWith("/invoice/")) return ok({ Invoice: { ...qbInvoices.find((i) => i.Id === p.split("/")[2]), CustomerRef: { value: "cust-1" } } });
    if (p === "/payment" && method === "POST") return ok({ Payment: { Id: "qpay-1" } });
  }
  return ok({ Message: `fake: no route ${method} ${url.href}` }, 404);
}) as typeof fetch;

const key = randomBytes(32);
let h: DbHandle;
let app: ReturnType<typeof createApp>;
beforeAll(async () => {
  h = await openDb();
  await seed(h.db);
  app = createApp(h.db, {
    media: false,
    mailer: false,
    appUrl: "https://app.rigg.test",
    accounting: {
      key,
      fetch: fakeFetch,
      xero: { clientId: "xid", clientSecret: "xsecret" },
      quickbooks: { clientId: "qid", clientSecret: "qsecret", sandbox: true },
    },
  });
});
afterAll(() => h.close());
beforeEach(() => {
  calls.length = 0;
  // Every new team numbers from INV-0001; each test is its own organisation.
  xeroInvoices = [];
  qbInvoices = [];
});

const req = (method: string, path: string, token: string, body?: unknown) =>
  app.request(`https://api.rigg.test${path}`, {
    method,
    headers: { Authorization: `Bearer ${token}`, ...(body === undefined ? {} : { "Content-Type": "application/json" }) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
const json = async (method: string, path: string, token: string, body?: unknown) => (await req(method, path, token, body)).json();
async function signUp(email: string, extra: Record<string, string> = {}) {
  const res = await app.request("/auth/signup", {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-forwarded-for": email },
    body: JSON.stringify({ email, password: "plum kettle orbit 42", name: email.split("@")[0], client: "app", teamName: email, ...extra }),
  });
  return ((await res.json()) as { token: string }).token;
}
const find = (host: string, method: string, path: string) => calls.filter((c) => c.url.host === host && c.method === method && c.url.pathname.endsWith(path) || (path.endsWith("/") && c.url.pathname.includes(path)));

async function connect(token: string, provider: "xero" | "quickbooks", extra = "") {
  const { url } = await json("POST", `/team/accounting/${provider}/connect`, token);
  const state = new URL(url).searchParams.get("state")!;
  const res = await req("GET", `/accounting/${provider}/callback?code=abc&state=${encodeURIComponent(state)}${extra}`, token);
  return { url: new URL(url), res };
}

async function sentInvoice(token: string, input: Record<string, unknown>) {
  const p = await json("POST", "/projects", token, { name: "Hotel", client: "Acme Ltd" });
  const inv = await json("POST", `/projects/${p.id}/invoices`, token, input);
  return json("POST", `/invoices/${inv.id}/send`, token, {});
}

describe("accounting connections", () => {
  it("connects Xero and pushes a sent invoice, its payments and a void", async () => {
    const me = await signUp("xero-owner@studio.test");
    const before = await json("GET", "/team/accounting", me);
    expect(before.providers.map((p: { id: string; available: boolean; connection: unknown }) => [p.id, p.available, p.connection])).toEqual([
      ["quickbooks", true, null],
      ["xero", true, null],
    ]);

    const { url, res } = await connect(me, "xero");
    expect(url.host).toBe("login.xero.com");
    expect(url.searchParams.get("scope")).toContain("accounting.invoices");
    expect(url.searchParams.get("redirect_uri")).toBe("https://api.rigg.test/accounting/xero/callback");
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe("https://app.rigg.test/team?tab=accounting&accounting=xero");

    const view = await json("GET", "/team/accounting", me);
    const x = view.providers.find((p: { id: string }) => p.id === "xero").connection;
    // Sales account, untaxed rate and bank account filled in from the organisation.
    expect(x).toMatchObject({ tenantName: "Studio Ltd", homeCurrency: "GBP", broken: false, settings: { autoPush: true, accountCode: "200", noTaxCode: "NONE", paymentAccount: "090" } });

    // Tokens are stored sealed, never in the clear.
    const [row] = await listAccountingConnections(h.db, (await json("GET", "/auth/me", me)).team.id);
    expect(row!.accessToken).not.toContain("xat-");
    expect(openToken(key, row!.accessToken)).toMatch(/^xat-/);

    // Send: the client is made and the invoice goes over with its 20% VAT on each line.
    const sent = await sentInvoice(me, {
      currency: "GBP",
      lines: [
        { id: "a", description: "Display", quantity: 2, unitAmount: 150_000 },
        { id: "b", description: "Install", quantity: 1, unitAmount: 33_333 },
      ],
      taxes: [{ name: "VAT", percent: 20 }],
      billTo: { name: "Acme Ltd", email: "ap@acme.test", address: "1 High St\nLondon", taxNumber: "GB123" },
    });
    await app.accounting.idle();
    const put = find("api.xero.com", "PUT", "/Invoices")[0]!;
    const sentInv = put.body.Invoices[0];
    expect(sentInv).toMatchObject({ Type: "ACCREC", InvoiceNumber: sent.number, CurrencyCode: "GBP", Status: "AUTHORISED", Contact: { ContactID: "contact-1" }, LineAmountTypes: "Exclusive" });
    expect(sentInv.LineItems).toEqual([
      { Description: "Display", Quantity: 2, UnitAmount: 1500, LineAmount: 3000, AccountCode: "200", TaxType: "OUTPUT2", TaxAmount: 600 },
      { Description: "Install", Quantity: 1, UnitAmount: 333.33, LineAmount: 333.33, AccountCode: "200", TaxType: "OUTPUT2", TaxAmount: 66.67 },
    ]);
    expect(find("api.xero.com", "POST", "/Contacts")[0]!.body.Contacts[0]).toMatchObject({ Name: "Acme Ltd", EmailAddress: "ap@acme.test", TaxNumber: "GB123" });

    const got = await json("GET", `/invoices/${sent.id}`, me);
    expect(got.accounting).toEqual([
      expect.objectContaining({ provider: "xero", state: "synced", remoteNumber: sent.number, url: "https://go.xero.com/AccountsReceivable/View.aspx?InvoiceID=xinv-1", totalDiffers: false, error: null }),
    ]);
    const list = await json("GET", "/invoices", me);
    expect(list.invoices[0].accounting[0]).toMatchObject({ provider: "xero", state: "synced" });

    // A payment follows; removing it removes it there.
    calls.length = 0;
    const paid = await json("POST", `/invoices/${sent.id}/payments`, me, { amount: 100_000, date: "2026-12-22", method: "bank", reference: "BACS 1" });
    await app.accounting.idle();
    const pay = find("api.xero.com", "PUT", "/Payments")[0]!;
    expect(pay.body.Payments[0]).toEqual({ Invoice: { InvoiceID: "xinv-1" }, Account: { Code: "090" }, Date: "2026-12-22", Amount: 1000, Reference: "BACS 1" });
    expect(find("api.xero.com", "PUT", "/Invoices")).toHaveLength(0);

    calls.length = 0;
    await req("DELETE", `/invoices/${sent.id}/payments/${paid.payments[0].id}`, me);
    await app.accounting.idle();
    expect(find("api.xero.com", "POST", "/Payments/")[0]?.body).toMatchObject({ Payments: [{ Status: "DELETED" }] });

    calls.length = 0;
    await json("POST", `/invoices/${sent.id}/void`, me);
    await app.accounting.idle();
    expect(find("api.xero.com", "POST", "/Invoices/xinv-1")[0]?.body).toEqual({ Invoices: [{ InvoiceID: "xinv-1", Status: "VOIDED" }] });
    expect((await json("GET", `/invoices/${sent.id}`, me)).accounting[0]).toMatchObject({ voided: true, state: "synced" });
  });

  it("links an invoice already in Xero (from a CSV import) instead of making a second", async () => {
    const me = await signUp("xero-linked@studio.test");
    await connect(me, "xero");
    xeroInvoices.push({ InvoiceID: "imported-1", InvoiceNumber: "INV-0001", Total: 120 });
    const sent = await sentInvoice(me, { currency: "GBP", lines: [{ id: "a", description: "Thing", quantity: 1, unitAmount: 10_000 }], taxes: [{ name: "VAT", percent: 20 }] });
    expect(sent.number).toBe("INV-0001");
    await app.accounting.idle();
    expect(find("api.xero.com", "PUT", "/Invoices")).toHaveLength(0);
    expect((await json("GET", `/invoices/${sent.id}`, me)).accounting[0]).toMatchObject({ state: "synced", url: expect.stringContaining("imported-1") });
    xeroInvoices = [];
  });

  it("shows a failed push with Xero's reason, and pushes again on request", async () => {
    const me = await signUp("xero-fail@studio.test");
    await connect(me, "xero");
    xeroFailNext = "Account code '200' is not a valid code for this document.";
    const sent = await sentInvoice(me, { currency: "GBP", lines: [{ id: "a", description: "Thing", quantity: 1, unitAmount: 10_000 }], taxes: [] });
    await app.accounting.idle();
    const failed = (await json("GET", `/invoices/${sent.id}`, me)).accounting[0];
    expect(failed).toMatchObject({ state: "failed", error: "Xero: Account code '200' is not a valid code for this document.", url: null });

    const retry = await json("POST", `/invoices/${sent.id}/accounting/xero`, me);
    expect(retry.accounting[0]).toMatchObject({ state: "synced", error: null });
    // Untaxed: the "No VAT" rate, no tax amounts.
    expect(find("api.xero.com", "PUT", "/Invoices").at(-1)!.body.Invoices[0].LineItems[0]).toEqual({ Description: "Thing", Quantity: 1, UnitAmount: 100, LineAmount: 100, AccountCode: "200", TaxType: "NONE" });
  });

  it("refreshes an expired token, and marks the link broken when Xero refuses", async () => {
    const me = await signUp("xero-refresh@studio.test");
    await connect(me, "xero");
    const team = (await json("GET", "/auth/me", me)).team?.id;
    const expire = async () => {
      const c = (await getAccountingConnection(h.db, team, "xero"))!;
      await updateAccountingTokens(h.db, c.id, { accessToken: c.accessToken, refreshToken: c.refreshToken, accessExpiresAt: new Date(0) });
    };
    await expire();
    const r1 = await sentInvoice(me, { currency: "GBP", lines: [{ id: "a", description: "x", quantity: 1, unitAmount: 100 }], taxes: [] });
    await app.accounting.idle();
    expect(calls.some((c) => c.url.host === "identity.xero.com" && c.body.grant_type === "refresh_token")).toBe(true);
    expect((await json("GET", `/invoices/${r1.id}`, me)).accounting[0].state).toBe("synced");

    await expire();
    refreshRefused = true;
    const r2 = await sentInvoice(me, { currency: "GBP", lines: [{ id: "a", description: "x", quantity: 1, unitAmount: 100 }], taxes: [] });
    await app.accounting.idle();
    refreshRefused = false;
    expect((await json("GET", `/invoices/${r2.id}`, me)).accounting[0]).toMatchObject({ state: "failed", error: "Xero disconnected Rigg. Reconnect it on the Team page." });
    const x = (await json("GET", "/team/accounting", me)).providers.find((p: { id: string }) => p.id === "xero").connection;
    expect(x.broken).toBe(true);

    // Reconnecting mends it, keeps the settings, and Push all sends what's missing.
    await connect(me, "xero");
    expect((await json("GET", "/team/accounting", me)).providers[1].connection).toMatchObject({ broken: false, settings: { accountCode: "200" } });
    expect(await json("POST", "/team/accounting/xero/push-all", me)).toEqual({ queued: 1 });
    await app.accounting.idle();
    expect((await json("GET", `/invoices/${r2.id}`, me)).accounting[0].state).toBe("synced");
  });

  it("pushes to QuickBooks with US sales tax, making the item once", async () => {
    const me = await signUp("qb-owner@studio.test");
    const { url, res } = await connect(me, "quickbooks", "&realmId=realm-9");
    expect(url.host).toBe("appcenter.intuit.com");
    expect(url.searchParams.get("scope")).toBe("com.intuit.quickbooks.accounting");
    expect(res.headers.get("location")).toContain("accounting=quickbooks");
    const q = (await json("GET", "/team/accounting", me)).providers[0].connection;
    expect(q).toMatchObject({ tenantName: "Studio Inc", country: "US", homeCurrency: "USD", sandbox: true });

    const sent = await sentInvoice(me, {
      currency: "USD",
      lines: [{ id: "a", description: "Speakers", quantity: 4, unitAmount: 25_000 }],
      taxes: [{ name: "Sales tax", percent: 7.25 }],
      billTo: { name: "Acme: West", email: "ap@acme.test", address: "", taxNumber: "" },
    });
    await app.accounting.idle();
    const made = find("sandbox-quickbooks.api.intuit.com", "POST", "/invoice")[0]!;
    expect(made.url.searchParams.get("minorversion")).toBe("75");
    expect(made.body).toMatchObject({
      DocNumber: sent.number,
      CustomerRef: { value: "cust-1" },
      Line: [{ DetailType: "SalesItemLineDetail", Amount: 1000, Description: "Speakers", SalesItemLineDetail: { ItemRef: { value: "it-1" }, Qty: 4, UnitPrice: 250, TaxCodeRef: { value: "TAX" } } }],
      TxnTaxDetail: { TotalTax: 72.5 },
    });
    expect(made.body.CurrencyRef).toBeUndefined();
    // ':' isn't allowed in QuickBooks names.
    expect(find("sandbox-quickbooks.api.intuit.com", "POST", "/customer")[0]!.body.DisplayName).toBe("Acme - West");
    expect(qbItemMade).toBe(1);
    expect((await json("GET", `/invoices/${sent.id}`, me)).accounting[0]).toMatchObject({ provider: "quickbooks", state: "synced", url: "https://app.sandbox.qbo.intuit.com/app/invoice?txnId=qinv-1", totalDiffers: false });

    // Another currency than the company's: a clear reason, nothing made.
    calls.length = 0;
    const eur = await sentInvoice(me, { currency: "EUR", lines: [{ id: "a", description: "x", quantity: 1, unitAmount: 100 }], taxes: [] });
    await app.accounting.idle();
    expect(find("sandbox-quickbooks.api.intuit.com", "POST", "/invoice")).toHaveLength(0);
    expect((await json("GET", `/invoices/${eur.id}`, me)).accounting[0].error).toMatch(/in EUR but the QuickBooks company works in USD/);

    // Settings: a member can't change them, an owner can, and can disconnect.
    expect((await req("PATCH", "/team/accounting/quickbooks", me, { autoPush: false, taxCode: "2" })).status).toBe(200);
    expect((await json("GET", "/team/accounting", me)).providers[0].connection.settings).toMatchObject({ autoPush: false, taxCode: "2" });
    expect((await req("DELETE", "/team/accounting/quickbooks", me)).status).toBe(204);
    expect(calls.some((c) => c.url.pathname.endsWith("/tokens/revoke"))).toBe(true);
    expect((await json("GET", "/team/accounting", me)).providers[0].connection).toBeNull();
  });

  it("only lets owners and admins connect, and only from the account that started", async () => {
    const owner = await signUp("acc-guard-owner@studio.test", { teamName: "Guard" });
    const { code } = await json("POST", "/team/invites", owner, { role: "member" });
    const member = await signUp("acc-guard-member@studio.test", { inviteCode: code });
    expect((await req("POST", "/team/accounting/xero/connect", member)).status).toBe(403);

    const { url } = await json("POST", "/team/accounting/xero/connect", owner);
    const state = new URL(url).searchParams.get("state")!;
    expect(readState(key, state)).toMatchObject({ p: "xero" });
    expect(readState(key, state.replace(/.$/, (c) => (c === "A" ? "B" : "A")))).toBeNull();
    const res = await req("GET", `/accounting/xero/callback?code=abc&state=${encodeURIComponent(state)}`, member);
    expect(res.headers.get("location")).toContain("accounting_error=");
    expect((await json("GET", "/team/accounting", owner)).providers[1].connection).toBeNull();
  });
});

describe("helpers", () => {
  it("splits tax over lines so it adds up exactly", () => {
    const shares = lineTaxShares({ lines: [{ id: "a", description: "", quantity: 1, unitAmount: 1 }, { id: "b", description: "", quantity: 3, unitAmount: 3333 }], taxes: [{ name: "T", percent: 20, amount: 2000 }], subtotal: 10_000 });
    expect(shares.reduce((a, b) => a + b, 0)).toBe(2000);
  });
  it("seals tokens so they can't be read or changed without the key", () => {
    const s = sealToken(key, "secret-token");
    expect(openToken(key, s)).toBe("secret-token");
    expect(() => openToken(randomBytes(32), s)).toThrow();
  });
});
