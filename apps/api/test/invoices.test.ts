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

  it("fills a manual draft's lines from a standalone BOM or a flowmap", async () => {
    const me = await signUp("inv-fill@studio.test");
    const other = await signUp("inv-fill-other@studio.test");
    const p = await json("POST", "/projects", me, { name: "Fill HQ", client: "Fill GmbH" });
    const usd = (amount: number) => ({ amount, currency: "USD" });
    const sheet = await json("POST", `/projects/${p.id}/bom-sheets`, me, {
      name: "Boardroom kit",
      doc: {
        sections: [
          { id: "s1", name: "Boardroom", items: [
            { id: "a", name: "Display", brand: "Sony", model: "FW-85", quantity: 2, unitPrice: usd(250_000), unitCost: usd(180_000) },
            { id: "b", name: "Cable", quantity: 12.5, priceUnit: "meter", unitPrice: usd(333) },
            { id: "c", name: "Freebie", quantity: 1, unitPrice: usd(0) },
          ] },
          { id: "s2", name: "Install", items: [{ id: "d", name: "Labour", quantity: 4, unitPrice: usd(9_000) }] },
        ],
      },
    });
    const sources = await json("GET", `/projects/${p.id}/invoice-sources`, me);
    expect(sources.sheets).toEqual([{ id: sheet.id, name: "Boardroom kit", lineCount: expect.any(Number), total: { amount: 500_000 + Math.round(12.5 * 333) + 36_000, currency: "USD" } }]);

    const draft = await json("POST", `/projects/${p.id}/invoices`, me, {});
    const filled = await json("POST", `/invoices/${draft.id}/fill`, me, { kind: "sheet", id: sheet.id, detail: "lines" });
    expect(filled.skipped).toBe(1);
    expect(filled.lines).toHaveLength(3);
    expect(filled.lines[0]).toMatchObject({ description: "Display (Sony FW-85) · Boardroom", quantity: 2, unitAmount: 250_000 });
    // Never the team's cost.
    expect(JSON.stringify(filled.lines)).not.toContain("180000");
    expect(filled.subtotal).toBe(500_000 + Math.round(12.5 * 333) + 36_000);
    expect(filled.reference).toBe("Boardroom kit");

    const byArea = await json("POST", `/invoices/${draft.id}/fill`, me, { kind: "sheet", id: sheet.id, detail: "areas" });
    expect(byArea.lines.map((l: { description: string }) => l.description)).toEqual(["Boardroom kit · Boardroom", "Boardroom kit · Install"]);
    const one = await json("POST", `/invoices/${draft.id}/fill`, me, { kind: "sheet", id: sheet.id, detail: "total" });
    expect(one.lines).toHaveLength(1);
    expect(one.subtotal).toBe(filled.subtotal);

    // "For" follows the source when a fill wrote it, but a typed one is kept.
    const sheet2 = await json("POST", `/projects/${p.id}/bom-sheets`, me, { name: "Lobby kit", doc: { sections: [{ id: "s1", name: "", items: [{ id: "a", name: "Screen", unitPrice: usd(1_000) }] }] } });
    expect((await json("POST", `/invoices/${draft.id}/fill`, me, { kind: "sheet", id: sheet2.id })).reference).toBe("Lobby kit");
    await json("PATCH", `/invoices/${draft.id}`, me, { reference: "Phase 1" });
    expect((await json("POST", `/invoices/${draft.id}/fill`, me, { kind: "sheet", id: sheet.id })).reference).toBe("Phase 1");

    // A flowmap with nothing priced says so; other teams can't fill from it or see the sources.
    const room = await json("POST", `/projects/${p.id}/rooms`, me, { name: "Boardroom" });
    const opt = await json("POST", `/rooms/${room.id}/options`, me, { name: "Option A" });
    expect((await json("GET", `/projects/${p.id}/invoice-sources`, me)).flowmaps).toMatchObject([{ id: opt.id, name: "Option A", room: "Boardroom", bomName: null }]);
    expect((await req("POST", `/invoices/${draft.id}/fill`, me, { kind: "flowmap", id: opt.id })).status).toBe(409);
    expect((await req("POST", `/invoices/${draft.id}/fill`, me, { kind: "sheet", id: "nope" })).status).toBe(404);
    expect((await req("GET", `/projects/${p.id}/invoice-sources`, other)).status).toBeGreaterThanOrEqual(403);
    expect((await req("POST", `/invoices/${draft.id}/fill`, other, { kind: "sheet", id: sheet.id })).status).toBeGreaterThanOrEqual(403);

    // Sent invoices are locked.
    await json("POST", `/invoices/${draft.id}/send`, me, { email: false });
    expect((await req("POST", `/invoices/${draft.id}/fill`, me, { kind: "sheet", id: sheet.id })).status).toBe(409);
  });
});
