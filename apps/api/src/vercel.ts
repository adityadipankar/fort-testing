import { getRequestListener } from "@hono/node-server";
import { openDb, seed, type Db } from "@signal/db";
import { Hono } from "hono";
import { createApp, previewDemoLogin } from "./app";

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
  // Preview builds on their throwaway database open straight into the demo account.
  return createApp(db, { demoLogin: previewDemoLogin(process.env) });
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
  // Tell the API it is served under /api, so it can build its own public URLs
  // (the Google sign-in callback).
  const headers = new Headers(c.req.raw.headers);
  headers.set("x-api-prefix", "/api");
  return app.fetch(new Request(incoming, { method: c.req.method, headers, body: c.req.raw.body, duplex: "half" } as RequestInit));
});

export default getRequestListener(outer.fetch);
