import { Stack } from "expo-router";
import { useEffect } from "react";
import { StatusBar } from "expo-status-bar";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { LoginScreen } from "../components/LoginScreen";
import { Splash } from "../components/Splash";
import { UpdateBanner } from "../components/UpdateBanner";
import { setErrorUser, startErrorTracking, withErrorTracking } from "../lib/sentry";
import { StoreProvider, useStore } from "../lib/StoreContext";
import { ThemeProvider, useTheme } from "../lib/ThemeContext";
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
          <SplashGate />
          <UpdateBanner />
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
  useTheme();
  const loaded = useStore((s) => s.loaded);
  const signedIn = useStore((s) => s.auth !== null);
  const userId = useStore((s) => s.auth?.session.user.id ?? null);
  useEffect(() => setErrorUser(userId), [userId]);
  if (loaded && !signedIn) return <LoginScreen />;
  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.canvas } }}>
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
