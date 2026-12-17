import { fileURLToPath } from "node:url";
import { PGlite } from "@electric-sql/pglite";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import { drizzle as drizzlePglite } from "drizzle-orm/pglite";
import { migrate as migratePglite } from "drizzle-orm/pglite/migrator";
import { drizzle as drizzlePg } from "drizzle-orm/node-postgres";
import { migrate as migratePg } from "drizzle-orm/node-postgres/migrator";
import pg from "pg";
import * as schema from "./schema";

export type Schema = typeof schema;
export type Db = PgDatabase<PgQueryResultHKT, Schema>;

const defaultMigrationsFolder = () => fileURLToPath(new URL("../drizzle", import.meta.url));

export interface DbHandle {
  db: Db;
  close: () => Promise<void>;
}

/**
 * Open a database.
 *  - `postgres://…` / `postgresql://…` → a real Postgres (e.g. Neon) via node-postgres
 *  - a directory path → embedded PGlite persisted on disk (local development)
 *  - undefined / "memory://" → in-memory PGlite (tests, demos)
 * Migrations run on open (from `opts.migrationsFolder`, default packages/db/drizzle).
 */
export async function openDb(url?: string, opts: { migrationsFolder?: string } = {}): Promise<DbHandle> {
  const migrationsFolder = opts.migrationsFolder ?? defaultMigrationsFolder();
  if (url && /^postgres(ql)?:\/\//.test(url)) {
    const pool = new pg.Pool({ connectionString: url });
    const db = drizzlePg(pool, { schema });
    await migratePg(db, { migrationsFolder });
    return { db: db as unknown as Db, close: () => pool.end() };
  }
  const client = new PGlite(url && url !== "memory://" ? url : undefined);
  const db = drizzlePglite(client, { schema });
  await migratePglite(db, { migrationsFolder });
  return { db: db as unknown as Db, close: () => client.close() };
}
