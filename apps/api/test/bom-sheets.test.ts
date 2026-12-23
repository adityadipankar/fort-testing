import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { BomItem, SAMPLE_PRODUCTS, embedProducts, generateBom, productLookup, relinkDiff, sampleDesign, sheetFromBom, type BomSheetDoc } from "@signal/core";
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
async function signUp(email: string) {
  const res = await app.request("/auth/signup", {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-forwarded-for": email },
    body: JSON.stringify({ email, password: "plum kettle orbit 42", name: email.split("@")[0], client: "app", teamName: email }),
  });
  return ((await res.json()) as { token: string }).token;
}
let n = 0;
const newId = (p: string) => `${p}_t${++n}`;

describe("BOM sheets", () => {
  it("are made, edited and listed inside their project only", async () => {
    const me = await signUp("bom-owner@studio.test");
    const other = await signUp("bom-other@elsewhere.test");
    const p = await json("POST", "/projects", me, { name: "Refit" });
    const created = await req("POST", `/projects/${p.id}/bom-sheets`, me, {});
    expect(created.status).toBe(201);
    const sheet = await created.json();
    expect(sheet).toMatchObject({ name: "BOM", sourceOptionId: null, lineCount: 0 });
    expect(sheet.doc.sections).toHaveLength(1);

    const doc: BomSheetDoc = { sections: [{ id: "s", name: "Display", items: [BomItem.parse({ id: "i", name: "TV", quantity: 2, unitPrice: { amount: 1000, currency: "USD" } })] }] };
    const saved = await json("PATCH", `/bom-sheets/${sheet.id}`, me, { name: "Quick quote", doc });
    expect(saved).toMatchObject({ name: "Quick quote", lineCount: 1 });
    expect((await json("GET", `/projects/${p.id}/bom-sheets`, me)).map((x: { name: string }) => x.name)).toEqual(["Quick quote"]);
    expect((await req("GET", `/bom-sheets/${sheet.id}`, other)).status).toBe(404);
    expect((await req("PATCH", `/bom-sheets/${sheet.id}`, other, { name: "x" })).status).toBe(404);
    // Nothing to link back to.
    expect((await req("POST", `/bom-sheets/${sheet.id}/relink`, me, {})).status).toBe(409);

    const copy = await json("POST", `/bom-sheets/${sheet.id}/duplicate`, me);
    expect(copy.name).toBe("Quick quote copy");
    expect((await req("DELETE", `/bom-sheets/${copy.id}`, me)).status).toBe(200);
  });

  it("unlink from a flowmap and link back: changes go to the map, typed lines stay as extras, the rest is flagged", async () => {
    const me = await signUp("bom-relink@studio.test");
    const p = await json("POST", "/projects", me, { name: "Hall refit" });
    const room = await json("POST", `/projects/${p.id}/rooms`, me, { name: "Hall" });
    const opt = await json("POST", `/rooms/${room.id}/options`, me, { name: "Option A" });
    const design = embedProducts(sampleDesign(), productLookup(SAMPLE_PRODUCTS));
    const put = await json("PUT", `/options/${opt.id}/design`, me, { baseVersion: opt.version, design });
    expect(put.version).toBeGreaterThan(opt.version);

    const bom = generateBom(put.design, productLookup([]));
    const doc = sheetFromBom(bom, newId);
    expect((await req("POST", `/projects/${p.id}/bom-sheets`, me, { doc, sourceOptionId: "opt_nope" })).status).toBe(404);
    const sheet = await json("POST", `/projects/${p.id}/bom-sheets`, me, { name: "Unlinked", doc, sourceOptionId: opt.id });
    expect(sheet.sourceOptionId).toBe(opt.id);

    // Edit while unlinked: change one map line, delete another, add shipping.
    const [first, second] = doc.sections.flatMap((s) => s.items);
    const edited: BomSheetDoc = {
      sections: doc.sections.map((s, i) => ({
        ...s,
        items: [
          ...s.items.filter((it) => it.id !== second!.id).map((it) => (it.id === first!.id ? { ...it, unitPrice: { ...it.unitPrice, amount: it.unitPrice.amount + 100 } } : it)),
          ...(i === 0 ? [BomItem.parse({ id: "ship", name: "Shipping", unitPrice: { amount: 9900, currency: "USD" } })] : []),
        ],
      })),
    };
    await json("PATCH", `/bom-sheets/${sheet.id}`, me, { doc: edited });
    // A proposal shows the sheet; nothing to warn about yet.
    const prop = await json("POST", `/projects/${p.id}/proposals`, me, { doc: { blocks: [{ id: "pb1", kind: "bomSheet", sheetId: sheet.id }, { id: "pb2", kind: "investment" }] } });
    expect((await json("GET", `/proposals/${prop.id}/client-link`, me)).bomWarnings).toEqual([]);
    expect(relinkDiff(edited, bom).map((r) => r.kind).sort()).toEqual(["added", "changed", "removed"]);

    const res = await req("POST", `/bom-sheets/${sheet.id}/relink`, me, { choices: {} });
    expect(res.status).toBe(200);
    const out = await res.json();
    expect(out.differences).toBe(3);
    const after = await json("GET", `/options/${opt.id}`, me);
    expect(after.design.bomExtras.map((e: { name: string }) => e.name)).toEqual(["Shipping"]);
    // Linking back gives the flowmap a linked BOM, named after the sheet.
    expect(after.design.bom?.name).toBe(sheet.name);
    const tree = await json("GET", `/projects/${p.id}`, me);
    expect(tree.rooms.flatMap((r: { options: { id: string; bomName: string | null }[] }) => r.options).find((o: { id: string }) => o.id === opt.id)?.bomName).toBe(sheet.name);
    // The price change went to the map; the deleted line is flagged for someone to look at.
    expect(after.design.bomFlags.map((f: { kind: string }) => f.kind)).toEqual(["removed"]);
    const line = generateBom(after.design, productLookup([])).lines.find((l) => l.key === first!.from);
    expect(line?.unitPrice.amount ?? generateBom(after.design, productLookup([])).lines.find((l) => l.model === first!.model)!.unitPrice.amount).toBe(first!.unitPrice.amount + 100);
    expect((await req("GET", `/bom-sheets/${sheet.id}`, me)).status).toBe(404);
    // The proposal shows the flowmap's BOM now, and warns of the flag before it goes to the client.
    expect((await json("GET", `/proposals/${prop.id}`, me)).doc.blocks[0]).toEqual({ id: "pb1", kind: "bom", optionId: opt.id });
    expect((await json("GET", `/proposals/${prop.id}/client-link`, me)).bomWarnings).toEqual([{ optionId: opt.id, name: "Option A", bomName: sheet.name, count: 1 }]);
    expect((await json("POST", `/proposals/${prop.id}/client-link`, me)).bomWarnings).toHaveLength(1);
  });

  it("started from scratch can be linked to a flowmap in the same project", async () => {
    const me = await signUp("bom-link@studio.test");
    const p = await json("POST", "/projects", me, { name: "Studio" });
    const elsewhere = await json("POST", "/projects", me, { name: "Elsewhere" });
    const make = async (projectId: string) => json("POST", `/rooms/${(await json("POST", `/projects/${projectId}/rooms`, me, { name: "Room" })).id}/options`, me, { name: "Option A" });
    const opt = await make(p.id);
    const far = await make(elsewhere.id);
    const design = embedProducts(sampleDesign(), productLookup(SAMPLE_PRODUCTS));
    await json("PUT", `/options/${opt.id}/design`, me, { baseVersion: opt.version, design });
    const doc: BomSheetDoc = { sections: [{ id: "s", name: "Services", items: [BomItem.parse({ id: "ship", name: "Shipping", unitPrice: { amount: 9900, currency: "USD" } })] }] };
    const sheet = await json("POST", `/projects/${p.id}/bom-sheets`, me, { name: "Quick quote", doc });
    expect((await req("POST", `/bom-sheets/${sheet.id}/relink`, me, { optionId: far.id })).status).toBe(404);
    expect((await req("POST", `/bom-sheets/${sheet.id}/relink`, me, { optionId: opt.id })).status).toBe(200);
    const after = await json("GET", `/options/${opt.id}`, me);
    expect(after.design.bom?.name).toBe("Quick quote");
    expect(after.design.bomExtras.map((e: { name: string }) => e.name)).toEqual(["Shipping"]);
    expect(after.design.bomFlags ?? []).toEqual([]);
    expect(after.design.objects).toHaveLength(design.objects.length);
    expect((await req("GET", `/bom-sheets/${sheet.id}`, me)).status).toBe(404);
  });

  it("link beside a BOM the flowmap already has, each with its own rows, total and invoice", async () => {
    const me = await signUp("bom-several@studio.test");
    const p = await json("POST", "/projects", me, { name: "Hall" });
    const room = await json("POST", `/projects/${p.id}/rooms`, me, { name: "Hall" });
    const opt = await json("POST", `/rooms/${room.id}/options`, me, { name: "Option A" });
    const design = { ...embedProducts(sampleDesign(), productLookup(SAMPLE_PRODUCTS)), bom: { name: "First", createdAt: "2026-12-23T00:00:00.000Z" }, bomExtras: [], bomNotes: [] };
    await json("PUT", `/options/${opt.id}/design`, me, { baseVersion: opt.version, design });
    const doc: BomSheetDoc = { sections: [{ id: "s", name: "Services", items: [BomItem.parse({ id: "ship", name: "Shipping", unitPrice: { amount: 9900, currency: "USD" } })] }] };
    const sheet = await json("POST", `/projects/${p.id}/bom-sheets`, me, { name: "Second", doc });
    const prop = await json("POST", `/projects/${p.id}/proposals`, me, { doc: { blocks: [{ id: "pb1", kind: "bomSheet", sheetId: sheet.id }] } });
    const { bomId } = await json("POST", `/bom-sheets/${sheet.id}/relink`, me, { optionId: opt.id });
    expect(bomId).toBeTruthy();
    const after = await json("GET", `/options/${opt.id}`, me);
    expect(after.design.bom.name).toBe("First");
    expect(after.design.bomExtras).toEqual([]);
    expect(after.design.moreBoms).toMatchObject([{ id: bomId, name: "Second", extras: [{ name: "Shipping" }] }]);
    expect((await json("GET", `/proposals/${prop.id}`, me)).doc.blocks[0]).toEqual({ id: "pb1", kind: "bom", optionId: opt.id, bomId });

    const [a, b] = await Promise.all([json("GET", `/options/${opt.id}/bom`, me), json("GET", `/options/${opt.id}/bom?bom=${bomId}`, me)]);
    expect(b.lines).toHaveLength(a.lines.length + 1);
    expect((await req("GET", `/options/${opt.id}/bom?bom=nope`, me)).status).toBe(404);
    const row = (await json("GET", `/projects/${p.id}`, me)).rooms[0].options.find((o: { id: string }) => o.id === opt.id);
    expect(row).toMatchObject({ bomName: "First", moreBoms: [{ id: bomId, name: "Second", grandTotal: b.grandTotal }] });

    // An app that doesn't know the others saves the flowmap: they stay.
    const { moreBoms: _m, ...older } = after.design;
    const put = await json("PUT", `/options/${opt.id}/design`, me, { baseVersion: after.version, design: older });
    expect(put.design.moreBoms).toHaveLength(1);
  });

  it("go into new proposals when picked, and copies of the project point at copied sheets", async () => {
    const me = await signUp("bom-proposal@studio.test");
    const p = await json("POST", "/projects", me, { name: "Atrium" });
    const room = await json("POST", `/projects/${p.id}/rooms`, me, { name: "Atrium" });
    const opt = await json("POST", `/rooms/${room.id}/options`, me, { name: "Option A" });
    const doc: BomSheetDoc = { sections: [{ id: "s", name: "Services", items: [BomItem.parse({ id: "i", name: "Programming", quantity: 2, unitPrice: { amount: 50_000, currency: "USD" } })] }] };
    const sheet = await json("POST", `/projects/${p.id}/bom-sheets`, me, { name: "Services", doc });
    // The flowmap has no BOM yet: no BOM page for it, even when asked.
    const prop = await json("POST", `/projects/${p.id}/proposals`, me, {
      include: { flowmaps: [opt.id], boms: [opt.id], sheets: [sheet.id, "bm_elsewhere"], contents: false, investment: true, acceptance: false },
    });
    expect(prop.doc.blocks.map((b: { kind: string }) => b.kind)).toEqual(["flowmap", "bomSheet", "investment"]);
    expect(prop.doc.blocks[1].sheetId).toBe(sheet.id);
    // A client link prices the sheet.
    const link = await json("POST", `/proposals/${prop.id}/client-link`, me);
    const shown = await json("GET", `/p/${link.link.token}`, me);
    expect(shown.html).toContain("Programming");
    expect(shown.html).toContain("$1,000.00");

    const copy = await json("POST", `/projects/${p.id}/duplicate`, me);
    const [copiedSheet] = await json("GET", `/projects/${copy.id}/bom-sheets`, me);
    expect(copiedSheet.id).not.toBe(sheet.id);
    const [copied] = await json("GET", `/projects/${copy.id}/proposals`, me);
    const full = await json("GET", `/proposals/${copied.id}`, me);
    expect(full.doc.blocks.find((b: { kind: string }) => b.kind === "bomSheet").sheetId).toBe(copiedSheet.id);
  });

  it("keep extra lines and flags when an older app saves without them", async () => {
    const me = await signUp("bom-keep@studio.test");
    const p = await json("POST", "/projects", me, { name: "Keep" });
    const room = await json("POST", `/projects/${p.id}/rooms`, me, { name: "Hall" });
    const opt = await json("POST", `/rooms/${room.id}/options`, me, { name: "Option A" });
    const extras = [BomItem.parse({ id: "x", name: "Labour" })];
    const v2 = await json("PUT", `/options/${opt.id}/design`, me, { baseVersion: opt.version, design: { ...opt.design, bomExtras: extras } });
    const { bomExtras: _drop, ...older } = v2.design;
    const v3 = await json("PUT", `/options/${opt.id}/design`, me, { baseVersion: v2.version, design: older });
    expect(v3.design.bomExtras).toHaveLength(1);
  });
});
