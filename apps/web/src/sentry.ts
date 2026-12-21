/**
 * Error tracking for the web app (Sentry). The DSN comes from the build
 * (VITE_SENTRY_DSN, set for production deploys only, see scripts/vercel-build.mjs);
 * without it nothing loads or sends. Errors only: no tracing, no session replay,
 * and nothing typed into designs, proposals or forms is collected.
 */
import * as Sentry from "@sentry/react";

const dsn = (import.meta.env.VITE_SENTRY_DSN as string | undefined)?.trim();

export function startErrorTracking() {
  if (!dsn) return;
  Sentry.init({
    dsn,
    environment: (import.meta.env.VITE_SENTRY_ENVIRONMENT as string | undefined) || "production",
    release: import.meta.env.VITE_APP_VERSION as string | undefined,
    tracesSampleRate: 0,
    dataCollection: { userInfo: false, cookies: false, httpHeaders: false, httpBodies: [], urlQueryParams: false },
    // Browser extensions and stale tabs after a deploy are noise, not our bugs.
    ignoreErrors: [/^ResizeObserver loop/, /Failed to fetch dynamically imported module/, /Importing a module script failed/],
    denyUrls: [/^chrome-extension:\/\//, /^moz-extension:\/\//, /^safari-web-extension:\/\//],
  });
}

/** Tags reports with the signed-in user's id (never the name or email). */
export function setErrorUser(id: string | null) {
  if (dsn) Sentry.setUser(id ? { id } : null);
}

/** React 19 root error hooks: report crashes in render that React caught or didn't. */
export const rootErrorHandlers = dsn
  ? { onUncaughtError: Sentry.reactErrorHandler(), onCaughtError: Sentry.reactErrorHandler(), onRecoverableError: Sentry.reactErrorHandler() }
  : {};
