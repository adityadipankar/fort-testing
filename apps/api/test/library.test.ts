import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { openDb, seed, type DbHandle } from "@signal/db";
import { createApp } from "../src/app";

let h: DbHandle;
let app: ReturnType<typeof createApp>;

async function signUp(email: string) {
  const res = await app.request("/auth/signup", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password: "amber tidal lantern 7", name: email.split("@")[0], teamName: email, client: "app" }),
  });
  const out = await res.json();
  const token: string = out.token;
  return (path: string, method = "GET", body?: unknown) =>
    app.request(path, {
      method,
      headers: { Authorization: `Bearer ${token}`, ...(body ? { "Content-Type": "application/json" } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
}

beforeAll(async () => {
  h = await openDb();
  await seed(h.db);
  app = createApp(h.db, { sampleProject: false });
});
afterAll(() => h.close());

const speaker = {
  id: "lib_spk",
  name: "Ceiling speaker",
  brand: "Acme",
  model: "CS-6",
  category: "speaker",
  unitPrice: { amount: 18000, currency: "USD" },
  ports: [{ name: "Speaker IN", signal: "speaker", direction: "in" }],
};

describe("team library", () => {
  it("saves, lists, updates and removes a team's items, and keeps teams apart", async () => {
    const a = await signUp("lib-a@one.test");
    const b = await signUp("lib-b@two.test");
    expect(await (await a("/library")).json()).toEqual([]);

    expect((await a("/library/lib_spk", "PUT", speaker)).status).toBe(200);
    const listed = await (await a("/library")).json();
    expect(listed).toHaveLength(1);
    expect(listed[0]).toMatchObject({ id: "lib_spk", brand: "Acme", model: "CS-6", sku: "" });

    await a("/library/lib_spk", "PUT", { ...speaker, unitPrice: { amount: 20000, currency: "USD" } });
    expect((await (await a("/library")).json())[0].unitPrice.amount).toBe(20000);

    // Another team sees nothing, can't overwrite or delete it.
    expect(await (await b("/library")).json()).toEqual([]);
    expect((await b("/library/lib_spk", "PUT", speaker)).status).toBe(404);
    expect((await b("/library/lib_spk", "DELETE")).status).toBe(404);

    expect((await a("/library/other", "PUT", speaker)).status).toBe(400);
    expect((await a("/library/lib_spk", "DELETE")).status).toBe(200);
    expect(await (await a("/library")).json()).toEqual([]);
  });

  it("dates hand-typed prices and imports a price list in one go", async () => {
    const a = await signUp("import-a@one.test");
    const b = await signUp("import-b@two.test");
    const saved = await (await a("/library/imp_spk", "PUT", { ...speaker, id: "imp_spk" })).json();
    expect(saved.priceSource).toBe("Edited by hand");
    expect(Date.parse(saved.priceUpdatedAt)).toBeGreaterThan(Date.now() - 60_000);
    // Saving again without a price change keeps the date.
    const again = await (await a("/library/imp_spk", "PUT", { ...saved, name: "Renamed" })).json();
    expect(again.priceUpdatedAt).toBe(saved.priceUpdatedAt);

    const at = "2026-12-01T00:00:00.000Z";
    const items = [
      { ...saved, unitPrice: { amount: 19000, currency: "USD" }, priceUpdatedAt: at, priceSource: "Acme AV" },
      { id: "imp_new", name: "Acme CS-8", brand: "Acme", model: "CS-8", category: "speaker", unitPrice: { amount: 25000, currency: "USD" }, priceUpdatedAt: at, priceSource: "Acme AV" },
    ];
    const res = await a("/library/import", "POST", { source: "Acme AV", fileName: "acme.xlsx", items });
    expect(await res.json()).toEqual({ added: 1, updated: 1 });
    const listed = await (await a("/library")).json();
    expect(listed.find((p: { id: string }) => p.id === "imp_spk")).toMatchObject({ unitPrice: { amount: 19000 }, priceUpdatedAt: at, priceSource: "Acme AV" });
    expect(listed).toHaveLength(2);

    // Another team can't overwrite the first team's items through an import.
    expect((await b("/library/import", "POST", { source: "X", items: [items[0]] })).status).toBe(404);
    expect(await (await b("/library")).json()).toEqual([]);
  });

  it("saves grid edits together: prices dated, tiers kept, rows removed, teams apart", async () => {
    const a = await signUp("grid-a@one.test");
    const b = await signUp("grid-b@two.test");
    const amp = { id: "grid_amp", name: "Amp", brand: "Acme", model: "A1", category: "dsp", tierIds: ["essential", "premium"], tierRanks: { premium: 2 } };
    const saved = await (await a("/library/save", "POST", { items: [{ ...speaker, id: "grid_spk" }, amp] })).json();
    expect(saved).toHaveLength(2);
    expect(saved[0]).toMatchObject({ id: "grid_spk", priceSource: "Edited by hand" });
    expect(saved[0].priceUpdatedAt).toBeTruthy();
    // A save from a flowmap doesn't know the item's tiers, so it keeps them.
    const { tierIds, tierRanks, ...old } = amp;
    expect(await (await a("/library/grid_amp", "PUT", { ...old, tierIds: ["standard"], name: "Amplifier" })).json()).toMatchObject({ name: "Amplifier", tierIds, tierRanks });
    // So does an app from when an item had one tier, unless it moves the item to another.
    const save = async (item: object) => (await (await a("/library/save", "POST", { items: [item] })).json())[0];
    expect(await save(old)).toMatchObject({ tierIds, tierRanks });
    expect(await save({ ...old, budgetTier: "premium" })).toMatchObject({ tierIds, tierRanks });
    const moved = await save({ ...old, budgetTier: "standard", tierRank: 1 });
    expect(moved).toMatchObject({ tierIds: ["standard"], tierRanks: { standard: 1 } });
    expect(moved).not.toHaveProperty("budgetTier");
    // The grid can change them.
    expect((await (await a("/library/save", "POST", { items: [{ ...old, tierIds: ["essential"] }], remove: ["grid_spk"] })).json())[0].tierIds).toEqual(["essential"]);
    expect((await (await a("/library")).json()).map((p: { id: string }) => p.id)).toEqual(["grid_amp"]);

    // Another team can't write or remove it, and one bad item saves nothing.
    expect((await b("/library/save", "POST", { items: [{ ...speaker, id: "grid_new" }, old] })).status).toBe(404);
    expect((await b("/library/save", "POST", { remove: ["grid_amp"] })).status).toBe(200);
    expect(await (await b("/library")).json()).toEqual([]);
    expect(await (await a("/library")).json()).toHaveLength(1);
    expect((await a("/library/save", "POST", { items: [old, old] })).status).toBe(400);
    expect((await a("/library/save", "POST", { items: [old], remove: ["grid_amp"] })).status).toBe(400);
  });

  it("serves brand-free item types with typical ports", async () => {
    const a = await signUp("types@one.test");
    const { devices, cables } = await (await a("/catalog/item-types")).json();
    expect(devices.length).toBeGreaterThan(120);
    expect(cables.length).toBeGreaterThan(20);
    expect(devices.every((d: { brand: string; unitPrice: { amount: number } }) => d.brand === "" && d.unitPrice.amount === 0)).toBe(true);
  });

  it("keeps a design's products when an older app saves without them", async () => {
    const a = await signUp("keep@one.test");
    const project = await (await a("/projects", "POST", { name: "P" })).json();
    const room = await (await a(`/projects/${project.id}/rooms`, "POST", { name: "R" })).json();
    const option = await (await a(`/rooms/${room.id}/options`, "POST", { name: "Option A" })).json();
    const design = {
      areas: [{ id: "a1", name: "Ceiling", kind: "ceiling" }],
      objects: [{ id: "o1", ref: "SP-01", name: "Speaker", objectType: "ceiling_speaker", placement: { kind: "area", areaId: "a1" }, productId: "lib_spk" }],
      products: { lib_spk: speaker },
    };
    const saved = await (await a(`/options/${option.id}/design`, "PUT", { baseVersion: option.version, design })).json();
    const { products: _dropped, ...old } = design;
    const again = await (await a(`/options/${option.id}/design`, "PUT", { baseVersion: saved.version, design: old })).json();
    expect(again.design.products.lib_spk.model).toBe("CS-6");
    const bom = await (await a(`/options/${option.id}/bom`)).json();
    expect(bom.lines[0]).toMatchObject({ brand: "Acme", model: "CS-6", quantity: 1 });
  });

  it("asks the flowmaps that use an edited item to review it, and changes none by itself", async () => {
    const a = await signUp("review-a@one.test");
    const b = await signUp("review-b@two.test");
    const saved = await (await a("/library/rv_spk", "PUT", { ...speaker, id: "rv_spk" })).json();
    const flowmap = async (who: typeof a, key = "rv_spk", product: object = saved) => {
      const project = await (await who("/projects", "POST", { name: "P" })).json();
      const room = await (await who(`/projects/${project.id}/rooms`, "POST", { name: "R" })).json();
      const o = await (await who(`/rooms/${room.id}/options`, "POST", { name: "A" })).json();
      const design = {
        areas: [{ id: "a1", name: "Ceiling", kind: "ceiling" }],
        objects: [{ id: "o1", ref: "SP-01", name: "Speaker", objectType: "ceiling_speaker", placement: { kind: "area", areaId: "a1" }, productId: key }],
        products: { [key]: { ...product, id: key } },
      };
      expect((await who(`/options/${o.id}/design`, "PUT", { baseVersion: o.version, design })).status).toBe(200);
      return o.id as string;
    };
    const updates = async (who: typeof a, id: string) => (await who(`/options/${id}/library-updates`)).json();
    const plain = await flowmap(a);
    const separate = await flowmap(a, "pd_own");
    const other = await flowmap(a, "pd_other", { ...saved, model: "ZZ-1" });
    const theirs = await flowmap(b);
    expect(await updates(a, plain)).toEqual([]);

    // Filing it under a tier is nothing to review; a new model and price are.
    await a("/library/rv_spk", "PUT", { ...saved, tierIds: ["premium"] });
    expect(await updates(a, plain)).toEqual([]);
    const usd = (amount: number) => ({ amount, currency: "USD" });
    expect((await a("/library/save", "POST", { items: [{ ...saved, model: "CS-9", unitPrice: usd(21000) }] })).status).toBe(200);
    const [u] = await updates(a, plain);
    expect(u).toMatchObject({ productId: "rv_spk", before: { model: "CS-6", unitPrice: usd(18000) }, item: { model: "CS-9", unitPrice: usd(21000) } });
    expect(await updates(a, separate)).toMatchObject([{ productId: "pd_own", item: { id: "rv_spk", model: "CS-9" } }]);
    expect(await updates(a, other)).toEqual([]);
    expect(await updates(b, theirs)).toEqual([]);
    expect((await (await a(`/options/${plain}`)).json()).design.products.rv_spk.model).toBe("CS-6");

    // Answered one by one; a copy of the flowmap has the same left to answer.
    const review = (attributes: string[], seen: object) => a(`/options/${plain}/library-updates`, "POST", { productId: "rv_spk", attributes, seen });
    expect((await review(["model"], u.item)).status).toBe(200);
    expect(await updates(a, plain)).toMatchObject([{ before: { model: "CS-9", unitPrice: usd(18000) } }]);
    const twin = await (await a(`/options/${plain}/duplicate`, "POST", {})).json();
    expect(await updates(a, twin.id)).toMatchObject([{ before: { model: "CS-9", unitPrice: usd(18000) } }]);

    // A price list import made while the old price was on screen is still to review.
    expect((await a("/library/import", "POST", { source: "List", items: [{ ...saved, model: "CS-9", unitPrice: usd(22000) }] })).status).toBe(200);
    await review(["price"], u.item);
    expect(await updates(a, plain)).toMatchObject([{ before: { unitPrice: usd(21000) }, item: { unitPrice: usd(22000) } }]);
    await review(["price"], { ...u.item, unitPrice: usd(22000) });
    expect(await updates(a, plain)).toEqual([]);

    expect((await b(`/options/${plain}/library-updates`)).status).toBe(404);
    expect((await review(["nonsense"], u.item)).status).toBe(400);
  });
});
