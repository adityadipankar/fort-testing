import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Notifications from "expo-notifications";
import { Linking, Platform } from "react-native";
import { NOTIFICATION_SOUNDS, pushChannel, soundFile, type NotificationSound } from "@signal/core";
import type { Api } from "./api";

/**
 * Push notifications on Rigg Survey: comments, @mentions, replies, shares,
 * seat requests and client answers from RiggStudio, as the person's
 * Settings > Notifications allow (the server decides; see apps/api/src/push.ts).
 *
 * The phone's native token (APNs on iOS, FCM on Android) is registered with
 * the API for the signed-in session, so signing out stops the pushes.
 */

/** This install asked the OS for permission once already (never nag). */
const ASKED_KEY = "push.asked";
/** The token last registered, so it can be removed when push is turned off. */
const TOKEN_KEY = "push.token";

export const supported = Platform.OS === "ios" || Platform.OS === "android";

export type PushPermission = "granted" | "denied" | "undetermined" | "unsupported";

if (supported) {
  // A push that arrives while the app is open still shows as a banner, with its sound.
  // (Android drops the banner too when shouldPlaySound is false; a push with no sound stays silent either way.)
  Notifications.setNotificationHandler({
    handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }),
  });
}

export async function pushPermission(): Promise<PushPermission> {
  if (!supported) return "unsupported";
  const p = await Notifications.getPermissionsAsync();
  if (p.granted) return "granted";
  return p.canAskAgain ? "undetermined" : "denied";
}

const CHANNEL_NAMES: Record<NotificationSound, string> = { message: "Comments and mentions", request: "Invites and requests", approved: "Client approvals" };
/** The one channel builds before the sounds had. */
const OLD_CHANNEL = "default";

/**
 * On Android the sound belongs to the channel: one for each of Rigg's sounds,
 * and a silent one for when sounds are off in Settings. (Android 13+ also only
 * shows the permission prompt once a channel exists.)
 */
async function ensureChannels() {
  if (Platform.OS !== "android") return;
  // Someone who turned the old channel down or off in the phone's settings keeps that choice.
  const old = await Notifications.getNotificationChannelAsync(OLD_CHANNEL);
  // eslint-disable-next-line import/namespace -- AndroidImportance is re-exported from a .types module the lint resolver doesn't follow
  const importance = old?.importance ?? Notifications.AndroidImportance.HIGH;
  for (const s of NOTIFICATION_SOUNDS) await Notifications.setNotificationChannelAsync(pushChannel(s), { name: CHANNEL_NAMES[s], importance, sound: soundFile(s) });
  await Notifications.setNotificationChannelAsync(pushChannel(null), { name: "Without sound", importance, sound: null });
  if (old) await Notifications.deleteNotificationChannelAsync(OLD_CHANNEL);
}

/** Ask the OS (once per install unless `force`), then register this phone. Returns the permission after. */
export async function enablePush(api: Api, opts: { force?: boolean } = {}): Promise<PushPermission> {
  if (!supported) return "unsupported";
  await ensureChannels();
  let perm = await pushPermission();
  if (perm === "undetermined" && (opts.force || !(await AsyncStorage.getItem(ASKED_KEY)))) {
    await AsyncStorage.setItem(ASKED_KEY, "1");
    const r = await Notifications.requestPermissionsAsync();
    perm = r.granted ? "granted" : r.canAskAgain ? "undetermined" : "denied";
  }
  if (perm === "granted") await registerToken(api);
  return perm;
}

async function registerToken(api: Api, given?: string) {
  // Simulators and builds without push keys have no token: pushes simply don't come.
  const token = given ?? (await Notifications.getDevicePushTokenAsync().then((t) => String(t.data), () => ""));
  if (!token) return;
  await api.registerPushDevice({ token, platform: Platform.OS === "ios" ? "ios" : "android", sandbox: Platform.OS === "ios" && __DEV__ });
  await AsyncStorage.setItem(TOKEN_KEY, token);
}

/** Stop pushes to this phone (the setting is per account, so this is only for this phone's token). */
export async function disablePush(api: Api) {
  const token = await AsyncStorage.getItem(TOKEN_KEY);
  if (!token) return;
  await api.removePushDevice(token).catch(() => {});
  await AsyncStorage.removeItem(TOKEN_KEY);
}

/** Apple or Google can replace a token while the app runs: register the new one. */
export function watchTokenChanges(api: () => Api | null) {
  if (!supported) return () => {};
  const sub = Notifications.addPushTokenListener((t) => {
    const a = api();
    if (a) void registerToken(a, String(t.data)).catch(() => {});
  });
  return () => sub.remove();
}

export { routeFor, type PushData } from "./pushRoute";

/** The phone's settings page for this app, where blocked notifications are turned back on. */
export const openPhoneSettings = () => void Linking.openSettings();
