import { readFileSync } from "node:fs";
import { sql } from "drizzle-orm";
import { expect, it } from "vitest";
import { openDb } from "../src";

/**
 * The staging refresh stops when a column isn't listed in deploy/staging/columns.txt
 * (see deploy/STAGING.md). This says so when the column is added, not on the next refresh.
 * The query is the one in deploy/staging/mask-and-check.sh.
 */
it("every text and JSON column is reviewed for staging in deploy/staging/columns.txt", async () => {
  const h = await openDb();
  const found = (await h.db.execute(sql`select table_name || '.' || column_name as name from information_schema.columns
    where table_schema = 'public' and data_type in ('text','jsonb','json','character varying','character','inet','bytea','USER-DEFINED','ARRAY')
    order by 1`)) as unknown as { rows: { name: string }[] };
  await h.close();
  const listed = new Set(
    readFileSync(new URL("../../../deploy/staging/columns.txt", import.meta.url), "utf8")
      .split("\n")
      .filter((l) => l.trim() && !l.startsWith("#"))
      .map((l) => l.split(/\s+/)[0]),
  );
  expect(found.rows.map((r) => r.name).filter((n) => !listed.has(n))).toEqual([]);
});
