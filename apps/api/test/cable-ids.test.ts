import { afterAll, beforeAll, describe, expect, it } from "vitest";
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

async function signUp(email: string, extra: Record<string, unknown> = {}) {
  const res = await app.request("/auth/signup", {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-forwarded-for": email },
    body: JSON.stringify({ email, password: "plum kettle orbit 42", name: email.split("@")[0], client: "app", ...extra }),
  });
  return ((await res.json()) as { token: string }).token;
}

describe("team cable ID pattern", () => {
  it("defaults to C-###, is set by admins, and comes with each flowmap", async () => {
    const owner = await signUp("cables-owner@studio.test", { teamName: "Cable Co" });
    const { code } = await json("POST", "/team/invites", owner, { role: "member" });
    const member = await signUp("cables-member@studio.test", { inviteCode: code });
    const p = await json("POST", "/projects", owner, { name: "Hotel" });
    const room = await json("POST", `/projects/${p.id}/rooms`, owner, { name: "Ballroom" });
    const opt = await json("POST", `/rooms/${room.id}/options`, owner, { name: "Option A" });

    expect((await json("GET", "/team", owner)).settings).toEqual({});
    expect((await json("GET", `/options/${opt.id}`, owner)).cableIdPattern).toBe("C-###");

    expect((await req("PATCH", "/team/settings", member, { cableIdPattern: "X-##" })).status).toBe(403);
    expect((await req("PATCH", "/team/settings", owner, { cableIdPattern: "no number" })).status).toBe(400);
    expect(await json("PATCH", "/team/settings", owner, { cableIdPattern: "CBL-####" })).toEqual({ cableIdPattern: "CBL-####" });
    expect((await json("GET", `/options/${opt.id}`, member)).cableIdPattern).toBe("CBL-####");

    // Back to the default.
    expect(await json("PATCH", "/team/settings", owner, { cableIdPattern: null })).toEqual({});
    expect((await json("GET", `/options/${opt.id}`, owner)).cableIdPattern).toBe("C-###");
  });
});
