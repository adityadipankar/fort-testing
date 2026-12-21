import { sql } from "drizzle-orm";
import type { Db } from "./client";

/**
 * The folders the API stores uploads under (apps/api/src/app.ts). Only these
 * are ever swept; anything else in the bucket is left alone.
 */
export const MEDIA_PREFIXES = ["avatars/", "fonts/", "teams/", "covers/", "plans/", "images/", "proposals/", "survey-media/"] as const;

const KEY_PATTERN = new RegExp(`(?:${MEDIA_PREFIXES.map((p) => p.replace(/[-/]/g, "\\$&")).join("|")})[A-Za-z0-9._/-]+`, "g");

/** Every media key mentioned in a piece of text (a row, a JSON document). */
export function mediaKeysIn(text: string): string[] {
  return text.match(KEY_PATTERN) ?? [];
}

/**
 * Every media key any row in the database still mentions, in any column or
 * JSON document. Files are shared by key between copies (a duplicated project
 * keeps pointing at the original's pictures), so "still mentioned anywhere"
 * is the only safe test before deleting a file. Rows in the Trash count: their
 * files go only once the Trash is purged.
 */
export async function referencedMediaKeys(db: Db): Promise<Set<string>> {
  const tables = rows<{ name: string }>(
    await db.execute(sql`select table_name as name from information_schema.tables
      where table_schema = 'public' and table_type = 'BASE TABLE' and table_name not like '%drizzle%'`),
  );
  const keys = new Set<string>();
  for (const { name } of tables) {
    const res = await db.execute(sql`select t::text as row from ${sql.identifier(name)} t`);
    for (const r of rows<{ row: string }>(res)) for (const k of mediaKeysIn(r.row)) keys.add(k);
  }
  return keys;
}

const rows = <T>(res: unknown): T[] => ((res as { rows?: unknown[] }).rows ?? (res as unknown[])) as T[];
