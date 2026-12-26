import { createSign, createPrivateKey, sign as signWith } from "node:crypto";
import { connect, type ClientHttp2Session } from "node:http2";
import { pushChannel, pushText, soundFile, soundFor, wantsPush, type NotificationSound } from "@signal/core";
import { dropPushTokens, prefsOf, pushDevicesOf, type Db, type NotificationRow, type PushDevice } from "@signal/db";

/**
 * Push notifications to Rigg Survey on people's phones. Every notification
 * that goes in someone's inbox is also pushed to their phones, when their
 * Settings > Notifications allow it (see wantsPush in @signal/core).
 *
 * Sent straight to Apple (APNs, token auth with a .p8 key) and Google (FCM
 * HTTP v1, with a service account), so no third-party push service sees them.
 * Each side is off until its keys are set:
 *   APNS_KEY (the .p8 file's text), APNS_KEY_ID, APNS_TEAM_ID, APNS_TOPIC (the app's bundle id)
 *   FCM_SERVICE_ACCOUNT (the service account JSON from Firebase)
 */

/** What the phone gets. `data` is what the app reads when the notification is tapped. */
export interface PushMessage {
  title: string;
  body: string;
  data: Record<string, string>;
  /** Which of Rigg's sounds it makes; null for none. */
  sound: NotificationSound | null;
}

/** Sends one message to one phone. "gone" means the token is dead and should be forgotten. */
export interface PushTransport {
  send(device: PushDevice, message: PushMessage): Promise<"ok" | "gone" | "failed">;
  close?(): void;
}

export interface Pusher {
  /** Push these new inbox notifications to their people's phones. Never throws. */
  notify(rows: NotificationRow[]): Promise<void>;
}

/** Where a tapped notification should open, and what it's about. */
export function pushMessage(n: NotificationRow, sound = true): PushMessage {
  const text = pushText(n);
  const data: Record<string, string> = { notificationId: n.id, reason: n.reason };
  if (n.projectId) data.projectId = n.projectId;
  if (n.optionId) data.optionId = n.optionId;
  if (n.packageId) data.packageId = n.packageId;
  if (n.commentId) data.commentId = n.commentId;
  return { title: text.title.slice(0, 180), body: text.body.slice(0, 400), data, sound: sound ? soundFor(n.reason) : null };
}

export function createPusher(db: Db, transport: PushTransport | null, report: (e: unknown) => void = console.error): Pusher {
  return {
    async notify(rows) {
      if (!transport || !rows.length) return;
      try {
        const prefs = await prefsOf(db, rows.map((r) => r.userId));
        const wanted = rows.filter((r) => wantsPush(prefs.get(r.userId)!, r.reason));
        if (!wanted.length) return;
        const devices = await pushDevicesOf(db, wanted.map((r) => r.userId));
        const gone: string[] = [];
        await Promise.all(
          wanted.flatMap((n) =>
            devices
              .filter((d) => d.userId === n.userId)
              .map(async (d) => {
                const r = await transport.send(d, pushMessage(n, prefs.get(n.userId)!.pushSound)).catch((e) => (report(e), "failed" as const));
                if (r === "gone") gone.push(d.token);
              }),
          ),
        );
        await dropPushTokens(db, gone);
      } catch (e) {
        // The inbox has it either way; a push that can't go out is not an error for the person acting.
        report(e);
      }
    },
  };
}

// ------------------------------------------------------------------- APNs

export interface ApnsConfig {
  key: string;
  keyId: string;
  teamId: string;
  topic: string;
}

const b64url = (b: Buffer | string) => Buffer.from(b).toString("base64url");

/** Apple's provider token: an ES256 JWT, good for up to an hour (renewed after 50 minutes). */
export function apnsJwt(cfg: ApnsConfig, now = Date.now()): string {
  const head = b64url(JSON.stringify({ alg: "ES256", kid: cfg.keyId }));
  const claims = b64url(JSON.stringify({ iss: cfg.teamId, iat: Math.floor(now / 1000) }));
  const sig = signWith("sha256", Buffer.from(`${head}.${claims}`), { key: createPrivateKey(cfg.key), dsaEncoding: "ieee-p1363" });
  return `${head}.${claims}.${b64url(sig)}`;
}

/**
 * expo-notifications on iOS reads the tapped notification's data from the "body" key.
 * A build from before the sounds were added plays the phone's default sound instead.
 */
export function apnsPayload(m: PushMessage) {
  return { aps: { alert: { title: m.title, body: m.body }, ...(m.sound ? { sound: soundFile(m.sound) } : {}) }, body: m.data };
}

