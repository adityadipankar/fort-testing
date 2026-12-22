// Bundles the main process into dist/main.js and writes dist/offline.html,
// dist/splash.html and dist/strip.html with the design tokens inlined. Run from apps/desktop.
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { build } from "esbuild";

mkdirSync("dist", { recursive: true });
await build({
  entryPoints: ["src/main.ts"],
  bundle: true,
  platform: "node",
  format: "cjs",
  target: "node22",
  external: ["electron"],
  outfile: "dist/main.js",
  logLevel: "warning",
});

// The preload scripts: the web app's only window into the shell (window.riggDesktop), and the tab strip's.
await build({
  entryPoints: ["src/preload.ts", "src/strip-preload.ts"],
  bundle: true,
  platform: "node",
  format: "cjs",
  target: "node22",
  external: ["electron"],
  outdir: "dist",
  logLevel: "warning",
});

// Trackpad haptics (native/haptic.m): a universal Node-API module, built with the Mac's own clang.
if (process.platform === "darwin") {
  execFileSync("clang", [
    "-arch", "arm64", "-arch", "x86_64", "-mmacosx-version-min=12.0", "-O2", "-fobjc-arc",
    "-bundle", "-undefined", "dynamic_lookup", "-framework", "AppKit",
    "-I", "node_modules/node-api-headers/include",
    "native/haptic.m", "-o", "dist/haptic.node",
  ], { stdio: "inherit" });
}

// The tokens package is TypeScript; bundle it to read tokensCss().
const tokens = await build({
  stdin: { contents: 'export { tokensCss } from "../../packages/tokens/src/index.ts";', resolveDir: ".", loader: "ts" },
  bundle: true,
  platform: "node",
  format: "esm",
  write: false,
});
const { tokensCss } = await import(`data:text/javascript;base64,${Buffer.from(tokens.outputFiles[0].text).toString("base64")}`);
const html = readFileSync("src/offline.html", "utf8")
  .replace("/*TOKENS*/", () => tokensCss())
  .replace("/*OFFLINE*/", () => readFileSync("src/offline.css", "utf8"));
writeFileSync("dist/offline.html", html);

// The loading screen shown while the web app starts, with its animation bundled in.
const splashScript = await build({ entryPoints: ["src/splash-client.ts"], bundle: true, format: "iife", platform: "browser", target: "chrome120", minify: true, write: false });
const splash = readFileSync("src/splash.html", "utf8")
  .replace("/*TOKENS*/", () => tokensCss())
  .replace("/*SPLASH*/", () => readFileSync("src/splash.css", "utf8"))
  .replace("<!--MARK-->", () => readFileSync("src/brand/mark.svg", "utf8"))
  .replace("<!--WORDMARK-->", () => readFileSync("src/brand/wordmark.svg", "utf8"))
  .replace("/*SCRIPT*/", () => splashScript.outputFiles[0].text.replace(/<\/script/gi, "<\\/script"));
writeFileSync("dist/splash.html", splash);

// The tab strip, with the web app's own icons and typeface.
const WEB = "../web";
const icons = await build({
  stdin: {
    contents: `
      import { createElement } from "react";
      import { renderToStaticMarkup } from "react-dom/server";
      import { House } from "@phosphor-icons/react";
      import { Icon } from "./src/ui/Icon";
      const small = (name) => renderToStaticMarkup(createElement(Icon, { name, size: "xs" }));
      export default {
        flowmap: small("flow"), bom: small("bom"), survey: small("sketch"), proposal: small("proposal"),
        invoice: small("invoice"), project: small("folder"), close: small("close"),
        plus: renderToStaticMarkup(createElement(Icon, { name: "plus" })),
        page: renderToStaticMarkup(createElement(House, { size: 16, "aria-hidden": true })),
      };`,
    resolveDir: WEB,
    loader: "js",
  },
  bundle: true,
  platform: "node",
  format: "cjs",
  jsx: "automatic",
  write: false,
  logLevel: "warning",
});
const iconModule = { exports: {} };
new Function("module", "exports", "require", icons.outputFiles[0].text)(iconModule, iconModule.exports, createRequire(import.meta.url));
const stripScript = await build({
  entryPoints: ["src/strip-client.ts"],
  bundle: true,
  format: "iife",
  platform: "browser",
  target: "chrome120",
  minify: true,
  write: false,
  define: { ICONS: JSON.stringify(iconModule.exports.default) },
});
const geist = readFileSync(`${WEB}/node_modules/@fontsource-variable/geist/files/geist-latin-wght-normal.woff2`).toString("base64");
const strip = readFileSync("src/strip.html", "utf8")
  .replace("/*FONT*/", () => `@font-face { font-family: "Geist Variable"; font-weight: 100 900; src: url(data:font/woff2;base64,${geist}) format("woff2"); }`)
  .replace("/*TOKENS*/", () => tokensCss())
  .replace("/*STRIP*/", () => readFileSync("src/strip.css", "utf8"))
  .replace("/*SCRIPT*/", () => stripScript.outputFiles[0].text.replace(/<\/script/gi, "<\\/script"));
writeFileSync("dist/strip.html", strip);
