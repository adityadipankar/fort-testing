import { router, Stack } from "expo-router";
import * as Notifications from "expo-notifications";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useEffect, useRef } from "react";
import { StatusBar } from "expo-status-bar";
import { ScreenStack, ScreenStackItem } from "react-native-screens";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { LoginScreen } from "../components/LoginScreen";
import { Splash } from "../components/Splash";
import { Tour } from "../components/Tour";
import { UpdateBanner } from "../components/UpdateBanner";
import { setErrorUser, startErrorTracking, withErrorTracking } from "../lib/sentry";
import { Toast } from "../components/Toast";
import { StoreProvider, useStore, useStoreApi } from "../lib/StoreContext";
import { enablePush, routeFor, supported as pushSupported, watchTokenChanges, type PushData } from "../lib/push";
import { ThemeProvider, useTheme } from "../lib/ThemeContext";
import { isPad } from "../lib/device";
import { startTour, useTourOpen } from "../lib/tour";
import { colors } from "../theme";

startErrorTracking();

export default withErrorTracking(RootLayout);

function RootLayout() {
  return (
    <SafeAreaProvider>
      <ThemeProvider>
        <StoreProvider>
          <Bars />
          <Gate />
          <TourGate />
          {pushSupported && <PushGate />}
          <SplashGate />
          <UpdateBanner />
          <Toast />
        </StoreProvider>
      </ThemeProvider>
    </SafeAreaProvider>
  );
}

/** An iPad turns every way up; on a phone every screen, the sketch included, is locked to portrait. */
const ORIENTATION = isPad ? "all" : "portrait_up";

function Bars() {
  return <StatusBar style={useTheme().scheme === "dark" ? "light" : "dark"} />;
}

/** Until someone is signed in, the app shows only the login screen. */
function Gate() {
  const scheme = useTheme().scheme;
  const loaded = useStore((s) => s.loaded);
  const signedIn = useStore((s) => s.auth !== null);
  const userId = useStore((s) => s.auth?.session.user.id ?? null);
  useEffect(() => setErrorUser(userId), [userId]);
  // Signed out, the login screen sits in a one-screen native stack so it is locked to portrait too (on a phone).
  if (loaded && !signedIn)
    return (
      <ScreenStack style={{ flex: 1 }}>
        <ScreenStackItem screenId="login" screenOrientation={ORIENTATION} statusBarStyle={scheme === "dark" ? "light" : "dark"} headerConfig={{ hidden: true }} style={{ flex: 1 }}>
          <LoginScreen />
        </ScreenStackItem>
      </ScreenStack>
    );
  return (
    // On a phone every screen, the sketch included, is locked to portrait (Aditya tried a landscape sketch
    // on 2026-12-21 and went back to portrait).
    <Stack screenOptions={{ headerShown: false, orientation: ORIENTATION, statusBarStyle: scheme === "dark" ? "light" : "dark", contentStyle: { backgroundColor: colors.canvas } }}>
      {/* On the sketch canvas a drag to the right moves an object or the plan. iOS would
          read it as "swipe back" (from the edge, and from anywhere on iOS 26), so the
          back gesture is off there; the Back button stays. */}
      <Stack.Screen name="room/[id]" options={{ gestureEnabled: false }} />
      <Stack.Screen name="new-survey" options={{ presentation: "modal" }} />
    </Stack>
  );
}

function SplashGate() {
  return <Splash ready={useStore((s) => s.loaded)} />;
}

/**
 * The first-launch tour, over the first screen and under the splash, so the
 * splash fades straight into it. It opens once per install (see lib/tour.ts),
 * and again from Account > Replay tour.
 */
function TourGate() {
  const loaded = useStore((s) => s.loaded);
  const signedIn = useStore((s) => s.auth !== null);
  const open = useTourOpen();
  const decided = useRef(false);
  useEffect(() => {
    if (!loaded || decided.current) return;
    decided.current = true;
    void startTour(AsyncStorage, signedIn);
  }, [loaded, signedIn]);
  return open ? <Tour /> : null;
}

/**
 * Push notifications: once someone is signed in and the tour is out of the
 * way, ask the phone for permission (once per install) when their settings
 * want pushes, and register this phone. A tapped notification opens what
 * it's about and marks it read. Phones only: the browser build has no
 * notification responses, and asking for the last one throws there.
 */
function PushGate() {
  const store = useStoreApi();
  const loaded = useStore((s) => s.loaded);
  const userId = useStore((s) => s.auth?.session.user.id ?? null);
  const tourOpen = useTourOpen();
  useEffect(() => {
    if (!pushSupported || !loaded || !userId || tourOpen) return;
    const api = store.api();
    void api
      .notificationPrefs()
      .then((p) => (p.push ? enablePush(api) : null))
      .catch(() => {}); // offline: try again next launch
  }, [store, loaded, userId, tourOpen]);
  useEffect(() => watchTokenChanges(() => (store.getState().auth ? store.api() : null)), [store]);
  const response = Notifications.useLastNotificationResponse();
  const handled = useRef<string | null>(null);
  useEffect(() => {
    if (!response || !userId || response.actionIdentifier !== Notifications.DEFAULT_ACTION_IDENTIFIER) return;
    const id = response.notification.request.identifier;
    if (handled.current === id) return;
    handled.current = id;
    const data = (response.notification.request.content.data ?? {}) as PushData;
    if (data.notificationId) void store.api().markNotificationsRead([data.notificationId]).catch(() => {});
    router.push(routeFor(data) as never);
  }, [response, userId, store]);
  return null;
}
