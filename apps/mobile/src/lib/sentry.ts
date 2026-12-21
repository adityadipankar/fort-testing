/**
 * Error tracking for Rigg Survey (Sentry): JS errors and native crashes on
 * iOS and Android, and JS errors in the survey web build. Release builds use
 * the Rigg Survey project's DSN (a public client key) unless the build sets
 * EXPO_PUBLIC_SENTRY_DSN; an empty value (web previews) turns it off.
 * Development builds never report. No screenshots, no view hierarchy, no tracing, and no
 * personal data: reports carry at most the signed-in user's id.
 */
import * as Sentry from "@sentry/react-native";

const RIGG_SURVEY_DSN = "https://9d675fa8acdf5414e7617b65574227d6@o4512639543541760.ingest.us.sentry.io/4512639547801600";
const dsn = (process.env.EXPO_PUBLIC_SENTRY_DSN ?? RIGG_SURVEY_DSN).trim();
const enabled = !!dsn && !__DEV__;

export function startErrorTracking() {
  if (!enabled) return;
  Sentry.init({
    dsn,
    environment: process.env.EXPO_PUBLIC_SENTRY_ENVIRONMENT || "production",
    release: process.env.EXPO_PUBLIC_APP_VERSION || undefined,
    sendDefaultPii: false,
    tracesSampleRate: 0,
    attachScreenshot: false,
    attachViewHierarchy: false,
  });
}

/** Wraps the root layout so render crashes are reported (a no-op without a DSN). */
export function withErrorTracking<P extends Record<string, unknown>>(Root: React.ComponentType<P>): React.ComponentType<P> {
  return enabled ? Sentry.wrap(Root) : Root;
}

/** Tags reports with the signed-in user's id (never the name or email). */
export function setErrorUser(id: string | null) {
  if (enabled) Sentry.setUser(id ? { id } : null);
}
