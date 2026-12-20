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
async function signUp(email: string) {
  const res = await app.request("/auth/signup", {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-forwarded-for": email },
    body: JSON.stringify({ email, password: "plum kettle orbit 42", name: email.split("@")[0], client: "app", teamName: email }),
  });
  return ((await res.json()) as { token: string }).token;
}

describe("proposals", () => {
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
    const kinds = prop.doc.blocks.map((b: { kind: string }) => b.kind);
    expect(kinds).toEqual(["contents", "summary", "flowmap", "bom", "investment", "acceptance"]);

    const doc = {
      ...prop.doc,
      paper: "A3",
      booklet: true,
      cover: { ...prop.doc.cover, imageKey: "proposals/someone-else/x.jpg" },
      blocks: [{ id: "t1", kind: "text", title: "Intro", body: { type: "doc", content: [{ type: "image", attrs: { key: "images/x.jpg" } }, { type: "paragraph", content: [{ type: "text", text: "Hi" }] }] } }, ...prop.doc.blocks],
    };
    const saved = await json("PATCH", `/proposals/${prop.id}`, me, { name: "Client issue", doc });
    expect(saved.name).toBe("Client issue");
    expect(saved.doc.paper).toBe("A3");
    expect(saved.doc.cover.imageKey).toBeNull(); // not this project's
    expect(saved.doc.blocks[0].body.content).toHaveLength(1); // foreign image dropped

    expect((await json("GET", `/projects/${p.id}/proposals`, me)).map((x: { name: string }) => x.name)).toEqual(["Client issue"]);
    expect((await req("GET", `/proposals/${prop.id}`, other)).status).toBe(404);
    expect((await req("PATCH", `/proposals/${prop.id}`, me, { doc: { ...doc, paper: "B9" } })).status).toBe(400);

    const copy = await (await req("POST", `/proposals/${prop.id}/duplicate`, me)).json();
    expect(copy.name).toBe("Client issue copy");
    expect((await req("DELETE", `/proposals/${copy.id}`, me)).status).toBe(200);
    expect((await json("GET", `/projects/${p.id}/proposals`, me))).toHaveLength(1);
  });
});
