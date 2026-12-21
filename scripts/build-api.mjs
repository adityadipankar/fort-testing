// Bundles the API into one file for a container or plain Node host:
//   apps/api/dist/server.mjs   the HTTP server (apps/api/src/server.ts)
//   apps/api/dist/drizzle/     DB migrations, run on start
//   apps/api/dist/*.wasm|data  PGlite engine, only used when DATABASE_URL is not Postgres
import { cpSync, mkdirSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { build } from "esbuild";

const out = "apps/api/dist";
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });

await build({
  entryPoints: ["apps/api/src/server.ts"],
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node22",
  outfile: `${out}/server.mjs`,
  external: ["pg-native"],
  sourcemap: true,
  banner: { js: "import { createRequire as __bundleRequire } from 'node:module'; const require = __bundleRequire(import.meta.url);" },
});
cpSync("packages/db/drizzle", `${out}/drizzle`, { recursive: true });
const pgliteDist = dirname(createRequire(join(process.cwd(), "packages/db/package.json")).resolve("@electric-sql/pglite"));
for (const f of ["pglite.wasm", "pglite.data", "initdb.wasm"]) cpSync(join(pgliteDist, f), `${out}/${f}`);
console.log(`API bundled to ${out}`);
