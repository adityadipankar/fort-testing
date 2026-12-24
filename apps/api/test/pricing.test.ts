import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { openDb, seed, type DbHandle } from "@signal/db";
import { createApp } from "../src/app";

let h: DbHandle;
let app: ReturnType<typeof createApp>;
beforeAll(async () => {
  h = await openDb();
  await seed(h.db);
  app = createApp(h.db, { media: false, mailer: false });
});
afterAll(() => h.close());

const req = (method: string, path: string, token: string, body?: unknown) =>
  app.request(path, {
    method,
    headers: { Authorization: `Bearer ${token}`, ...(body === undefined ? {} : { "Content-Type": "application/json" }) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
const json = async (method: string, path: string, token: string, body?: unknown) => (await req(method, path, token, body)).json();

async function signUp(email: string, extra: Record<string, unknown> = {}) {
  const res = await app.request("/auth/signup", {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-forwarded-for": email },
    body: JSON.stringify({ email, password: "plum kettle orbit 42", name: email.split("@")[0], client: "app", ...extra }),
  });
  return ((await res.json()) as { token: string }).token;
}

describe("currency and tax", () => {
  it("team sets currency, rates and taxes; projects pick theirs; flowmaps and BOMs carry them", async () => {
    const owner = await signUp("pricing-owner@studio.test", { teamName: "Pricing Co" });
    const { code } = await json("POST", "/team/invites", owner, { role: "member" });
    const member = await signUp("pricing-member@studio.test", { inviteCode: code });
    const p = await json("POST", "/projects", owner, { name: "Hotel" });
    const room = await json("POST", `/projects/${p.id}/rooms`, owner, { name: "Ballroom" });
    const opt = await json("POST", `/rooms/${room.id}/options`, owner, { name: "Option A" });

    // Nothing set: USD, no tax.
    expect((await json("GET", `/options/${opt.id}`, owner)).pricing).toEqual({ currency: "USD", base: "USD", rates: { USD: 1 }, taxes: [] });

    const settings = {
      currency: "inr",
      exchangeRates: { USD: 83.5, EUR: 90 },
      taxRates: [
        { id: "cgst", name: "CGST", percent: 9, default: true },
        { id: "sgst", name: "SGST", percent: 9, default: true },
        { id: "igst", name: "IGST", percent: 18 },
      ],
    };
    expect((await req("PATCH", "/team/settings", member, settings)).status).toBe(403);
    expect((await req("PATCH", "/team/settings", owner, { currency: "dollars" })).status).toBe(400);
    expect((await req("PATCH", "/team/settings", owner, { taxRates: [settings.taxRates[0], settings.taxRates[0]] })).status).toBe(400);
    expect((await req("PATCH", "/team/settings", owner, { exchangeRates: { USD: -1 } })).status).toBe(400);
    const saved = await json("PATCH", "/team/settings", owner, settings);
    expect(saved.currency).toBe("INR");

    const flow = await json("GET", `/options/${opt.id}`, member);
    expect(flow.pricing.currency).toBe("INR");
    expect(flow.pricing.taxes.map((t: { id: string }) => t.id)).toEqual(["cgst", "sgst"]);

    // The project picks USD and IGST; an unknown tax id is dropped.
    const picked = await json("PUT", `/projects/${p.id}/pricing`, member, { currency: "USD", taxIds: ["igst", "nope"] });
    expect(picked).toMatchObject({ currency: "USD", base: "INR", taxes: [{ id: "igst", percent: 18 }] });
    const info = await json("GET", `/projects/${p.id}/pricing`, member);
    expect(info.project).toEqual({ currency: "USD", taxIds: ["igst"] });
    expect(info.team.taxRates).toHaveLength(3);
    expect((await json("GET", `/projects/${p.id}`, owner)).resolvedPricing.currency).toBe("USD");

    // The CSV BOM is in USD with IGST.
    const csv = await (await req("GET", `/options/${opt.id}/bom?format=csv`, owner)).text();
    expect(csv).toContain("Grand total");

    // Back to following the team.
    expect((await json("PUT", `/projects/${p.id}/pricing`, owner, {})).currency).toBe("INR");
    expect(await json("PATCH", "/team/settings", owner, { currency: null, exchangeRates: null, taxRates: null })).toEqual({});
  });

  it("keeps the team's age for old prices, set by admins", async () => {
    const owner = await signUp("stale-owner@studio.test", { teamName: "Stale Co" });
    const { code } = await json("POST", "/team/invites", owner, { role: "member" });
    const member = await signUp("stale-member@studio.test", { inviteCode: code });
    const p = await json("POST", "/projects", owner, { name: "Hotel" });
    const room = await json("POST", `/projects/${p.id}/rooms`, owner, { name: "Ballroom" });
    const opt = await json("POST", `/rooms/${room.id}/options`, owner, { name: "Option A" });
    expect((await req("PATCH", "/team/settings", member, { priceStaleDays: 90 })).status).toBe(403);
    for (const bad of [0, 1.5, 3651]) expect((await req("PATCH", "/team/settings", owner, { priceStaleDays: bad })).status).toBe(400);
    expect(await json("PATCH", "/team/settings", owner, { priceStaleDays: 90 })).toEqual({ priceStaleDays: 90 });
    expect((await json("GET", `/options/${opt.id}`, member)).pricing.priceStaleDays).toBe(90);
    // Device types: a team's switches reach every flowmap, and only an admin changes them.
    const deviceTypes = { display: { specs: { size: { on: "tier" } } } };
    expect((await req("PATCH", "/team/settings", member, { deviceTypes })).status).toBe(403);
    expect((await req("PATCH", "/team/settings", owner, { deviceTypes: { display: { specs: { size: { on: "client" } } } } })).status).toBe(400);
    expect(await json("PATCH", "/team/settings", owner, { deviceTypes })).toMatchObject({ deviceTypes });
    expect((await json("GET", `/options/${opt.id}`, member)).pricing.deviceTypes).toEqual(deviceTypes);
    await json("PATCH", "/team/settings", owner, { deviceTypes: null });
    expect(await json("PATCH", "/team/settings", owner, { priceStaleDays: null })).toEqual({});
  });
});
