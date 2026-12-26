import { BASE_CATALOG, CATALOG_TERMS_VERSION, searchBaseCatalog } from "@signal/core";
import { openDb, schema, type DbHandle } from "@signal/db";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app";

let h: DbHandle;
let app: ReturnType<typeof createApp>;
let n = 0;

async function signUp(invite?: string) {
  const email = `cat-${++n}@one.test`;
  const res = await app.request("/auth/signup", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password: "amber tidal lantern 7", name: email.split("@")[0], ...(invite ? { inviteCode: invite } : { teamName: email }), client: "app" }),
  });
  const { token } = await res.json();
  const call = async (method: string, path: string, body?: unknown) => {
    const r = await app.request(path, { method, headers: { Authorization: `Bearer ${token}`, ...(body ? { "Content-Type": "application/json" } : {}) }, body: body ? JSON.stringify(body) : undefined });
    return { status: r.status, body: await r.json().catch(() => null) };
  };
  return {
    call,
    save: (id: string, more: object = {}) => call("PUT", `/library/${id}`, { ...mic, id, ...more }),
    share: (on = true) => call("PUT", "/team/catalog-sharing", on ? { on, terms: CATALOG_TERMS_VERSION } : { on }),
    /** What teams shared: the products after the ones that come with Rigg. */
    search: async (q = "") => {
      const base = searchBaseCatalog(q.toLowerCase().split(/\s+/).filter(Boolean)).length;
      const { items, total } = (await call("GET", `/shared-catalog?q=${encodeURIComponent(q)}&offset=${base}`)).body;
      return { items, total: total - base };
    },
  };
}

const mic = {
  sku: "ALSO-1",
  brand: "Shure",
  model: "MXA920",
  name: "Ceiling mic for Acme",
  category: "microphone",
  description: "30% off until March",
  unitPrice: { amount: 412300, currency: "USD" },
  unitCost: { amount: 290000, currency: "USD" },
  priceSource: "ALSO December",
  ports: [{ name: "PoE", signal: "poe", direction: "in" }],
  weightKg: 5.4,
};

beforeEach(async () => {
  h = await openDb();
  app = createApp(h.db, { sampleProject: false, sharedCatalog: true });
});
afterEach(() => h.close());

