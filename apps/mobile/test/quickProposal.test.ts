import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { AddressInfo } from "node:net";
import { serve, type ServerType } from "@hono/node-server";
import { editQuoteLine, quoteLineForLibrary, quoteLines, removeQuoteLine } from "@signal/core";
import { openDb, seed, type DbHandle } from "@signal/db";
import { createApp } from "@signal/api/src/app";
import { ApiError, createApi } from "../src/lib/api";
import { changeTiers, createFromSketch, phonePaper, priceText, problem, readPrice, readQuantity, sketchChanged } from "../src/lib/quickProposal";
import { createStore, type KeyValue } from "../src/lib/store";
import { placeObject } from "../src/lib/surveyOps";

function memoryKv(): KeyValue {
  const data = new Map<string, string>();
  return { getItem: async (k) => data.get(k) ?? null, setItem: async (k, v) => void data.set(k, v), removeItem: async (k) => void data.delete(k), getAllKeys: async () => [...data.keys()] };
}

let h: DbHandle;
let server: ServerType;
let url: string;
beforeAll(async () => {
  h = await openDb();
  await seed(h.db);
  server = serve({ fetch: createApp(h.db, { sampleProject: false, media: false, mailer: false }).fetch, port: 0 });
  await new Promise((r) => setTimeout(r, 50));
  url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(async () => {
  server.close();
  await h.close();
});

let n = 0;
const id = () => `qptest_${++n}`;
async function phone(email: string) {
  const kv = memoryKv();
  const store = createStore(kv, { apiUrl: url, userName: "" });
  await store.load();
  await store.signUp({ name: "Asha", email, password: "copper meadow brick 9", teamName: email });
  await store.sync();
  const projectId = await store.createProject("Harbour House");
  const roomId = id();
  store.createRoom(projectId, roomId, "Boardroom", "BO-01", "meeting");
  const draw = (type: string, x: number) => {
    const r = placeObject(store.getState().rooms[roomId]!.survey, type, { x, y: 500 }, id);
    if ("error" in r) throw new Error(r.error);
    store.updateSurvey(roomId, r.design);
  };
  draw("flat_panel_display", 0);
  draw("ceiling_speaker", 900);
  draw("ceiling_speaker", 1800);
  return { store, kv, roomId, projectId, draw };
}

describe("a budget proposal on the phone", () => {
  it("goes from a sketch that was never synced to a proposal, and keeps the edits", async () => {
    const { store, kv, roomId } = await phone("quick1@example.com");
    const draft = await createFromSketch(store, roomId, { roomType: "meeting", tiers: [], paper: "Letter" });
    expect(store.getState().drafts[roomId]).toEqual(draft);
    expect(sketchChanged(store, roomId, draft)).toBe(false);

    const option = () => store.getState().options[draft.optionId]!.option;
    const line = quoteLines(option().design, "standard", option().pricing).lines.find((l) => /display/.test(l.name))!;
    store.updateOptionDesign(draft.optionId, editQuoteLine(option().design, line, { brand: "Sony", unitPrice: { amount: 99900, currency: "USD" } }, option().pricing));
    await store.saveOption(draft.optionId);
    expect(store.getState().options[draft.optionId]!.dirty).toBe(false);
    // The prices keep their currency and taxes after a save.
    expect(option().pricing?.currency).toBe("USD");
    const { html } = await store.api().proposalPrint(draft.proposalId, "points");
    expect(html).toContain("Sony");
    expect(html).toContain("$999.00");

    // The app was closed and opened again.
    const again = createStore(kv, { apiUrl: url, userName: "" });
    await again.load();
    expect(again.getState().drafts[roomId]).toEqual(draft);
    await again.logOut();
    expect(again.getState().drafts).toEqual({});
  });

  it("works an unsent one out again in place, and leaves a sent one alone", async () => {
    const { store, roomId, projectId, draw } = await phone("quick2@example.com");
    const input = { roomType: "meeting" as const, tiers: [], paper: "A4" as const };
    const first = await createFromSketch(store, roomId, input);
    draw("ptz_camera", 2700);
    expect(sketchChanged(store, roomId, first)).toBe(true);
    const second = await createFromSketch(store, roomId, input);
    expect(second.proposalId).toBe(first.proposalId);
    expect(second.surveyVersion).toBeGreaterThan(first.surveyVersion);

    const { link } = await store.api().createProposalClientLink(second.proposalId);
    expect(link!.url).toMatch(/\/p\//);
    // Even if this phone never heard it was sent.
    const third = await createFromSketch(store, roomId, input);
    expect(third.proposalId).not.toBe(first.proposalId);
    store.setDraft(roomId, { ...third, sent: true });
    expect((await createFromSketch(store, roomId, input)).proposalId).not.toBe(third.proposalId);
    expect(await store.api().proposals(projectId)).toHaveLength(3);
  });

  it("saves a line to the library under its tier, and the next proposal uses it", async () => {
    const { store, roomId } = await phone("quick3@example.com");
    const draft = await createFromSketch(store, roomId, { roomType: "meeting", tiers: [], paper: "A4" });
    const { design, pricing } = store.getState().options[draft.optionId]!.option;
    const line = quoteLines(design, "standard", pricing).lines.find((l) => /display/.test(l.name))!;
    const edited = editQuoteLine(design, line, { brand: "Sony", model: "BZ35", unitPrice: { amount: 123400, currency: "USD" } }, pricing);
    const out = quoteLineForLibrary(edited, line, "standard", undefined, () => "lib_sony")!;
    expect(out.item).toMatchObject({ id: "lib_sony", brand: "Sony", tierIds: ["standard"], itemType: line.productId });
    expect(out.item.priceBasis).toBeUndefined();
    expect(quoteLines(out.design, "standard", pricing).lines.find((l) => l.model === "BZ35")).toMatchObject({ productId: "lib_sony", estimated: false });
    await store.api().saveLibraryItems([out.item]);
    expect((await store.api().library()).find((p) => p.id === "lib_sony")?.tierIds).toEqual(["standard"]);
    // Saved again: only what the list can change is changed on the library's copy.
    const held = { ...out.item, tierRanks: { standard: 2 }, notes: "Wall mount included" };
    expect(quoteLineForLibrary(out.design, { productId: "lib_sony" }, "premium", held, id)!.item).toMatchObject({ tierRanks: { standard: 2 }, notes: "Wall mount included", tierIds: ["standard"] });

    const next = await createFromSketch(store, roomId, { roomType: "meeting", tiers: [], paper: "A4" });
    const o = store.getState().options[next.optionId]!.option;
    expect(quoteLines(o.design, "standard", o.pricing).lines.find((l) => l.model === "BZ35")?.unitPrice.amount).toBe(123400);
    expect(quoteLines(removeQuoteLine(o.design, quoteLines(o.design, "standard", o.pricing).lines[0]!, o.pricing), "standard", o.pricing).lines.length).toBeGreaterThan(0);
  });

  it("changes the tiers shown without touching the list", async () => {
    const { store, roomId } = await phone("quick4@example.com");
    const draft = await createFromSketch(store, roomId, { roomType: "meeting", tiers: [], paper: "A4" });
    await changeTiers(store, roomId, draft, ["standard", "premium"]);
    expect((await store.api().proposal(draft.proposalId)).doc.budgetTiers).toEqual({ show: true, shown: ["standard", "premium"] });
    expect(store.getState().drafts[roomId]!.tiers).toEqual(["standard", "premium"]);
  });

  it("says what went wrong in plain words", () => {
    expect(problem(new TypeError("Network request failed"))).toMatch(/needs a connection/);
    const limit = problem(new ApiError(402, "Upgrade to Pro for unlimited proposals", {}));
    expect(limit).not.toMatch(/upgrade/i);
  });

  it("reads and shows prices and amounts", () => {
    expect(priceText({ amount: 160000, currency: "USD" })).toBe("1600");
    expect(priceText({ amount: 850, currency: "USD" })).toBe("8.50");
    expect(priceText({ amount: 0, currency: "USD" })).toBe("");
    expect(readPrice("8,50", "EUR")).toEqual({ amount: 850, currency: "EUR" });
    expect(readPrice("", "EUR")).toEqual({ amount: 0, currency: "EUR" });
    expect(readPrice("abc", "EUR")).toBeNull();
    expect([readQuantity("2"), readQuantity("12,5"), readQuantity("0"), readQuantity("")]).toEqual([2, 12.5, null, null]);
    expect([phonePaper("en-US"), phonePaper("en-IN"), phonePaper("de-DE"), phonePaper("en")]).toEqual(["Letter", "A4", "A4", "A4"]);
  });
});
