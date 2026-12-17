import "@fontsource-variable/geist";
import "@fontsource-variable/jetbrains-mono";
import { tokensCss } from "@signal/tokens";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import "./styles.css";
import "./auth.css";

// Design tokens as CSS custom properties, ahead of the app's own styles.
const tokens = document.createElement("style");
tokens.id = "signal-tokens";
tokens.textContent = tokensCss();
document.head.prepend(tokens);

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
