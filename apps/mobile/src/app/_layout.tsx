import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { LoginScreen } from "../components/LoginScreen";
import { Splash } from "../components/Splash";
import { StoreProvider, useStore } from "../lib/StoreContext";
import { ThemeProvider, useTheme } from "../lib/ThemeContext";
import { colors } from "../theme";

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <ThemeProvider>
        <StoreProvider>
          <Bars />
          <Gate />
          <SplashGate />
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
  if (loaded && !signedIn) return <LoginScreen />;
  return <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.canvas } }} />;
}

function SplashGate() {
  return <Splash ready={useStore((s) => s.loaded)} />;
}
