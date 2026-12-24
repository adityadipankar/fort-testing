import react from "@vitejs/plugin-react";
import { tokensCss } from "@signal/tokens";
import { defineConfig, type Plugin } from "vite";

// Design tokens go into the page itself, so the first paint (the centred logo
// in index.html, before the app's script runs) already has the theme colours.
const tokensInHtml = (): Plugin => ({
  name: "tokens-in-html",
  transformIndexHtml: () => [{ tag: "style", attrs: { id: "signal-tokens" }, children: tokensCss(), injectTo: "head-prepend" }],
});

// In development the API runs on :8787 (pnpm dev:api); the app calls /api,
// which the dev server forwards there (WebSockets too, for live editing at /api/live). On Vercel /api is the API function.
export default defineConfig({
  plugins: [react(), tokensInHtml()],
  // The CAD reader tells a DXF's parts by the names of its classes, so they keep them (drawings/cad.worker.ts).
  worker: { rolldownOptions: { output: { keepNames: true } } },
  server: {
    port: 5173,
    proxy: {
      "/api": { target: "http://localhost:8787", rewrite: (p) => p.replace(/^\/api/, ""), headers: { "x-api-prefix": "/api" }, ws: true },
    },
  },
});
