import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { openDb, seed, type DbHandle } from "@signal/db";
import { createApp } from "../src/app";
import type { AcceptedForBilling } from "../src/invoices";

let h: DbHandle;
let app: ReturnType<typeof createApp>;
const mails: { to: string; subject: string; text: string }[] = [];
const accepted = new Map<string, AcceptedForBilling[]>();
beforeAll(async () => {
  h = await openDb();
  await seed(h.db);
  app = createApp(h.db, {
    media: false,
    mailer: async (m) => void mails.push(m),
    appUrl: "https://app.rigg.test",
    acceptances: async (id) => accepted.get(id) ?? [],
  });
});
afterAll(() => h.close());

const req = (method: string, path: string, token: string, body?: unknown) =>
  app.request(path, {
    method,
    headers: { Authorization: `Bearer ${token}`, ...(body === undefined ? {} : { "Content-Type": "application/json" }) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
const json = async (method: string, path: string, token: string, body?: unknown) => (await req(method, path, token, body)).json();
async function signUp(email: string) {
  const res = await app.request("/auth/signup", {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-forwarded-for": email },
    body: JSON.stringify({ email, password: "plum kettle orbit 42", name: email.split("@")[0], client: "app", teamName: email }),
  });
  return ((await res.json()) as { token: string }).token;
}

describe("invoices", () => {
  it("bills an accepted proposal in stages that add up to the accepted total", async () => {
    const me = await signUp("inv-stages@studio.test");
    const p = await json("POST", "/projects", me, { name: "Frankfurt HQ", client: "Acme GmbH" });
    const prop = await json("POST", `/projects/${p.id}/proposals`, me, {});

    // Not accepted yet: nothing to bill.
    const before = await json("GET", `/proposals/${prop.id}/billing`, me);
    expect(before.accepted).toBeNull();
    expect((await req("POST", `/proposals/${prop.id}/billing/deposit/invoice`, me)).status).toBe(409);

    accepted.set(prop.id, [
      { id: "pac_1", at: "2026-12-20T10:00:00Z", name: "Anna", email: "anna@acme.test", index: 0, currency: "EUR", subtotal: 1_000_001, taxes: [{ name: "VAT", percent: 19, amount: 190_000 }], total: 1_190_001 },
      {
        id: "pac_2", at: "2026-12-21T10:00:00Z", name: "Anna", email: "anna@acme.test", index: 1, currency: "EUR", subtotal: 1_100_001, taxes: [{ name: "VAT", percent: 19, amount: 209_000 }], total: 1_309_001,
        delta: { subtotal: 100_000, taxes: [{ name: "VAT", percent: 19, amount: 19_000 }], total: 119_000 },
      },
    ]);
    const view = await json("GET", `/proposals/${prop.id}/billing`, me);
    expect(view.splits.map((s: { subtotal: number }) => s.subtotal)).toEqual([500_001, 400_000, 100_000]);
    expect(view.changeOrders).toHaveLength(1);

    const made: { id: string; total: number }[] = [];
    for (const stage of ["deposit", "progress", "final"]) {
      const r = await req("POST", `/proposals/${prop.id}/billing/${stage}/invoice`, me);
      expect(r.status).toBe(201);
      made.push(await r.json());
    }
    expect(made.reduce((a, i) => a + i.total, 0)).toBe(1_190_001);
    expect(made[0]).toMatchObject({ kind: "stage", state: "draft", number: null, currency: "EUR", billTo: { name: "Acme GmbH", email: "anna@acme.test" } });
    expect((await req("POST", `/proposals/${prop.id}/billing/deposit/invoice`, me)).status).toBe(409);

    // The change order is billed on its own.
    const co = await json("POST", `/projects/${p.id}/invoices`, me, { proposalId: prop.id, acceptanceId: "pac_2" });
    expect(co).toMatchObject({ kind: "change_order", subtotal: 100_000, total: 119_000 });

    // Send: numbered, emailed, client link works; drafts and payments behave.
    const sent = await json("POST", `/invoices/${made[0]!.id}/send`, me, { email: true, message: "Thanks!" });
    expect(sent).toMatchObject({ state: "sent", number: "INV-0001", emailed: true });
    expect(mails.at(-1)).toMatchObject({ to: "anna@acme.test", subject: "Invoice INV-0001 from inv-stages@studio.test" });
    expect(sent.url).toMatch(/^https:\/\/app\.rigg\.test\/i\//);
    const pub = await (await app.request(`/i/${sent.token}`)).json();
    expect(pub).toMatchObject({ number: "INV-0001", total: made[0]!.total, print: { company: { name: "inv-stages@studio.test" } } });
    expect(pub.token).toBeUndefined();
    expect((await app.request(`/i/not-a-real-token-at-all-xx`)).status).toBe(404);

    const paid = await json("POST", `/invoices/${made[0]!.id}/payments`, me, { amount: 100_000, date: "2026-12-22", method: "bank" });
    expect(paid.status).toBe("part_paid");
    expect((await req("PATCH", `/invoices/${made[0]!.id}`, me, { notes: "x" })).status).toBe(409);
    expect((await req("DELETE", `/invoices/${made[0]!.id}`, me)).status).toBe(409);
    expect((await req("DELETE", `/invoices/${made[1]!.id}`, me)).status).toBe(204);

    // Exports only sent invoices, in the asked-for format.
    const x = await req("GET", "/invoice-export?format=xero", me);
    expect(x.headers.get("content-type")).toContain("text/csv");
    const csv = await x.text();
    expect(csv).toContain("INV-0001");
    expect(csv.trim().split("\r\n")).toHaveLength(2);
    const list = await json("GET", "/invoices", me);
    expect(list.invoices.find((i: { id: string }) => i.id === made[0]!.id).exportedAt).toBeTruthy();
  });

  it("makes manual invoices with the project's currency and taxes, and keeps other teams out", async () => {
    const me = await signUp("inv-manual@studio.test");
    const other = await signUp("inv-other@elsewhere.test");
    await json("PATCH", "/team/settings", me, { currency: "GBP", taxRates: [{ id: "vat", name: "VAT", percent: 20, default: true }] });
    const p = await json("POST", "/projects", me, { name: "Service visit", client: "Bob Ltd" });
    const inv = await json("POST", `/projects/${p.id}/invoices`, me, { lines: [{ id: "l1", description: "Call-out", quantity: 2, unitAmount: 7_500 }] });
    expect(inv).toMatchObject({ currency: "GBP", subtotal: 15_000, total: 18_000, billTo: { name: "Bob Ltd" } });
    expect((await req("GET", `/invoices/${inv.id}`, other)).status).toBe(404);
    expect((await json("GET", "/invoices", other)).invoices).toEqual([]);

    const s = await json("PATCH", "/team/invoicing", me, { invoicing: { numberPattern: "BL-{YYYY}-###", terms: "net7", paymentInstructions: "Sort 00-00-00" }, company: { legalName: "Me Ltd", taxNumber: "GB1" }, nextNumber: 42 });
    expect(s.nextPreview).toMatch(/^BL-\d{4}-042$/);
    expect((await req("PATCH", "/team/invoicing", me, { invoicing: { numberPattern: "nope" } })).status).toBe(400);
    const sent = await json("POST", `/invoices/${inv.id}/send`, me, {});
    expect(sent.number).toMatch(/^BL-\d{4}-042$/);
    const full = await json("GET", `/invoices/${inv.id}`, me);
    expect(full.print).toMatchObject({ company: { details: { legalName: "Me Ltd", taxNumber: "GB1" } }, paymentInstructions: "Sort 00-00-00" });
    expect((await json("POST", `/invoices/${inv.id}/void`, me)).status).toBe("void");
  });
});
