import { createApi, type Api } from "@signal/client";
import { describe, expect, it } from "vitest";
import { API_EVENTS, isNamedPage, screenName, withTracking } from "../src/analytics";

const fakeApi = {
  signUp: async () => ({ session: {} }),
  logIn: async () => {
    throw new Error("wrong password");
  },
  saveDesign: async () => ({}),
  exported: async () => undefined,
  search: async () => ({ projects: [1, 2], rooms: [3] }),
  me: async () => ({}),
  googleUrl: () => "https://x/auth/google",
} as unknown as Api;

function setup() {
  const sent: [string, unknown][] = [];
  const api = withTracking(fakeApi, API_EVENTS, (n, p) => sent.push([n, p]));
  return { api, sent };
}

describe("withTracking", () => {
  it("sends an event after a successful call, with safe parameters only", async () => {
    const { api, sent } = setup();
    await api.signUp({ email: "a@b.c", password: "x", name: "A", inviteCode: "inv" });
    await api.exported("option", "opt_1", "dxf", "flowmap");
    await api.search("meeting room");
    expect(sent).toEqual([
      ["sign_up", { method: "email", invited: true }],
      ["export", { item_kind: "option", format: "dxf", what: "flowmap" }],
      ["search", { search_term: "meeting room", results: 3 }],
    ]);
  });

  it("sends nothing when the call fails, and still rejects", async () => {
    const { api, sent } = setup();
    await expect(api.logIn("a@b.c", "x")).rejects.toThrow("wrong password");
    expect(sent).toEqual([]);
  });

  it("counts design edits once per document", async () => {
    const { api, sent } = setup();
    await api.saveDesign("opt_a", 1, {} as never);
    await api.saveDesign("opt_a", 2, {} as never);
    await api.saveDesign("opt_b", 1, {} as never);
    expect(sent.map((s) => s[0])).toEqual(["design_edit", "design_edit"]);
  });

  it("leaves untracked and sync methods working", async () => {
    const { api, sent } = setup();
    expect(await api.me()).toEqual({});
    expect(api.googleUrl()).toBe("https://x/auth/google");
    expect(sent).toEqual([]);
  });

  it("only maps methods the client really has", () => {
    // Guards against a renamed API method silently losing its event.
    const real = new Set(Object.keys(createApi("http://localhost")));
    expect(Object.keys(API_EVENTS).filter((k) => !real.has(k))).toEqual([]);
  });
});

describe("screenName", () => {
  it("names screens without ids", () => {
    expect(screenName("/options/opt_1/bom")).toBe("BOM");
    expect(screenName("/")).toBe("Recent");
    expect(screenName("/something")).toBe("/something");
  });
});

describe("Clarity masking", () => {
  it("masks the whole app, so customer data stays out of session recordings", async () => {
    const { readFileSync } = await import("node:fs");
    const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
    expect(html).toMatch(/<body[^>]*data-clarity-mask="true"/);
  });
});

describe("isNamedPage", () => {
  it("covers files and client links, and no dashboard page", () => {
    for (const p of ["/options/o1", "/options/o1/bom", "/boms/b1", "/proposals/p1", "/invoices/i1", "/rooms/r1/survey", "/review/t", "/p/t", "/i/t"]) expect(isNamedPage(p), p).toBe(true);
    for (const p of ["/", "/invoices", "/projects", "/projects/p1", "/team/people", "/privacy", "/pay"]) expect(isNamedPage(p), p).toBe(false);
  });
});
