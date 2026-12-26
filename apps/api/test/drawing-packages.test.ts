import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { SAMPLE_PRODUCTS, embedProducts, productLookup, sampleDesign } from "@signal/core";
import { openDb, referencedMediaKeys, schema, seed, type DbHandle } from "@signal/db";
import { createApp } from "../src/app";
import { diskMedia } from "../src/media";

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
/** A project with one room and a flowmap with the sample design in it. */
async function project(me: string) {
  const p = await json("POST", "/projects", me, { name: "HQ", client: "Acme" });
  const hall = await json("POST", `/projects/${p.id}/rooms`, me, { name: "Hall" });
  const o = await json("POST", `/rooms/${hall.id}/options`, me, { name: "Option A" });
  const design = embedProducts(sampleDesign(), productLookup(SAMPLE_PRODUCTS));
  const saved = await json("PUT", `/options/${o.id}/design`, me, { baseVersion: o.version, design });
  return { p, o: { ...o, version: saved.version }, design };
}
const version = (name: string) => ({ name, date: "2026-12-24", description: "" });

describe("drawing packages", () => {
  it("start with every kind of drawing for the room's flowmap, on the team's sheet size, with no prices", async () => {
    const me = await signUp("draw-new@studio.test");
    const { p, o } = await project(me);
    const first = await json("POST", `/projects/${p.id}/drawing-packages`, me, { unit: "ft-in" });
    expect([first.name, first.doc.paper, first.doc.unit]).toEqual(["Drawing package", "A3", "ft-in"]);
    expect(first.doc.parts.map((x: { kind: string }) => x.kind)).toEqual(["floor", "view", "ceiling", "elevations", "flowmap", "racks", "devices", "cables", "parties", "site"]);
    expect(first.content.flowmaps[o.id].roomName).toBe("Hall");
    const prices = (Object.values(first.content.flowmaps[o.id].design.products) as { unitPrice: { amount: number }; unitCost?: unknown }[]).map((x) => [x.unitPrice.amount, x.unitCost]);
    expect(prices.length).toBeGreaterThan(0);
    expect(prices.every(([a, b]) => a === 0 && b === undefined)).toBe(true);

    await req("PATCH", "/team/settings", me, { drawingPaper: "ArchC" });
    const second = await json("POST", `/projects/${p.id}/drawing-packages`, me, {});
    expect([second.name, second.doc.paper]).toEqual(["Drawing package 2", "ArchC"]);
    expect(await json("GET", `/projects/${p.id}/drawing-packages`, me)).toHaveLength(2);
  });

  it("have everything for one room together, with the rooms in the project's order", async () => {
    const me = await signUp("draw-rooms@studio.test");
    const { p, o } = await project(me);
    const lab = await json("POST", `/projects/${p.id}/rooms`, me, { name: "Lab" });
    const other = await json("POST", `/rooms/${lab.id}/options`, me, { name: "Option A" });
    const pkg = await json("POST", `/projects/${p.id}/drawing-packages`, me, {});
    const at = pkg.doc.parts.map((x: { optionId: string }) => x.optionId);
    expect(at).toEqual([...Array(10).fill(o.id), ...Array(10).fill(other.id)]);
    expect(pkg.doc.byRoom).toBe(true);
  });

  it("keep a named version as it was while the flowmap moves on", async () => {
    const me = await signUp("draw-issue@studio.test");
    const { p, o, design } = await project(me);
    const pkg = await json("POST", `/projects/${p.id}/drawing-packages`, me, {});
    const sent = await json("POST", `/drawing-packages/${pkg.id}/versions`, me, version("Sent for construction"));
    expect(sent.latestVersion).toMatchObject({ rev: "A", name: "Sent for construction", by: "draw-issue" });

    const [first, ...rest] = design.objects;
    await req("PUT", `/options/${o.id}/design`, me, { baseVersion: o.version, design: { ...design, objects: [{ ...first!, name: "Moved on" }, ...rest] } });
    const names = (x: { content: { flowmaps: Record<string, { design: { objects: { name: string }[] } }> } }) => x.content.flowmaps[o.id]!.design.objects.map((d) => d.name);
    expect(names(await json("GET", `/drawing-packages/${pkg.id}`, me))).toContain("Moved on");
    expect(names(await json("GET", `/drawing-packages/${pkg.id}/versions/${sent.latestVersion.id}`, me))).not.toContain("Moved on");
  });

  it("letter their versions in order, and take a new name or let one go", async () => {
    const me = await signUp("draw-rev@studio.test");
    const { p } = await project(me);
    const pkg = await json("POST", `/projects/${p.id}/drawing-packages`, me, {});
    const at = `/drawing-packages/${pkg.id}/versions`;
    const a = await json("POST", at, me, version("First"));
    const b = await json("POST", at, me, version("Second"));
    expect(b.versions.map((v: { rev: string }) => v.rev)).toEqual(["A", "B"]);
    expect(new Date(b.changedAt).getTime()).toBe(new Date(pkg.changedAt).getTime());
    const renamed = await json("PATCH", `${at}/${a.latestVersion.id}`, me, { name: "For review", description: "To the client" });
    expect(renamed.versions[0]).toMatchObject({ rev: "A", name: "For review", description: "To the client" });
    expect((await json("DELETE", `${at}/${a.latestVersion.id}`, me)).versions.map((v: { rev: string }) => v.rev)).toEqual(["B"]);
    expect((await json("POST", at, me, version("Third"))).latestVersion.rev).toBe("C");
    expect((await req("POST", at, me, version(" "))).status).toBe(400);
  });

  it("name a revision issued before versions had names after what it was for", async () => {
    const me = await signUp("draw-old@studio.test");
    const { p } = await project(me);
    const pkg = await json("POST", `/projects/${p.id}/drawing-packages`, me, {});
    await h.db.insert(schema.drawingPackageIssues).values({ id: "di_old", packageId: pkg.id, rev: "P1", date: "2026-12-24", purpose: "construction", content: pkg.content });
    expect((await json("GET", `/drawing-packages/${pkg.id}`, me)).latestVersion).toMatchObject({ rev: "P1", name: "For construction" });
    expect((await json("POST", `/drawing-packages/${pkg.id}/versions`, me, version("Next"))).latestVersion.rev).toBe("P2");
  });

  it("show nothing of another project's flowmaps, and nothing to other teams", async () => {
    const me = await signUp("draw-mine@studio.test");
    const other = await signUp("draw-other@studio.test");
    const mine = await project(me);
    const theirs = await project(other);
    const pkg = await json("POST", `/projects/${mine.p.id}/drawing-packages`, me, {});
    const sneaky = await json("PATCH", `/drawing-packages/${pkg.id}`, me, { doc: { ...pkg.doc, parts: [{ id: "x", kind: "flowmap", optionId: theirs.o.id }] } });
    expect(sneaky.content.flowmaps).toEqual({});
    expect((await req("GET", `/drawing-packages/${pkg.id}`, other)).status).toBe(404);
    expect((await req("POST", `/drawing-packages/${pkg.id}/versions`, other, version("A"))).status).toBe(404);
  });

  it("come along when the project is duplicated, without what was sent out", async () => {
    const me = await signUp("draw-copy@studio.test");
    const { p, o } = await project(me);
    const pkg = await json("POST", `/projects/${p.id}/drawing-packages`, me, {});
    await req("POST", `/drawing-packages/${pkg.id}/versions`, me, version("A"));
    const copy = await json("POST", `/projects/${p.id}/duplicate`, me);
    const [summary] = await json("GET", `/projects/${copy.id}/drawing-packages`, me);
    expect(summary.latestVersion).toBeNull();
    const full = await json("GET", `/drawing-packages/${summary.id}`, me);
    expect(full.doc.parts).toHaveLength(10);
    expect(Object.keys(full.content.flowmaps)).toHaveLength(1);
    expect(full.content.flowmaps[o.id]).toBeUndefined();
  });

  it("keep who supplies a device when an older app saves the flowmap", async () => {
    const me = await signUp("draw-parties@studio.test");
    const { o, design } = await project(me);
    const [first, ...rest] = design.objects;
    const mine = { ...design, objects: [{ ...first!, suppliedBy: "client", siteNeeds: { outlets: 3 } }, ...rest] };
    const saved = await json("PUT", `/options/${o.id}/design`, me, { baseVersion: o.version, design: mine, places: true, siteWork: true });
    // From an app that knows walls but not this: dropped by accident. From one that knows it: cleared.
    const older = await json("PUT", `/options/${o.id}/design`, me, { baseVersion: saved.version, design, places: true });
    expect(older.design.objects[0]).toMatchObject({ suppliedBy: "client", siteNeeds: { outlets: 3 } });
    const cleared = await json("PUT", `/options/${o.id}/design`, me, { baseVersion: older.version, design, places: true, siteWork: true });
    expect(cleared.design.objects[0].suppliedBy).toBeUndefined();
  });

  it("keep the connector set on a port when an older app saves the flowmap", async () => {
    const me = await signUp("draw-connectors@studio.test");
    const { o, design } = await project(me);
    const i = design.objects.findIndex((x: { ports: unknown[] }) => x.ports.length);
    const mine = { ...design, objects: design.objects.map((x, k) => (k === i ? { ...x, ports: x.ports.map((p, n) => (n ? p : { ...p, connector: "etherCON" })) } : x)) };
    const all = { places: true, siteWork: true } as const;
    const saved = await json("PUT", `/options/${o.id}/design`, me, { baseVersion: o.version, design: mine, ...all, connectors: true });
    const older = await json("PUT", `/options/${o.id}/design`, me, { baseVersion: saved.version, design, ...all });
    expect(older.design.objects[i].ports[0].connector).toBe("etherCON");
    const cleared = await json("PUT", `/options/${o.id}/design`, me, { baseVersion: older.version, design, ...all, connectors: true });
    expect(cleared.design.objects[i].ports[0].connector).toBeUndefined();
  });

  it("move devices on the flowmap, also once it is approved, and nothing else on it", async () => {
    const me = await signUp("draw-places@studio.test");
    const { p, o, design } = await project(me);
    const pkg = await json("POST", `/projects/${p.id}/drawing-packages`, me, {});
    await req("POST", `/options/${o.id}/status`, me, { status: "bom_review" });
    expect((await json("POST", `/options/${o.id}/status`, me, { status: "approved" })).status).toBe("approved");

    const id = design.objects.find((x) => x.objectType === "flat_panel_display")!.id;
    const saved = await json("PATCH", `/drawing-packages/${pkg.id}`, me, { places: { [o.id]: { objects: { [id]: { alongWallMm: 1234, wall: "front", name: "Renamed" } }, wallLengthsMm: { front: 5000 } } } });
    const drawn = saved.content.flowmaps[o.id].design;
    expect(drawn.objects.find((x: { id: string }) => x.id === id)).toMatchObject({ alongWallMm: 1234, wall: "front" });
    const kept = await json("GET", `/options/${o.id}`, me);
    expect(kept.status).toBe("approved");
    expect(kept.design.sketch.wallLengthsMm).toEqual({ front: 5000 });
    const was = design.objects.find((x) => x.id === id)!;
    expect(kept.design.objects.find((x: { id: string }) => x.id === id).name).toBe(was.name);
    // The same again changes nothing, so it isn't another version of the flowmap.
    await json("PATCH", `/drawing-packages/${pkg.id}`, me, { places: { [o.id]: { objects: { [id]: { alongWallMm: 1234 } } } } });
    expect((await json("GET", `/options/${o.id}`, me)).version).toBe(kept.version);

    // Another project's flowmap can't be moved through this package.
    const other = await signUp("draw-places-other@studio.test");
    const theirs = await project(other);
    expect((await req("PATCH", `/drawing-packages/${pkg.id}`, me, { places: { [theirs.o.id]: { objects: { [id]: { alongWallMm: 1 } } } } })).status).toBe(200);
    expect((await json("GET", `/options/${theirs.o.id}`, other)).version).toBe(theirs.o.version);
  });

  it("draw products at the size the catalog has now, and keep sizes when an older app saves the flowmap", async () => {
    const me = await signUp("draw-sizes@studio.test");
    const { p, o, design } = await project(me);
    const pkg = await json("POST", `/projects/${p.id}/drawing-packages`, me, {});
    const product = Object.values(design.products).find((x) => x.category === "camera") ?? Object.values(design.products)[0]!;
    const sizeIn = (x: { content: { flowmaps: Record<string, { design: { products: Record<string, { widthMm?: number }> } }> } }) => x.content.flowmaps[o.id]!.design.products[product.id]?.widthMm;
    expect(sizeIn(await json("GET", `/drawing-packages/${pkg.id}`, me))).toBeUndefined();
    expect((await req("PUT", "/library/lib-1", me, { ...product, id: "lib-1", widthMm: 909 })).status).toBeLessThan(300);
    expect(sizeIn(await json("GET", `/drawing-packages/${pkg.id}`, me))).toBe(909);

    const first = await json("PUT", `/options/${o.id}/design`, me, { baseVersion: o.version, sizes: true, design: { ...design, products: { ...design.products, [product.id]: { ...product, depthMm: 77 } } } });
    const old = await json("PUT", `/options/${o.id}/design`, me, { baseVersion: first.version, design });
    expect(old.design.products[product.id].depthMm).toBe(77);
  });

  it("take a floor plan for a room, and sign links only to the plans they name", async () => {
    const dir = await mkdtemp(join(tmpdir(), "plans-"));
    const kept = app;
    try {
      app = createApp(h.db, { media: diskMedia(dir, "http://localhost"), mailer: false });
      const me = await signUp("draw-plan@studio.test");
      const { p, o } = await project(me);
      const pkg = await json("POST", `/projects/${p.id}/drawing-packages`, me, {});
      expect(pkg.plans).toEqual({});
      const form = await json("POST", `/drawing-packages/${pkg.id}/plan/upload`, me, { contentType: "image/svg+xml" });
      expect(form.key).toMatch(new RegExp(`^plans/${p.id}/[\\w-]+\\.svg$`));
      expect((await req("POST", `/drawing-packages/${pkg.id}/plan/upload`, me, { contentType: "text/html" })).status).toBe(400);
      const other = await signUp("draw-plan-other@studio.test");
      expect((await req("POST", `/drawing-packages/${pkg.id}/plan/upload`, other, { contentType: "image/png" })).status).toBe(404);

      const plan = (key: string) => ({ key, name: "Level 2.pdf", page: 2, width: 842, height: 595, crop: { x: 0, y: 0, width: 842, height: 595 }, mmPerUnit: 23.2, room: [] });
      const parts = [
        { id: "f", kind: "floor", optionId: o.id, plan: plan(form.key) },
        { id: "g", kind: "floor", optionId: o.id, plan: plan("avatars/someone/1.png") },
        { id: "h", kind: "floor", optionId: o.id, plan: plan("plans/../avatars/1.png") },
      ];
      const saved = await json("PATCH", `/drawing-packages/${pkg.id}`, me, { doc: { ...pkg.doc, parts } });
      expect(saved.doc.parts[0].plan).toEqual(plan(form.key));
      expect(Object.keys(saved.plans)).toEqual([form.key]);
      const sent = await json("POST", `/drawing-packages/${pkg.id}/versions`, me, version("A"));
      expect(Object.keys((await json("GET", `/drawing-packages/${pkg.id}/versions/${sent.latestVersion.id}`, me)).plans)).toEqual([form.key]);
      // The clean-up of files nothing uses leaves it alone, in the draft and in what was issued.
      expect((await referencedMediaKeys(h.db)).has(form.key)).toBe(true);
    } finally {
      app = kept;
      await rm(dir, { recursive: true, force: true });
    }
  });
});
