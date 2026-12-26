import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { openDb, seed, type DbHandle } from "@signal/db";
import { createApp } from "../src/app";
import type { Mail } from "../src/mail";

const sent: Mail[] = [];
let fail = false;
let h: DbHandle;
let app: ReturnType<typeof createApp>;
let token = "";
const post = (body: unknown, as = token) =>
  app.request("/me/feedback", { method: "POST", headers: { "Content-Type": "application/json", ...(as ? { Authorization: `Bearer ${as}` } : {}) }, body: JSON.stringify(body) });

beforeAll(async () => {
  h = await openDb();
  await seed(h.db);
  app = createApp(h.db, {
    media: false,
    appUrl: "https://app.test",
    mailer: async (m) => {
      if (fail) throw new Error("down");
      sent.push(m);
    },
  });
  const res = await app.request("/auth/signup", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: "ana@feedback.test", password: "plum kettle orbit 42", name: "Ana", client: "app" }) });
  token = ((await res.json()) as { token: string }).token;
});
afterAll(() => h.close());

describe("feedback", () => {
  it("reaches our inbox with who sent it, from where, and where to reply", async () => {
    sent.length = 0;
    expect((await post({ kind: "improve", message: "Doors <b>jump</b>", replyTo: "ana@work.test", from: "/drawings/dp_1" })).status).toBe(200);
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ to: "hey@rigg.design", replyTo: "ana@work.test", subject: "Feedback: something to fix or improve" });
    expect(sent[0]!.text).toContain("ana@feedback.test");
    expect(sent[0]!.text).toContain("https://app.test/drawings/dp_1");
    expect(sent[0]!.html).not.toContain("<b>");
  });
  it("says so when they don't want a reply", async () => {
    sent.length = 0;
    await post({ kind: "positive", message: "Love it" });
    expect(sent[0]!.replyTo).toBeUndefined();
    expect(sent[0]!.text).toContain("don't want a reply");
  });
  it("takes no empty message, bad address or outside link, and nobody signed out", async () => {
    for (const bad of [{ kind: "positive", message: "  " }, { message: "Hi" }, { kind: "positive", message: "Hi", replyTo: "nope" }, { kind: "positive", message: "Hi", from: "https://evil.test" }]) expect((await post(bad)).status).toBe(400);
    expect((await post({ kind: "positive", message: "Hi" }, "")).status).toBe(401);
  });
  it("says when it couldn't be sent, and stops a flood", async () => {
    fail = true;
    expect((await post({ kind: "positive", message: "Hi" })).status).toBe(502);
    fail = false;
    const codes: number[] = [];
    for (let i = 0; i < 10; i++) codes.push((await post({ kind: "positive", message: "Hi" })).status);
    expect(codes[0]).toBe(200);
    expect(codes.at(-1)).toBe(429);
  });
});
