// Builds the demo site for Vercel using the Build Output API (.vercel/output):
//  - static/: the mapping + BOM web app at /, and the mobile survey app's web
//    build under /survey; both talk to the API at /api
//  - static/_survey-host: the survey app again, built for its own host
//    (SURVEY_HOST, e.g. survey.rigg.design) where it is served at /
//  - functions/api.func: the API bundled into one file, plus DB migrations.
//    With API_ORIGIN set (e.g. https://api.rigg.design), /api is proxied to that
//    server instead, so browsers keep one origin and first-party cookies.
//    Live editing connects to <API_ORIGIN>/live directly (with a one-use ticket).
//  - static/_site: the public website (apps/site), served at / on the
//    marketing host (MARKETING_HOST, default rigg.design). Any other path there
//    redirects to the web app on APP_HOST (default app.rigg.design), except
//    /api, which the phone apps call. A noindex copy lives at /site on every
//    other host, so previews can show it.
//  - version.json (and _survey-host/version.json): this build's id. Both web
//    apps bake the same id in and poll the file, so an open tab can offer a
//    refresh once a newer build is live.
import { execSync } from "node:child_process";
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { build } from "esbuild";

const out = ".vercel/output";
const apiOrigin = process.env.API_ORIGIN?.replace(/\/+$/, "");
const surveyHost = process.env.SURVEY_HOST;
const marketingHost = process.env.MARKETING_HOST ?? "rigg.design";
const appHost = process.env.APP_HOST ?? "app.rigg.design";
// One id per deployment: the commit on Vercel, else the build time.
const appVersion = process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 12) || `build-${Date.now()}`;
// Google Analytics 4 / Microsoft Clarity ids (packages/analytics): production deploys only, so previews
// never send data. Set GA_MEASUREMENT_ID ("G-…") and CLARITY_PROJECT_ID in the Vercel project.
const live = process.env.VERCEL_ENV === "production";
// Preview builds without an API server of their own run the API on a throwaway in-memory
// database; there the web app signs visitors in as the demo account (the API checks again).
const previewDemo = process.env.VERCEL_ENV === "preview" && !apiOrigin && !process.env.DATABASE_URL && !process.env.POSTGRES_URL;
const gaId = live ? process.env.GA_MEASUREMENT_ID?.trim() ?? "" : "";
const clarityId = live ? process.env.CLARITY_PROJECT_ID?.trim() ?? "" : "";
// Sentry error tracking (apps/web/src/sentry.ts, apps/mobile/src/lib/sentry.ts): production deploys only.
// DSNs are public client keys (Sentry org rigg-3d); SENTRY_DSN_WEB / SENTRY_DSN_MOBILE override them.
const sentryWeb = live ? process.env.SENTRY_DSN_WEB?.trim() ?? "https://76f291ed31dac07a10c0bcb76c3b7625@o4512639543541760.ingest.us.sentry.io/4512639547670528" : "";
const sentrySurvey = live ? process.env.SENTRY_DSN_MOBILE?.trim() ?? "https://9d675fa8acdf5414e7617b65574227d6@o4512639543541760.ingest.us.sentry.io/4512639547801600" : "";
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });

