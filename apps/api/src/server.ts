import { serve } from "@hono/node-server";
import { openDb, seed } from "@signal/db";
import { createApp } from "./app";

// DATABASE_URL: postgres://… for Neon/Postgres, a folder path for on-disk PGlite,
// unset uses ./.pglite on disk. The demo project is seeded unless SEED=false.
const { db } = await openDb(process.env.DATABASE_URL ?? ".pglite");
if (process.env.SEED !== "false") await seed(db);

const port = Number(process.env.PORT ?? 8787);
serve({ fetch: createApp(db).fetch, port });
console.log(`API listening on http://localhost:${port}`);
