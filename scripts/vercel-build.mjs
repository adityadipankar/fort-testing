// Builds the demo site for Vercel using the Build Output API (.vercel/output):
//  - static/: the mapping + BOM web app at /, and the mobile survey app's web
//    build under /survey; both talk to the API at /api
//  - static/_survey-host: the survey app again, built for its own host
//    (SURVEY_HOST, e.g. survey.rigg.design) where it is served at /
//  - functions/api.func: the API bundled into one file, plus DB migrations.
//    With API_ORIGIN set (e.g. https://api.rigg.design), /api is proxied to that
//    server instead, so browsers keep one origin and first-party cookies.
//    Live editing connects to <API_ORIGIN>/live directly (with a one-use ticket).
//  - version.json (and _survey-host/version.json): this build's id. Both web
//    apps bake the same id in and poll the file, so an open tab can offer a
//    refresh once a newer build is live.
import { execSync } from "node:child_process";
import { cpSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { build } from "esbuild";

const out = ".vercel/output";
const apiOrigin = process.env.API_ORIGIN?.replace(/\/+$/, "");
const surveyHost = process.env.SURVEY_HOST;
// One id per deployment: the commit on Vercel, else the build time.
const appVersion = process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 12) || `build-${Date.now()}`;
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });

execSync(`npx vite build --outDir ../../${out}/static --emptyOutDir`, {
  cwd: "apps/web",
  stdio: "inherit",
  // Live editing sockets go straight to the API server: the /api proxy can't carry a WebSocket.
  env: { ...process.env, VITE_APP_VERSION: appVersion, VITE_API_URL: "/api", ...(apiOrigin ? { VITE_LIVE_URL: `${apiOrigin.replace(/^http/, "ws")}/live` } : {}) },
});
execSync(`npx expo export --platform web --output-dir ../../${out}/static/survey`, {
  cwd: "apps/mobile",
  stdio: "inherit",
  env: { ...process.env, EXPO_PUBLIC_APP_VERSION: appVersion, EXPO_PUBLIC_API_URL: "/api", EXPO_BASE_URL: "/survey" },
});
if (surveyHost) {
  execSync(`npx expo export --platform web --output-dir ../../${out}/static/_survey-host`, {
    cwd: "apps/mobile",
    stdio: "inherit",
    env: { ...process.env, EXPO_PUBLIC_APP_VERSION: appVersion, EXPO_PUBLIC_API_URL: "/api", EXPO_BASE_URL: "" },
  });
}
const versionJson = JSON.stringify({ version: appVersion });
writeFileSync(`${out}/static/version.json`, versionJson);
if (surveyHost) writeFileSync(`${out}/static/_survey-host/version.json`, versionJson);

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
        // Never cached, so open tabs see a new deployment as soon as it is live.
        { src: "^/(_survey-host/)?version\\.json$", headers: { "cache-control": "no-store" }, continue: true },
        apiOrigin ? { src: "^/api/?(.*)$", dest: `${apiOrigin}/$1` } : { src: "^/api/?(.*)$", dest: "/api?__path=$1" },
        ...(surveyHost
          ? [
              { src: "^/(?!api(?:/|$))(.*)$", has: [{ type: "host", value: surveyHost }], dest: "/_survey-host/$1", continue: true },
            ]
          : []),
        { handle: "filesystem" },
        ...(surveyHost ? [{ src: "/(.*)", has: [{ type: "host", value: surveyHost }], dest: "/_survey-host/index.html" }] : []),
        { src: "^/survey(/.*)?$", dest: "/survey/index.html" },
        { src: "/(.*)", dest: "/index.html" },
      ],
    },
    null,
    2,
  ),
);
console.log("Built", out);