describe("the Rigg catalog", () => {
  it("has nothing from a team until its admin turns sharing on, then facts and no prices", async () => {
    const a = await signUp();
    const b = await signUp();
    await a.save("a1");
    expect((await b.search()).total).toBe(0);
    expect((await a.call("GET", "/team/catalog-sharing")).body).toMatchObject({ sharing: null, items: 1, shareable: 1 });

    expect((await a.share()).status).toBe(200);
    const found = await b.search("shure 920");
    expect(found.total).toBe(1);
    expect(found.items[0]).toMatchObject({ status: "unconfirmed", facts: { brand: "Shure", model: "MXA920", weightKg: 5.4 } });
    const everything = JSON.stringify([found, await h.db.select().from(schema.catalogProducts), await h.db.select().from(schema.catalogContributions)]);
    for (const secret of ["4123", "2900", "ALSO", "Acme", "30%"]) expect(everything).not.toContain(secret);
    // What others see names no team.
    expect(Object.keys(found.items[0]).sort()).toEqual(["differs", "facts", "id", "status", "unconfirmed", "updatedAt"]);
  });

  it("only takes consent to the wording that was on screen, from an admin", async () => {
    const a = await signUp();
    expect((await a.call("PUT", "/team/catalog-sharing", { on: true, terms: "older" })).status).toBe(409);
    expect((await a.call("PUT", "/team/catalog-sharing", { on: true })).status).toBe(400);
    const invite = (await a.call("POST", "/team/invites", { role: "member" })).body;
    const member = await signUp(invite.code);
    expect((await member.call("GET", "/auth/me")).body.role).toBe("member");
    expect((await member.share()).status).toBe(403);
    expect((await member.call("GET", "/team/catalog-sharing")).status).toBe(403);
    await a.save("a1");
    expect((await member.call("PUT", "/library/a1/keep-private", { keepPrivate: true })).status).toBe(403);
  });

  it("follows edits, imports, merges and removals", async () => {
    const a = await signUp();
    const b = await signUp();
    await a.share();
    await a.save("a1");
    await a.save("a1", { weightKg: 6 });
    expect((await b.search()).items[0].facts.weightKg).toBe(6);
    await a.call("POST", "/library/import", { source: "ALSO", items: [{ ...mic, id: "a2", model: "MXA710", weightKg: 2 }, { ...mic, id: "a3", model: "MXA-710", weightKg: 2 }] });
    expect((await b.search()).total).toBe(2);
    await a.call("POST", "/library/merge", { keepId: "a2", ids: ["a3"] });
    expect((await b.search("mxa710")).total).toBe(1);
    // Renamed to another product: the old one goes.
    await a.save("a1", { model: "MXA925" });
    expect((await b.search("mxa920")).total).toBe(0);
    expect((await b.search("mxa925")).total).toBe(1);
    await a.call("DELETE", "/library/a1");
    await a.call("DELETE", "/library/a2");
    expect((await b.search()).total).toBe(0);
  });

  it("merges teams' facts and takes a team's back when it withdraws", async () => {
    const [a, b, c] = [await signUp(), await signUp(), await signUp()];
    for (const [t, id] of [[a, "a1"], [b, "b1"]] as const) (await t.share(), await t.save(id));
    expect((await c.search()).items).toMatchObject([{ status: "confirmed" }]);
    await b.save("b1", { brand: "SHURE INC.", model: "mxa-920", weightKg: 7, powerW: 12 });
    expect((await c.search()).items).toMatchObject([{ status: "differs", differs: ["weightKg"], unconfirmed: ["powerW"], facts: { weightKg: 5.4, powerW: 12 } }]);
    await a.share(false);
    expect((await c.search()).items).toMatchObject([{ status: "unconfirmed", facts: { weightKg: 7 } }]);
    await b.share(false);
    expect((await c.search()).total).toBe(0);
    expect(await h.db.select().from(schema.catalogContributions)).toEqual([]);
    // Saving after withdrawing shares nothing.
    await b.save("b1");
    expect((await c.search()).total).toBe(0);
  });

  it("keeps a private item out, also after a merge", async () => {
    const a = await signUp();
    await a.save("a1");
    await a.save("a2", { model: "MXA710" });
    await a.call("PUT", "/library/a1/keep-private", { keepPrivate: true });
    await a.share();
    expect((await a.search()).items.map((i: { facts: { model: string } }) => i.facts.model)).toEqual(["MXA710"]);
    await a.save("a1", { weightKg: 9 });
    expect((await a.search()).total).toBe(1);
    await a.call("PUT", "/library/a1/keep-private", { keepPrivate: false });
    expect((await a.search()).total).toBe(2);
    await a.call("PUT", "/library/a1/keep-private", { keepPrivate: true });
    await a.save("a3");
    await a.call("POST", "/library/merge", { keepId: "a3", ids: ["a1"] });
    expect((await a.search("mxa920")).total).toBe(0);
    expect((await a.call("GET", "/team/catalog-sharing")).body.privateIds).toEqual(["a3"]);
  });

  it("adds a product to a library without a price, and never counts that as a second opinion", async () => {
    const a = await signUp();
    const b = await signUp();
    await a.save("a1");
    await a.share();
    await b.share();
    const { id } = (await b.search()).items[0];
    const took = (await b.call("POST", `/shared-catalog/${id}/take`)).body;
    expect(took).toMatchObject({ added: true, item: { brand: "Shure", model: "MXA920", unitPrice: { amount: 0 }, weightKg: 5.4, sku: "" } });
    expect((await b.search()).items[0].status).toBe("unconfirmed");
    // Priced, removed and typed in again: still the catalog's own words.
    await b.call("PUT", `/library/${took.item.id}`, { ...took.item, unitPrice: { amount: 1, currency: "USD" } });
    await b.call("DELETE", `/library/${took.item.id}`);
    await b.save("b2");
    expect((await b.search()).items[0].status).toBe("unconfirmed");
    // A correction is its own word.
    await b.save("b2", { weightKg: 6 });
    expect((await b.search()).items[0].differs).toEqual(["weightKg"]);
    // Taking it again changes nothing.
    expect((await b.call("POST", `/shared-catalog/${id}/take`)).body).toMatchObject({ added: false, item: { id: "b2", weightKg: 6 } });
    // When the first team withdraws, nothing it said is left.
    await a.share(false);
    expect((await b.search()).total).toBe(0);
  });

  it("fills in the blanks of an item from a price list and keeps the team's own facts", async () => {
    const a = await signUp();
    const b = await signUp();
    await a.save("a1", { powerW: 12 });
    await a.share();
    await b.share();
    await b.save("b1", { ports: [], weightKg: 5.4 });
    const { id } = (await b.search()).items[0];
    const took = (await b.call("POST", `/shared-catalog/${id}/take`)).body;
    expect(took).toMatchObject({ added: false, item: { id: "b1", name: mic.name, unitPrice: mic.unitPrice, powerW: 12 } });
    expect(took.item.ports).toHaveLength(1);
    // Weight was b's own word before; ports and power weren't.
    expect((await b.search()).items[0].unconfirmed.sort()).toEqual(["ports", "powerW"]);
  });

  it("takes back a deleted team's facts", async () => {
    const a = await signUp();
    const b = await signUp();
    await a.save("a1");
    await a.share();
    expect((await b.search()).total).toBe(1);
    const res = await a.call("POST", "/me/delete", { confirm: "DELETE" });
    expect(res.status).toBe(200);
    expect((await b.search()).total).toBe(0);
  });

  it("treats % and _ in a search as typed", async () => {
    const a = await signUp();
    await a.save("a1");
    await a.share();
    expect((await a.search("%")).total).toBe(0);
    expect((await a.search("mxa_20")).total).toBe(0);
    expect((await a.call("GET", "/shared-catalog?category=nope")).status).toBe(400);
  });

  it("shows nothing teams shared unless it's switched on, but sharing can still be turned off", async () => {
    const a = await signUp();
    await a.save("a1");
    await a.share();
    app = createApp(h.db, { sampleProject: false });
    expect((await a.call("GET", "/shared-catalog/status")).body).toEqual({ available: true, sharing: false });
    expect((await a.search()).total).toBe(0);
    const id = (await h.db.select().from(schema.catalogProducts))[0]!.id;
    expect((await a.call("POST", `/shared-catalog/${id}/take`)).status).toBe(404);
    expect((await a.share()).status).toBe(404);
    expect((await a.share(false)).body).toMatchObject({ available: false, sharing: null });
    expect(await h.db.select().from(schema.catalogProducts)).toEqual([]);
  });

  it("imports a large price list while sharing without slowing to a crawl", async () => {
    const a = await signUp();
    await a.share();
    const items = Array.from({ length: 2000 }, (_, i) => ({ ...mic, id: `big_${i}`, model: `MX${i}` }));
    const t = Date.now();
    expect((await a.call("POST", "/library/import", { source: "ALSO", items })).status).toBe(200);
    expect(Date.now() - t).toBeLessThan(20_000);
    expect((await a.search()).total).toBe(2000);
  }, 40_000);
});

