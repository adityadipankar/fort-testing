import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { openDb, seed, type DbHandle } from "@signal/db";
import type { Mail } from "../src/mail";
import { createApp } from "../src/app";

let h: DbHandle;
let app: ReturnType<typeof createApp>;
const sent: Mail[] = [];
beforeAll(async () => {
  h = await openDb();
  await seed(h.db);
  app = createApp(h.db, { media: false, mailer: async (m) => void sent.push(m), appUrl: "https://app.test" });
});
afterAll(() => h.close());

const req = (method: string, path: string, token: string | null, body?: unknown, headers: Record<string, string> = {}) =>
  app.request(path, {
    method,
    headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(body === undefined ? {} : { "Content-Type": "application/json" }), ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
const json = async (method: string, path: string, token: string | null, body?: unknown, headers?: Record<string, string>) =>
  (await req(method, path, token, body, headers)).json();

async function signUp(email: string, extra: Record<string, unknown> = {}) {
  const res = await app.request("/auth/signup", {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-forwarded-for": email },
    body: JSON.stringify({ email, password: "plum kettle orbit 42", name: email.split("@")[0], client: "app", ...extra }),
  });
  return ((await res.json()) as { token: string }).token;
}

async function studio(prefix: string) {
  const owner = await signUp(`${prefix}-owner@studio.test`, { teamName: "Studio" });
  const { code } = await json("POST", "/team/invites", owner, { role: "member" });
  const member = await signUp(`${prefix}-member@studio.test`, { inviteCode: code });
  const p = await json("POST", "/projects", owner, { name: "Hotel", client: "Acme" });
  const room = await json("POST", `/projects/${p.id}/rooms`, owner, { name: "Ballroom" });
  const opt = await json("POST", `/rooms/${room.id}/options`, owner, { name: "Option A" });
  return { owner, member, projectId: p.id as string, optionId: opt.id as string };
}
const audit = async (t: string) =>
  (await json("GET", "/team/audit", t)).events as { action: string; actor: { id: string | null; name: string; email: string }; details: Record<string, unknown>; category: string }[];
const client = { name: "Dana Client", email: "Dana@Client.test" };

describe("client approval links", () => {
  it("shows the frozen version without an account, and approving freezes the flowmap and is logged", async () => {
    const s = await studio("approve");
    const link = await json("POST", `/options/${s.optionId}/approval-links`, s.owner, { clientName: "Dana", clientEmail: "dana@client.test" });
    expect(link).toMatchObject({ state: "open", version: 1, clientEmail: "dana@client.test" });
    expect(link.token).toMatch(/^[A-Za-z0-9_-]{30,}$/);

    const review = await json("GET", `/review/${link.token}`, null);
    expect(review).toMatchObject({ state: "open", version: 1, decision: null });
    expect(review.snapshot).toMatchObject({ team: { name: "Studio" }, project: { name: "Hotel", client: "Acme" }, room: { name: "Ballroom" }, flowmap: { name: "Option A", version: 1 } });

    // Name and email are required.
    expect((await req("POST", `/review/${link.token}/decision`, null, { decision: "approved", name: "", email: "x" })).status).toBe(400);

    const done = await json("POST", `/review/${link.token}/decision`, null, { decision: "approved", ...client, comment: "Looks good" }, {
      "x-forwarded-for": "203.0.113.9, 10.0.0.1",
      "user-agent": "TestBrowser/1",
    });
    expect(done).toMatchObject({ state: "approved", decision: { decision: "approved", name: "Dana Client", comment: "Looks good" } });
    expect((await json("GET", `/options/${s.optionId}`, s.owner)).status).toBe("approved");

    const [line] = (await audit(s.owner)).filter((e) => e.action === "flowmap.client_approved");
    expect(line).toMatchObject({ category: "approved", actor: { id: null, name: "Dana Client", email: "dana@client.test" } });
    expect(line!.details).toMatchObject({ version: 1, ip: "203.0.113.9", comment: "Looks good", to: "approved" });
    expect((await audit(s.owner)).some((e) => e.action === "flowmap.approval_link_created")).toBe(true);

    // The team sees who decided; a second decision is refused.
    const [listed] = await json("GET", `/options/${s.optionId}/approval-links`, s.owner);
    expect(listed).toMatchObject({ state: "approved", decidedName: "Dana Client", decidedEmail: "dana@client.test" });
    expect((await req("POST", `/review/${link.token}/decision`, null, { decision: "changes_requested", ...client, comment: "x" })).status).toBe(409);
    // Whoever sent the link hears about it.
    expect(sent.some((m) => m.to === "approve-owner@studio.test" && m.subject.includes("approved"))).toBe(true);
  });

  it("can't approve a version the team has changed since, and records requested changes", async () => {
    const s = await studio("stale");
    const old = await json("POST", `/options/${s.optionId}/approval-links`, s.owner, {});
    const opt = await json("GET", `/options/${s.optionId}`, s.owner);
    await json("PUT", `/options/${s.optionId}/design`, s.owner, { baseVersion: opt.version, design: { ...opt.design, notes: "changed" } });
    expect((await json("GET", `/review/${old.token}`, null)).state).toBe("superseded");
    const r = await req("POST", `/review/${old.token}/decision`, null, { decision: "approved", ...client });
    expect(r.status).toBe(409);
    expect((await json("GET", `/options/${s.optionId}`, s.owner)).status).toBe("mapping");

    const fresh = await json("POST", `/options/${s.optionId}/approval-links`, s.owner, {});
    expect(fresh.version).toBe(2);
    expect((await req("POST", `/review/${fresh.token}/decision`, null, { decision: "changes_requested", ...client })).status).toBe(400);
    const done = await json("POST", `/review/${fresh.token}/decision`, null, { decision: "changes_requested", ...client, comment: "Add a mic" });
    expect(done.state).toBe("changes_requested");
    expect((await json("GET", `/options/${s.optionId}`, s.owner)).status).toBe("mapping");
    expect((await audit(s.owner)).find((e) => e.action === "flowmap.client_changes_requested")?.details).toMatchObject({ comment: "Add a mic", version: 2 });
  });

  it("lets editors withdraw links, hides tokens from viewers, and 404s unknown links", async () => {
    const s = await studio("revoke");
    const link = await json("POST", `/options/${s.optionId}/approval-links`, s.owner, { clientEmail: "c@client.test", send: true, message: "Hi" });
    expect(link.sent).toBe(true);
    expect(sent.find((m) => m.to === "c@client.test")?.text).toContain(`https://app.test/review/${link.token}`);

    await json("PUT", `/projects/${s.projectId}/share`, s.owner, { generalAccess: "team", generalRole: "view" });
    expect((await req("POST", `/options/${s.optionId}/approval-links`, s.member, {})).status).toBe(403);
    expect((await json("GET", `/options/${s.optionId}/approval-links`, s.member))[0].token).toBe("");
    expect((await req("DELETE", `/options/${s.optionId}/approval-links/${link.id}`, s.member)).status).toBe(403);

    expect((await req("DELETE", `/options/${s.optionId}/approval-links/${link.id}`, s.owner)).status).toBe(200);
    expect((await json("GET", `/review/${link.token}`, null)).state).toBe("revoked");
    expect((await req("POST", `/review/${link.token}/decision`, null, { decision: "approved", ...client })).status).toBe(409);
    expect((await req("GET", `/review/${"x".repeat(32)}`, null)).status).toBe(404);
  });
});

describe("costs on client pages", () => {
  it("keeps what things cost the team and its margins off the client's review page", async () => {
    const s = await studio("costs");
    await json("PATCH", "/team/settings", s.owner, {
      markupPercent: 35,
      minMarginPercent: 20,
      labourRates: [{ id: "inst", name: "Installation", rate: 9500, cost: 5500, default: true }],
    });
    const opt = await json("GET", `/options/${s.optionId}`, s.owner);
    expect(opt.pricing).toMatchObject({ markupPercent: 35, labourRates: [{ id: "inst", cost: 5500 }] });
    const product = { id: "pd_cost", name: "Display", category: "display", unitPrice: { amount: 100000, currency: "USD" }, unitCost: { amount: 60000, currency: "USD" }, labourHours: 2 };
    const design = {
      ...opt.design,
      products: { pd_cost: product },
      objects: [{ id: "o1", ref: "FP-01", name: "Display", objectType: "flat_panel_display", productId: "pd_cost", placement: { kind: "room" }, ports: [] }],
    };
    const saved = await json("PUT", `/options/${s.optionId}/design`, s.owner, { baseVersion: opt.version, design });
    if (!saved.design) throw new Error(JSON.stringify(saved));
    expect(saved.design.products.pd_cost.unitCost).toEqual({ amount: 60000, currency: "USD" });

    // An older app that doesn't know costs saves without them: the stored ones stay.
    const { unitCost: _c, labourHours: _h, ...bare } = product;
    const again = await json("PUT", `/options/${s.optionId}/design`, s.owner, { baseVersion: saved.version, design: { ...saved.design, products: { pd_cost: bare } } });
    expect(again.design.products.pd_cost).toMatchObject({ unitCost: { amount: 60000 }, labourHours: 2 });

    const link = await json("POST", `/options/${s.optionId}/approval-links`, s.owner, { clientName: "Dana", clientEmail: "dana@client.test" });
    const review = await json("GET", `/review/${link.token}`, null);
    const shown = review.snapshot.flowmap.design.products.pd_cost;
    expect(shown.unitCost).toBeUndefined();
    expect(shown).toMatchObject({ unitPrice: { amount: 100000 }, labourHours: 2 });
    expect(review.snapshot.pricing.markupPercent).toBeUndefined();
    expect(review.snapshot.pricing.minMarginPercent).toBeUndefined();
    expect(review.snapshot.pricing.labourRates).toEqual([{ id: "inst", name: "Installation", rate: 9500, default: true }]);
    expect(JSON.stringify(review)).not.toContain("60000");
  });

  it("keeps budget tiers through an older app's save and never shows them to the client", async () => {
    const s = await studio("tiers-links");
    // Tiers are the team's own: named, up to five, and always with the one on the drawing.
    const patch = (tiers: unknown) => app.request("/team/settings", { method: "PATCH", headers: { Authorization: `Bearer ${s.owner}`, "Content-Type": "application/json" }, body: JSON.stringify({ tiers }) });
    expect((await patch([{ id: "premium", name: "Premium" }])).status).toBe(400);
    expect((await patch([{ id: "standard", name: "Good" }, { id: "tier_a", name: "good" }])).status).toBe(400);
    const tiers = [{ id: "standard", name: "Good" }, { id: "tier_a", name: "Better" }];
    expect((await patch(tiers)).status).toBe(200);

    const opt = await json("GET", `/options/${s.optionId}`, s.owner);
    expect(opt.pricing.tiers).toEqual(tiers);
    const product = (id: string, amount: number) => ({ id, name: id, category: "display", unitPrice: { amount, currency: "USD" } });
    const design = {
      ...opt.design,
      products: { pd_base: product("pd_base", 100000), pd_better: product("pd_better", 177700) },
      objects: [{ id: "o1", ref: "FP-01", name: "Display", objectType: "flat_panel_display", productId: "pd_base", placement: { kind: "room" }, ports: [] }],
      tiers: { pd_base: { alternatives: { tier_a: { productId: "pd_better" } } } },
    };
    const saved = await json("PUT", `/options/${s.optionId}/design`, s.owner, { baseVersion: opt.version, design });
    expect(saved.design.tiers).toEqual(design.tiers);

    const { tiers: _t, ...older } = saved.design;
    const again = await json("PUT", `/options/${s.optionId}/design`, s.owner, { baseVersion: saved.version, design: { ...older, products: { pd_base: older.products.pd_base } } });
    expect(again.design.tiers).toEqual(design.tiers);
    expect(again.design.products.pd_better).toMatchObject({ unitPrice: { amount: 177700 } });

    const link = await json("POST", `/options/${s.optionId}/approval-links`, s.owner, { clientName: "Dana", clientEmail: "dana@client.test" });
    const review = await json("GET", `/review/${link.token}`, null);
    expect(review.snapshot.flowmap.design.products.pd_base).toBeTruthy();
    expect(JSON.stringify(review.snapshot.flowmap)).not.toContain("177700");
  });
});
