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
});
