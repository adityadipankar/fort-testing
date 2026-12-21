import { serve } from "@hono/node-server";
import { openDb, seed } from "@signal/db";
import { createApp } from "./app";
import { LiveHub, attachLive } from "./live";
import { WebhookSender } from "./webhooks";
import { mailerFromEnv } from "./mail";
import { startTrialReminders } from "./trial";
import { startHousekeeping } from "./housekeeping";
import { mediaFromEnv } from "./media";
import { flushSentry, initSentry, reportError } from "./sentry";

// Error tracking (SENTRY_DSN, see sentry.ts) starts first so start-up failures are reported too.
initSentry();
process.on("unhandledRejection", (e) => {
  console.error("unhandled rejection", e);
  reportError(e, { job: "unhandled rejection" });
});

// DATABASE_URL: postgres://… for Neon/Postgres/RDS, a folder path for on-disk PGlite,
// unset uses ./.pglite on disk. The demo project is seeded unless SEED=false.
// MIGRATIONS_DIR: where the Drizzle migrations live (set by the container build).
const { db, close } = await openDb(process.env.DATABASE_URL ?? ".pglite", {
  migrationsFolder: process.env.MIGRATIONS_DIR || undefined,
});
if (process.env.SEED !== "false") await seed(db);

const port = Number(process.env.PORT ?? 8787);
const live = new LiveHub();
// Webhook deliveries: sent soon after an event, retried with backoff (see webhooks.ts).
const allowPrivateWebhooks = process.env.WEBHOOK_ALLOW_PRIVATE === "1";
const webhooks = new WebhookSender(db, { allowPrivate: allowPrivateWebhooks });
webhooks.start();
// "Your trial ends soon" emails to team owners and admins (see trial.ts).
const mailer = mailerFromEnv();
const stopReminders = mailer ? startTrialReminders(db, mailer, process.env.APP_URL ?? "https://app.rigg.design") : () => {};
// Daily: empty the Trash and remove uploaded files nothing refers to any more (see housekeeping.ts).
const stopHousekeeping = startHousekeeping(db, mediaFromEnv());
const server = serve({ fetch: createApp(db, { live, webhooks, allowPrivateWebhooks }).fetch, port });
// Live editing rooms over WebSockets at /live (see live.ts).
const wss = attachLive(server, live);
console.log(`API listening on http://localhost:${port}`);

// Let in-flight requests finish when the host stops the container.
for (const signal of ["SIGTERM", "SIGINT"] as const) {
  process.once(signal, () => {
    console.log(`${signal} received, shutting down`);
    webhooks.stop();
    stopReminders();
    stopHousekeeping();
    for (const ws of wss.clients) ws.close(1012, "Server restarting");
    server.close(() => void close().then(() => flushSentry()).finally(() => process.exit(0)));
    setTimeout(() => process.exit(1), 10_000).unref();
  });
}
