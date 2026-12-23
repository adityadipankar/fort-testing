import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { SAMPLE_PRODUCTS, embedProducts, productLookup, sampleDesign } from "@signal/core";
import { openDb, seed, type DbHandle } from "@signal/db";
import { createApp } from "../src/app";
import { acceptancesForBilling } from "../src/invoices";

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

describe("proposals", () => {
  it("start with only what was picked, in room order, ignoring ids from other projects", async () => {
    const me = await signUp("prop-pick@studio.test");
    const p = await json("POST", "/projects", me, { name: "Pick" });
    const hall = await json("POST", `/projects/${p.id}/rooms`, me, { name: "Hall" });
    const a = await json("POST", `/rooms/${hall.id}/options`, me, { name: "Option A" });
    const b = await json("POST", `/rooms/${hall.id}/options`, me, { name: "Option B" });
    const elsewhere = await json("POST", "/projects", me, { name: "Elsewhere" });
    const far = await json("POST", `/rooms/${(await json("POST", `/projects/${elsewhere.id}/rooms`, me, { name: "Far" })).id}/options`, me, { name: "Far A" });
    // Option A has a BOM; Option B doesn't, so it gets no BOM page even when asked.
    await json("PUT", `/options/${a.id}/design`, me, { baseVersion: a.version, design: { ...a.design, bom: { name: "A BOM", createdAt: "2026-12-21T00:00:00Z" } } });

    const prop = await json("POST", `/projects/${p.id}/proposals`, me, {
      include: { sketches: [hall.id], flowmaps: [b.id, far.id], boms: [a.id, b.id], contents: false, investment: true, acceptance: false },
      paper: "Letter",
      orientation: "portrait",
    });
    expect([prop.doc.paper, prop.doc.orientation]).toEqual(["Letter", "portrait"]);
    const blocks = prop.doc.blocks.map((x: { kind: string; optionId?: string }) => `${x.kind}${x.optionId ? `:${x.optionId === a.id ? "A" : x.optionId === b.id ? "B" : "?"}` : ""}`);
    // The hall's sketch is empty, so it isn't added; Far A is another project's; B has no BOM.
    expect(blocks).toEqual(["bom:A", "flowmap:B", "investment"]);
  });

  it("start with the team's own header and footer, and keep them when the team changes its mind", async () => {
    const me = await signUp("prop-lines@studio.test");
    const p = await json("POST", "/projects", me, { name: "Lines" });
    const make = async () => (await json("POST", `/projects/${p.id}/proposals`, me, {})) as { id: string; doc: { header?: unknown; footer?: unknown } };
    const plain = await make();
    expect([plain.doc.header, plain.doc.footer]).toEqual([undefined, undefined]);

    const off = { show: false, kind: "page", text: "" };
    const header = { left: { show: true, kind: "company", text: "" }, middle: off, right: { show: true, kind: "custom", text: "Confidential" } };
    const footer = { website: true, other: { ...off, show: true } };
    expect((await req("PATCH", "/team/settings", me, { proposalHeader: header, proposalFooter: footer })).status).toBe(200);
    const mine = await make();
    expect([mine.doc.header, mine.doc.footer]).toEqual([header, footer]);

    await req("PATCH", "/team/settings", me, { proposalHeader: null, proposalFooter: null });
    expect((await json("GET", `/proposals/${mine.id}`, me)).doc.footer).toEqual(footer);
    expect((await make()).doc.footer).toBeUndefined();
  });

  it("carry the owning team's company details, as they are in settings now", async () => {
    const me = await signUp("prop-company@studio.test");
    const p = await json("POST", "/projects", me, { name: "Company" });
    const made = await json("POST", `/projects/${p.id}/proposals`, me, {});
    expect(made.company).toMatchObject({ name: "prop-company@studio.test", details: {} });
    expect(made.company.teamId).toBeTruthy();
    const company = { legalName: "Northlight AV Ltd", address: "14 Harbour Street", website: "northlight.example" };
    await req("PATCH", "/team/invoicing", me, { company });
    expect((await json("GET", `/proposals/${made.id}`, me)).company.details).toEqual(company);
  });

  it("start from the project's rooms, save edits, and stay inside the project", async () => {
    const me = await signUp("prop-owner@studio.test");
    const other = await signUp("prop-other@elsewhere.test");
    const p = await json("POST", "/projects", me, { name: "Refit" });
    const room = await json("POST", `/projects/${p.id}/rooms`, me, { name: "Hall" });
    const opt = await json("POST", `/rooms/${room.id}/options`, me, { name: "Option A" });
    expect(opt.id).toBeTruthy();

    const created = await req("POST", `/projects/${p.id}/proposals`, me, {});
    expect(created.status).toBe(201);
    const prop = await created.json();
    expect(prop.name).toBe("Proposal");
    expect(prop.madeWith).toBe(false); // a new team starts on the Pro trial, so no "Made with" footer
    const kinds = prop.doc.blocks.map((b: { kind: string }) => b.kind);
    // A new flowmap has no BOM yet, so no BOM page.
    expect(kinds).toEqual(["contents", "flowmap", "investment", "acceptance"]);

    const doc = {
      ...prop.doc,
      paper: "A3",
      booklet: true,
      cover: { ...prop.doc.cover, imageKey: "proposals/someone-else/x.jpg" },
      blocks: [{ id: "t1", kind: "text", title: "Intro", background: { imageKey: "proposals/someone-else/bg.jpg" }, body: { type: "doc", content: [{ type: "image", attrs: { key: "images/x.jpg" } }, { type: "paragraph", content: [{ type: "text", text: "Hi" }] }] } }, ...prop.doc.blocks],
    };
    const saved = await json("PATCH", `/proposals/${prop.id}`, me, { name: "Client issue", doc });
    expect(saved.name).toBe("Client issue");
    expect(saved.doc.paper).toBe("A3");
    expect(saved.doc.cover.imageKey).toBeNull(); // not this project's
    expect(saved.doc.blocks[0].body.content).toHaveLength(1); // foreign image dropped
    expect(saved.doc.blocks[0].background).toBeUndefined(); // so is a foreign background
    const own = { imageKey: `proposals/${p.id}/bg.jpg` };
    const withOwn = { ...saved.doc, blocks: saved.doc.blocks.map((b: { kind: string }) => (b.kind === "text" ? { ...b, background: own } : b)) };
    expect((await json("PATCH", `/proposals/${prop.id}`, me, { doc: withOwn })).doc.blocks[0].background).toEqual(own);

    expect((await json("GET", `/projects/${p.id}/proposals`, me)).map((x: { name: string }) => x.name)).toEqual(["Client issue"]);
    expect((await req("GET", `/proposals/${prop.id}`, other)).status).toBe(404);
    expect((await req("PATCH", `/proposals/${prop.id}`, me, { doc: { ...doc, paper: "B9" } })).status).toBe(400);

    const copy = await (await req("POST", `/proposals/${prop.id}/duplicate`, me)).json();
    expect(copy.name).toBe("Client issue copy");
    expect((await req("DELETE", `/proposals/${copy.id}`, me)).status).toBe(200);
    expect((await json("GET", `/projects/${p.id}/proposals`, me))).toHaveLength(1);
  });

  it("come along when the project is copied, showing the copied rooms and flowmaps", async () => {
    const me = await signUp("prop-copy@studio.test");
    const p = await json("POST", "/projects", me, { name: "Atrium" });
    const room = await json("POST", `/projects/${p.id}/rooms`, me, { name: "Lobby" });
    const kept = await json("POST", `/rooms/${room.id}/options`, me, { name: "Option A" });
    const binned = await json("POST", `/rooms/${room.id}/options`, me, { name: "Option B" });
    const prop = await json("POST", `/projects/${p.id}/proposals`, me, {});
    const doc = {
      ...prop.doc,
      blocks: [
        ...prop.doc.blocks.filter((b: { optionId?: string }) => !b.optionId),
        { id: "f1", kind: "flowmap", optionId: kept.id },
        { id: "b1", kind: "bom", optionId: kept.id },
        { id: "s1", kind: "sketch", roomId: room.id },
        { id: "bl1", kind: "blank" },
        { id: "f2", kind: "flowmap", optionId: binned.id },
        { id: "t1", kind: "text", title: "Scope", body: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Lobby screens" }] }] } },
      ],
    };
    await json("PATCH", `/proposals/${prop.id}`, me, { name: "For the board", doc: { ...doc, cover: { ...doc.cover, preset: "town-hall", imageFit: "full" } } });
    expect((await req("POST", `/options/${binned.id}/trash`, me)).status).toBe(200);

    const copy = await json("POST", `/projects/${p.id}/duplicate`, me);
    const [listed] = await json("GET", `/projects/${copy.id}/proposals`, me);
    expect(listed.name).toBe("For the board");
    const copied = await json("GET", `/proposals/${listed.id}`, me);
    const tree = await json("GET", `/projects/${copy.id}`, me);
    const newRoom = tree.rooms[0];
    const newOption = newRoom.options[0];
    expect(newRoom.id).not.toBe(room.id);
    expect(newOption.id).not.toBe(kept.id);
    const blocks = copied.doc.blocks as { kind: string; roomId?: string; optionId?: string; title?: string }[];
    // The trashed flowmap wasn't copied, so its part is left out; the rest point at the copies.
    expect(blocks.filter((b) => b.optionId).map((b) => b.optionId)).toEqual([newOption.id, newOption.id]);
    expect(blocks.find((b) => b.kind === "sketch")?.roomId).toBe(newRoom.id);
    expect(blocks.find((b) => b.kind === "text")?.title).toBe("Scope");
    expect(blocks.filter((b) => b.kind === "blank")).toHaveLength(1);
    expect(copied.doc.cover).toMatchObject({ preset: "town-hall", imageFit: "full" });
    // The original is untouched.
    expect((await json("GET", `/proposals/${prop.id}`, me)).doc.blocks).toHaveLength(doc.blocks.length);
  });
});

describe("proposal client links", () => {
  const open = (method: string, path: string, body?: unknown) =>
    app.request(path, {
      method,
      headers: { "x-forwarded-for": "203.0.113.9", ...(body === undefined ? {} : { "Content-Type": "application/json" }) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  const sign = (name: string) => ({ name, initials: name.split(" ").map((w) => w[0]).join(""), signature: name, agree: true as const });

  it("let a client read the proposal and accept it without an account, until the link is withdrawn", async () => {
    const me = await signUp("link-owner@studio.test");
    const stranger = await signUp("link-stranger@elsewhere.test");
    const p = await json("POST", "/projects", me, { name: "Atrium", client: "Northwind" });
    const prop = await json("POST", `/projects/${p.id}/proposals`, me, {});

    // Someone outside the project can't make one (it looks missing to them).
    expect((await req("POST", `/proposals/${prop.id}/client-link`, stranger)).status).toBe(404);

    const made = await req("POST", `/proposals/${prop.id}/client-link`, me);
    expect(made.status).toBe(201);
    const { link } = await made.json();
    expect(link.token).toMatch(/^[A-Za-z0-9_-]{20,}$/);
    expect(link.url).toContain(`/p/${link.token}`);
    // Asking again returns the same link.
    expect((await json("POST", `/proposals/${prop.id}/client-link`, me)).link.token).toBe(link.token);

    const view = await open("GET", `/p/${link.token}`);
    expect(view.status).toBe(200);
    const page = await view.json();
    expect(page.project.name).toBe("Atrium");
    expect(page.html).toContain("Accepted for Northwind");
    expect(page.accepted).toBeNull();

    expect((await open("POST", `/p/${link.token}/accept`, { name: "" })).status).toBe(400);
    // Without initials, a signature or ticking the terms, nothing is accepted.
    expect((await open("POST", `/p/${link.token}/accept`, { name: "Dana Reyes", signature: "Dana Reyes", agree: true })).status).toBe(400);
    expect((await open("POST", `/p/${link.token}/accept`, { name: "Dana Reyes", initials: "DR", agree: true })).status).toBe(400);
    expect((await open("POST", `/p/${link.token}/accept`, { name: "Dana Reyes", initials: "DR", signature: "Dana Reyes", agree: false })).status).toBe(400);
    const accepted = await (await open("POST", `/p/${link.token}/accept`, { ...sign("Dana Reyes"), email: "dana@northwind.test" })).json();
    expect(accepted.accepted.name).toBe("Dana Reyes");
    expect(accepted.html).toContain("Dana Reyes");
    expect((await open("POST", `/p/${link.token}/accept`, sign("Someone else"))).status).toBe(409);

    // The team sees it, and the audit log has who, and from where.
    const status = await json("GET", `/proposals/${prop.id}/client-link`, me);
    expect(status.accepted.name).toBe("Dana Reyes");
    const log = await json("GET", "/team/audit", me);
    const line = log.events.find((e: { action: string }) => e.action === "project.proposal_accepted");
    expect(line.details.ip).toBe("203.0.113.9");

    expect((await req("DELETE", `/proposals/${prop.id}/client-link`, me)).status).toBe(200);
    expect((await open("GET", `/p/${link.token}`)).status).toBe(404);
    expect((await open("POST", `/p/${link.token}/accept`, sign("Late"))).status).toBe(404);
    // Withdrawing doesn't undo the acceptance.
    expect((await json("GET", `/proposals/${prop.id}/client-link`, me)).accepted.name).toBe("Dana Reyes");
  });

  it("keep a signed record with the terms, a hash and the priced lines, refuse expired proposals and take a new baseline after a change", async () => {
    const me = await signUp("link-signed@studio.test");
    const p = await json("POST", "/projects", me, { name: "Signed", client: "Contoso" });
    const room = await json("POST", `/projects/${p.id}/rooms`, me, { name: "Boardroom" });
    const opt = await json("POST", `/rooms/${room.id}/options`, me, { name: "Option A" });
    const design = { ...embedProducts(sampleDesign(), productLookup(SAMPLE_PRODUCTS)), bom: { name: "Boardroom BOM", createdAt: "2026-12-21T00:00:00Z" } };
    await json("PUT", `/options/${opt.id}/design`, me, { baseVersion: opt.version, design });
    const prop = await json("POST", `/projects/${p.id}/proposals`, me, {});
    const terms = { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Net 30 from handover." }] }] };
    // Expired yesterday: the client sees it, but can't accept.
    const yesterday = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);
    await json("PATCH", `/proposals/${prop.id}`, me, { doc: { ...prop.doc, validUntil: yesterday, terms } });
    const { link } = await json("POST", `/proposals/${prop.id}/client-link`, me);
    const ip = (n: number) => ({ "x-forwarded-for": `198.51.100.${n}` });
    const at = (method: string, path: string, body: unknown, n: number) =>
      app.request(path, { method, headers: { ...ip(n), "Content-Type": "application/json", "User-Agent": "TestBrowser/1.0" }, body: JSON.stringify(body) });
    const page = await (await app.request(`/p/${link.token}`)).json();
    expect(page).toMatchObject({ expired: true, validUntil: yesterday, accepted: null });
    expect(page.termsHtml).toBe("<p>Net 30 from handover.</p>");
    const late = await at("POST", `/p/${link.token}/accept`, sign("Erin Cho"), 1);
    expect(late.status).toBe(410);
    expect((await late.json()).error).toContain("expired");

    // Valid for a year: accepted, with the whole record.
    const later = new Date(Date.now() + 365 * 86_400_000).toISOString().slice(0, 10);
    const now = (await json("GET", `/proposals/${prop.id}`, me)).doc;
    await json("PATCH", `/proposals/${prop.id}`, me, { doc: { ...now, validUntil: later } });
    const ok = await at("POST", `/p/${link.token}/accept`, { ...sign("Erin Cho"), email: "Erin@Contoso.test" }, 2);
    expect(ok.status).toBe(200);
    const done = await ok.json();
    expect(done.accepted).toMatchObject({ name: "Erin Cho", initials: "EC" });
    expect(done.changedSinceAccepted).toBe(false);
    expect(done.html).toContain('<div class="name signature">Erin Cho</div>');

    const status = await json("GET", `/proposals/${prop.id}/client-link`, me);
    expect(status.acceptances).toHaveLength(1);
    const rec = status.acceptances[0];
    expect(rec).toMatchObject({ name: "Erin Cho", initials: "EC", email: "erin@contoso.test", signature: "Erin Cho", terms: "Net 30 from handover.", validUntil: later, ip: "198.51.100.2", userAgent: "TestBrowser/1.0" });
    expect(rec.htmlHash).toMatch(/^[0-9a-f]{64}$/);
    expect(rec.snapshot.groups).toHaveLength(1);
    expect(rec.snapshot.groups[0].optionId).toBe(opt.id);
    expect(rec.snapshot.groups[0].lines.length).toBeGreaterThan(0);
    expect(rec.snapshot.total.amount).toBeGreaterThan(0);
    // Once accepted, accepting again is refused until something changes.
    expect((await at("POST", `/p/${link.token}/accept`, sign("Erin Cho"), 3)).status).toBe(409);

    // The flowmap changes and the team adds a change order: the client accepts again, and that's the new baseline.
    const o = await json("GET", `/options/${opt.id}`, me);
    const fewer = { ...o.design, objects: o.design.objects.slice(1) };
    await json("PUT", `/options/${opt.id}/design`, me, { baseVersion: o.version, design: fewer });
    const withCo = (await json("GET", `/proposals/${prop.id}`, me)).doc;
    await json("PATCH", `/proposals/${prop.id}`, me, { doc: { ...withCo, blocks: [...withCo.blocks, { id: "co1", kind: "changeOrder", acceptanceId: rec.id }] } });
    const before = await (await app.request(`/p/${link.token}`)).json();
    expect(before.changedSinceAccepted).toBe(true);
    expect(before.html).toContain("Change order 1");
    expect((await at("POST", `/p/${link.token}/accept`, sign("Erin Cho"), 4)).status).toBe(200);
    const after = await json("GET", `/proposals/${prop.id}/client-link`, me);
    expect(after.acceptances).toHaveLength(2);
    expect(after.acceptances[1].id).toBe(rec.id);
    expect(after.acceptances[0].snapshot.total.amount).toBeLessThan(rec.snapshot.total.amount);
    expect((await (await app.request(`/p/${link.token}`)).json()).changedSinceAccepted).toBe(false);

    // Invoicing reads the same acceptances: the first is what's billed in stages, the second a change order.
    const first = after.acceptances[1];
    const second = after.acceptances[0];
    const billing = await json("GET", `/proposals/${prop.id}/billing`, me);
    expect(billing.accepted).toMatchObject({ id: first.id, total: first.snapshot.total.amount, currency: first.snapshot.total.currency });
    expect(billing.changeOrders).toHaveLength(1);
    expect(billing.changeOrders[0]).toMatchObject({ id: second.id, index: 1, delta: { total: second.snapshot.total.amount - first.snapshot.total.amount } });
    const deposit = await req("POST", `/proposals/${prop.id}/billing/${billing.schedule.stages[0].id}/invoice`, me);
    expect(deposit.status).toBe(201);
    expect(await deposit.json()).toMatchObject({ kind: "stage", acceptanceId: first.id });
    const co = await req("POST", `/projects/${p.id}/invoices`, me, { proposalId: prop.id, acceptanceId: second.id });
    expect(co.status).toBe(201);
    expect(await co.json()).toMatchObject({ kind: "change_order", acceptanceId: second.id, total: second.snapshot.total.amount - first.snapshot.total.amount });
    // The original acceptance isn't a change order.
    expect((await req("POST", `/projects/${p.id}/invoices`, me, { proposalId: prop.id, acceptanceId: first.id })).status).toBe(409);
  });

  it("turn stored acceptances into billing entries: oldest first, change orders with their difference", () => {
    const usd = (amount: number) => ({ amount, currency: "USD" });
    const snap = (sub: number) => ({ groups: [], subtotal: usd(sub), taxes: [{ name: "Tax", percent: 10, amount: usd(sub / 10) }], total: usd(sub + sub / 10) });
    const rows = acceptancesForBilling([
      { id: "b", at: "2026-12-22T00:00:00Z", name: "B", email: "", snapshot: snap(12_000) },
      { id: "a", at: "2026-12-21T00:00:00Z", name: "A", email: "a@x.test", snapshot: snap(10_000) },
    ]);
    expect(rows.map((r) => [r.id, r.index])).toEqual([["a", 0], ["b", 1]]);
    expect(rows[0]).toMatchObject({ currency: "USD", subtotal: 10_000, total: 11_000, taxes: [{ name: "Tax", percent: 10, amount: 1_000 }] });
    expect(rows[0]!.delta).toBeUndefined();
    expect(rows[1]!.delta).toEqual({ subtotal: 2_000, taxes: [{ name: "Tax", percent: 10, amount: 200 }], total: 2_200 });
  });
});
