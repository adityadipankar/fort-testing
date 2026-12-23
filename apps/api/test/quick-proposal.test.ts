import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Product, RoomDesign, editQuoteLine, getObjectType, quoteLines, type Pricing } from "@signal/core";
import { openDb, seed, type DbHandle } from "@signal/db";
import { createApp } from "../src/app";

interface QuickProposal {
  option: { id: string; name: string; version: number; design: RoomDesign; pricing: Pricing };
  proposalId: string;
  drawn: boolean;
  tiers: { id: string; name: string; total: { amount: number; currency: string } | null }[];
}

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

const KIT = { flat_panel_display: 1, ptz_camera: 1, ceiling_mic_array: 1, ceiling_speaker: 4, table_box: 1 };
function survey(kit: Record<string, number>): RoomDesign {
  return RoomDesign.parse({
    areas: [
      { id: "wall", name: "North wall", kind: "wall" },
      { id: "ceiling", name: "Ceiling", kind: "ceiling" },
      { id: "table", name: "Table", kind: "table" },
      { id: "floor", name: "Floor", kind: "floor" },
    ],
    objects: Object.entries(kit).flatMap(([type, n]) =>
      Array.from({ length: n }, (_, i) => {
        const t = getObjectType(type)!;
        return { id: `${type}${i}`, ref: `${t.refPrefix}-0${i + 1}`, name: `${t.label} ${i + 1}`, objectType: type, mount: t.defaultMount, placement: { kind: "area", areaId: t.defaultMount, position: { x: 900 * i, y: 400 } } };
      }),
    ),
  });
}
async function room(me: string, kit: Record<string, number> = KIT) {
  const p = await json("POST", "/projects", me, { name: "Harbour House", client: "Northwind" });
  const r = await json("POST", `/projects/${p.id}/rooms`, me, { name: "Boardroom" });
  await json("PUT", `/rooms/${r.id}/survey`, me, { baseVersion: r.surveyVersion, survey: survey(kit) });
  return { projectId: p.id as string, roomId: r.id as string };
}

