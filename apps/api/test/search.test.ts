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

const json = async (method: string, path: string, token: string, body?: unknown) =>
  (
    await app.request(path, {
      method,
      headers: { Authorization: `Bearer ${token}`, ...(body === undefined ? {} : { "Content-Type": "application/json" }) },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  ).json();

async function signUp(email: string) {
  const res = await app.request("/auth/signup", {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-forwarded-for": email },
    body: JSON.stringify({ email, password: "plum kettle orbit 42", name: "Sam", client: "app" }),
  });
  return ((await res.json()) as { token: string }).token;
}

type Hit = { kind: string; title: string; detail: string; source?: string; objectKind?: string; projectName: string };

describe("dashboard search", () => {
  it("finds projects, surveys, flowmaps and objects inside them, in the team only", async () => {
    const token = await signUp("search@acme.test");
    const p = await json("POST", "/projects", token, { name: "Zephyr Tower", client: "Acme" });
    const room = await json("POST", `/projects/${p.id}/rooms`, token, { name: "Huddle Room", code: "HR-7" });
    await json("POST", `/rooms/${room.id}/options`, token, { name: "Premium option" });

    const byProject = await json("GET", "/search?q=zeph", token);
    expect(byProject.hits[0]).toMatchObject({ kind: "project", title: "Zephyr Tower" });

    const byRoom = await json("GET", "/search?q=huddle", token);
    expect(byRoom.hits.map((x: Hit) => x.kind).sort()).toEqual(["flowmap", "survey"]);
    expect(await json("GET", "/search?q=premium", token)).toMatchObject({ total: 1, hits: [{ kind: "flowmap", title: "Premium option" }] });

    // The sample project has a Shure mic array on the map: found by brand, with where it is.
    await json("POST", "/sample-project", token);
    const shure = await json("GET", "/search?q=shure&limit=50", token);
    const objects = shure.hits.filter((x: Hit) => x.kind === "object");
    expect(objects.length).toBeGreaterThan(0);
    expect(objects[0].detail).toContain("Shure MXA910");
    expect(shure.counts.object).toBe(objects.length);

    // Several words must all match; limit caps the list but not the total.
    const capped = await json("GET", "/search?q=a&limit=2", token);
    expect(capped.hits).toHaveLength(2);
    expect(capped.total).toBeGreaterThan(2);
    expect((await json("GET", "/search?q=zephyr%20nothinglikethis", token)).total).toBe(0);
    expect((await json("GET", "/search?q=%20", token)).total).toBe(0);

    // Another team sees none of it.
    const other = await signUp("other@acme.test");
    expect((await json("GET", "/search?q=zephyr", other)).total).toBe(0);
  });
});
