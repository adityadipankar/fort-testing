import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { openDb, seed, type DbHandle } from "@signal/db";
import { createApp } from "../src/app";

let h: DbHandle;
let app: ReturnType<typeof createApp>;
beforeAll(async () => {
  h = await openDb();
  await seed(h.db);
  app = createApp(h.db, { media: false, mailer: false, sampleProject: false });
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
    body: JSON.stringify({ email, password: "plum kettle orbit 42", name: email.split("@")[0], client: "app", teamName: "Starters" }),
  });
  return ((await res.json()) as { token: string }).token;
}

describe("built-in starter templates", () => {
  it("starts a room or a flowmap from one", async () => {
    const token = await signUp("starter@studio.test");

    // A room from a starter inside a project (templates live in projects, not on the dashboard):
    // its sketch and a ready flowmap.
    const p = await json("POST", "/projects", token, { name: "Campus" });
    const r = await req("POST", `/projects/${p.id}/rooms/from-template`, token, { templateId: "starter:meeting-room", name: "Room 101" });
    expect(r.status).toBe(201);
    const made = await r.json();
    expect(made.name).toBe("Room 101");
    const tree = await json("GET", `/projects/${p.id}`, token);
    const optionId = tree.rooms.find((x: { id: string }) => x.id === made.id).options[0].id;
    const flowmap = await json("GET", `/options/${optionId}`, token);
    expect(flowmap.design.connections.length).toBeGreaterThan(10);
    expect(flowmap.design.racks).toHaveLength(1);
    const room = await json("GET", `/rooms/${made.id}`, token);
    expect(room.survey.areas.length).toBe(flowmap.design.areas.length);
    expect(room.survey.connections).toHaveLength(0);

    // New Flowmap in a blank room: the flowmap comes from the starter and the sketch is filled in to match.
    const blank = await json("POST", `/projects/${p.id}/rooms`, token, { name: "Hall" });
    const o = await req("POST", `/rooms/${blank.id}/options`, token, { id: "opt_starter1", name: "Option A", templateId: "starter:auditorium" });
    expect(o.status).toBe(201);
    expect((await o.json()).id).toBe("opt_starter1");
    const hall = await json("GET", `/rooms/${blank.id}`, token);
    expect(hall.survey.areas.length).toBeGreaterThan(0);

    // In a room already sketched, the sketch is left alone.
    const drawn = await json("GET", `/rooms/${made.id}`, token);
    await json("POST", `/rooms/${made.id}/options`, token, { id: "opt_starter2", name: "Option B", templateId: "starter:video-wall" });
    expect((await json("GET", `/rooms/${made.id}`, token)).survey.areas).toEqual(drawn.survey.areas);

    expect((await req("POST", `/projects/${p.id}/rooms/from-template`, token, { templateId: "starter:nope" })).status).toBe(404);
  });
});
