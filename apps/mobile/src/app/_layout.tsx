import { Stack } from "expo-router";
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
import { StoreProvider, useStore } from "../lib/StoreContext";
import { ThemeProvider, useTheme } from "../lib/ThemeContext";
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
          <SplashGate />
          <UpdateBanner />
          <Toast />
        </StoreProvider>
      </ThemeProvider>
    </SafeAreaProvider>
  );
}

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
  // Signed out, the login screen sits in a one-screen native stack so it is locked to portrait too.
  if (loaded && !signedIn)
    return (
      <ScreenStack style={{ flex: 1 }}>
        <ScreenStackItem screenId="login" screenOrientation="portrait_up" statusBarStyle={scheme === "dark" ? "light" : "dark"} headerConfig={{ hidden: true }} style={{ flex: 1 }}>
          <LoginScreen />
        </ScreenStackItem>
      </ScreenStack>
    );
  return (
    // Every screen is locked to portrait except the sketch canvas, which is locked to landscape
    // either way round (Aditya, 2026-12-21). The native stack turns the phone on the way in and out.
    <Stack screenOptions={{ headerShown: false, orientation: "portrait_up", statusBarStyle: scheme === "dark" ? "light" : "dark", contentStyle: { backgroundColor: colors.canvas } }}>
      {/* On the sketch canvas a drag to the right moves an object or the plan. iOS would
          read it as "swipe back" (from the edge, and from anywhere on iOS 26), so the
          back gesture is off there; the Back button stays. */}
      <Stack.Screen name="room/[id]" options={{ gestureEnabled: false, orientation: "landscape" }} />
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
