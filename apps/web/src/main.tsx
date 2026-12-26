import "@fontsource-variable/geist";
import "@fontsource-variable/jetbrains-mono";
import { tokensCss } from "@signal/tokens";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { startAnalytics } from "./analytics";
import { rootErrorHandlers, startErrorTracking } from "./sentry";
import { initTheme } from "./theme";
import { Tooltip } from "./ui/Tooltip";
import { UpdateBanner } from "./ui/UpdateBanner";
import "./styles.css";

// Design tokens as CSS custom properties, ahead of the app's own styles.
// The build already puts them in index.html (vite.config.ts); this covers pages without them.
if (!document.getElementById("signal-tokens")) {
  const tokens = document.createElement("style");
  tokens.id = "signal-tokens";
  tokens.textContent = tokensCss();
  document.head.prepend(tokens);
} else if (import.meta.env.DEV) {
  // The dev server writes them into the page once, when it starts. A changed token shows without starting it again.
  document.getElementById("signal-tokens")!.textContent = tokensCss();
}
startErrorTracking();
initTheme();
startAnalytics();

createRoot(document.getElementById("root")!, rootErrorHandlers).render(
  <StrictMode>
    <App />
    <Tooltip />
    <UpdateBanner />
  </StrictMode>,
);
