// Sample project for the phone store screenshots (portrait rooms, feet and inches, photos uploaded). In apps/mobile/store-shots/, next to photos.json, run from apps/mobile:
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
/** A plain closed outline that isn't an area: furniture. */
const outline = (d: any, x: number, y: number, w: number, h: number) => C.addShape(d, { id: id(), kind: "rectangle", closed: true, points: [{ x, y }, { x: x + w, y: y + h }], edgeLengthsMm: {} } as any);
/** A 24 by 13 ft boardroom: display wall, floor with the table, and ceiling, stacked for a portrait screen. */
const board = () => {
  const W = 7300, WALL = 3000, DEEP = 4000, GAP = 800, F = WALL + GAP, K = F + DEEP + GAP;
  let d: any = C.emptyDesign();
  d.sketch.unit = "ft-in";
  d = rect(d, "North wall", "wall", 0, 0, W, WALL);
  d = rect(d, "Floor", "floor", 0, F, W, DEEP);
  d = rect(d, "Ceiling", "ceiling", 0, K, W, DEEP);
  d = outline(d, 750, F + 1050, 5800, 1300);
  d = fix(d, "door", 6300, F + DEEP, 180, 900);
  d = fix(d, "window", 0, F + 1100, 90, 1500);
  d = fix(d, "window", 0, F + 2900, 90, 1500);
  d = put(d, "flat_panel_display", 2300, 1200, 270);
  const fp = d.objects[0];
  d = put(d, "flat_panel_display", 5000, 1200, 270);
  d = put(d, "ptz_camera", 3650, 600, 270);
  d = put(d, "control_panel", 6600, 1100, 270);
  d = put(d, "power_quad", 1700, 2300);
  d = put(d, "wall_plate", 6600, 2300, 270);
  d = put(d, "power_quad", 5000, 2300);
  d = put(d, "table_box", 3650, F + 1700);
  d = put(d, "table_mic", 1400, F + 1700);
  d = put(d, "table_mic", 5900, F + 1700);
  d = put(d, "floor_box", 2200, F + 3150);
  for (const y of [800, 3200]) for (const x of [1200, 3650, 6100]) d = put(d, "ceiling_speaker", x, K + y);
  d = put(d, "ceiling_mic_array", 2425, K + 2000);
  d = put(d, "ceiling_mic_array", 4875, K + 2000);
  d = put(d, "wireless_ap", 3650, K + 2000);
  d.objects.at(-1).mount = "ceiling";
  Object.assign(d.objects.find((o: any) => o.id === fp.id), {
    name: "Main display, left",
    heightAffMm: 1143,
    notes: "Pair with FP-02, centered on the table. Wall blocking at 45 in; client wants the bezels flush with the timber.",
    media: Object.entries(photos).map(([name, uri]) => ({ id: id(), kind: "photo", uri, name: name + ".jpg", uploaded: false })),
  });
  return d;
};
/** Uploads the photos as the phone does, so every device shows them. */
const upload = async (room: string, survey: any) => {
  for (const o of survey.objects) for (const x of o.media ?? []) {
    const [, type, data] = /^data:([^;]+);base64,(.*)$/s.exec(x.uri)!;
    const f = await m("POST", `/rooms/${room}/media/upload`, { kind: "photo", contentType: type });
    const form = new FormData();
    for (const [k, v] of Object.entries(f.fields)) form.append(k, v as string);
    form.append("file", new Blob([Buffer.from(data!, "base64")], { type }), x.name);
    const r = await fetch(f.url, { method: "POST", body: form });
    if (!r.ok) throw new Error("photo upload " + r.status);
    Object.assign(x, { uri: "file:///other-phone/" + x.name, key: f.key, contentType: type, uploaded: true });
  }
  return survey;
};
const small = (w = 4800, h = 3200) => {
  let d: any = C.emptyDesign();
  d.sketch.unit = "ft-in";
  d = rect(d, "East wall", "wall", 0, 0, w, 2500);
  d = rect(d, "Floor", "floor", 0, 3200, w, h);
  d = put(d, "flat_panel_display", w / 2, 900, 270);
  d = put(d, "ptz_camera", w / 2 - 1300, 900, 270);
  d = put(d, "control_panel", w / 2 + 1500, 1400, 270);
  d = put(d, "power_quad", w / 2, 2050);
  d = outline(d, w / 2 - 1100, 3200 + h / 2 - 500, 2200, 1000);
  d = put(d, "table_box", w / 2, 3200 + h / 2);
  return fix(d, "door", w - 900, 3200 + h, 180, 900);
};
const training = () => {
  let d: any = C.emptyDesign();
  d.sketch.unit = "ft-in";
  d = rect(d, "Front wall", "wall", 0, 0, 9000, 2700);
  d = rect(d, "Floor", "floor", 0, 3500, 9000, 5200);
  d = put(d, "projection_screen", 4500, 1000, 270);
  d = put(d, "flat_panel_display", 1800, 1000, 270);
  d = put(d, "flat_panel_display", 7200, 1000, 270);
  d = put(d, "wall_plate", 4500, 2150, 270);
  for (const x of [2000, 4500, 7000]) for (const y of [4900, 7200]) d = put(d, "floor_box", x, y);
  return fix(d, "door", 7900, 8700, 180, 900);
};
if (process.env.PREVIEW) {
  const R: any = await import("@signal/report");
  for (const [k, v] of Object.entries({ board: board(), small: small(), training: training() })) fs.writeFileSync(`${process.env.PREVIEW}/${k}.svg`, R.sketchSvg(v, { width: 440, height: k === "board" ? 780 : 560 }));
  fs.writeFileSync(`${process.env.PREVIEW}/thumb.svg`, R.sketchSvg(board(), { width: 480, height: 330 }));
  process.exit();
}
await m("POST", "/auth/signup", { email: process.env.EM, password: "four unrelated words here", name: "Maya Chen", teamName: "Northline AV" });
await m("POST", "/me/onboarding", { skipped: true });
const ids: Record<string, string> = {};
const project = async (name: string, client: string, site: string, rooms: [string, string, any, string, ...string[]][]) => {
  const p = await m("POST", "/projects", { name, client, site });
  ids[name] = p.id;
  for (const [room, type, survey, sketch, ...flowmaps] of rooms) {
    const r = await m("POST", `/projects/${p.id}/rooms`, { name: room, type });
    await m("PATCH", `/rooms/${r.id}`, { sketchName: sketch });
    await m("PUT", `/rooms/${r.id}/survey`, { baseVersion: r.surveyVersion, survey: await upload(r.id, survey) });
    ids[room] = r.id;
    for (const flowmap of flowmaps) ids[flowmap] = (await m("POST", `/rooms/${r.id}/options`, { name: flowmap })).id;
  }
};
await project("Meridian Bank", "Meridian Bank", "Main lobby", [["Lobby", "other", small(6400, 3000), "Lobby video wall"], ["Town hall", "other", training(), "Town hall AV"], ["Huddle 2.02", "meeting", small(4600, 3400), "Huddle 2.02 AV"]]);
await project("Riverside Campus", "Riverside College", "Building B", [["Training room", "other", training(), "Training room AV"], ["Seminar 2.10", "other", small(5600, 3200), "Seminar AV"]]);
await project("Harbourside HQ", "Northwind Legal", "12 Quay Street, Level 4", [
  ["Reception", "other", small(5000, 3400), "Reception signage"],
  ["Huddle 4.06", "meeting", small(), "Huddle AV", "Huddle flowmap"],
  ["Boardroom 4.01", "meeting", board(), "Boardroom AV", "Boardroom flowmap", "Video wall option"],
]);
// Opened lately, newest last: they fill the Sketches tab.
for (const room of ["Huddle 2.02", "Reception", "Lobby", "Seminar 2.10", "Town hall", "Training room", "Huddle 4.06", "Boardroom 4.01"]) await m("POST", `/rooms/${ids[room]}/opened`, {});
const [name, value] = ck.split(/=(.*)/s);
if (process.env.OUT) fs.writeFileSync(process.env.OUT, JSON.stringify({ ...ids, state: { cookies: [{ name, value, domain: "localhost", path: "/", expires: -1, httpOnly: true, secure: false, sameSite: "Lax" }], origins: [] } }));
console.log(JSON.stringify(ids, null, 1));