execSync(`npx vite build --outDir ../../${out}/static --emptyOutDir`, {
  cwd: "apps/web",
  stdio: "inherit",
  // Live editing sockets go straight to the API server: the /api proxy can't carry a WebSocket.
  env: { ...process.env, VITE_APP_VERSION: appVersion, VITE_API_URL: "/api", VITE_GA_ID: gaId, VITE_CLARITY_ID: clarityId, VITE_PREVIEW_DEMO: previewDemo ? "1" : "", VITE_SENTRY_DSN: sentryWeb, ...(apiOrigin ? { VITE_LIVE_URL: `${apiOrigin.replace(/^http/, "ws")}/live` } : {}) },
});
execSync(`npx expo export --platform web --output-dir ../../${out}/static/survey`, {
  cwd: "apps/mobile",
  stdio: "inherit",
  env: { ...process.env, EXPO_PUBLIC_APP_VERSION: appVersion, EXPO_PUBLIC_API_URL: "/api", EXPO_BASE_URL: "/survey", EXPO_PUBLIC_SENTRY_DSN: sentrySurvey, EXPO_PUBLIC_SENTRY_ENVIRONMENT: "web" },
});
if (surveyHost) {
  execSync(`npx expo export --platform web --output-dir ../../${out}/static/_survey-host`, {
    cwd: "apps/mobile",
    stdio: "inherit",
    env: { ...process.env, EXPO_PUBLIC_APP_VERSION: appVersion, EXPO_PUBLIC_API_URL: "/api", EXPO_BASE_URL: "", EXPO_PUBLIC_SENTRY_DSN: sentrySurvey, EXPO_PUBLIC_SENTRY_ENVIRONMENT: "web" },
  });
}
// The public website: plain HTML pages rendered at build time.
execSync(`npx tsx build.tsx --vercel ../../${out}/static`, {
  cwd: "apps/site",
  stdio: "inherit",
  env: { ...process.env, SITE_GA_ID: gaId, SITE_CLARITY_ID: clarityId },
});
/** @type {{ path: string; file: string }[]} */
const sitePages = JSON.parse(readFileSync(`${out}/site-pages.json`, "utf8"));
rmSync(`${out}/site-pages.json`);
// The desktop-release workflow keeps the newest Mac build on the "desktop-latest" release under a fixed name.
const MAC_DOWNLOAD_URL = "https://github.com/adityadipankar/fort-testing/releases/download/desktop-latest/RiggStudio-mac.dmg";
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const onMarketing = [{ type: "host", value: marketingHost }];
const siteRoutes = [
  // The app host, for visitors who aren't signed in (no session cookie): the website's pages instead of
  // a bare login screen, so payment-provider reviewers and crawlers see what the product is. "Log in" on
  // them goes to /login; "?signup" and "?invite" links and the Mac app still open the app.
  ...sitePages.map((p) => ({
    src: p.path === "/" ? "^/$" : `^${escapeRe(p.path)}/?$`,
    has: [{ type: "host", value: appHost }],
    missing: [
      { type: "cookie", key: "signal_session" },
      { type: "query", key: "signup" },
      { type: "query", key: "invite" },
      // The Mac app (apps/desktop adds this to its user agent) goes straight to the sign-in form.
      { type: "header", key: "user-agent", value: ".*RiggStudioDesktop.*" },
    ],
    dest: `/_site/${p.file}.html`,
  })),
  // The marketing host: the website's pages and files...
  ...sitePages.map((p) => ({ src: p.path === "/" ? "^/$" : `^${escapeRe(p.path)}/?$`, has: onMarketing, dest: `/_site/${p.file}.html` })),
  { src: "^/(robots\\.txt|sitemap\\.xml|llms\\.txt)$", has: onMarketing, dest: "/_site/$1" },
  // Where to report a security problem (RFC 9116), on every host.
  { src: "^/(\\.well-known/)?security\\.txt$", dest: "/_site/security.txt" },
  // Link previews and directories ask for favicon.ico by name; without this they get the web app's page.
  { src: "^/favicon\\.ico$", status: 302, headers: { Location: "/site-assets/icon-512.png" } },
  // The Mac app's download button: the newest RiggStudio for Mac release (.github/workflows/desktop-release.yml).
  { src: "^/download/mac/?$", has: onMarketing, status: 302, headers: { Location: MAC_DOWNLOAD_URL, "Cache-Control": "no-store" } },
  // Paddle checkout runs here, on the domain Paddle approved: the web app's /checkout and /pay pages.
  { src: "^/(checkout|pay)/?$", has: onMarketing, dest: "/index.html" },
  // ...and everything else on it belongs to the web app, which moved to its own host.
  {
    src: "^/(?!api(?:/|$)|site-assets/|assets/|favicon\\.svg$|version\\.json$)(.*)$",
    has: onMarketing,
    status: 308,
    headers: { Location: `https://${appHost}/$1` },
  },
  // Other hosts (app, previews): the same website under /site, kept out of search.
  { src: "^/site/?$", dest: "/site/index.html" },
  ...sitePages.filter((p) => p.path !== "/").map((p) => ({ src: `^/site${escapeRe(p.path)}/?$`, dest: `/site/${p.file}.html` })),
];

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
  banner: { js: "import { createRequire as __bundleRequire } from 'node:module'; const require = __bundleRequire(import.meta.url);" },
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
        // The Sign in with Rigg approval page can't be framed by another site.
        { src: "^/oauth/authorize/?$", headers: { "content-security-policy": "frame-ancestors 'none'", "x-frame-options": "DENY", "referrer-policy": "no-referrer" }, continue: true },
        // The survey web app stays out of search results (the website at rigg.design is what should rank).
        { src: "^/survey(/.*)?$", headers: { "x-robots-tag": "noindex" }, continue: true },
        ...(surveyHost ? [{ src: "/(.*)", has: [{ type: "host", value: surveyHost }], headers: { "x-robots-tag": "noindex" }, continue: true }] : []),
        apiOrigin ? { src: "^/api/?(.*)$", dest: `${apiOrigin}/$1` } : { src: "^/api/?(.*)$", dest: "/api?__path=$1" },
        ...(surveyHost
          ? [
              { src: "^/(?!api(?:/|$))(.*)$", has: [{ type: "host", value: surveyHost }], dest: "/_survey-host/$1", continue: true },
            ]
          : []),
        ...siteRoutes,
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
