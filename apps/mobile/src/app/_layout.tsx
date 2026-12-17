import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { LoginScreen } from "../components/LoginScreen";
import { Splash } from "../components/Splash";
import { StoreProvider, useStore } from "../lib/StoreContext";
import { colors } from "../theme";

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <StoreProvider>
        <StatusBar style="dark" />
        <Gate />
        <SplashGate />
      </StoreProvider>
    </SafeAreaProvider>
  );
}

/** Until someone is signed in, the app shows only the login screen. */
function Gate() {
  const loaded = useStore((s) => s.loaded);
  const signedIn = useStore((s) => s.auth !== null);
  if (loaded && !signedIn) return <LoginScreen />;
  return <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.canvas } }} />;
}

function SplashGate() {
  return <Splash ready={useStore((s) => s.loaded)} />;
}
