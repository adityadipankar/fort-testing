// Builds the demo site for Vercel using the Build Output API (.vercel/output):
//  - static/: the mapping + BOM web app at /, and the mobile survey app's web
//    build under /survey; both talk to the API at /api
//  - functions/api.func: the API bundled into one file, plus DB migrations
import { execSync } from "node:child_process";
import { cpSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { build } from "esbuild";

const out = ".vercel/output";
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });

execSync(`npx vite build --outDir ../../${out}/static --emptyOutDir`, {
  cwd: "apps/web",
  stdio: "inherit",
  env: { ...process.env, VITE_API_URL: "/api" },
});
execSync(`npx expo export --platform web --output-dir ../../${out}/static/survey`, {
  cwd: "apps/mobile",
  stdio: "inherit",
  env: { ...process.env, EXPO_PUBLIC_API_URL: "/api", EXPO_BASE_URL: "/survey" },
});

const fn = `${out}/functions/api.func`;
await build({
  entryPoints: ["apps/api/src/vercel.ts"],
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node22",
  outfile: `${fn}/index.mjs`,
  external: ["pg-native"],
  banner: { js: "import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);" },
});
cpSync("packages/db/drizzle", `${fn}/drizzle`, { recursive: true });
// PGlite's engine files, for the in-memory fallback when no DATABASE_URL is set.
const pgliteDist = dirname(createRequire(join(process.cwd(), "packages/db/package.json")).resolve("@electric-sql/pglite"));
for (const f of ["pglite.wasm", "pglite.data", "initdb.wasm"]) cpSync(join(pgliteDist, f), `${fn}/${f}`);
writeFileSync(
  `${fn}/.vc-config.json`,
  JSON.stringify({ runtime: "nodejs22.x", handler: "index.mjs", launcherType: "Nodejs", shouldAddHelpers: false }, null, 2),
);
writeFileSync(
  `${out}/config.json`,
  JSON.stringify(
    {
      version: 3,
      routes: [
        { src: "^/api/?(.*)$", dest: "/api?__path=$1" },
        { handle: "filesystem" },
        { src: "^/survey(/.*)?$", dest: "/survey/index.html" },
        { src: "/(.*)", dest: "/index.html" },
      ],
    },
    null,
    2,
  ),
);
console.log("Built", out);