function apnsTransport(cfg: ApnsConfig): PushTransport {
  let jwt = { token: "", at: 0 };
  const sessions = new Map<string, ClientHttp2Session>();
  const session = (host: string) => {
    const open = sessions.get(host);
    if (open && !open.closed && !open.destroyed) return open;
    const s = connect(`https://${host}`);
    s.on("error", () => sessions.delete(host));
    s.on("close", () => sessions.delete(host));
    // Don't keep the process alive just for an idle connection.
    s.unref();
    sessions.set(host, s);
    return s;
  };
  return {
    send(device, message) {
      if (Date.now() - jwt.at > 50 * 60 * 1000) jwt = { token: apnsJwt(cfg), at: Date.now() };
      const host = device.sandbox ? "api.sandbox.push.apple.com" : "api.push.apple.com";
      return new Promise((resolve) => {
        const req = session(host).request({
          ":method": "POST",
          ":path": `/3/device/${device.token}`,
          authorization: `bearer ${jwt.token}`,
          "apns-topic": cfg.topic,
          "apns-push-type": "alert",
          "apns-priority": "10",
          "content-type": "application/json",
        });
        let status = 0;
        let text = "";
        req.setTimeout(10_000, () => (req.close(), resolve("failed")));
        req.on("response", (h) => (status = Number(h[":status"])));
        req.on("data", (d) => (text += d));
        req.on("error", () => resolve("failed"));
        req.on("end", () => {
          if (status === 200) return resolve("ok");
          const reason = (() => {
            try {
              return String(JSON.parse(text).reason ?? "");
            } catch {
              return "";
            }
          })();
          // 410: the app was removed. BadDeviceToken: a sandbox token sent to production or the reverse.
          if (status === 410 || reason === "BadDeviceToken" || reason === "Unregistered") return resolve("gone");
          console.error("apns", status, reason);
          resolve("failed");
        });
        req.end(JSON.stringify(apnsPayload(message)));
      });
    },
    close() {
      for (const s of sessions.values()) s.close();
    },
  };
}

// -------------------------------------------------------------------- FCM

export interface FcmConfig {
  projectId: string;
  clientEmail: string;
  privateKey: string;
}

/**
 * expo-notifications on Android shows data-only messages itself: "title" and
 * "message" are the text, "body" (a JSON string) the data a tap hands the app.
 * The sound belongs to the channel, which Rigg Survey makes (see lib/push.ts there);
 * a build without that channel shows it on the fallback one, with the default sound.
 */
export function fcmMessage(token: string, m: PushMessage) {
  return { message: { token, data: { title: m.title, message: m.body, body: JSON.stringify(m.data), channelId: pushChannel(m.sound) }, android: { priority: "HIGH" } } };
}

export function fcmTransport(cfg: FcmConfig, fetcher: typeof fetch = fetch): PushTransport {
  let access = { token: "", until: 0 };
  const accessToken = async () => {
    if (Date.now() < access.until) return access.token;
    const now = Math.floor(Date.now() / 1000);
    const head = b64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
    const claims = b64url(JSON.stringify({ iss: cfg.clientEmail, scope: "https://www.googleapis.com/auth/firebase.messaging", aud: "https://oauth2.googleapis.com/token", iat: now, exp: now + 3600 }));
    const sig = createSign("RSA-SHA256").update(`${head}.${claims}`).sign(cfg.privateKey);
    const res = await fetcher("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: `${head}.${claims}.${b64url(sig)}` }),
    });
    if (!res.ok) throw new Error(`FCM sign-in failed: ${res.status}`);
    const j = (await res.json()) as { access_token: string; expires_in: number };
    access = { token: j.access_token, until: Date.now() + (j.expires_in - 300) * 1000 };
    return access.token;
  };
  return {
    async send(device, message) {
      const res = await fetcher(`https://fcm.googleapis.com/v1/projects/${encodeURIComponent(cfg.projectId)}/messages:send`, {
        method: "POST",
        headers: { authorization: `Bearer ${await accessToken()}`, "content-type": "application/json" },
        body: JSON.stringify(fcmMessage(device.token, message)),
      });
      if (res.ok) return "ok";
      const text = await res.text();
      // UNREGISTERED: the app was removed or the token replaced.
      if (res.status === 404 || text.includes("UNREGISTERED")) return "gone";
      console.error("fcm", res.status, text.slice(0, 300));
      return "failed";
    },
  };
}

// ------------------------------------------------------------------ setup

/** Phones of each platform go to their own service. */
export function routeTransport(apns: PushTransport | null, fcm: PushTransport | null): PushTransport | null {
  if (!apns && !fcm) return null;
  return {
    async send(device, message) {
      const t = device.platform === "ios" ? apns : fcm;
      return t ? t.send(device, message) : "failed";
    },
  };
}

/**
 * The .p8 key as pasted into an env var: with real newlines, "\n" escapes, or
 * squashed onto one line by a single-line input. Rebuilt into a valid PEM.
 */
export function pemFromEnv(raw: string, label = "PRIVATE KEY"): string {
  const body = raw
    .replace(/\\n/g, "\n")
    .replace(/-----(BEGIN|END) [A-Z ]+-----/g, "")
    .replace(/\s+/g, "");
  return `-----BEGIN ${label}-----\n${body.match(/.{1,64}/g)?.join("\n") ?? ""}\n-----END ${label}-----\n`;
}

/** Keys from the environment; a side whose keys are missing stays off. */
export function pushFromEnv(env: Record<string, string | undefined> = process.env): PushTransport | null {
  if (env.VITEST || env.PUSH === "off") return null;
  let apns: PushTransport | null = null;
  if (env.APNS_KEY && env.APNS_KEY_ID && env.APNS_TEAM_ID) {
    apns = apnsTransport({ key: pemFromEnv(env.APNS_KEY), keyId: env.APNS_KEY_ID, teamId: env.APNS_TEAM_ID, topic: env.APNS_TOPIC || "com.signalmapping.sitesurvey" });
  }
  let fcm: PushTransport | null = null;
  if (env.FCM_SERVICE_ACCOUNT) {
    try {
      const sa = JSON.parse(env.FCM_SERVICE_ACCOUNT) as { project_id: string; client_email: string; private_key: string };
      fcm = fcmTransport({ projectId: sa.project_id, clientEmail: sa.client_email, privateKey: pemFromEnv(sa.private_key) });
    } catch {
      console.error("FCM_SERVICE_ACCOUNT is not valid JSON: Android pushes are off.");
    }
  }
  return routeTransport(apns, fcm);
}
