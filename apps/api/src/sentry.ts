/**
 * Error tracking for the API (Sentry). Off unless SENTRY_DSN is set, so local
 * runs, tests and previews send nothing. Only unexpected errors are reported
 * (the 500s in app.onError, crashes, failed background jobs); expected ones
 * such as 4xx answers are not. No request bodies, cookies or emails are sent:
 * a report carries the route, the method and at most the signed-in user's id.
 */
import * as Sentry from "@sentry/node";

let enabled = false;

export function initSentry(env: NodeJS.ProcessEnv = process.env) {
  const dsn = env.SENTRY_DSN?.trim();
  if (!dsn) return;
  Sentry.init({
    dsn,
    environment: env.SENTRY_ENVIRONMENT ?? "production",
    release: env.SENTRY_RELEASE || undefined,
    // Our users' designs and contact details stay out of reports: no bodies, cookies,
    // headers, query strings, SQL values or local variables (which could hold emails).
    dataCollection: {
      userInfo: false,
      cookies: false,
      httpHeaders: false,
      httpBodies: [],
      urlQueryParams: false,
      databaseQueryData: false,
      stackFrameVariables: false,
    },
    // Errors only: no performance tracing, so the free plan's quota goes to errors.
    tracesSampleRate: 0,
  });
  enabled = true;
}

export function reportError(err: unknown, context: { route?: string; method?: string; userId?: string; job?: string } = {}) {
  if (!enabled) return;
  Sentry.withScope((scope) => {
    if (context.route) scope.setTag("route", context.route);
    if (context.method) scope.setTag("method", context.method);
    if (context.job) scope.setTag("job", context.job);
    if (context.userId) scope.setUser({ id: context.userId });
    Sentry.captureException(err);
  });
}

/** Sends what is queued before the process exits. */
export async function flushSentry(timeoutMs = 2000) {
  if (enabled) await Sentry.flush(timeoutMs);
}
