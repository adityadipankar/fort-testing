import { generateKeyPairSync, verify } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { openDb, seed, type DbHandle, type PushDevice } from "@signal/db";
import { createApp } from "../src/app";
import { apnsJwt, apnsPayload, fcmMessage, fcmTransport, pemFromEnv, type PushMessage, type PushTransport } from "../src/push";

// Push notifications to Rigg Survey: phone tokens, and which inbox notifications are pushed.
const pushed: { device: PushDevice; message: PushMessage }[] = [];
const dead = new Set<string>();
const transport: PushTransport = {
  async send(device, message) {
    if (dead.has(device.token)) return "gone";
    pushed.push({ device, message });
    return "ok";
  },
};
let h: DbHandle;
let app: ReturnType<typeof createApp>;
beforeAll(async () => {
  h = await openDb();
  await seed(h.db);
  app = createApp(h.db, { media: false, mailer: async () => {}, appUrl: "https://app.test", push: transport });
});
afterAll(() => h.close());

const req = (method: string, path: string, token: string, body?: unknown) =>
  app.request(path, {
    method,
    headers: { Authorization: `Bearer ${token}`, ...(body === undefined ? {} : { "Content-Type": "application/json" }) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
const json = async (method: string, path: string, token: string, body?: unknown) => (await req(method, path, token, body)).json();
const PASSWORD = "plum kettle orbit 42";
async function signUp(email: string, extra: Record<string, unknown> = {}) {
  const res = await app.request("/auth/signup", {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-forwarded-for": email },
    body: JSON.stringify({ email, password: PASSWORD, name: email.split("@")[0], client: "app", ...extra }),
  });
  return (await res.json()) as { token: string; session: { user: { id: string } } };
}
const TOKEN_BO = "a".repeat(64);
const TOKEN_CY = "b".repeat(64);

describe("push notifications", () => {
  it("pushes comments to registered phones as each person's push settings allow, and stops on sign-out", async () => {
    const owner = await signUp("owner@push.test", { teamName: "Push Co" });
    const { code } = await json("POST", "/team/invites", owner.token, { role: "member" });
    const bo = await signUp("bo@push.test", { inviteCode: code });
    const { code: code2 } = await json("POST", "/team/invites", owner.token, { role: "member" });
    const cy = await signUp("cy@push.test", { inviteCode: code2 });

    expect(await json("GET", "/me/notification-prefs", bo.token)).toMatchObject({ push: true, pushComments: "mentions" });
    expect((await req("POST", "/me/push-devices", bo.token, { token: TOKEN_BO, platform: "ios" })).status).toBe(200);
    expect((await req("POST", "/me/push-devices", cy.token, { token: TOKEN_CY, platform: "android" })).status).toBe(200);
    expect((await req("POST", "/me/push-devices", cy.token, { token: "short", platform: "android" })).status).toBe(400);

    const project = await json("POST", "/projects", owner.token, { name: "Lobby" });
    const room = await json("POST", `/projects/${project.id}/rooms`, owner.token, { name: "Lobby" });
    const option = await json("POST", `/rooms/${room.id}/options`, owner.token, { name: "Lobby flowmap" });
    const opt = await json("GET", `/options/${option.id}`, owner.token);
    pushed.length = 0;
    const comment = { id: "cm_1", target: { kind: "canvas", position: { x: 0, y: 0 }, pinned: true }, author: "owner", authorId: owner.session.user.id, text: "@bo check the rack", mentions: [bo.session.user.id], createdAt: new Date().toISOString(), resolved: false };
    const saved = await json("PUT", `/options/${option.id}/design`, owner.token, { baseVersion: opt.version, design: { ...opt.design, comments: [comment] } });

    // Bo is mentioned; Cy only gets plain comments with "all", which is not the default.
    expect(pushed).toHaveLength(1);
    expect(pushed[0]!.device).toMatchObject({ token: TOKEN_BO, platform: "ios", userId: bo.session.user.id });
    expect(pushed[0]!.message).toMatchObject({ title: "owner mentioned you in Lobby flowmap", body: "@bo check the rack", data: { reason: "mention", optionId: option.id, commentId: "cm_1" }, sound: "message" });
    expect(pushed[0]!.message.data.notificationId).toMatch(/^ntf_/);

    // Cy asks for every comment; Bo turns push off.
    await json("PUT", "/me/notification-prefs", cy.token, { pushComments: "all", pushSound: false });
    await json("PUT", "/me/notification-prefs", bo.token, { push: false });
    pushed.length = 0;
    const second = { ...comment, id: "cm_2", text: "Rack is in", mentions: [bo.session.user.id] };
    const saved2 = await json("PUT", `/options/${option.id}/design`, owner.token, { baseVersion: saved.version, design: { ...saved.design, comments: [comment, second] } });
    expect(pushed.map((p) => p.device.token)).toEqual([TOKEN_CY]);
    expect(pushed[0]!.message.title).toBe("owner commented on Lobby flowmap");
    expect(pushed[0]!.message.sound).toBeNull();

    // A token Google says is dead is forgotten.
    dead.add(TOKEN_CY);
    const third = { ...comment, id: "cm_3", text: "Third", mentions: [] };
    const saved3 = await json("PUT", `/options/${option.id}/design`, owner.token, { baseVersion: saved2.version, design: { ...saved2.design, comments: [comment, second, third] } });
    dead.delete(TOKEN_CY);
    pushed.length = 0;
    const fourth = { ...comment, id: "cm_4", text: "Fourth", mentions: [] };
    const saved4 = await json("PUT", `/options/${option.id}/design`, owner.token, { baseVersion: saved3.version, design: { ...saved3.design, comments: [comment, second, third, fourth] } });
    expect(pushed).toHaveLength(0);

    // Signing out ends the session, and with it the phone's pushes.
    await req("POST", "/me/push-devices", cy.token, { token: TOKEN_CY, platform: "android" });
    await req("POST", "/auth/logout", cy.token);
    const fifth = { ...comment, id: "cm_5", text: "Fifth", mentions: [] };
    await json("PUT", `/options/${option.id}/design`, owner.token, { baseVersion: saved4.version, design: { ...saved4.design, comments: [comment, second, third, fourth, fifth] } });
    expect(pushed).toHaveLength(0);
  });

  it("moves a phone's token to whoever signs in on it last, and only its person can remove it", async () => {
    const owner = await signUp("owner@phone.test", { teamName: "Phone Co" });
    const { code } = await json("POST", "/team/invites", owner.token, { role: "member" });
    const member = await signUp("member@phone.test", { inviteCode: code });
    const token = "c".repeat(64);
    await req("POST", "/me/push-devices", member.token, { token, platform: "ios" });
    await req("POST", "/me/push-devices", owner.token, { token, platform: "ios" });
    // The member no longer owns it, so their remove does nothing.
    await req("POST", "/me/push-devices/remove", member.token, { token });

    const project = await json("POST", "/projects", owner.token, { name: "Hall" });
    const room = await json("POST", `/projects/${project.id}/rooms`, owner.token, { name: "Hall" });
    const option = await json("POST", `/rooms/${room.id}/options`, owner.token, { name: "Hall flowmap" });
    const opt = await json("GET", `/options/${option.id}`, member.token);
    pushed.length = 0;
    const comment = { id: "cm_p", target: { kind: "canvas", position: { x: 0, y: 0 }, pinned: true }, author: "member", authorId: member.session.user.id, text: "@owner look", mentions: [owner.session.user.id], createdAt: new Date().toISOString(), resolved: false };
    await json("PUT", `/options/${option.id}/design`, member.token, { baseVersion: opt.version, design: { ...opt.design, comments: [comment] } });
    expect(pushed.map((p) => [p.device.token, p.device.userId])).toEqual([[token, owner.session.user.id]]);
  });

  it("pushes seat requests to the team's admins", async () => {
    const owner = await signUp("boss@seats-push.test", { teamName: "Seats Push" });
    await req("POST", "/me/push-devices", owner.token, { token: "d".repeat(64), platform: "android" });
    const { code } = await json("POST", "/team/invites", owner.token, { role: "member", seat: "viewer" });
    const viewer = await signUp("viewer@seats-push.test", { inviteCode: code });
    pushed.length = 0;
    expect((await req("POST", "/team/seat-request", viewer.token, { asked: true })).status).toBe(200);
    expect(pushed.map((p) => p.message.title)).toEqual(["viewer asked for an editor seat"]);
  });
});

describe("wire formats", () => {
  const msg: PushMessage = { title: "owner mentioned you in Lobby", body: "@bo hi", data: { notificationId: "ntf_1", optionId: "opt_1" }, sound: "message" };

  it("signs APNs provider tokens with ES256 and puts the tap data where expo-notifications reads it", () => {
    const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "prime256v1" });
    const jwt = apnsJwt({ key: privateKey.export({ type: "pkcs8", format: "pem" }).toString(), keyId: "KEY123", teamId: "TEAM45", topic: "x" }, 1_700_000_000_000);
    const [head, claims, sig] = jwt.split(".");
    expect(JSON.parse(Buffer.from(head!, "base64url").toString())).toEqual({ alg: "ES256", kid: "KEY123" });
    expect(JSON.parse(Buffer.from(claims!, "base64url").toString())).toEqual({ iss: "TEAM45", iat: 1_700_000_000 });
    expect(verify("sha256", Buffer.from(`${head}.${claims}`), { key: publicKey, dsaEncoding: "ieee-p1363" }, Buffer.from(sig!, "base64url"))).toBe(true);
    expect(apnsPayload(msg)).toEqual({ aps: { alert: { title: msg.title, body: msg.body }, sound: "rigg_message.wav" }, body: msg.data });
    expect(apnsPayload({ ...msg, sound: null }).aps).toEqual({ alert: { title: msg.title, body: msg.body } });
  });

  it("rebuilds a pasted key however the env var squashed it", () => {
    const { privateKey } = generateKeyPairSync("ec", { namedCurve: "prime256v1" });
    const pem = privateKey.export({ type: "pkcs8", format: "pem" }).toString();
    for (const pasted of [pem, pem.replace(/\n/g, "\\n"), pem.replace(/\n/g, " ")]) {
      const jwt = apnsJwt({ key: pemFromEnv(pasted), keyId: "K", teamId: "T", topic: "x" });
      expect(jwt.split(".")).toHaveLength(3);
    }
  });

  it("sends FCM data messages that expo-notifications shows, and reports dead tokens", async () => {
    expect(fcmMessage("tok", msg).message.data).toEqual({ title: msg.title, message: msg.body, body: JSON.stringify(msg.data), channelId: "message-1" });
    expect(fcmMessage("tok", { ...msg, sound: null }).message.data.channelId).toBe("silent-1");
    const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
    const calls: string[] = [];
    const fake = (async (url: string) => {
      calls.push(String(url));
      if (String(url).includes("oauth2")) return new Response(JSON.stringify({ access_token: "at", expires_in: 3600 }));
      return new Response(JSON.stringify({ error: { status: "NOT_FOUND", details: [{ errorCode: "UNREGISTERED" }] } }), { status: 404 });
    }) as typeof fetch;
    const t = fcmTransport({ projectId: "rigg-survey", clientEmail: "sa@rigg.iam", privateKey: privateKey.export({ type: "pkcs8", format: "pem" }).toString() }, fake);
    expect(await t.send({ token: "tok", userId: "u", platform: "android", sandbox: false }, msg)).toBe("gone");
    expect(calls).toEqual(["https://oauth2.googleapis.com/token", "https://fcm.googleapis.com/v1/projects/rigg-survey/messages:send"]);
  });
});
