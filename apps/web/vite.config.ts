import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// In development the API runs on :8787 (pnpm dev:api); the app calls /api,
// which the dev server forwards there (WebSockets too, for live editing at /api/live). On Vercel /api is the API function.
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      "/api": { target: "http://localhost:8787", rewrite: (p) => p.replace(/^\/api/, ""), headers: { "x-api-prefix": "/api" }, ws: true },
    },
  },
});
