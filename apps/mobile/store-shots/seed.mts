// Sample project for the iPad store screenshots. In apps/mobile/store-shots/, next to photos.json, run from apps/mobile:
//   B=http://localhost:8787 EM=ipad@example.com npx tsx store-shots/seed.mts
// Local test server only. Signs up a new account (password below) and prints its ids.
import * as C from "@signal/core";
import fs from "node:fs";
import path from "node:path";
const B = process.env.B ?? "http://localhost:8787";
if (!/localhost|127\.0\.0\.1/.test(B)) throw new Error("local server only");
let ck = "";
const m = async (method: string, u: string, d?: unknown): Promise<any> => {
  const r = await fetch(B + u, { method, headers: { "content-type": "application/json", ...(ck ? { cookie: ck } : {}) }, body: d === undefined ? undefined : JSON.stringify(d) });
  const s = r.headers.get("set-cookie");
  if (s) ck = s.split(";")[0]!;
  const t = await r.text();
  if (!r.ok) throw new Error(`${method} ${u} ${r.status} ${t.slice(0, 300)}`);
  try { return JSON.parse(t); } catch { return t; }
};
const photos: Record<string, string> = JSON.parse(fs.readFileSync(path.join(path.dirname(process.argv[1]!), "photos.json"), "utf8"));
let n = 0;
const id = () => "i" + (++n).toString(36) + Math.random().toString(36).slice(2, 8);
const rect = (d: any, name: string, kind: any, x: number, y: number, w: number, h: number) => {
  const s = id();
  d = C.addShape(d, { id: s, kind: "rectangle", closed: true, points: [{ x, y }, { x: x + w, y: y + h }], edgeLengthsMm: {} } as any);
  return C.addAreaForShape(d, s, kind, name, id).design;
};
const put = (d: any, t: string, x: number, y: number, rotationDeg?: number) => {
  const r: any = C.placeObject(d, t, { x, y }, id);
  if (r.error) throw new Error(r.error);
  return rotationDeg === undefined ? r.design : C.setObjectRotation(r.design, r.object.id, rotationDeg);
};
const fix = (d: any, kind: string, x: number, y: number, rotationDeg: number, widthMm: number) => C.addFixture(d, { id: id(), kind, position: { x, y }, rotationDeg, widthMm } as any);
const WALL = 1900, GAP = 900, DEEP = 4000;
/** Walls on top, floor and ceiling below: a room that fills a landscape screen. */
const board = () => {
  const W = 4800, X = W + GAP, Y = WALL + GAP;
  let d: any = C.emptyDesign();
  d = rect(d, "North wall", "wall", 0, 0, W, WALL);
  d = rect(d, "East wall", "wall", X, 0, W, WALL);
  d = rect(d, "Floor", "floor", 0, Y, W, DEEP);
  d = rect(d, "Ceiling", "ceiling", X, Y, W, DEEP);
  d = fix(d, "door", 3900, Y + DEEP, 180, 900);
  d = fix(d, "window", 0, Y + 2000, 90, 1500);
  d = put(d, "flat_panel_display", 2400, 1050, 270);
  const fp = d.objects[0];
  d = put(d, "ptz_camera", 1100, 1050, 270);
  d = put(d, "control_panel", 3900, 1050, 270);
  d = put(d, "power_duplex", X + 1200, 1050, 270);
  d = put(d, "wall_plate", X + 3000, 1050, 270);
  d = put(d, "floor_box", 2400, Y + 2000);
  d = put(d, "ceiling_speaker", X + 1100, Y + 1000);
  d = put(d, "ceiling_speaker", X + 3700, Y + 1000);
  d = put(d, "ceiling_mic_array", X + 2400, Y + 2000);
  d = put(d, "wireless_ap", X + 2400, Y + 3200);
  d.objects.at(-1).mount = "ceiling";
  Object.assign(d.objects.find((o: any) => o.id === fp.id), {
    name: "Main display",
    heightAffMm: 1143,
    notes: "Center on the table. Wall blocking at 45 in; client wants the bezel flush with the timber.",
    media: Object.entries(photos).map(([name, uri]) => ({ id: id(), kind: "photo", uri, name: name + ".jpg", uploaded: false })),
  });
  return d;
};
const small = (w = 3600, h = 2900) => {
  let d: any = C.emptyDesign();
  d = rect(d, "East wall", "wall", 0, 0, w, 1500);
  d = rect(d, "Floor", "floor", 0, 2300, w, h);
  d = put(d, "flat_panel_display", w / 2, 800, 270);
  d = put(d, "floor_box", w / 2, 2300 + h / 2);
  return fix(d, "door", w - 900, 2300 + h, 180, 900);
};
const training = () => {
  let d: any = C.emptyDesign();
  d = rect(d, "Front wall", "wall", 0, 0, 6400, 1700);
  d = rect(d, "Floor", "floor", 0, 2500, 6400, 4200);
  d = put(d, "projector", 3200, 4600);
  d = put(d, "flat_panel_display", 1600, 900, 270);
  d = put(d, "flat_panel_display", 4800, 900, 270);
  d = put(d, "floor_box", 1600, 5600);
  d = put(d, "floor_box", 4800, 5600);
  return d;
};
await m("POST", "/auth/signup", { email: process.env.EM, password: "four unrelated words here", name: "Maya Chen", teamName: "Northline AV" });
await m("POST", "/me/onboarding", { skipped: true });
const ids: Record<string, string> = {};
const project = async (name: string, client: string, site: string, rooms: [string, string, any, string, ...string[]][]) => {
  const p = await m("POST", "/projects", { name, client, site });
  ids[name] = p.id;
  for (const [room, type, survey, sketch, ...flowmaps] of rooms) {
    const r = await m("POST", `/projects/${p.id}/rooms`, { name: room, type });
    await m("PATCH", `/rooms/${r.id}`, { sketchName: sketch });
    await m("PUT", `/rooms/${r.id}/survey`, { baseVersion: r.surveyVersion, survey });
    ids[room] = r.id;
    for (const flowmap of flowmaps) ids[flowmap] = (await m("POST", `/rooms/${r.id}/options`, { name: flowmap })).id;
  }
};
await project("Meridian Bank", "Meridian Bank", "Main lobby", [["Lobby", "other", small(5200, 2400), "Lobby video wall"], ["Town hall", "other", training(), "Town hall AV"], ["Huddle 2.02", "meeting", small(3200, 3000), "Huddle 2.02 AV"]]);
await project("Riverside Campus", "Riverside College", "Building B", [["Training room", "other", training(), "Training room AV"], ["Seminar 2.10", "other", small(4200, 2600), "Seminar AV"]]);
await project("Harbourside HQ", "Northwind Legal", "12 Quay Street, Level 4", [
  ["Reception", "other", small(3000, 3200), "Reception signage"],
  ["Huddle 4.06", "meeting", small(), "Huddle AV", "Huddle flowmap"],
  ["Boardroom 4.01", "meeting", board(), "Boardroom AV", "Boardroom flowmap", "Video wall option"],
]);
// Opened lately, newest last: they fill the Sketches tab.
for (const room of ["Huddle 2.02", "Reception", "Lobby", "Seminar 2.10", "Town hall", "Training room", "Huddle 4.06", "Boardroom 4.01"]) await m("POST", `/rooms/${ids[room]}/opened`, {});
const [name, value] = ck.split(/=(.*)/s);
if (process.env.OUT) fs.writeFileSync(process.env.OUT, JSON.stringify({ ...ids, state: { cookies: [{ name, value, domain: "localhost", path: "/", expires: -1, httpOnly: true, secure: false, sameSite: "Lax" }], origins: [] } }));
console.log(JSON.stringify(ids, null, 1));