describe("the products that come with Rigg", () => {
  it("are there for every team with sharing off, with facts, a date and no prices", async () => {
    app = createApp(h.db, { sampleProject: false });
    const a = await signUp();
    const first = (await a.call("GET", "/shared-catalog")).body;
    expect(first.total).toBe(BASE_CATALOG.length);
    const items = [...first.items];
    while (items.length < first.total) items.push(...(await a.call("GET", `/shared-catalog?offset=${items.length}`)).body.items);
    expect(new Set(items.map((i: { id: string }) => i.id)).size).toBe(BASE_CATALOG.length);
    expect(JSON.stringify(items)).not.toMatch(/price|cost|"note"/i);
    const [p] = (await a.call("GET", "/shared-catalog?q=benq%20rp7504&category=display")).body.items;
    expect(p).toMatchObject({ base: true, facts: { brand: "BenQ", weightKg: 52.2, source: { checked: "2026-12-25" } } });

    const took = (await a.call("POST", `/shared-catalog/${p.id}/take`)).body;
    expect(took).toMatchObject({ added: true, item: { brand: "BenQ", model: "RP7504", name: p.name, widthMm: 1709.4, unitPrice: { amount: 0 } } });
    expect((await a.call("POST", `/shared-catalog/${p.id}/take`)).body.added).toBe(false);
    expect((await a.call("POST", "/shared-catalog/base_nope/take")).status).toBe(404);
  });

  it("leave out the held brands, but not a team's own copy", async () => {
    app = createApp(h.db, { sampleProject: false });
    const a = await signUp();
    expect((await a.call("GET", "/shared-catalog?q=neat")).body.total).toBe(0);
    expect((await a.call("POST", "/shared-catalog/base_neat_board_pro/take")).status).toBe(404);
    // Added before the brand was held: the team's copy and a flowmap that uses it carry their own data.
    const board = { id: "copy", brand: "Neat", model: "Board Pro", name: "Neat Board Pro", category: "display", weightKg: 50, ports: [], unitPrice: { amount: 0, currency: "USD" } };
    await a.save("copy", board);
    const own = (await a.call("GET", "/library")).body.find((p: { id: string }) => p.id === "copy");
    expect(own).toMatchObject({ brand: "Neat", model: "Board Pro", weightKg: 50 });
    const project = (await a.call("POST", "/projects", { name: "Refit" })).body;
    const room = (await a.call("POST", `/projects/${project.id}/rooms`, { name: "Hall" })).body;
    const opt = (await a.call("POST", `/rooms/${room.id}/options`, { name: "Option A" })).body;
    const objects = [{ id: "o1", ref: "FP-01", name: "Display", objectType: "flat_panel_display", productId: "copy", placement: { kind: "room" }, ports: [] }];
    const put = await a.call("PUT", `/options/${opt.id}/design`, { baseVersion: opt.version, design: { ...opt.design, products: { copy: board }, objects } });
    expect(put.status).toBe(200);
    const opened = (await a.call("GET", `/options/${opt.id}`)).body;
    expect(opened.design.objects[0].productId).toBe("copy");
    expect(opened.design.products.copy).toMatchObject({ brand: "Neat", model: "Board Pro", weightKg: 50 });
  });

  it("stand in front of what teams shared about the same product", async () => {
    const a = await signUp();
    await a.save("a1", { model: "MXA910", weightKg: 99 });
    await a.save("a2", { model: "MXA999" });
    await a.share();
    const { items } = (await a.call("GET", "/shared-catalog?q=shure%20mxa9")).body;
    const seen = items.map((i: { facts: { model: string }; base?: true }) => [i.facts.model, !!i.base]);
    expect(seen).toContainEqual(["MXA910", true]);
    expect(seen).not.toContainEqual(["MXA910", false]);
    expect(seen.at(-1)).toEqual(["MXA999", false]);
  });
});
