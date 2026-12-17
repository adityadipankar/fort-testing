import { getRequestListener } from "@hono/node-server";
import { openDb, seed, type Db } from "@signal/db";
import { Hono } from "hono";
import { createApp } from "./app";

/**
 * Vercel function entry (bundled by scripts/vercel-build.mjs). The site routes
 * /api/<path> here as /api?__path=<path>; we restore the path and hand the
 * request to the normal API. DATABASE_URL should point at Postgres (e.g. Neon).
 * Migrations ship next to the bundle; the demo project is seeded on cold start.
 */
let ready: Promise<{ fetch: (req: Request) => Response | Promise<Response> }> | null = null;

async function init(): Promise<{ fetch: (req: Request) => Response | Promise<Response> }> {
  // Without a database, fall back to in-memory PGlite: a working demo whose
  // edits last only as long as the function instance stays warm.
  const url = process.env.DATABASE_URL ?? process.env.POSTGRES_URL ?? "memory://";
  const { db } = await openDb(url, { migrationsFolder: new URL("./drizzle", import.meta.url).pathname });
  if (process.env.SEED !== "false") await seed(db as Db);
  return createApp(db);
}

const outer = new Hono().all("*", async (c) => {
  ready ??= init().catch((e) => {
    ready = null;
    throw e;
  });
  const app = await ready;
  const incoming = new URL(c.req.url);
  const path = incoming.searchParams.get("__path");
  if (path !== null) {
    incoming.searchParams.delete("__path");
    incoming.pathname = "/" + path;
  } else {
    incoming.pathname = incoming.pathname.replace(/^\/api(?=\/|$)/, "") || "/";
  }
  return app.fetch(new Request(incoming, c.req.raw));
});

export default getRequestListener(outer.fetch);
