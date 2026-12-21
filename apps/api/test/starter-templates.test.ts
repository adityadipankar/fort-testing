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
  it("starts a project, a room or a flowmap from one", async () => {
    const token = await signUp("starter@studio.test");

    // A new project from the dashboard: one room, its sketch and the flowmap.
    const res = await req("POST", "/templates/new-project", token, { templateId: "starter:meeting-room" });
    expect(res.status).toBe(201);
    const made = await res.json();
    const tree = await json("GET", `/projects/${made.projectId}`, token);
    expect(tree.name).toBe("Meeting room");
    expect(tree.rooms).toHaveLength(1);
    const flowmap = await json("GET", `/options/${made.optionId}`, token);
    expect(flowmap.design.connections.length).toBeGreaterThan(10);
    expect(flowmap.design.racks).toHaveLength(1);
    const room = await json("GET", `/rooms/${made.roomId}`, token);
    expect(room.survey.areas.length).toBe(flowmap.design.areas.length);
    expect(room.survey.connections).toHaveLength(0);

    // A room from a starter in an existing project.
    const p = await json("POST", "/projects", token, { name: "Campus" });
    const r = await req("POST", `/projects/${p.id}/rooms/from-template`, token, { templateId: "starter:classroom", name: "Room 101" });
    expect(r.status).toBe(201);
    expect((await r.json()).name).toBe("Room 101");

    // New Flowmap in a blank room: the flowmap comes from the starter and the sketch is filled in to match.
    const blank = await json("POST", `/projects/${p.id}/rooms`, token, { name: "Hall" });
    const o = await req("POST", `/rooms/${blank.id}/options`, token, { id: "opt_starter1", name: "Option A", templateId: "starter:auditorium" });
    expect(o.status).toBe(201);
    expect((await o.json()).id).toBe("opt_starter1");
    const hall = await json("GET", `/rooms/${blank.id}`, token);
    expect(hall.survey.areas.length).toBeGreaterThan(0);

    // In a room already sketched, the sketch is left alone.
    const drawn = await json("GET", `/rooms/${made.roomId}`, token);
    await json("POST", `/rooms/${made.roomId}/options`, token, { id: "opt_starter2", name: "Option B", templateId: "starter:video-wall" });
    expect((await json("GET", `/rooms/${made.roomId}`, token)).survey.areas).toEqual(drawn.survey.areas);

    expect((await req("POST", "/templates/new-project", token, { templateId: "starter:nope" })).status).toBe(404);
  });
});