describe("a budget proposal from a sketch", () => {
  it("makes the flowmap, the BOM and the proposal in one go", async () => {
    const me = await signUp("quick@studio.test");
    const { projectId, roomId } = await room(me);
    const preview = await json("POST", `/rooms/${roomId}/quick-proposal/preview`, me, { roomType: "meeting" });
    expect(preview).toMatchObject({ drawn: true, tiers: [{ id: "standard", total: { currency: "USD" } }] });
    expect(await json("GET", `/projects/${projectId}/proposals`, me)).toEqual([]);

    const res = await req("POST", `/rooms/${roomId}/quick-proposal`, me, { roomType: "meeting", paper: "Letter" });
    expect(res.status).toBe(201);
    const made = (await res.json()) as QuickProposal;
    expect(made.option).toMatchObject({ name: "Indicative", design: { bom: { name: "Indicative BOM" } } });
    expect(made.tiers).toEqual(preview.tiers);
    const p = await json("GET", `/proposals/${made.proposalId}`, me);
    expect(p).toMatchObject({ name: "Boardroom budget", doc: { paper: "Letter", cover: { title: "Boardroom", subtitle: "Harbour House", preset: "meeting-room", imageFit: "full" } } });
    expect(p.doc.blocks.map((b: { kind: string }) => b.kind)).toEqual(["contents", "sketch", "flowmap", "bom", "investment"]);
    // The room now is what was confirmed.
    expect((await json("GET", `/rooms/${roomId}`, me)).type).toBe("meeting");

    const print = await json("GET", `/proposals/${made.proposalId}/print?units=points`, me);
    expect(print.html).toContain("Budget estimate");
    expect(print.html).toContain("Flowmap · Indicative*");
    expect(print.html).toContain("*Indicative flowmap, based on our understanding of the room.");
    expect(print.html).not.toContain("Indicative total");
    expect(print.html).toContain(">Assumed<");
    expect(print.pageCount).toBeGreaterThanOrEqual(6);
  });

  it("prints what the list says after an edit", async () => {
    const me = await signUp("quick-edit@studio.test");
    const { roomId } = await room(me);
    const { option, proposalId } = (await json("POST", `/rooms/${roomId}/quick-proposal`, me, { roomType: "meeting" })) as QuickProposal;
    const tv = quoteLines(option.design, "standard", option.pricing).lines.find((l) => /65"/.test(l.name))!;
    const design = editQuoteLine(option.design, tv, { brand: "Sony", model: "FW-65BZ35", unitPrice: { amount: 123400, currency: "USD" } }, option.pricing);
    const saved = await req("PUT", `/options/${option.id}/design`, me, { baseVersion: option.version, design });
    expect(saved.status).toBe(200);
    const { html } = await json("GET", `/proposals/${proposalId}/print`, me);
    expect(html).toContain("Sony FW-65BZ35");
    expect(html).toContain("$1,234.00");
    // The PDF's total is the list's.
    expect(html).toContain((quoteLines(design, "standard", option.pricing).total!.amount / 100).toLocaleString("en-US", { style: "currency", currency: "USD" }));
  });

  it("works it out again in place, until it has been sent", async () => {
    const me = await signUp("quick-again@studio.test");
    const { projectId, roomId } = await room(me);
    const first = (await json("POST", `/rooms/${roomId}/quick-proposal`, me, { roomType: "meeting" })) as QuickProposal;
    const replace = { optionId: first.option.id, proposalId: first.proposalId };
    const r = await json("GET", `/rooms/${roomId}`, me);
    await json("PUT", `/rooms/${roomId}/survey`, me, { baseVersion: r.surveyVersion, survey: survey({ ...KIT, flat_panel_display: 2 }) });
    const again = (await json("POST", `/rooms/${roomId}/quick-proposal`, me, { roomType: "auditorium", replace })) as QuickProposal;
    expect([again.option.id, again.proposalId, again.drawn]).toEqual([first.option.id, first.proposalId, false]);
    expect(again.option.version).toBeGreaterThan(first.option.version);
    expect(again.option.design.objects.filter((o) => o.objectType === "flat_panel_display")).toHaveLength(2);
    expect(await json("GET", `/projects/${projectId}/proposals`, me)).toHaveLength(1);
    // No drawing, so nothing says there is one.
    const { html } = await json("GET", `/proposals/${first.proposalId}/print`, me);
    expect(html).not.toContain("Indicative flowmap");
    expect(html).toContain("1 room, bill of materials");

    await json("POST", `/proposals/${first.proposalId}/client-link`, me);
    expect((await req("POST", `/rooms/${roomId}/quick-proposal`, me, { roomType: "meeting", replace })).status).toBe(409);
    const next = (await json("POST", `/rooms/${roomId}/quick-proposal`, me, { roomType: "meeting" })) as QuickProposal;
    expect(next.option.name).toBe("Indicative 2");
    // Someone else's ids don't work.
    const other = await room(me);
    expect((await req("POST", `/rooms/${other.roomId}/quick-proposal`, me, { roomType: "meeting", replace })).status).toBe(404);
  });

  it("shows the client only the tiers picked, and can't be accepted online", async () => {
    const me = await signUp("quick-tiers@studio.test");
    const ports = getPorts();
    const tv = (id: string, budgetTier: string, amount: number) =>
      json("POST", "/library/save", me, { items: [Product.parse({ id, brand: "Brand", model: id, name: '65" display', category: "display", itemType: "type_display_65", budgetTier, unitPrice: { amount, currency: "USD" }, ports })] });
    await tv("basic", "essential", 90000);
    await tv("mid", "standard", 200000);
    await tv("lux", "premium", 700000);
    const { roomId } = await room(me);
    const preview = await json("POST", `/rooms/${roomId}/quick-proposal/preview`, me, { roomType: "meeting" });
    expect(preview.tiers.map((t: { id: string }) => t.id)).toEqual(["essential", "standard", "premium"]);

    const one = (await json("POST", `/rooms/${roomId}/quick-proposal`, me, { roomType: "meeting", tiers: ["premium"] })) as QuickProposal;
    const only = (await json("GET", `/proposals/${one.proposalId}/print`, me)).html as string;
    expect(only).toContain("Brand lux");
    expect(only).not.toContain("Brand mid");
    expect(only).not.toContain("Budget tiers");

    const two = (await json("POST", `/rooms/${roomId}/quick-proposal`, me, { roomType: "meeting", tiers: ["essential", "premium"] })) as QuickProposal;
    const both = (await json("GET", `/proposals/${two.proposalId}/print`, me)).html as string;
    expect(both).toContain("Budget tiers");
    expect(both).toContain("Brand basic");
    expect(both).toContain("Brand lux");
    expect(both).not.toContain("Brand mid");

    const { link } = await json("POST", `/proposals/${two.proposalId}/client-link`, me);
    const seen = await (await app.request(`/p/${link.token}`)).json();
    expect(seen.canAccept).toBe(false);
    const accept = await app.request(`/p/${link.token}/accept`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: "Dana", initials: "D", signature: "Dana", agree: true }) });
    expect(accept.status).toBe(403);
  });

  it("needs equipment on the sketch and the right to edit", async () => {
    const me = await signUp("quick-none@studio.test");
    const { roomId } = await room(me, {});
    expect((await req("POST", `/rooms/${roomId}/quick-proposal`, me, { roomType: "meeting" })).status).toBe(422);
    const stranger = await signUp("quick-stranger@studio.test");
    expect((await req("POST", `/rooms/${roomId}/quick-proposal`, stranger, { roomType: "meeting" })).status).toBe(404);
  });
});

function getPorts() {
  return [
    { name: "HDMI 1", signal: "hdmi", direction: "in" },
    { name: "HDMI 2", signal: "hdmi", direction: "in" },
    { name: "LAN", signal: "ethernet", direction: "bidirectional" },
    { name: "Power", signal: "power", direction: "in" },
  ];
}
