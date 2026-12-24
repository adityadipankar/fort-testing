import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { BASE_TIER, budgetOpen, choiceTotals, keepStandard, setAlternative, setAlternativeExtras, undecided, type ChoiceOffer, type RoomDesign } from "@signal/core";
import { demoSignIn, openDb, seed, type DbHandle } from "@signal/db";
import { createApp } from "../src/app";

let h: DbHandle;
let app: ReturnType<typeof createApp>;
let token: string;
const OPTION = "opt_cr402_a_demo";
let original: RoomDesign | undefined;
beforeAll(async () => {
  h = await openDb();
  await seed(h.db);
  app = createApp(h.db, { media: false, mailer: false, appUrl: "https://app.test" });
  token = (await demoSignIn(h.db)).token;
});
afterAll(() => h.close());

const req = async (method: string, path: string, body?: unknown, t: string | null = token) => {
  const res = await app.request(path, { method, headers: { ...(t ? { Authorization: `Bearer ${t}` } : {}), "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: res.status, body: await res.json() };
};
const ok = async (...a: Parameters<typeof req>) => {
  const r = await req(...a);
  expect(r.status, JSON.stringify(r.body)).toBeLessThan(300);
  return r.body;
};
const design = async () => (await ok("GET", `/options/${OPTION}`)) as { version: number; design: RoomDesign };
const save = async (f: (d: RoomDesign) => RoomDesign) => {
  const o = await design();
  return ok("PUT", `/options/${OPTION}/design`, { baseVersion: o.version, design: f(o.design) });
};
/** The devices left in these tiers stay as on the drawing. */
const rest = (d: RoomDesign, ...tiers: string[]) => tiers.reduce((x, t) => keepStandard(x, t, ...undecided(x, t).map((n) => n.productId)), d);
const usd = (n: number) => ({ amount: n * 100, currency: "USD" });

/** A proposal of the demo flowmap, with a cheaper and a dearer display and a dearer camera. */
async function proposal() {
  // From the drawing as seeded, whatever an earlier test approved.
  original ??= (await design()).design;
  await save(() => {
    const d = original!;
    const alt = (x: RoomDesign, id: string, tier: string, model: string, price: number) => setAlternative(x, id, tier, { ...x.products[id]!, id: `pd_${model}`, brand: "Acme", model, unitPrice: usd(price), unitCost: usd(price / 2) });
    let n = alt({ ...d, tiers: {} }, "prd_nec_p501", "essential", "Small", 900);
    n = alt(n, "prd_nec_p501", "premium", "Big", 3400);
    n = setAlternativeExtras(n, "prd_nec_p501", "premium", [{ id: "x1", name: "Wall mount", quantity: 1, unitPrice: usd(180) } as never]);
    return rest(alt(n, "prd_aver_cam310", "premium", "Cam", 3950), "essential", "premium");
  });
  const p = await ok("POST", "/projects/prj_frankfurt_hq_demo/proposals", {});
  const doc = { ...p.doc, blocks: [{ id: "b1", kind: "flowmap", optionId: OPTION }, { id: "b2", kind: "investment" }], discount: { kind: "percent", value: 10 } };
  await ok("PATCH", `/proposals/${p.id}`, { doc });
  return p.id as string;
}
const client = { name: "Dana Client", email: "dana@client.test" };
const itemFor = (offer: ChoiceOffer, product: string) => offer.rooms[0]!.items.find((i) => i.options.some((o) => o.products[0]!.product.includes(product)))!.id;

describe("the client's choice of budget tiers", () => {
  it("goes from the link to the flowmap only once the team approves", async () => {
    const id = await proposal();
    const made = await ok("POST", `/proposals/${id}/choice`);
    expect(made.link.outdated).toBe(false);
    const path = new URL(made.link.url).pathname;
    // The proposal the client reads carries the link.
    const link = await ok("POST", `/proposals/${id}/client-link`);
    expect((await ok("GET", new URL(link.link.url).pathname, undefined, null)).html).toContain(made.link.url);

    const page = await ok("GET", path, undefined, null);
    const offer = page.offer as ChoiceOffer;
    expect(offer.tiers.map((t) => t.id)).toEqual(["essential", BASE_TIER, "premium"]);
    // Differences only: no unit prices or costs.
    expect(JSON.stringify(page)).not.toMatch(/unitPrice|unitCost|cost|margin/i);
    const display = itemFor(offer, "Acme Big");
    const picks = { [display]: "premium" };

    expect((await req("POST", path, { revision: page.revision, picks: { [display]: "gold" }, ...client }, null)).status).toBe(400);
    expect((await req("POST", path, { revision: page.revision + 1, picks, ...client }, null)).status).toBe(409);
    const before = await design();
    const sent = await ok("POST", path, { revision: page.revision, picks, ...client, note: "For the boardroom" }, null);
    expect(sent.last).toMatchObject({ name: "Dana Client", state: "pending", current: true, total: choiceTotals(offer, picks).total });
    expect((await design()).version).toBe(before.version);

    const status = await ok("GET", `/proposals/${id}/choice`);
    // Approving it gives the total they saw.
    expect(status.review.total).toEqual(sent.last.total);
    expect(status.review).toMatchObject({ missing: [], locked: [], uncosted: expect.any(Number) });
    expect(status.answers[0]).toMatchObject({ note: "For the boardroom", changes: [{ tier: "Premium", to: expect.stringContaining("Acme Big") }] });

    const done = await ok("POST", `/proposals/${id}/choice/${status.answers[0].id}/approve`);
    expect(done.answers[0].state).toBe("approved");
    const after = await design();
    expect(after.design.objects.some((o) => o.productId === "pd_Big")).toBe(true);
    expect(after.design.objects.some((o) => o.productId === "prd_nec_p501")).toBe(false);
    expect(after.design.bomExtras?.some((e) => e.name === "Wall mount")).toBe(true);
    expect(after.design.tiers).toEqual({});
    // The budget is settled: a mix, since only the display went to Premium. An app that doesn't know about it can't undo it.
    expect(after.design.budgetLock).toEqual({ client: "Dana Client", at: expect.any(String) });
    const { budgetLock: _lock, ...older } = after.design;
    expect((await save(() => older as RoomDesign)).design?.budgetLock ?? (await design()).design.budgetLock).toMatchObject({ client: "Dana Client" });
    expect(after.design.connections.length).toBe(before.design.connections.length);
    // The flowmap with every tier is there to go back to.
    const versions = await ok("GET", `/options/${OPTION}/versions`);
    expect(JSON.stringify(versions)).toContain("Before the client's choice");
    // Closed: the client can't send another, and the proposal stops printing the link.
    expect((await req("POST", path, { revision: page.revision, picks: {}, ...client }, null)).status).toBe(409);
    expect((await ok("GET", new URL(link.link.url).pathname, undefined, null)).html).not.toContain(made.link.url);
  });

  it("names the tier when the client takes all of it", async () => {
    const id = await proposal();
    // Whatever an earlier choice settled is open again on a flowmap put back to its tiers.
    await save((d) => ({ ...d, budgetLock: null }));
    expect(budgetOpen((await design()).design)).toBe(true);
    const made = await ok("POST", `/proposals/${id}/choice`);
    const path = new URL(made.link.url).pathname;
    const offer = (await ok("GET", path, undefined, null)).offer as ChoiceOffer;
    const picks = Object.fromEntries(offer.rooms[0]!.items.filter((i) => i.options.some((o) => o.tier === "premium")).map((i) => [i.id, "premium"]));
    await ok("POST", path, { revision: 1, picks, ...client }, null);
    const s = await ok("GET", `/proposals/${id}/choice`);
    await ok("POST", `/proposals/${id}/choice/${s.answers[0].id}/approve`);
    expect((await design()).design.budgetLock).toMatchObject({ tier: "premium", name: "Premium" });
    await save((d) => ({ ...d, budgetLock: null }));
  });

  it("keeps every choice, answers the newest, and holds prices until new ones are sent", async () => {
    const id = await proposal();
    const made = await ok("POST", `/proposals/${id}/choice`);
    const path = new URL(made.link.url).pathname;
    const page = await ok("GET", path, undefined, null);
    const camera = itemFor(page.offer, "Acme Cam");
    await ok("POST", path, { revision: 1, picks: {}, ...client }, null);
    await ok("POST", path, { revision: 1, picks: { [camera]: "premium" }, name: "Lee" }, null);
    let s = await ok("GET", `/proposals/${id}/choice`);
    expect(s.answers.map((a: { name: string; state: string }) => [a.name, a.state])).toEqual([["Lee", "pending"], ["Dana Client", "replaced"]]);
    expect((await req("POST", `/proposals/${id}/choice/${s.answers[1].id}/approve`)).status).toBe(409);

    await ok("POST", `/proposals/${id}/choice/${s.answers[0].id}/send-back`, { note: "That camera is out of stock" });
    expect((await ok("GET", path, undefined, null)).last).toMatchObject({ state: "sent_back", reply: "That camera is out of stock" });

    // A price changes: the client's page holds, the team is told, and sending new prices moves it on.
    await save((d) => ({ ...d, products: { ...d.products, pd_Cam: { ...d.products.pd_Cam!, unitPrice: usd(4500) } } }));
    expect((await ok("GET", path, undefined, null)).offer).toEqual(page.offer);
    s = await ok("GET", `/proposals/${id}/choice`);
    expect(s.link.outdated).toBe(true);
    s = await ok("POST", `/proposals/${id}/choice`);
    expect(s.link.outdated).toBe(false);
    expect((await req("POST", path, { revision: 1, picks: {}, ...client }, null)).status).toBe(409);
    const now = await ok("GET", path, undefined, null);
    expect(now.last.current).toBe(false);

    await ok("DELETE", `/proposals/${id}/choice`);
    expect((await req("GET", path, undefined, null)).status).toBe(404);
  });

  it("doesn't offer an alternative with no price, and needs something to choose", async () => {
    const id = await proposal();
    await save((d) => ({ ...d, products: { ...d.products, pd_Cam: { ...d.products.pd_Cam!, unitPrice: usd(0) } } }));
    const made = await ok("POST", `/proposals/${id}/choice`);
    const page = await ok("GET", new URL(made.link.url).pathname, undefined, null);
    expect(page.offer.rooms[0].items).toHaveLength(1);
    await save((d) => ({ ...d, tiers: {} }));
    expect((await ok("GET", `/proposals/${id}/choice`)).available).toBe(false);
    expect((await req("POST", `/proposals/${id}/choice`)).status).toBe(409);
  });

  it("can't approve while the flowmap is approved", async () => {
    const id = await proposal();
    const path = new URL((await ok("POST", `/proposals/${id}/choice`)).link.url).pathname;
    const page = await ok("GET", path, undefined, null);
    await ok("POST", path, { revision: 1, picks: { [itemFor(page.offer, "Acme Cam")]: "premium" }, ...client }, null);
    await ok("POST", `/options/${OPTION}/status`, { status: "bom_review" });
    await ok("POST", `/options/${OPTION}/status`, { status: "approved" });
    const s = await ok("GET", `/proposals/${id}/choice`);
    expect(s.review.locked).toEqual([{ optionId: OPTION, name: expect.any(String) }]);
    expect((await req("POST", `/proposals/${id}/choice/${s.answers[0].id}/approve`)).status).toBe(409);
  });
});
